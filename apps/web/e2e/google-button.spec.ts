import { expect, type Page, test } from "@playwright/test";
import { PAGES } from "@prism/protocol";

/**
 * Google draws its button in two steps: a placeholder whose inline styles our Content Security
 * Policy blocks, which makes its logo as wide as the page, then the real button. If Google
 * doesn't accept the site's address, the second step never comes. This stands in for its script.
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
              box.textContent = "Placeholder";
              box.style.height = "372px";
              el.append(box);
              window.finishGoogle = () => {
                box.style.height = "44px";
                box.textContent = "Continue with Google";
              };
            },
          } } };`,
        }),
  );
  await page.clock.install();
}

for (const path of ["/", PAGES.deleteAccount]) {
  test(`shows Google's button on ${path} only once it is a button`, async ({ page }) => {
    await google(page, "draws");
    await page.goto(path);
    await page.waitForFunction(() => "finishGoogle" in window);
    await expect(page.getByText("Loading Google sign-in")).toBeVisible();
    await expect(page.getByText("Placeholder")).toBeHidden();
    const space = page.locator(".google-button");
    const before = await space.boundingBox();
    await page.evaluate(() => (window as unknown as { finishGoogle(): void }).finishGoogle());
    await expect(page.getByText("Continue with Google")).toBeVisible();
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
  await page.evaluate(() => (window as unknown as { finishGoogle(): void }).finishGoogle());
  await expect(page.getByText("Continue with Google")).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
});

test("says so at once when Google's script is blocked", async ({ page }) => {
  await google(page, "fails to load");
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Google sign-in didn’t load");
});
