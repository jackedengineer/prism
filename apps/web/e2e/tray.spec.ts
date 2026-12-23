import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signInIfAsked } from "./sign-in";

/**
 * The tray (ADR 0005), in a real browser: each shape it takes, the threads sheet, and what
 * happens when a person changes their mind halfway through a movement.
 */

const tray = (page: Page) => page.locator(".tray");
const box = (page: Page) => page.locator(".composer textarea");
const sheet = (page: Page) => page.getByRole("dialog", { name: "Threads" });
const receipts = (page: Page) => page.locator(".answer .receipt");
const send = (page: Page) => page.getByRole("button", { name: "Send", exact: true });
/** Threads, in the panel the tray is showing; one that is fading out has its own, unusable. */
const threadsButton = (page: Page) =>
  page.locator(".tray-panel[data-on]").getByRole("button", { name: "Threads", exact: true });
const actions = (page: Page) => page.locator("#tray-actions");
const models = (page: Page) => page.locator("#tray-models");

async function ready(page: Page) {
  await page.goto("/");
  await signInIfAsked(page);
  await expect(box(page)).toBeVisible();
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
}

/** Asks, and waits until the answer has ended. */
async function ask(page: Page, text: string) {
  const before = await receipts(page).count();
  await box(page).fill(text);
  await send(page).click();
  await expect(receipts(page)).toHaveCount(before + 1, { timeout: 15_000 });
  await expect(tray(page)).toHaveAttribute("data-shape", "compose");
}

/** Lets the page draw this many frames: enough for a movement to have started, not ended. */
const frames = (page: Page, count = 2) =>
  page.evaluate(
    (n) =>
      new Promise<void>((done) => {
        const step = (left: number) =>
          left === 0 ? done() : requestAnimationFrame(() => step(left - 1));
        step(n);
      }),
    count,
  );

/** The part of the tray that shows. It is what moves when the tray changes shape. */
const outline = (page: Page) => tray(page).evaluate((el) => getComputedStyle(el).clipPath);

/** The outline once the tray has stopped moving. */
async function settled(page: Page): Promise<string> {
  let last = "";
  await expect
    .poll(
      async () => {
        const now = await outline(page);
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [150] },
    )
    .toBe(true);
  return last;
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`);
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("is one row until it is used, carries the question up, and is a pill while it answers", async ({
    page,
  }) => {
    await ready(page);
    const composer = page.locator(".composer");
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    await expect(composer).not.toHaveAttribute("data-open");
    const resting = await settled(page);

    await box(page).tap();
    await expect(composer).toHaveAttribute("data-open");
    await expect.poll(() => outline(page)).not.toBe(resting);
    await box(page).fill("What moves when I send this?");
    await send(page).tap();

    await expect(tray(page)).toHaveAttribute("data-shape", "status");
    await expect(page.locator(".tray-status")).toContainText(/is thinking|Writing/);
    await expect(box(page)).toBeHidden();
    await expect(page.locator(".user-message .bubble")).toHaveText("What moves when I send this?");

    await expect(receipts(page)).toHaveCount(1, { timeout: 15_000 });
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    // Nothing is left over from the flight, and the box is back to one row.
    await expect(page.locator(".tray-fly > *")).toHaveCount(0);
    await expect(page.locator(".bubble[data-hold]")).toHaveCount(0);
    await expect(box(page)).toHaveValue("");
    await expect.poll(() => outline(page)).toBe(resting);
  });

  test("an answer's actions open on a tap; the model list steps back to them", async ({ page }) => {
    await ready(page);
    await ask(page, "Give me something to act on");
    const more = page.getByRole("button", { name: "Answer actions" });
    await expect(more).toHaveAttribute("aria-expanded", "false");

    await page.locator(".prose-answer").last().tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "actions");
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".turn[data-chosen]")).toHaveCount(1);
    for (const name of ["Copy", "Try another model", "Report", "Close"]) {
      await expect(actions(page).getByRole("button", { name, exact: true })).toBeVisible();
    }

    await actions(page).getByRole("button", { name: "Try another model" }).tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "models");
    await expect(models(page).getByRole("heading")).toHaveText("Answer again with");
    await models(page).getByRole("button", { name: "Close", exact: true }).tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "actions");
    // Both close buttons are at the tray's lower right now. A second tap there before the
    // actions have come back is a slip, as anywhere on the tray; after, it closes them.
    await page.waitForTimeout(300);
    await actions(page).getByRole("button", { name: "Close", exact: true }).tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    await expect(page.locator(".turn[data-chosen]")).toHaveCount(0);
    await expect(more).toHaveAttribute("aria-expanded", "false");

    // Tapping the same answer again puts its actions away.
    await page.locator(".prose-answer").last().tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "actions");
    await page.waitForTimeout(300); // past the moment a second tap counts as a slip
    await page.locator(".prose-answer").last().tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
  });

  test("threads open from the tray, and a thread or a new one closes them", async ({ page }) => {
    await ready(page);
    await ask(page, "First thread on a phone");
    await expect(sheet(page)).toBeHidden();

    await threadsButton(page).tap();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator(".thread-row")).toContainText("First thread on a phone");
    await expect(sheet(page).locator(".sync-status")).toBeVisible();
    await expect(sheet(page).getByRole("link", { name: "Settings" })).toBeVisible();
    // The message box is behind the sheet: nothing in it can be reached.
    await expect(box(page)).toBeHidden();

    await sheet(page).getByRole("link", { name: "New thread" }).tap();
    await expect(page).toHaveURL(/\/$/);
    await expect(sheet(page)).toBeHidden();
    await expect(box(page)).toBeVisible();

    await threadsButton(page).tap();
    await sheet(page).locator(".thread-row").first().tap();
    await expect(page).toHaveURL(/\/t\//);
    await expect(sheet(page)).toBeHidden();
    await expect(page.locator(".user-message")).toContainText("First thread on a phone");

    // Tapping what is left of the page closes it too.
    await threadsButton(page).tap();
    await expect(sheet(page)).toBeVisible();
    await page.mouse.click(195, 20);
    await expect(sheet(page)).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });

  test("threads can be reached by a button while an answer is being written", async ({ page }) => {
    await ready(page);
    await ask(page, "An earlier thread");
    await box(page).fill("Keep writing while I look elsewhere");
    await send(page).tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "status");
    await page.locator(".tray-status").getByRole("button", { name: "Threads", exact: true }).tap();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator(".thread-row")).toContainText("An earlier thread");
    // The answer carries on behind the sheet, and its pill is there when the sheet closes.
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
    await expect(receipts(page)).toHaveCount(2, { timeout: 15_000 });
  });

  test("the sheet follows a drag, and a flick or a quarter of the way decides it", async ({
    page,
  }) => {
    await ready(page);
    await ask(page, "Something to list");
    const chip = await page.locator(".tray-compose .tray-chip").boundingBox();
    const from = { x: (chip?.x ?? 0) + (chip?.width ?? 0) / 2, y: (chip?.y ?? 0) + 20 };
    const resting = await settled(page);

    // A slow drag that stops short goes back, and the button under it is not pressed.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y - 60, { steps: 6 });
    await expect.poll(() => outline(page)).not.toBe(resting);
    await page.waitForTimeout(180);
    await page.mouse.up();
    await expect(sheet(page)).toBeHidden();
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    await expect.poll(() => outline(page)).toBe(resting);

    // Past a quarter of the way, it opens.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y - 420, { steps: 12 });
    await page.waitForTimeout(180);
    await page.mouse.up();
    await expect(sheet(page)).toBeVisible();
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");

    // A short, slow pull down leaves it open; a flick closes it.
    const head = await page.locator(".sheet-head").boundingBox();
    const grip = { x: (head?.x ?? 0) + 60, y: (head?.y ?? 0) + 14 };
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x, grip.y + 50, { steps: 5 });
    await page.waitForTimeout(180);
    await page.mouse.up();
    await expect(sheet(page)).toBeVisible();
    const open = await page.locator(".sheet-head").boundingBox();
    await page.mouse.move(grip.x, (open?.y ?? 0) + 14);
    await page.mouse.down();
    await page.mouse.move(grip.x, (open?.y ?? 0) + 104, { steps: 3 });
    await page.mouse.up();
    await expect(sheet(page)).toBeHidden();
    await expect.poll(() => outline(page)).toBe(resting);

    // And a flick up opens it.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y - 90, { steps: 3 });
    await page.mouse.up();
    await expect(sheet(page)).toBeVisible();
  });

  test("a movement that is interrupted ends where the last press sent it", async ({ page }) => {
    await ready(page);
    await ask(page, "One");
    await ask(page, "Two");
    const resting = await settled(page);
    const one = page.locator(".turn").nth(0);
    const two = page.locator(".turn").nth(1);

    // The sheet, closed while it is still opening.
    await threadsButton(page).tap();
    await frames(page);
    expect(await outline(page)).not.toBe(resting); // it had started
    await page.mouse.click(195, 12);
    await expect(sheet(page)).toBeHidden();
    await expect.poll(() => outline(page)).toBe(resting);
    await expect
      .poll(() => page.locator(".page").evaluate((el) => getComputedStyle(el).transform))
      .toBe("none");
    await expect(page.locator(".tray-scrim")).toBeHidden();

    // One answer's actions, swapped for another's and then closed, each before the last settled.
    await one.locator(".prose-answer").tap();
    await frames(page);
    await two.locator(".prose-answer").tap();
    await expect(two).toHaveAttribute("data-chosen");
    await expect(one).not.toHaveAttribute("data-chosen");
    await frames(page);
    await actions(page).getByRole("button", { name: "Close", exact: true }).tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    await expect(page.locator(".tray-panel[data-on]")).toHaveCount(1);
    await expect.poll(() => outline(page)).toBe(resting);

    // Everything still works afterwards.
    await ask(page, "Three");
    await expect(page.locator(".turn")).toHaveCount(3);
  });

  test("a press that lands as the answer ends is not passed to what appears under it", async ({
    page,
  }) => {
    await ready(page);
    await box(page).fill("End under my finger");
    await send(page).tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "status");
    // In the page, so the press comes in the same instant the message box is back.
    await page.evaluate(
      () =>
        new Promise<void>((done) => {
          const el = document.querySelector(".tray");
          if (!el) return done();
          const watch = new MutationObserver(() => {
            if (el.getAttribute("data-shape") !== "compose") return;
            watch.disconnect();
            document.querySelector<HTMLElement>(".tray-chip")?.click();
            done();
          });
          watch.observe(el, { attributes: true, attributeFilter: ["data-shape"] });
        }),
    );
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    await page.waitForTimeout(350);
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    await page.locator(".tray-compose .tray-chip").tap();
    await expect(tray(page)).toHaveAttribute("data-shape", "models");
  });

  test("with reduced motion the tray changes shape at once", async ({ page }) => {
    await ready(page);
    await ask(page, "Still please");
    // First with motion, to know this check can tell the difference.
    await threadsButton(page).tap();
    await frames(page);
    const moving = await outline(page);
    await expect(sheet(page)).toBeVisible();
    await page.waitForTimeout(700);
    expect(await outline(page)).not.toBe(moving);
    await page.mouse.click(195, 12);
    await expect(sheet(page)).toBeHidden();
    await page.waitForTimeout(700);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await threadsButton(page).tap();
    await frames(page);
    const still = await outline(page);
    await page.waitForTimeout(700);
    expect(await outline(page)).toBe(still);
    await expect(sheet(page)).toBeVisible();
    await page.mouse.click(195, 12);
    await expect(sheet(page)).toBeHidden();

    // Sending still works, with no flight to wait for.
    await ask(page, "And again");
    await expect(page.locator(".tray-fly > *")).toHaveCount(0);
    await expect(page.locator(".user-message .bubble").last()).toHaveText("And again");
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`axe finds nothing with each part of the tray open (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await ready(page);
      await ask(page, "Check every shape");
      await page.getByRole("button", { name: "Answer actions" }).tap();
      await expect(actions(page).getByRole("button", { name: "Report" })).toBeVisible();
      await page.waitForTimeout(400);
      expect(await axe(page)).toEqual([]);
      await actions(page).getByRole("button", { name: "Try another model" }).tap();
      await expect(models(page).getByRole("radio").first()).toBeVisible();
      await page.waitForTimeout(400);
      expect(await axe(page)).toEqual([]);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(tray(page)).toHaveAttribute("data-shape", "compose");
      await threadsButton(page).tap();
      await expect(sheet(page)).toBeVisible();
      await page.waitForTimeout(700);
      expect(await axe(page)).toEqual([]);
    });
  }

  test("every shape fits a 320 px screen", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await ready(page);
    await ask(page, "A narrow phone");
    const fits = async () => {
      for (const b of await tray(page).locator("button:visible, a:visible").all()) {
        const r = await b.boundingBox();
        if (!r || r.x < 0 || r.y < 0 || r.x + r.width > 320 || r.y + r.height > 568) return false;
      }
      return page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    };
    expect(await fits()).toBe(true);
    await page.getByRole("button", { name: "Answer actions" }).tap();
    await expect(actions(page).getByRole("button", { name: "Report" })).toBeVisible();
    await page.waitForTimeout(500);
    expect(await fits()).toBe(true);
    await actions(page).getByRole("button", { name: "Try another model" }).tap();
    await expect(models(page).getByRole("radio").first()).toBeVisible();
    await page.waitForTimeout(500);
    expect(await fits()).toBe(true);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await threadsButton(page).tap();
    await expect(sheet(page)).toBeVisible();
    await page.waitForTimeout(700);
    expect(await fits()).toBe(true);
  });
});

test.describe("with a keyboard and mouse", () => {
  test("the message box keeps its size whether or not it has focus", async ({ page }) => {
    await ready(page);
    await expect(page.locator(".composer")).toHaveAttribute("data-open");
    await expect(box(page)).toBeFocused();
    const focused = await settled(page);
    await page.locator(".greet").click();
    await expect(box(page)).not.toBeFocused();
    await page.waitForTimeout(400);
    expect(await outline(page)).toBe(focused);
  });

  test("what a key opens is there at once, and Escape gives focus back", async ({ page }) => {
    await ready(page);
    await ask(page, "Keys only");
    const chip = page.getByRole("button", { name: /^Model:/ });
    await chip.focus();
    await page.keyboard.press("Enter");
    await expect(tray(page)).toHaveAttribute("data-shape", "models");
    await expect(tray(page)).toHaveAttribute("data-snap");
    await expect(models(page).getByRole("radio").first()).toBeFocused();
    const open = await outline(page);
    await page.waitForTimeout(400);
    expect(await outline(page)).toBe(open); // it did not travel there
    await page.keyboard.press("Escape");
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    await expect(chip).toBeFocused();

    // Escape closes the tray's own panel before it does anything to the thread behind.
    const more = page.getByRole("button", { name: "Answer actions" });
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(tray(page)).toHaveAttribute("data-shape", "actions");
    await expect(actions(page).getByRole("button", { name: "Copy" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    await expect(page.locator(".answer.is-selected")).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test("after a reload while an answer is being written, the tray comes back as the pill", async ({
    page,
  }) => {
    // Every shape the tray shows, from the first frame of each page load.
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { shapesSeen: string[] }).shapesSeen = seen;
      new MutationObserver(() => {
        const el = document.querySelector(".tray");
        if (!el || el.hasAttribute("data-off")) return;
        const shape = el.getAttribute("data-shape") ?? "";
        if (seen[seen.length - 1] !== shape) seen.push(shape);
      }).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["data-shape", "data-off"],
      });
    });
    await ready(page);
    await box(page).fill("Reload under me");
    await send(page).click();
    await expect(tray(page)).toHaveAttribute("data-shape", "status");
    await page.reload();
    await expect(receipts(page)).toHaveCount(1, { timeout: 15_000 });
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    // Never a message box that then goes away under the first words typed into it.
    expect(
      await page.evaluate(() => (window as unknown as { shapesSeen: string[] }).shapesSeen),
    ).toEqual(["status", "compose"]);
  });

  test("what is typed stays with its thread, even one left a moment later", async ({ page }) => {
    await ready(page);
    await ask(page, "The first thread");
    await page.getByRole("link", { name: "New thread" }).click();
    await ask(page, "The second thread");
    const row = (title: string) => page.locator("aside .thread-row", { hasText: title });

    // The box stays on screen while the thread under it changes; the words must not.
    await box(page).fill("meant for the second");
    await row("The first thread").click();
    await expect(page.locator(".user-message")).toContainText("The first thread");
    await expect(box(page)).toHaveValue("");
    await box(page).fill("meant for the first");
    await row("The second thread").click();
    await expect(page.locator(".user-message")).toContainText("The second thread");
    await expect(box(page)).toHaveValue("meant for the second");
    await row("The first thread").click();
    await expect(box(page)).toHaveValue("meant for the first");
    await page.getByRole("link", { name: "New thread" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(box(page)).toHaveValue("");
    // And after a reload each is still where it was typed.
    await page.reload();
    await row("The second thread").click();
    await expect(box(page)).toHaveValue("meant for the second");
  });

  test("a second press in the same place, right after the tray opens, is a slip and chooses nothing", async ({
    page,
  }) => {
    await ready(page);
    const chip = await page.locator(".tray-compose .tray-chip").boundingBox();
    const at = { x: (chip?.x ?? 0) + (chip?.width ?? 0) / 2, y: (chip?.y ?? 0) + 18 };
    await page.mouse.click(at.x, at.y);
    await expect(tray(page)).toHaveAttribute("data-shape", "models");
    // The list's only row is now under the pointer. A double click must not choose it.
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(300);
    await expect(tray(page)).toHaveAttribute("data-shape", "models");
    // Once the list has arrived, the same press is a choice.
    await page.mouse.click(at.x, at.y);
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
  });

  test("with the sidebar hidden, threads move into the tray; shown again, they leave it", async ({
    page,
  }) => {
    await ready(page);
    await ask(page, "Sidebar or sheet");
    await expect(page.getByRole("button", { name: "Threads", exact: true })).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+b");
    await expect(page.locator("aside")).toBeHidden();
    // The answer has only just ended: the pill may still be fading, with a Threads button
    // of its own that can't be used. The one in the panel in use is the one meant.
    await threadsButton(page).click();
    await expect(sheet(page).locator(".thread-row")).toContainText("Sidebar or sheet");
    await page.keyboard.press("ControlOrMeta+b");
    await expect(page.locator("aside")).toBeVisible();
    await expect(sheet(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Threads", exact: true })).toHaveCount(0);
    await expect(box(page)).toBeVisible();
  });
});

test("a panel that is leaving the tray can't be used while it fades", async ({ page }) => {
  await ready(page);
  // The outgoing panel fades for a moment after the tray changes shape. Stretched here, so
  // the moment is long enough to look at.
  await page.evaluate(() => document.documentElement.style.setProperty("--time-exit", "30s"));
  await ask(page, "One at a time");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(page.locator("aside")).toBeHidden();
  // The pill is still on screen, fading, with its own Threads button and Stop.
  const leaving = page.locator(".tray-status");
  await expect(leaving).toBeVisible();
  await expect(leaving.locator(".tray-threads")).toHaveCount(1);
  expect(await leaving.evaluate((el) => (el as HTMLElement).inert)).toBe(true);
  // Only the panel in use takes a press or a key.
  await expect(page.locator(".tray-panel:not([inert])")).toHaveCount(1);
  await threadsButton(page).click();
  await expect(sheet(page)).toBeVisible();
});

test("the model list closes where it was opened: the chip stays under the pointer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  const chip = page.locator(".tray-compose .tray-chip");
  await expect(chip).toHaveAttribute("aria-expanded", "false");
  // Measured once the chip has its model's name, in the font it is read in.
  await expect(chip).toContainText(/\S/);
  await page.evaluate(() => document.fonts.ready);
  await settled(page);
  const was = await chip.boundingBox();
  const at = {
    x: (was?.x ?? 0) + (was?.width ?? 0) / 2,
    y: (was?.y ?? 0) + (was?.height ?? 0) / 2,
  };
  await page.mouse.click(at.x, at.y);
  await expect(tray(page)).toHaveAttribute("data-shape", "models");
  await settled(page);

  // The same chip, in the same place, now says the list is open.
  const open = models(page).getByRole("button", { name: /^Model:/ });
  await expect(open).toHaveAttribute("aria-expanded", "true");
  const now = await open.boundingBox();
  for (const k of ["x", "y", "width", "height"] as const) {
    expect(Math.abs((now?.[k] ?? 0) - (was?.[k] ?? 0)), k).toBeLessThanOrEqual(1);
  }
  // What the list is for is said beside it, and nothing else closes it from the top.
  await expect(models(page).getByRole("heading")).toHaveText("Answer with");
  await expect(models(page).getByRole("button", { name: "Close", exact: true })).toHaveCount(0);

  // Without moving the pointer, a second press closes it, and chooses nothing.
  await page.mouse.click(at.x, at.y);
  await expect(tray(page)).toHaveAttribute("data-shape", "compose");
  await expect(chip).toHaveAttribute("aria-expanded", "false");
  expect(await axe(page)).toEqual([]);
});

test.describe("the home question on a wide window", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  /** Where the question and its suggestions are, top to bottom. */
  const block = async (page: Page) => {
    const top = await page.locator(".greet").boundingBox();
    const bottom = await page.locator(".home .ai-note").last().boundingBox();
    return { top: top?.y ?? 0, bottom: (bottom?.y ?? 0) + (bottom?.height ?? 0) };
  };
  const trayTop = (page: Page) =>
    tray(page).evaluate((el) => {
      // The tray is drawn by a clip: its top edge is where the clip starts.
      const inset = getComputedStyle(el).clipPath.match(/inset\(([\d.]+)px/);
      return el.getBoundingClientRect().top + Number(inset?.[1] ?? 0);
    });

  test("is in the middle of the room above the tray, and the tray opens over none of it", async ({
    page,
  }) => {
    await ready(page);
    await settled(page);
    const bar = await page.locator(".home .topbar").boundingBox();
    const roomTop = (bar?.y ?? 0) + (bar?.height ?? 0);
    const rest = await block(page);
    const restingTray = await trayTop(page);
    const above = rest.top - roomTop;
    const below = restingTray - rest.bottom;
    expect(Math.abs(above - below)).toBeLessThanOrEqual(24);
    expect(above).toBeGreaterThan(100);

    // The list of models opens: everything is still above it, and still in the middle.
    await page.locator(".tray-compose .tray-chip").click();
    await expect(tray(page)).toHaveAttribute("data-shape", "models");
    await settled(page);
    await expect
      .poll(async () => (await block(page)).bottom)
      .toBeLessThanOrEqual((await trayTop(page)) + 1);
    const open = await block(page);
    expect(open.top).toBeGreaterThanOrEqual(roomTop);

    // Closed again, it is back where it was.
    await page.keyboard.press("Escape");
    await expect(tray(page)).toHaveAttribute("data-shape", "compose");
    await expect.poll(async () => Math.round((await block(page)).top)).toBe(Math.round(rest.top));
  });

  test("never rises past the top when the window is short", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 });
    await ready(page);
    await settled(page);
    const bar = await page.locator(".home .topbar").boundingBox();
    await page.locator(".tray-compose .tray-chip").click();
    await expect(tray(page)).toHaveAttribute("data-shape", "models");
    await settled(page);
    await page.waitForTimeout(400);
    expect((await block(page)).top).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0) - 1);
  });
});
