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

/** The sidebar's width as drawn, over the next frames, starting from the click. */
async function sidebarWidths(page: Page, act: () => Promise<void>): Promise<number[]> {
  await page.evaluate(() => {
    const seen: number[] = [];
    (window as unknown as { widthsSeen: number[] }).widthsSeen = seen;
    const shell = document.querySelector(".shell");
    const tick = () => {
      const first = shell ? getComputedStyle(shell).gridTemplateColumns.split(" ")[0] : "";
      seen.push(Math.round(Number.parseFloat(first ?? "")));
      if (seen.length < 40) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await act();
  await page.waitForFunction(
    () => (window as unknown as { widthsSeen: number[] }).widthsSeen.length >= 40,
  );
  return page.evaluate(() => (window as unknown as { widthsSeen: number[] }).widthsSeen);
}
const between = (widths: number[]) => widths.filter((w) => w > 4 && w < 264).length;

test("the sidebar slides away and back when its button is pressed", async ({ page }) => {
  await ready(page);
  const hide = page.getByRole("button", { name: "Hide threads" });
  const going = await sidebarWidths(page, () => hide.click());
  expect(going[0]).toBe(268);
  expect(between(going)).toBeGreaterThan(2);
  expect(going.at(-1)).toBe(0);
  // Gone for good once it is out of sight: nothing in it can be reached.
  await expect(page.locator("aside")).toHaveCount(0);

  const show = page.getByRole("button", { name: "Show threads" });
  const coming = await sidebarWidths(page, () => show.click());
  expect(between(coming)).toBeGreaterThan(2);
  expect(coming.at(-1)).toBe(268);
  await expect(page.locator("aside")).toBeVisible();
});

test("while the sidebar slides away nothing in it can be used, and the threads are in the tray at once", async ({
  page,
}) => {
  await ready(page);
  await page.getByRole("button", { name: "Hide threads" }).click();
  // In the same frame as the press, long before it is out of sight.
  expect(
    await page.evaluate(() => {
      const aside = document.querySelector("aside");
      return aside ? aside.inert : true;
    }),
  ).toBe(true);
  await expect(page.getByRole("button", { name: "Threads", exact: true })).toBeVisible();
});

test("the key hides and shows the sidebar at once, and so does a press with reduced motion", async ({
  page,
}) => {
  await ready(page);
  const byKey = await sidebarWidths(page, () => page.keyboard.press("ControlOrMeta+b"));
  expect(between(byKey)).toBe(0);
  expect(byKey.at(-1)).toBe(0);
  const back = await sidebarWidths(page, () => page.keyboard.press("ControlOrMeta+b"));
  expect(between(back)).toBe(0);
  expect(back.at(-1)).toBe(268);

  await page.emulateMedia({ reducedMotion: "reduce" });
  const still = await sidebarWidths(page, () =>
    page.getByRole("button", { name: "Hide threads" }).click(),
  );
  expect(between(still)).toBe(0);
  await expect(page.locator("aside")).toHaveCount(0);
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

/** Where things are inside the thread's scroller, once the one scroll after sending is over. */
async function landed(page: Page) {
  const scroller = page.locator(".thread-scroll");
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
  // Everything above slides into place with it; measure when that is over too.
  await scroller.evaluate((el) =>
    Promise.all((el.querySelector(".thread-column")?.getAnimations() ?? []).map((a) => a.finished)),
  );
  return scroller.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const turns = [...el.querySelectorAll(".turn")].map((t) => t.getBoundingClientRect());
    const newest = turns.at(-1);
    const before = turns.at(-2);
    return {
      height: box.height,
      newestTop: newest ? newest.top - box.top : Number.NaN,
      // How much of what came before is in view above the new message.
      beforeTop: before ? before.top - box.top : Number.NaN,
      beforeBottom: before ? before.bottom - box.top : Number.NaN,
    };
  });
}

test("on a wide window a new message lands with what came before still in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  for (const q of ["One", "Two"]) {
    await send(page, q);
    await expect(finished(page)).toHaveCount(0, { timeout: 15_000 });
  }
  await send(page, "Three");
  const at = await landed(page);
  // About a third of the way down: the end of the last answer is above it, readable.
  expect(at.newestTop).toBeGreaterThan(at.height * 0.25);
  expect(at.newestTop).toBeLessThan(at.height * 0.45);
  expect(at.beforeBottom).toBeGreaterThan(120);
  // And the answer still has most of the window to arrive in, without the page moving.
  await expect(finished(page)).toHaveCount(0, { timeout: 15_000 });
  expect((await landed(page)).newestTop).toBe(at.newestTop);
});

test("on a phone-sized window a new message still lands at the top", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await ready(page);
  for (const q of ["One", "Two"]) {
    await send(page, q);
    await expect(finished(page)).toHaveCount(0, { timeout: 15_000 });
  }
  await send(page, "Three");
  const at = await landed(page);
  expect(at.newestTop).toBeGreaterThanOrEqual(0);
  expect(at.newestTop).toBeLessThan(24);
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

test("the page can't be slid out from under the tray", async ({ page }) => {
  // The tray keeps panels and the threads sheet below the fold. Bringing one "into view", as
  // a browser does for a focused element and a script can, must not move the page.
  await ready(page);
  const moved = await page.evaluate(() => {
    const stage = document.querySelector(".stage");
    if (!stage) throw new Error("no stage");
    stage.scrollTop = 400;
    document.querySelector(".tray-sheet")?.scrollIntoView();
    return stage.scrollTop;
  });
  expect(moved).toBe(0);
  const top = await page.locator(".page").evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBe(0);
});
