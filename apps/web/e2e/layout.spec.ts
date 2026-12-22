import { expect, type Page, test } from "@playwright/test";
import { signInIfAsked } from "./sign-in";

/** Step 2, tasks 4 and 5: the shell, the composer and scrolling, checked in a real browser. */

async function ready(page: Page) {
  await page.goto("/");
  await signInIfAsked(page);
  await expect(page.locator(".composer textarea")).toBeVisible();
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
}

async function send(page: Page, text: string) {
  await page.fill(".composer textarea", text);
  await page.press(".composer textarea", "Enter");
  await expect(page.locator(".user-message", { hasText: text })).toBeVisible();
}

const finished = (page: Page) => page.getByRole("button", { name: "Stop" });

test("the sidebar can be hidden with its button or Ctrl/Cmd+B, and the app still works", async ({
  page,
}) => {
  await ready(page);
  await send(page, "Without the sidebar");
  await expect(page.locator("aside")).toBeVisible();
  await page.getByRole("button", { name: "Hide threads" }).click();
  await expect(page.locator("aside")).toBeHidden();
  // Everything still reachable: a reply, and the threads and a new one through the tray.
  await expect(finished(page)).toHaveCount(0);
  await send(page, "Still replying");
  await expect(finished(page)).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("button", { name: "Threads", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Threads" });
  await expect(sheet.locator(".thread-row", { hasText: "Without the sidebar" })).toBeVisible();
  await sheet.getByRole("link", { name: "New thread" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(sheet).toBeHidden();
  await page.keyboard.press("ControlOrMeta+b");
  await expect(page.locator("aside")).toBeVisible();
});

test("below 760 px the thread list is in the tray", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await ready(page);
  await expect(page.locator("aside")).toBeHidden();
  await send(page, "On a narrow screen");
  await expect(finished(page)).toHaveCount(0, { timeout: 15_000 });
  const sheet = page.getByRole("dialog", { name: "Threads" });
  await page.getByRole("button", { name: "Threads", exact: true }).click();
  await expect(sheet.locator(".thread-row", { hasText: "On a narrow screen" })).toBeVisible();
  await sheet.getByRole("link", { name: "New thread" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("button", { name: "Threads", exact: true }).click();
  await sheet.locator(".thread-row").first().click();
  await expect(sheet).toBeHidden();
  await expect(page.locator(".user-message", { hasText: "On a narrow screen" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Enter sends, Shift+Enter adds a line, and the box stops growing at 40% of the window", async ({
  page,
}) => {
  await ready(page);
  const box = page.locator(".composer textarea");
  await box.fill("first line");
  await box.press("Shift+Enter");
  await box.pressSequentially("second line");
  await expect(box).toHaveValue("first line\nsecond line");
  for (let i = 0; i < 40; i++) await box.press("Shift+Enter");
  const { height, max, scrolls } = await box.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    max: window.innerHeight * 0.4,
    scrolls: el.scrollHeight > el.clientHeight,
  }));
  expect(height).toBeLessThanOrEqual(max + 1);
  expect(scrolls).toBe(true);
  await box.fill("Sent with Enter");
  await box.press("Enter");
  await expect(page.locator(".user-message", { hasText: "Sent with Enter" })).toBeVisible();
  await expect(box).toHaveValue("");
});

test("Stop replaces Send while answering, and works from another tab", async ({ context }) => {
  const a = await context.newPage();
  await ready(a);
  const b = await context.newPage();
  await ready(b);
  await a.fill(".composer textarea", "Stop me from the other tab");
  await a.press(".composer textarea", "Enter");
  await expect(a.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(a.getByRole("button", { name: "Send" })).toHaveCount(0);
  await b.locator(".thread-row").first().click();
  await b.getByRole("button", { name: "Stop" }).click();
  await expect(a.locator(".answer-notice")).toContainText("You stopped this answer");
  await expect(a.getByRole("button", { name: "Send" })).toBeVisible();
});

test("the page never scrolls by itself while an answer arrives; a button jumps to the latest", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 420 });
  await ready(page);
  for (const q of ["One", "Two", "Three"]) {
    await send(page, q);
    await expect(finished(page)).toHaveCount(0, { timeout: 15_000 });
  }
  const scroller = page.locator(".thread-scroll");
  await scroller.evaluate((el) => el.scrollTo({ top: 0 }));
  await expect(page.getByRole("button", { name: "Jump to latest" })).toBeVisible();
  // While reading the top, a new answer streams in below: the view stays where it is.
  await page.fill(".composer textarea", "Four");
  await page.press(".composer textarea", "Enter");
  // Sending moves your own message near the top once (brief A2); then nothing moves.
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  // Let that one smooth scroll finish (it can take about half a second).
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = await scroller.evaluate((el) => el.scrollTop);
        const settled = now === last;
        last = now;
        return settled;
      },
      { intervals: [200] },
    )
    .toBe(true);
  const before = await scroller.evaluate((el) => el.scrollTop);
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible(); // still arriving
  await page.waitForTimeout(600);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(before);
  // Once it has ended, so its receipt can't land below the place just jumped to.
  await expect(finished(page)).toHaveCount(0, { timeout: 15_000 });
  await scroller.evaluate((el) => el.scrollTo({ top: 0 }));
  await page.getByRole("button", { name: "Jump to latest" }).click();
  await expect
    .poll(() => scroller.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThan(48);
});
