import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signInIfAsked } from "./sign-in";

/**
 * Several models on one question (step 11, brief A4): choosing them, the answers side by side
 * or one at a time, replying to one, a second opinion, one failing, and Stop. Claude is a
 * stand-in on this machine; "[who]" makes each model say which it is
 * (apps/api/test/fake-anthropic.ts).
 */

const box = (page: Page) => page.locator(".composer textarea");
const chip = (page: Page) => page.locator(".tray-compose .tray-chip");
const models = (page: Page) => page.locator("#tray-models");
const several = (page: Page) => models(page).getByRole("switch", { name: /Ask several at once/ });
const ask = (page: Page) => page.getByRole("dialog", { name: "Send your messages to Anthropic?" });
const compare = (page: Page) => page.locator(".compare").last();
const column = (page: Page, name: string) => compare(page).getByRole("region", { name });
const SHOT = process.env.COMPARE_SHOTS;

async function shot(page: Page, name: string) {
  if (!SHOT) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOT}/${name}.png` });
}

async function ready(page: Page) {
  await page.goto("/");
  await signInIfAsked(page);
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
  await expect(chip(page)).toContainText("Opus");
}

async function send(page: Page, text: string) {
  await box(page).fill(text);
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
  await box(page).press("Enter");
}

/** Turns "ask several at once" on, which starts with Opus and Sonnet. */
async function askSeveral(page: Page, also: string[] = []) {
  await chip(page).click();
  await several(page).click();
  await expect(several(page)).toHaveAttribute("aria-checked", "true");
  for (const name of also) await models(page).getByRole("checkbox", { name }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".tray")).toHaveAttribute("data-shape", "compose");
}

async function allow(page: Page) {
  await ask(page).getByRole("button", { name: "Allow Anthropic" }).click();
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`);
}

test("the list of models turns into ticks, and the message box says how many it sends to", async ({
  page,
}) => {
  await ready(page);
  await chip(page).click();
  await expect(models(page).getByRole("radio")).toHaveCount(3);
  await expect(several(page)).toHaveAttribute("aria-checked", "false");

  await several(page).click();
  // The chosen model and the next one, so there is something to compare at once.
  await expect(models(page).getByRole("checkbox", { checked: true })).toHaveCount(2);
  await expect(models(page).getByRole("checkbox", { name: /Opus/ })).toBeChecked();
  await expect(models(page).getByRole("checkbox", { name: /Sonnet/ })).toBeChecked();
  await expect(models(page)).toContainText("Each answer counts toward today's allowance");
  await page.waitForTimeout(300);
  expect(await axe(page)).toEqual([]);
  await shot(page, "01-list-several");

  // Ticks in quick succession all count: each works on what the one before left.
  const tick = (name: RegExp) => models(page).getByRole("checkbox", { name }).click();
  await tick(/Haiku/);
  await tick(/Sonnet/);
  await tick(/Sonnet/);
  await tick(/Haiku/);
  await expect(models(page).getByRole("checkbox", { name: /Opus/ })).toBeChecked();
  await expect(models(page).getByRole("checkbox", { name: /Sonnet/ })).toBeChecked();
  await expect(models(page).getByRole("checkbox", { name: /Haiku/ })).not.toBeChecked();
  // A tick doesn't close the list; the chip it grew from does.
  await models(page).getByRole("checkbox", { name: /Haiku/ }).click();
  await expect(models(page).getByRole("checkbox", { checked: true })).toHaveCount(3);
  await models(page)
    .getByRole("button", { name: /^Models:/ })
    .click();
  await expect(chip(page)).toHaveText(/3 models/);

  // Down to two, then to one: one model is not a comparison, so it is the model again.
  // (A second press in the same place within a quarter of a second counts as a slip.)
  await page.waitForTimeout(300);
  await chip(page).click();
  await models(page).getByRole("checkbox", { name: /Opus/ }).click();
  await expect(models(page).getByRole("checkbox", { checked: true })).toHaveCount(2);
  await models(page)
    .getByRole("checkbox", { name: /Sonnet/ })
    .click();
  await expect(several(page)).toHaveAttribute("aria-checked", "false");
  await expect(models(page).getByRole("radio", { name: /Haiku/ })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(chip(page)).toHaveText(/Haiku/);

  // The choice is the account's: it is there after a reload.
  await page.waitForTimeout(300);
  await chip(page).click();
  await several(page).click();
  await page.keyboard.press("Escape");
  await expect(chip(page)).toHaveText(/Haiku \+ Opus/);
  await page.reload();
  await expect(chip(page)).toHaveText(/Haiku \+ Opus/);
});

test("two models answer side by side; a reply goes to the one in front, and the other stays a press away", async ({
  page,
}) => {
  await ready(page);
  await askSeveral(page);
  await expect(chip(page)).toHaveText(/Opus \+ Sonnet/);
  await send(page, "Which of you is this? [who]");
  await allow(page);

  await expect(compare(page)).toHaveAttribute("data-layout", "columns");
  await expect(column(page, "Claude Opus 5.6")).toContainText("This is claude-opus-5-6");
  await expect(column(page, "Claude Sonnet 5.6")).toContainText("This is claude-sonnet-5-6");
  await expect(page.locator(".tray")).toHaveAttribute("data-shape", "compose");
  // Each column is wide enough to read, and they don't overlap.
  const [a, b] = await compare(page).locator(".compare-col").all();
  const first = await a?.boundingBox();
  const second = await b?.boundingBox();
  expect(first && first.width >= 360).toBe(true);
  expect(first && second && second.x >= first.x + first.width).toBe(true);
  await page.waitForTimeout(400);
  expect(await axe(page)).toEqual([]);
  await shot(page, "02-two-columns");

  // The first leads; pressing the other's name brings it to the front, and the box says so.
  await expect(box(page)).toHaveAttribute("placeholder", "Reply to Opus");
  const pickSonnet = column(page, "Claude Sonnet 5.6").getByRole("button", {
    name: "Reply to Claude Sonnet 5.6",
  });
  await expect(pickSonnet).toHaveAttribute("aria-pressed", "false");
  await pickSonnet.click();
  await expect(pickSonnet).toHaveAttribute("aria-pressed", "true");
  await expect(box(page)).toHaveAttribute("placeholder", "Reply to Sonnet");
  await shot(page, "03-reply-to-sonnet");

  // The new message goes straight to where its columns will be: its words fly there from the
  // tray, so the bubble must not move once it is on the page.
  await page.evaluate(() => {
    const seen = new Set<number>();
    (window as unknown as { bubbleEdges: Set<number> }).bubbleEdges = seen;
    const started = performance.now();
    const look = () => {
      const turns = document.querySelectorAll(".turn");
      const bubble = turns.length > 1 ? turns[turns.length - 1]?.querySelector(".bubble") : null;
      if (bubble) seen.add(Math.round(bubble.getBoundingClientRect().right));
      if (performance.now() - started < 1500) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await send(page, "And now? [who]");
  // The new question is asked of both again, after three messages: its own, and the first
  // question with the one answer that was replied to.
  await expect(column(page, "Claude Opus 5.6")).toContainText("after 3 messages");
  await expect(column(page, "Claude Sonnet 5.6")).toContainText("after 3 messages");
  const edges = await page.evaluate(() => [
    ...(window as unknown as { bubbleEdges: Set<number> }).bubbleEdges,
  ]);
  expect(edges).toHaveLength(1);
  const lastColumn = await compare(page).locator(".compare-col").last().boundingBox();
  const columnsEnd = (lastColumn?.x ?? 0) + (lastColumn?.width ?? 0);
  expect(Math.abs((edges[0] ?? 0) - columnsEnd)).toBeLessThanOrEqual(8);
  // The first question now shows the answer the thread went on from.
  const firstTurn = page.locator(".turn").first();
  await expect(firstTurn.locator(".compare")).toHaveCount(0);
  await expect(firstTurn.locator(".answer")).toHaveCount(1);
  await expect(firstTurn.locator(".answer")).toContainText("This is claude-sonnet-5-6");
  const also = firstTurn.getByRole("button", { name: "Opus also answered" });
  await expect(also).toHaveAttribute("aria-expanded", "false");
  await shot(page, "04-after-reply");

  await also.click();
  await expect(firstTurn.locator(".compare-col")).toHaveCount(2);
  await expect(firstTurn.locator(".compare")).toContainText("This is claude-opus-5-6");
  await expect(firstTurn.locator(".compare-kept")).toHaveText("Replied to");
  await expect(firstTurn.getByRole("button", { name: /^Reply to/ })).toHaveCount(0);
  await firstTurn.getByRole("button", { name: "Show only the answer you replied to" }).click();
  await expect(firstTurn.locator(".compare")).toHaveCount(0);

  // It is read from the thread itself: the same after a reload.
  await page.reload();
  await expect(page.locator(".turn").first().locator(".answer")).toContainText(
    "This is claude-sonnet-5-6",
  );
  await expect(page.locator(".turn").last().locator(".compare-col")).toHaveCount(2);
});

test("three models fit side by side on a wide window, and one at a time on a narrower one", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1680, height: 900 });
  await ready(page);
  await askSeveral(page, ["Claude Haiku 5.5"]);
  await send(page, "All three [who]");
  await allow(page);
  await expect(compare(page).locator(".compare-col")).toHaveCount(3);
  await expect(column(page, "Claude Haiku 5.5")).toContainText("This is claude-haiku-5-5");
  await shot(page, "05-three-columns");

  // Narrower than three readable columns: the same answers, one at a time.
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect(compare(page)).toHaveAttribute("data-layout", "tabs");
  const tabs = compare(page).getByRole("tab");
  await expect(tabs).toHaveCount(3);
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(compare(page).getByRole("tabpanel")).toContainText("This is claude-opus-5-6");
  await shot(page, "06-three-as-tabs");
});

test("on a phone-sized window: a row of names, one answer at full width, by tap or arrow key", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  await askSeveral(page, ["Claude Haiku 5.5"]);
  await send(page, "On a phone [who]");
  await allow(page);
  await expect(compare(page)).toHaveAttribute("data-layout", "tabs");
  const tabs = compare(page).getByRole("tab");
  await expect(tabs).toHaveText(["Opus", "Sonnet", "Haiku"]);
  const panel = compare(page).getByRole("tabpanel");
  await expect(panel).toContainText("This is claude-opus-5-6");
  await expect(panel.locator(".receipt")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.waitForTimeout(400);
  expect(await axe(page)).toEqual([]);
  await shot(page, "07-phone-tabs");

  await tabs.nth(1).click();
  await expect(panel).toContainText("This is claude-sonnet-5-6");
  await expect(panel).not.toContainText("claude-opus-5-6");
  await expect(box(page)).toHaveAttribute("placeholder", "Reply to Sonnet");
  await tabs.nth(1).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(2)).toBeFocused();
  await expect(panel).toContainText("This is claude-haiku-5-5");
  await page.keyboard.press("Home");
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await shot(page, "08-phone-tabs-opus");
});

test("a second opinion goes beside the answer already there", async ({ page }) => {
  await ready(page);
  await send(page, "Only one at first [who]");
  await allow(page);
  await expect(page.locator(".answer .receipt")).toHaveText("Claude Opus 5.6");
  await expect(page.locator(".compare")).toHaveCount(0);

  await page.getByRole("button", { name: "Answer actions" }).click();
  await page.locator("#tray-actions").getByRole("button", { name: "Ask another model" }).click();
  await expect(models(page).getByRole("heading")).toHaveText("Ask again with");
  await expect(models(page).getByRole("radio", { name: /Opus/ })).toContainText(
    "Answers again, in place of its answer",
  );
  await expect(models(page).getByRole("radio", { name: /Haiku/ })).toContainText(
    "Its answer goes beside this one",
  );
  await shot(page, "09-ask-again-with");
  await models(page).getByRole("radio", { name: /Haiku/ }).click();

  await expect(compare(page).locator(".compare-col")).toHaveCount(2);
  await expect(column(page, "Claude Opus 5.6")).toContainText("This is claude-opus-5-6");
  await expect(column(page, "Claude Haiku 5.5")).toContainText("This is claude-haiku-5-5");
  // The first answer was not asked for again: it is still the one after one message.
  await expect(column(page, "Claude Opus 5.6")).toContainText("after 1 messages");
  await shot(page, "10-second-opinion");
});

test("one model failing leaves the other's answer, and can be tried again on its own", async ({
  page,
}) => {
  await ready(page);
  await chip(page).click();
  await several(page).click();
  await models(page).getByRole("checkbox", { name: /Haiku/ }).click();
  await models(page)
    .getByRole("checkbox", { name: /Sonnet/ })
    .click();
  await page.keyboard.press("Escape");
  await expect(chip(page)).toHaveText(/Opus \+ Haiku/);
  await send(page, "One of you is busy [haiku:overloaded] [who]");
  await allow(page);

  await expect(column(page, "Claude Opus 5.6")).toContainText("This is claude-opus-5-6");
  const haiku = column(page, "Claude Haiku 5.5");
  await expect(haiku.locator(".compare-state")).toHaveText("Failed");
  await expect(haiku.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(
    column(page, "Claude Opus 5.6").getByRole("button", { name: "Try again" }),
  ).toHaveCount(0);
  await expect(box(page)).toHaveAttribute("placeholder", "Reply to Opus");
  await shot(page, "11-one-failed");
  // Trying again asks Haiku only: Opus keeps its answer and still has just one.
  await haiku.getByRole("button", { name: "Try again" }).click();
  await expect(haiku.locator(".compare-state")).toHaveText("Failed");
  await expect(compare(page).locator(".compare-col")).toHaveCount(2);
  await expect(column(page, "Claude Opus 5.6").locator(".prose-answer")).toHaveCount(1);
});

test("the pill counts the answers in, and Stop stops every one still being written", async ({
  page,
}) => {
  await ready(page);
  await askSeveral(page);
  await send(page, "Take your time [opus:slow] [sonnet:slow] [who]");
  await allow(page);
  const pill = page.locator(".tray-status");
  await expect(pill).toContainText("Asking 2 models");
  await expect(compare(page).locator(".compare-state[data-working]")).toHaveCount(2);
  await shot(page, "12-asking-two");
  await pill.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator(".tray")).toHaveAttribute("data-shape", "compose");
  await expect(compare(page).locator(".compare-state[data-working]")).toHaveCount(0);
  await expect(compare(page).locator(".compare-state")).toHaveText(["Stopped", "Stopped"]);
  // Stopping was your doing: no warning mark beside the word.
  await expect(compare(page).locator(".compare-state .icon")).toHaveCount(0);
  await shot(page, "13-stopped");
});
