import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openSettings, signIn } from "./sign-in";

const DAY = 24 * 60 * 60 * 1000;
const midnightUtc = () => Math.ceil(Date.now() / DAY) * DAY;
/** When the day ends, as this device says a time. */
const resetTime = (page: Page) =>
  page.evaluate(
    (at) => new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(at),
    midnightUtc(),
  );

/** Stands in for the server's count of today's spending. Returns how often it was read. */
async function spent(page: Page, micros: number | "unreachable"): Promise<{ reads: number }> {
  const seen = { reads: 0 };
  await page.unroute("**/v1/workspaces/*/allowance");
  await page.route("**/v1/workspaces/*/allowance", (route) => {
    seen.reads += 1;
    return micros === "unreachable"
      ? route.abort()
      : route.fulfill({
          json: { spentMicros: micros, limitMicros: 1_000_000, resetsAt: midnightUtc() },
        });
  });
  return seen;
}

const finished = (page: Page) => page.locator(".answer .receipt").last();
const meter = (page: Page) => page.getByRole("meter", { name: "Today’s usage" });

test("Settings shows today's use against the limit, from the server's own count", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  await openSettings(page);
  const usage = page.getByRole("region", { name: "Usage" });
  // Nothing has been asked of a company that charges: the real route says so.
  await expect(usage).toContainText("0% used");
  await expect(usage).toContainText(`Resets at ${await resetTime(page)}.`);
  await expect(usage).not.toContainText("$");
  await expect(meter(page)).toHaveAttribute("aria-valuenow", "0");
  await expect(meter(page)).toHaveAttribute("aria-valuemax", "100");
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);
});

test("the bar fills with what is used, and says so when the count can't be read", async ({
  page,
}) => {
  await spent(page, 420_000);
  await page.goto("/");
  await signIn(page);
  await openSettings(page);
  await expect(page.getByRole("region", { name: "Usage" })).toContainText("42% used");
  await expect(meter(page)).toHaveAttribute("aria-valuenow", "42");
  // The bar is as wide as the column, under the words.
  const bar = await meter(page).boundingBox();
  const words = await page.getByText("42% used").boundingBox();
  expect(bar?.width ?? 0).toBeGreaterThan(300);
  expect(bar?.y ?? 0).toBeGreaterThan((words?.y ?? 0) + (words?.height ?? 0) - 1);
  const fill = await meter(page)
    .locator("span")
    .evaluate((el) => el.getBoundingClientRect().width / (el.parentElement?.clientWidth ?? 1));
  expect(fill).toBeGreaterThan(0.4);
  expect(fill).toBeLessThan(0.44);

  await spent(page, "unreachable");
  await page.reload();
  await expect(page.getByRole("region", { name: "Usage" })).toContainText(
    "Connect to see what you’ve used today.",
  );
  await expect(meter(page)).toHaveCount(0);
});

test("nothing is said by the message box until most of the day's allowance is used", async ({
  page,
}) => {
  await spent(page, 500_000);
  await page.goto("/");
  await signIn(page);
  await expect(page.locator(".home .ai-note")).toHaveCount(1);

  await spent(page, 850_000);
  await page.reload();
  const note = page.locator(".limit-note");
  await expect(note).toHaveText("15% of today’s allowance left.");
  await expect(note).not.toHaveAttribute("role", "status");
});

test("used up: it says so and when to come back, and the message box still takes what is typed", async ({
  page,
}) => {
  await spent(page, 1_000_000);
  await page.goto("/");
  await signIn(page);
  const note = page.getByRole("status").filter({ hasText: "today’s allowance" });
  await expect(note).toHaveText(
    `You’ve used today’s allowance. You can ask again at ${await resetTime(page)}.`,
  );
  // Above the message box, not under it.
  const at = await note.boundingBox();
  const box = page.locator(".composer textarea");
  const boxAt = await box.boundingBox();
  expect((at?.y ?? 0) + (at?.height ?? 0)).toBeLessThanOrEqual(boxAt?.y ?? 0);
  await box.fill("Kept for tomorrow");
  await expect(box).toHaveValue("Kept for tomorrow");
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();

  await openSettings(page);
  await expect(page.getByRole("region", { name: "Usage" })).toContainText("100% used");
  await expect(page.getByRole("region", { name: "Usage" })).toContainText("You can ask again at");
  await expect(meter(page)).toHaveAttribute("aria-valuenow", "100");
});

test("it is read again when an answer ends, and says what that answer left", async ({ page }) => {
  const seen = await spent(page, 100_000);
  await page.goto("/");
  await signIn(page);
  await expect.poll(() => seen.reads).toBeGreaterThan(0);
  await expect(page.locator(".limit-note")).toHaveCount(0);

  // The answer that is about to be written uses most of what is left.
  await spent(page, 900_000);
  await page.locator(".composer textarea").fill("What does this leave?");
  await page.keyboard.press("Enter");
  await expect(finished(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".limit-note")).toHaveText("10% of today’s allowance left.");
});

test("nothing is counted, or asked of the server, for someone who isn't signed in", async ({
  page,
}) => {
  const seen = await spent(page, 1_000_000);
  await page.goto("/");
  await expect(page.locator(".top-sign-in")).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Usage" })).toHaveCount(0);
  await expect(page.locator(".limit-note")).toHaveCount(0);
  expect(seen.reads).toBe(0);
});
