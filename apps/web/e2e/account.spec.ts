import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { accountButton, accountMenu, openSettings, signIn, signInDialog } from "./sign-in";

const topSignIn = (page: Page) =>
  page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true });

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
  // Nobody is signed in: the chat interface, with the way in at the top right.
  await expect(topSignIn(page)).toBeVisible();
  await expect(page.locator(".composer textarea")).toBeVisible();
  expect(await cspViolations()).toEqual([]);
  await topSignIn(page).click();
  await expect(
    signInDialog(page).getByText("By continuing you confirm you are 18 or over"),
  ).toBeVisible();
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);

  await signInDialog(page).getByRole("button", { name: "Continue (development)" }).click();
  await expect(topSignIn(page)).toHaveCount(0);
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
  await expect(topSignIn(page)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("prism.account"))).toBeNull();
  await expect(page.locator(".thread-row")).toHaveCount(0);

  // Someone else signs in on the same browser and sees none of it.
  await signIn(page);
  await expect(page.locator(".composer textarea")).toBeVisible();
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
  await expect(page.locator(".thread-row")).toHaveCount(0);
});

test("a second tab follows when the first signs out", async ({ context }) => {
  const a = await context.newPage();
  await a.goto("/");
  await signIn(a);
  await expect(a.locator(".composer textarea")).toBeVisible();
  const b = await context.newPage();
  await b.goto("/");
  await expect(b.locator(".composer textarea")).toBeVisible();
  await openSettings(a);
  await a.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(topSignIn(b)).toBeVisible();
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
  await signIn(page);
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
  await signIn(page);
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
  await signIn(page);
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

test("signing out from the menu ends on the chat interface, which says so, once", async ({
  page,
}) => {
  await asSam(page);
  await page.goto("/");
  await signIn(page);
  await accountButton(page).click();
  await accountMenu(page).getByRole("button", { name: "Sign out" }).click();
  await expect(topSignIn(page)).toBeVisible();
  await expect(page.getByRole("status")).toContainText("You’re signed out");
  // Nothing about the account is left on this browser.
  expect(
    await page.evaluate(() => [
      localStorage.getItem("prism.account"),
      localStorage.getItem("prism.who"),
    ]),
  ).toEqual([null, null]);
  await page.reload();
  await expect(topSignIn(page)).toBeVisible();
  await expect(page.getByText("You’re signed out")).toHaveCount(0);
});

test("signing in never empties the screen: the interface stays up until the account's has opened", async ({
  page,
}) => {
  await page.goto("/");
  await expect(topSignIn(page)).toBeVisible();
  // Every frame from here on: is the interface on the screen?
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { framesSeen: string[] }).framesSeen = seen;
    const tick = () => {
      const root = document.getElementById("root");
      seen.push(
        root?.querySelector(".composer")
          ? "app"
          : root?.querySelector(".shell")
            ? "frame"
            : "empty",
      );
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await signIn(page);
  await expect(page.locator(".sync-status").first()).toBeVisible();
  const seen = await page.evaluate(
    () => (window as unknown as { framesSeen: string[] }).framesSeen,
  );
  expect(new Set(seen)).toEqual(new Set(["app"]));
});

test("the first frame is the app's own, signed in or not", async ({ page }) => {
  // The first frame, before the app's code has run: hold the code back to look at it.
  await page.route(/\/assets\/.*\.js$/, (r) => r.abort());
  await page.goto("/");
  expect(
    await page.evaluate(() => {
      const frame = document.querySelector("#root > .shell");
      return frame ? getComputedStyle(frame).visibility === "visible" : false;
    }),
  ).toBe(true);
});

test("the sign-in dialog is one column in the middle of a wide window, and fits a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await topSignIn(page).click();
  const dialog = signInDialog(page);
  await expect(dialog).toBeVisible();
  // It rises into place: measured once it has stopped.
  await dialog.evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)));
  const wide = await dialog.boundingBox();
  expect(wide?.width).toBe(400);
  expect(Math.round((wide?.x ?? 0) + (wide?.width ?? 0) / 2)).toBe(720);
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 800 });
  await topSignIn(page).click();
  await dialog.evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)));
  const phone = await dialog.boundingBox();
  expect(phone?.x).toBeGreaterThanOrEqual(8);
  expect((phone?.x ?? 0) + (phone?.width ?? 0)).toBeLessThanOrEqual(390 - 8);
});

test("the account is at the top right of every screen, and opens the same menu", async ({
  page,
}) => {
  await asSam(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await signIn(page);
  const spot = page.locator(".topbar").getByRole("button", { name: "Account", exact: true });
  const at = await spot.boundingBox();
  expect(at?.y).toBeLessThan(52);
  expect((at?.x ?? 0) + (at?.width ?? 0)).toBeGreaterThan(390 - 16);
  await spot.click();
  const menu = page.locator('.account-menu[data-at="top"]');
  await expect(menu).toContainText("Signed in as sam@example.com");
  // It hangs under its button, inside the window.
  const box = await menu.boundingBox();
  expect(box?.y).toBeGreaterThanOrEqual((at?.y ?? 0) + 32);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(spot).toBeFocused();
  await spot.click();
  await menu.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expect(spot).toBeVisible();
});

test("the theme is chosen in Settings, applies at once, and is still chosen after a reload and signing out", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await signIn(page);
  await openSettings(page);
  const pageColour = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  expect(await pageColour()).toBe("light");
  await expect(page.getByRole("radio", { name: "Device" })).toBeChecked();
  await page.getByRole("radio", { name: "Dark" }).check();
  expect(await pageColour()).toBe("dark");
  // Before the first frame of the next page, not after the app has started.
  await page.route(/\/assets\/.*\.js$/, (r) => r.abort());
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  await page.unroute(/\/assets\/.*\.js$/);
  await page.reload();
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  // With the keyboard: arrows move between the three, as in any group of radio buttons.
  await page.getByRole("radio", { name: "Dark" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  expect(await pageColour()).toBe("light");
  await page.getByRole("radio", { name: "Dark" }).check();
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(topSignIn(page)).toBeVisible();
  expect(await pageColour()).toBe("dark");
  // The device decides again once the choice is given back.
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Device" }).check();
  expect(await page.evaluate(() => localStorage.getItem("prism.theme"))).toBeNull();
  expect(await pageColour()).toBe("light");
});

test("Settings without an account offers the way in, and nothing that needs one", async ({
  page,
}) => {
  await page.goto("/settings");
  const main = page.getByRole("main");
  await expect(main.getByText("You’re not signed in")).toBeVisible();
  await expect(main.getByRole("button", { name: "Delete account" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Privacy policy" })).toBeVisible();
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);
  await main.locator(".btn").getByText("Sign in", { exact: true }).click();
  await expect(signInDialog(page).getByRole("heading", { name: "Sign in to Prism" })).toBeVisible();
  await signInDialog(page).getByRole("button", { name: "Not now" }).click();
  await expect(signInDialog(page)).toHaveCount(0);
});

test("a link to a thread, opened signed out, asks to sign in and then opens there", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  await page.locator(".composer textarea").fill("A thread to come back to");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/t\//);
  await expect(page.locator(".answer .receipt")).toHaveCount(1, { timeout: 15_000 });
  const link = page.url();
  await openSettings(page);
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(topSignIn(page)).toBeVisible();

  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Sign in to open this thread" })).toBeVisible();
  await expect(page.locator(".composer textarea")).toBeHidden();
  await page.locator(".blank").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    signInDialog(page).getByRole("heading", { name: "Sign in to open this thread" }),
  ).toBeVisible();
  expect(page.url()).toBe(link);
});
