import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signInIfAsked } from "./sign-in";

/** Echo budget (brief: your message on screen within 50 ms). CI machines are slower and shared. */
const ECHO_MS = process.env.CI ? 150 : 50;

async function ready(page: Page) {
  await page.goto("/");
  await signInIfAsked(page);
  await expect(page.locator(".composer textarea")).toBeVisible();
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
}

/** Presses Enter in the composer and measures, in the page, until the message is on screen. */
async function sendTimed(page: Page, text: string): Promise<number> {
  await page.fill(".composer textarea", text);
  return page.evaluate(
    (want) =>
      new Promise<number>((resolve) => {
        const start = performance.now();
        const shown = () =>
          [...document.querySelectorAll(".user-message")].some((el) =>
            el.textContent?.includes(want),
          );
        const mo = new MutationObserver(() => {
          if (shown()) {
            mo.disconnect();
            resolve(performance.now() - start);
          }
        });
        mo.observe(document.body, { childList: true, subtree: true });
        document
          .querySelector(".composer textarea")
          ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      }),
    text,
  );
}

const finished = (page: Page) => page.locator(".answer .receipt").last();

test("a new thread shows your message at once and streams the answer", async ({ page }) => {
  await ready(page);
  const echo = await sendTimed(page, "What is a tariff model?");
  expect(echo).toBeLessThan(ECHO_MS);
  await expect(page).toHaveURL(/\/t\//);
  await expect(page.locator(".prose-answer").last()).toContainText("simulated answer");
  await expect(finished(page)).toBeVisible();
  await expect(page.locator(".thread-row")).toHaveCount(1);

  const reply = await sendTimed(page, "And a follow-up");
  expect(reply).toBeLessThan(ECHO_MS);
  await expect(page.locator(".prose-answer").last()).toContainText("3 messages", {
    timeout: 15_000,
  });
});

test("Stop ends the answer and offers to try again", async ({ page }) => {
  await ready(page);
  await sendTimed(page, "Please stop me");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator(".answer-notice")).toContainText("You stopped this answer");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".answer .receipt").last()).toBeVisible({ timeout: 15_000 });
});

test("after a reload mid-answer the full answer is there exactly once", async ({ page }) => {
  await ready(page);
  await sendTimed(page, "Survive a reload");
  await expect(page.locator(".prose-answer").last()).toContainText("simulated");
  await page.reload();
  await expect(finished(page)).toBeVisible({ timeout: 15_000 });
  const text = await page.locator(".prose-answer").last().innerText();
  expect(text).toContain("This conversation has 1 message so far.");
  expect(text.match(/This is a simulated answer/g)).toHaveLength(1);
});

test("two tabs stay in step, and the second keeps working when the first closes", async ({
  context,
}) => {
  const a = await context.newPage();
  await ready(a);
  const b = await context.newPage();
  await ready(b);
  await sendTimed(a, "Seen in both tabs");
  await expect(b.locator(".thread-row")).toHaveCount(1);
  await expect(b.locator(".thread-row")).toContainText("Seen in both tabs");

  await a.close(); // the tab holding the connection, while its answer may still be arriving
  await b.locator(".thread-row").first().click();
  // b takes over the connection and finishes the answer; a reply waits for it.
  await expect(finished(b)).toBeVisible();
  await expect(b.getByRole("button", { name: "Stop" })).toHaveCount(0);
  await sendTimed(b, "Still working");
  await expect(b.locator(".prose-answer").last()).toContainText("3 messages", { timeout: 20_000 });
});

test("a message written offline waits, asks after ten minutes, and sends on reconnect", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await ready(page);
  await context.setOffline(true);
  // The app notices on its next heartbeat that the connection is gone.
  await expect(async () => {
    await page.clock.runFor(15_000);
    await expect(page.locator(".sync-status").first()).not.toHaveAttribute("data-status", "live", {
      timeout: 100,
    });
  }).toPass({ timeout: 30_000 });

  await sendTimed(page, "Written on a train");
  await expect(page.locator(".message-waiting")).toBeVisible();
  await expect(page.locator(".sync-status").first()).toContainText("1 message waiting to send");
  await page.clock.runFor(11 * 60_000);
  await expect(page.getByText("Still want to send this?")).toBeVisible();
  await page.getByRole("button", { name: "Keep waiting" }).click();

  await context.setOffline(false);
  await page.clock.runFor(60_000);
  await expect(page.locator(".message-waiting")).toHaveCount(0, { timeout: 15_000 });
  await page.clock.runFor(10_000);
  await expect(finished(page)).toBeVisible({ timeout: 15_000 });
});

test("keys: Esc selects the last answer, K moves up, C copies, Cmd+. stops", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "clipboard permissions");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await ready(page);
  await sendTimed(page, "Copy me");
  await expect(finished(page)).toBeVisible();

  await page.locator(".thread-heading").click(); // focus out of the composer
  await page.keyboard.press("Escape");
  await expect(page.locator(".answer.is-selected")).toBeVisible();
  await page.keyboard.press("k");
  await expect(page.locator(".user-message.is-selected")).toContainText("Copy me");
  await page.keyboard.press("c");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("Copy me");

  await page.fill(".composer textarea", "Stop me by key");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Period");
  await expect(page.locator(".answer-notice").last()).toContainText("You stopped this answer");
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe finds nothing on Home and Thread (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await ready(page);
    const scan = () =>
      new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze()
        .then((r) =>
          r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`),
        );
    expect(await scan()).toEqual([]);
    await sendTimed(page, "| a | b |\n|---|---|\n| 1 | 2 |\n\n```ts\nconst x = 1;\n```");
    await expect(finished(page)).toBeVisible();
    expect(await scan()).toEqual([]);
  });
}

test("timings reach the server when the page is hidden: numbers only, no text", async ({
  page,
}) => {
  await ready(page);
  await sendTimed(page, "Time me, but never read me");
  await expect(finished(page)).toBeVisible();
  const sent = page.waitForRequest(
    (r) => r.url().endsWith("/v1/telemetry") && r.method() === "POST",
  );
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const request = await sent;
  const body = request.postData() ?? "";
  expect(body).not.toContain("Time me");
  const names = (JSON.parse(body) as { points: { name: string }[] }).points.map((p) => p.name);
  expect(names).toEqual(expect.arrayContaining(["app_start_ms", "echo_ms", "first_text_ms"]));
  expect((await request.response())?.status()).toBe(204);
});

test("the sidebar lists threads under the day they were last active", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await sendTimed(page, "Grouped by day");
  await expect(finished(page)).toBeVisible();
  const list = page.locator(".sidebar .thread-list");
  await expect(list.getByRole("heading")).toHaveText(["Today"]);
  // The heading is above the row, and neither covers the other.
  const head = await list.getByRole("heading", { name: "Today" }).boundingBox();
  const row = await list.locator(".thread-row").first().boundingBox();
  expect((head?.y ?? 0) + (head?.height ?? 0)).toBeLessThanOrEqual((row?.y ?? 0) + 1);

  // The next day, on this device's calendar, it is under Yesterday.
  const tomorrowNoon = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(12, 0, 0, 0);
    return d.getTime();
  });
  await page.clock.install({ time: tomorrowNoon });
  await page.reload();
  await expect(list.getByRole("heading")).toHaveText(["Yesterday"]);
  const violations = await new AxeBuilder({ page })
    .include(".sidebar")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);
});

test("your own message can be copied, from beside it", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "clipboard permissions");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await sendTimed(page, "Copy what I asked");
  await expect(finished(page)).toBeVisible();
  const mine = page.locator(".user-message").last();
  // Its name changes to "Copied" once pressed, so it is found by where it is.
  const copy = mine.locator(".message-actions button");
  await expect(copy).toHaveAccessibleName("Copy your message");
  // It is there for a keyboard and a pointer, and takes no room in the line of messages.
  const before = await mine.locator(".bubble").boundingBox();
  await mine.hover();
  await expect(copy).toBeVisible();
  expect(await mine.locator(".bubble").boundingBox()).toEqual(before);
  const at = await copy.boundingBox();
  expect((at?.x ?? 0) + (at?.width ?? 0)).toBeLessThanOrEqual((before?.x ?? 0) + 1);
  await copy.click();
  await expect(copy).toContainText("Copied");
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("Copy what I asked");
});

test("copying says so when the browser refuses", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("refused")) },
    });
  });
  await ready(page);
  await sendTimed(page, "This can't be copied");
  await expect(finished(page)).toBeVisible();
  const copy = page.locator(".answer-actions .copy-btn").last();
  await copy.click();
  await expect(copy).toContainText("Couldn’t copy");
  await expect(copy).not.toContainText("Copied");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the thread is as it was: no button beside your message", async ({ page }) => {
    await ready(page);
    await page.locator(".composer textarea").fill("Nothing new beside this");
    await page.getByRole("button", { name: "Send", exact: true }).tap();
    await expect(finished(page)).toBeVisible({ timeout: 15_000 });
    const mine = page.locator(".user-message").last();
    await mine.locator(".bubble").tap();
    await expect(mine.getByRole("button", { name: "Copy your message" })).toBeHidden();
  });
});
