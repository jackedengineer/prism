import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { accountButton, accountMenu, openSettings } from "./sign-in";

const signInButton = "Continue (development)";

test("sign in, stay signed in after a reload, and sign out to an empty browser", async ({
  page,
}) => {
  // Anything the Content Security Policy blocks is recorded, in every page load.
  await page.addInitScript(() => {
    const w = window as unknown as { cspViolations?: string[] };
    w.cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      w.cspViolations?.push(`${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  const cspViolations = () =>
    page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations);
  const first = await page.goto("/");
  expect(first?.headers()["content-security-policy"]).toContain("default-src 'self'");
  await expect(page.getByRole("heading", { name: "Sign in or create an account" })).toBeVisible();
  await expect(page.getByText("By continuing you confirm you are 18 or over")).toBeVisible();
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);

  await page.getByRole("button", { name: signInButton }).click();
  await page.fill(".composer textarea", "Only mine");
  await page.press(".composer textarea", "Enter");
  await expect(page.locator(".thread-row")).toContainText("Only mine");

  // The session cookie can't be read by the page.
  expect(await page.evaluate(() => document.cookie)).not.toContain("prism_session");
  expect(await cspViolations()).toEqual([]);
  await page.reload();
  await expect(page.locator(".thread-row")).toContainText("Only mine");
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
  expect(await cspViolations()).toEqual([]);

  await openSettings(page);
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: signInButton })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("prism.account"))).toBeNull();

  // Someone else signs in on the same browser and sees none of it.
  await page.getByRole("button", { name: signInButton }).click();
  await expect(page.locator(".composer textarea")).toBeVisible();
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
  await expect(page.locator(".thread-row")).toHaveCount(0);
});

test("a second tab follows when the first signs out", async ({ context }) => {
  const a = await context.newPage();
  await a.goto("/");
  await a.getByRole("button", { name: signInButton }).click();
  await expect(a.locator(".composer textarea")).toBeVisible();
  const b = await context.newPage();
  await b.goto("/");
  await expect(b.locator(".composer textarea")).toBeVisible();
  await openSettings(a);
  await a.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(b.getByRole("button", { name: signInButton })).toBeVisible();
});

/** The server says this account is sam@example.com; `reachable` false is no connection to it. */
async function asSam(page: Page, reachable = true) {
  await page.unroute("**/v1/account");
  await page.route("**/v1/account", (route) =>
    reachable
      ? route.fulfill({ json: { provider: "google", email: "sam@example.com", createdAt: 1 } })
      : route.abort(),
  );
}

test("the sidebar always says who is signed in, at once and without a connection", async ({
  page,
}) => {
  await asSam(page);
  await page.goto("/");
  await page.getByRole("button", { name: signInButton }).click();
  const row = page.locator("aside .account");
  await expect(row.locator(".account-name")).toHaveText("sam@example.com");
  await expect(row.locator(".avatar")).toHaveText("S");
  // Sync state is still there, beside it.
  await expect(row.locator(".sync-status")).toHaveAttribute("data-status", "live");

  // Next time it doesn't wait to be told, and doesn't need to be.
  await asSam(page, false);
  await page.reload();
  await expect(row.locator(".account-name")).toHaveText("sam@example.com");
  await page.getByRole("link", { name: "New thread" }).first().focus();
  await expect(row.locator(".account-name")).toHaveText("sam@example.com");
});

test("the account menu has Settings and the way out; Escape closes it and gives focus back", async ({
  page,
}) => {
  await asSam(page);
  await page.goto("/");
  await page.getByRole("button", { name: signInButton }).click();
  const button = accountButton(page);
  const menu = accountMenu(page);
  await expect(menu).toBeHidden();
  await button.click();
  await expect(menu).toBeVisible();
  await expect(menu).toContainText("Signed in as sam@example.com");
  await expect(menu.getByRole("link", { name: "Settings" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible();
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);

  // By keyboard: the menu follows its button, and Escape returns to it.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(menu.getByRole("link", { name: "Settings" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();

  // A press beside it closes it; choosing from it closes it too.
  await button.click();
  await page.locator(".stage").click({ position: { x: 300, y: 300 } });
  await expect(menu).toBeHidden();
  await button.click();
  await menu.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expect(menu).toBeHidden();
  await expect(page.getByRole("main")).toContainText("Signed in as sam@example.com");
});

test("Escape that closes the account menu does nothing else in the thread behind it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: signInButton }).click();
  for (const q of ["Behind the menu", "And again"]) {
    await page.fill(".composer textarea", q);
    await page.press(".composer textarea", "Enter");
    await expect(page.locator(".answer")).toHaveCount(q === "And again" ? 2 : 1);
    await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0, { timeout: 15_000 });
  }
  for (let round = 0; round < 3; round++) {
    await accountButton(page).click();
    await expect(accountMenu(page)).toBeVisible();
    await page.keyboard.press("Escape");
    // In a thread, Escape on its own selects the last message. This one was for the menu.
    await expect(accountButton(page)).toBeFocused();
    await expect(accountMenu(page)).toBeHidden();
    await expect(page.locator(".is-selected")).toHaveCount(0);
  }
});

test("signing out from the menu ends on a sign-in page that says so, once", async ({ page }) => {
  await asSam(page);
  await page.goto("/");
  await page.getByRole("button", { name: signInButton }).click();
  await accountButton(page).click();
  await accountMenu(page).getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: signInButton })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("You’re signed out");
  // Nothing about the account is left on this browser.
  expect(
    await page.evaluate(() => [
      localStorage.getItem("prism.account"),
      localStorage.getItem("prism.who"),
    ]),
  ).toEqual([null, null]);
  await page.reload();
  await expect(page.getByRole("button", { name: signInButton })).toBeVisible();
  await expect(page.getByText("You’re signed out")).toHaveCount(0);
});

test("after signing in the screen is never empty: the app's frame shows until it has opened", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: signInButton })).toBeVisible();
  // Every frame from here on: is anything on the screen?
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { framesSeen: string[] }).framesSeen = seen;
    const tick = () => {
      const root = document.getElementById("root");
      seen.push(
        root?.querySelector(".sign-in")
          ? "sign-in"
          : root?.querySelector(".composer")
            ? "app"
            : root?.querySelector(".shell")
              ? "frame"
              : "empty",
      );
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByRole("button", { name: signInButton }).click();
  await expect(page.locator(".composer textarea")).toBeVisible();
  const seen = await page.evaluate(
    () => (window as unknown as { framesSeen: string[] }).framesSeen,
  );
  expect(seen).not.toContain("empty");
  expect(seen).toContain("frame");
  expect(seen.at(-1)).toBe("app");
});

test("someone who isn't signed in never sees the app's frame first", async ({ page }) => {
  // The first frame, before the app's code has run: hold the code back to look at it.
  await page.route(/\/assets\/.*\.js$/, (r) => r.abort());
  const frameShown = () =>
    page.evaluate(() => {
      const frame = document.querySelector("#root > .shell");
      return frame ? getComputedStyle(frame).visibility === "visible" : false;
    });
  await page.goto("/");
  expect(await frameShown()).toBe(false);
  // Someone who is signed in sees it at once, as before.
  await page.evaluate(() =>
    localStorage.setItem(
      "prism.account",
      JSON.stringify({ userId: "u", deviceId: "d", workspaceId: "w" }),
    ),
  );
  await page.reload();
  expect(await frameShown()).toBe(true);
});

test("on a wide window sign-in sits in the middle, with help at the foot; on a phone it starts at the top", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const card = page.locator(".sign-in-card");
  await expect(page.getByRole("button", { name: signInButton })).toBeVisible();
  const wide = await card.boundingBox();
  const middle = (wide?.y ?? 0) + (wide?.height ?? 0) / 2;
  expect(middle).toBeGreaterThan(900 * 0.32);
  expect(middle).toBeLessThan(900 * 0.5);
  const help = page.getByRole("contentinfo").getByRole("link", { name: "Help" });
  await expect(help).toBeVisible();
  expect((await help.boundingBox())?.y).toBeGreaterThan(900 - 80);
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);

  await page.setViewportSize({ width: 390, height: 800 });
  expect((await card.boundingBox())?.y).toBeLessThan(160);
});
