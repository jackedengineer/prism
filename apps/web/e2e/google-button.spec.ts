import { expect, type Page, test } from "@playwright/test";
import { PAGES } from "@prism/protocol";

/**
 * Google draws its button in two steps: a stand-in whose inline styles our Content Security
 * Policy blocks, which makes its logo as wide as the page, and beside it an empty frame from
 * accounts.google.com. When the frame has loaded, Google removes the stand-in and gives the
 * frame a size. If Google doesn't accept the site's address, that never happens. This stands in
 * for its script, with the same elements.
 *
 * It can't show what a real browser does to a hidden frame from another site: it pauses it, so
 * Google's button never arrives. So nothing may hide the frame, and the first test checks that.
 * The real script is checked on each deployed site (e2e/deployed).
 */
async function google(page: Page, does: "draws" | "stalls" | "fails to load") {
  await page.addInitScript(() => {
    Object.assign(window, { prismTestGoogleClient: "test-client" });
  });
  await page.route("https://accounts.google.com/gsi/client", (r) =>
    does === "fails to load"
      ? r.abort()
      : r.fulfill({
          contentType: "text/javascript",
          body: `window.google = { accounts: { id: {
            initialize() {},
            renderButton(el) {
              const box = document.createElement("div");
              const standIn = document.createElement("div");
              standIn.innerHTML = '<div role="button" tabindex="0">Placeholder</div>';
              standIn.firstChild.style.height = "372px";
              const frame = document.createElement("iframe");
              frame.title = "Continue with Google";
              Object.assign(frame.style, { display: "block", width: "0", height: "0", border: "0" });
              box.append(standIn, frame);
              el.append(box);
              window.finishGoogle = () => {
                standIn.remove();
                Object.assign(frame.style, { width: "200px", height: "44px" });
              };
            },
          } } };`,
        }),
  );
  await page.clock.install();
}

const finish = (page: Page) =>
  page.evaluate(() => (window as unknown as { finishGoogle(): void }).finishGoogle());
/** True when we hide Google's frame or anything around it. */
const frameHidden = (page: Page) =>
  page.locator(".google-button iframe").evaluate((frame) => {
    for (let e: Element | null = frame; e; e = e.parentElement) {
      const style = getComputedStyle(e);
      if (style.visibility !== "visible" || style.display === "none") return true;
      if (Number(style.opacity) === 0 || style.contentVisibility === "hidden") return true;
    }
    return false;
  });

for (const path of ["/", PAGES.deleteAccount]) {
  test(`shows Google's button on ${path}, and never hides its frame`, async ({ page }) => {
    await google(page, "draws");
    await page.goto(path);
    await page.waitForFunction(() => "finishGoogle" in window);
    await expect(page.getByText("Loading Google sign-in")).toBeVisible();
    await expect(page.getByText("Placeholder")).toBeHidden();
    expect(await frameHidden(page)).toBe(false);
    const space = page.locator(".google-button");
    const before = await space.boundingBox();
    await finish(page);
    await expect(page.locator(".google-button iframe")).toBeVisible();
    await expect(page.getByText("Loading Google sign-in")).toBeHidden();
    expect(await space.boundingBox()).toEqual(before); // nothing below it moved
  });
}

test("says so when Google never finishes, and still shows a button that comes late", async ({
  page,
}) => {
  await google(page, "stalls");
  await page.goto("/");
  await page.waitForFunction(() => "finishGoogle" in window);
  await expect(page.getByRole("alert")).toBeHidden();
  await page.clock.fastForward(11_000);
  await expect(page.getByRole("alert")).toContainText("Google sign-in didn’t load");
  await expect(page.getByText("Placeholder")).toBeHidden();
  expect(await frameHidden(page)).toBe(false);
  await finish(page);
  await expect(page.locator(".google-button iframe")).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
});

test("says so at once when Google's script is blocked", async ({ page }) => {
  await google(page, "fails to load");
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Google sign-in didn’t load");
});
