import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signInIfAsked } from "./sign-in";

/**
 * Real answers (step 4): permission, choosing a model, and what a thread shows when Claude
 * thinks, declines or hands over. Claude is a stand-in on this machine; words in square
 * brackets choose what it does (apps/api/test/fake-anthropic.ts).
 */

const box = (page: Page) => page.locator(".composer textarea");
const picker = (page: Page) => page.getByRole("button", { name: /^Model:/ });
const ask = (page: Page) => page.getByRole("dialog", { name: "Send your messages to Anthropic?" });
const lastAnswer = (page: Page) => page.locator(".answer").last();
const receipt = (page: Page) => page.locator(".answer .receipt").last();

async function ready(page: Page) {
  await page.goto("/");
  await signInIfAsked(page);
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
  await expect(picker(page)).toContainText("Claude Opus 5.6");
}

async function send(page: Page, text: string) {
  await box(page).fill(text);
  // Enter does nothing while an answer is still being written, so wait for Send to be back.
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
  await box(page).press("Enter");
}

async function allowed(page: Page) {
  await ready(page);
  await send(page, "Hello");
  await ask(page).getByRole("button", { name: "Allow Anthropic" }).click();
  await expect(receipt(page)).toBeVisible();
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`);
}

test("asks before the first message to Anthropic; a no keeps the text, a yes sends it", async ({
  page,
}) => {
  await ready(page);
  await send(page, "What is a tariff model?");
  await expect(ask(page)).toBeVisible();
  await expect(ask(page)).toContainText("Your question and the rest of its thread");
  expect(await axe(page)).toEqual([]);
  // The Enter that sent the message, or one more, must not say yes.
  await page.keyboard.press("Enter");
  await expect(ask(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(ask(page)).toBeHidden();
  await expect(box(page)).toHaveValue("What is a tariff model?");
  await expect(page.locator(".thread-row")).toHaveCount(0);

  await box(page).press("Enter");
  await ask(page).getByRole("button", { name: "Allow Anthropic" }).click();
  await expect(page).toHaveURL(/\/t\//);
  await expect(lastAnswer(page)).toContainText("Claude read 1 messages.");
  await expect(lastAnswer(page)).toContainText("You asked: What is a tariff model?");
  // The receipt names the model that wrote it, and no amount of money (ADR 0007, decision 5).
  await expect(receipt(page)).toHaveText("Claude Opus 5.6");
  await expect(lastAnswer(page)).not.toContainText("$");

  // Asked once: not for the reply, and not after a reload.
  await send(page, "And a follow-up");
  await expect(lastAnswer(page)).toContainText("Claude read 3 messages");
  await page.reload();
  await send(page, "Once more");
  await expect(lastAnswer(page)).toContainText("Claude read 5 messages");
});

test("a model is chosen by keyboard, answers next, and stays chosen", async ({ page }) => {
  await allowed(page);
  await picker(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("radio", { name: /Claude Opus 5\.6/ })).toBeFocused();
  expect(await axe(page)).toEqual([]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: /Claude Haiku 5\.5/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picker(page)).toContainText("Claude Haiku 5.5");
  await expect(picker(page)).toBeFocused();

  await send(page, "Now with the small one");
  await expect(receipt(page)).toContainText("Claude Haiku 5.5");
  await page.reload();
  await expect(picker(page)).toContainText("Claude Haiku 5.5");
});

test("permission can be taken back, and the next message asks again", async ({ page }) => {
  await allowed(page);
  await picker(page).click();
  // The button appears where the press that opened the list landed. A second press there
  // within a quarter of a second is taken as a slip (tray.spec.ts), so wait as a person would.
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Stop sending to Anthropic" }).click();
  await send(page, "Not without asking");
  await expect(ask(page)).toBeVisible();
  await ask(page).getByRole("button", { name: "Not now" }).click();
  await expect(box(page)).toHaveValue("Not without asking");
  await expect(page.locator(".user-message")).toHaveCount(1);
});

test("says when it is thinking, and can be stopped", async ({ page }) => {
  await allowed(page);
  await send(page, "[think-forever]");
  // The tray says so, and is nothing but that and Stop until the answer ends.
  await expect(page.locator(".tray-status")).toContainText("Opus is thinking");
  await expect(box(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Send", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator(".answer-notice").last()).toContainText("You stopped this answer");
  // The message box is back, with the cursor in it, as it was when the message was sent.
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue("");
});

test("a declined answer shows no part of itself, and the thread carries on", async ({ page }) => {
  await allowed(page);
  await send(page, "[refuse-midway]");
  await expect(page.locator(".answer-notice").last()).toBeVisible();
  await expect(lastAnswer(page)).not.toContainText("Some of an answer");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await send(page, "Something else");
  await expect(lastAnswer(page)).toContainText("You asked: Something else");
});

test("the receipt names the model that answered when the chosen one declined", async ({ page }) => {
  await allowed(page);
  await send(page, "[fallback]");
  await expect(lastAnswer(page)).toContainText("Answered by the other model.");
  await expect(receipt(page)).toContainText("Claude Opus 5.5");
  await expect(receipt(page)).toContainText("Answered because Claude Opus 5.6 declined");
});

test("the list and the question fit a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await ready(page);
  const inside = async (selector: string) => {
    const b = await page.locator(selector).boundingBox();
    return !!b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 320 && b.y + b.height <= 640;
  };
  await picker(page).click();
  await expect(page.locator("#tray-models").getByRole("radio").first()).toBeVisible();
  await page.waitForTimeout(600); // the tray has finished opening
  for (const row of await page.locator("#tray-models [role=radio]").all()) {
    const b = await row.boundingBox();
    expect(!!b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 320 && b.y + b.height <= 640).toBe(true);
  }
  await page.keyboard.press("Escape");
  await send(page, "Narrow");
  await expect(ask(page)).toBeVisible();
  expect(await inside(".ask")).toBe(true);
  await ask(page).getByRole("button", { name: "Allow Anthropic" }).click();
  await expect(receipt(page)).toBeVisible();
});
