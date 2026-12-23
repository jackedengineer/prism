import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signIn, signInDialog } from "./sign-in";

/** Someone who isn't signed in lands on the chat interface itself (ADR 0006, decisions 10 on). */

const box = (page: Page) => page.locator(".composer textarea");
const topSignIn = (page: Page) =>
  page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true });
const devButton = (page: Page) =>
  signInDialog(page).getByRole("button", { name: "Continue (development)" });

test("a visitor lands on the chat interface, with Sign in at the top right", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "What do you want to figure out?" }),
  ).toBeVisible();
  await expect(box(page)).toBeVisible();
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveAttribute("placeholder", "Ask anything");
  await expect(signInDialog(page)).toHaveCount(0);
  const at = await topSignIn(page).boundingBox();
  expect(at?.y).toBeLessThan(52);
  expect((at?.x ?? 0) + (at?.width ?? 0)).toBeGreaterThan(1440 - 24);
  expect(at?.height).toBeLessThanOrEqual(36);
  // The sidebar says what signing in is for, and offers it too.
  const side = page.locator("aside");
  await expect(side).toContainText("Sign in to keep your threads");
  await expect(side.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);
});

test("Sign in opens a dialog; Escape closes it and gives focus back; signing in opens the app in place", async ({
  page,
}) => {
  await page.goto("/");
  await topSignIn(page).click();
  const dialog = signInDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Sign in to Prism" })).toBeVisible();
  await expect(dialog.getByText("By continuing you confirm you are 18 or over")).toBeVisible();
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(topSignIn(page)).toBeFocused();

  await topSignIn(page).click();
  await devButton(page).click();
  await expect(dialog).toHaveCount(0);
  await expect(topSignIn(page)).toHaveCount(0);
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
  expect(new URL(page.url()).pathname).toBe("/");
});

test("a message typed before signing in is sent as soon as you are in", async ({ page }) => {
  await page.goto("/");
  await box(page).fill("Sent after signing in");
  await page.keyboard.press("Enter");
  const dialog = signInDialog(page);
  await expect(dialog.getByRole("heading", { name: "Sign in to send your message" })).toBeVisible();
  // Nothing is lost while the dialog is open, or if it is closed.
  await page.keyboard.press("Escape");
  await expect(box(page)).toHaveValue("Sent after signing in");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await devButton(page).click();
  await expect(page.locator(".user-message")).toContainText("Sent after signing in");
  await expect(page).toHaveURL(/\/t\//);
  await expect(page.locator(".answer .receipt")).toHaveCount(1, { timeout: 15_000 });
  // Sent once.
  await expect(page.locator(".user-message")).toHaveCount(1);
  await expect(box(page)).toHaveValue("");
});

test("text typed but not sent is still in the box after signing in", async ({ page }) => {
  await page.goto("/");
  await box(page).fill("Still thinking about this");
  await signIn(page);
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
  await expect(box(page)).toHaveValue("Still thinking about this");
  await expect(page.locator(".user-message")).toHaveCount(0);
});

test("a suggestion goes into the box, and the model button asks to sign in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Compare usage-based/ }).click();
  await expect(box(page)).toHaveValue("Compare usage-based and seat pricing for a developer tool");
  await page.locator(".tray-compose .tray-chip").click();
  await expect(
    signInDialog(page).getByRole("heading", { name: "Sign in to choose a model" }),
  ).toBeVisible();
});

for (const size of [
  { width: 1440, height: 900 },
  { width: 390, height: 800 },
]) {
  test(`nothing moves when you sign in at ${size.width} px: the page and the message box stay put`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    const where = () =>
      page.evaluate(() => {
        const r = (sel: string) => {
          const b = document.querySelector(sel)?.getBoundingClientRect();
          return b ? [b.x, b.y, b.width, b.height].map(Math.round) : null;
        };
        return {
          box: r(".composer textarea"),
          send: r(".tray-send"),
          greeting: r(".greet"),
          firstSuggestion: r(".sug"),
          sidebar: r("aside"),
        };
      });
    await expect(box(page)).toBeVisible();
    await expect(topSignIn(page)).toBeVisible();
    // The greeting arrives with a little movement, once: measured after it has come to rest.
    const settled = async () => {
      let last = "";
      await expect
        .poll(async () => {
          const now = JSON.stringify(await where());
          const same = now === last;
          last = now;
          return same;
        })
        .toBe(true);
      return JSON.parse(last) as Awaited<ReturnType<typeof where>>;
    };
    const before = await settled();
    await signIn(page);
    await expect(topSignIn(page)).toHaveCount(0);
    await expect(box(page)).toBeVisible();
    await expect.poll(where).toEqual(before);
  });
}

test("on a phone-sized window the same: chat first, Sign in at the top right", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await expect(box(page)).toBeVisible();
  const at = await topSignIn(page).boundingBox();
  expect((at?.x ?? 0) + (at?.width ?? 0)).toBeGreaterThan(390 - 24);
  await expect(page.locator("aside")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
