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
async function google(
  page: Page,
  does: "draws" | "stalls" | "fails to load",
): Promise<{ reports: string[] }> {
  await page.addInitScript(() => {
    Object.assign(window, {
      prismTestGoogleClient: "test-client",
      // On a host the Content Security Policy lets the page reach, as the real one is.
      prismTestSentryDsn: "https://key@o0.ingest.sentry.io/7",
    });
  });
  await page.route("https://accounts.google.com/gsi/client", (r) =>
    does === "fails to load"
      ? r.abort()
      : r.fulfill({
          contentType: "text/javascript",
          body: `window.google = { accounts: { id: {
            initialize() {},
            renderButton(el, opts) {
              window.googleAskedFor = opts;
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
  // Stands in for Sentry, so no test reaches the real one. Nobody is signed in on these pages.
  const reports: string[] = [];
  await page.route("https://o0.ingest.sentry.io/**", (r) => {
    reports.push(r.request().postData() ?? "");
    return r.fulfill({ contentType: "application/json", body: "{}" });
  });
  await page.clock.install();
  return { reports };
}

const aboutGoogle = (reports: string[]) =>
  reports.filter((body) => body.includes("web.sign_in.google_missing")).join("\n");

const finish = (page: Page) =>
  page.evaluate(() => (window as unknown as { finishGoogle(): void }).finishGoogle());
/** Signing in from the app: the dialog that Sign in, at the top right, opens. */
async function openSignIn(page: Page): Promise<void> {
  await page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true }).click();
  // The dialog rises into place: what is measured in it is measured once it has stopped.
  await page
    .locator("dialog.ask-sign-in")
    .evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)));
}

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
    const { reports } = await google(page, "draws");
    await page.goto(path);
    if (path === "/") await openSignIn(page);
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
    await page.clock.fastForward(11_000);
    expect(reports).toEqual([]); // nothing to report, so error reporting never loads
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`asks Google for a button shaped like ours, the opposite of the ${scheme} page`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await google(page, "draws");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await openSignIn(page);
    await page.waitForFunction(() => "finishGoogle" in window);
    const asked = await page.evaluate(
      () =>
        (window as unknown as { googleAskedFor: Record<string, string | number> }).googleAskedFor,
    );
    expect(asked.shape).toBe("pill");
    // What you act with is the opposite of the page (ADR 0005): dark on light, light on dark.
    expect(asked.theme).toBe(scheme === "light" ? "filled_black" : "outline");
    // Google's frame is a light page. Unless ours says the frame is light too, a dark page
    // makes the browser paint the frame's background white: a slab around the button.
    expect(
      await page
        .locator(".google-button iframe")
        .evaluate((frame) => getComputedStyle(frame).colorScheme),
    ).toBe("light");
    // As wide as the column it is in, so nothing beside it is left over.
    const column = await page.locator(".ask-sign-in .ways").boundingBox();
    expect(asked.width).toBe(Math.round(column?.width ?? 0));
  });
}

test("says so when Google never finishes, and still shows a button that comes late", async ({
  page,
}) => {
  await google(page, "stalls");
  await page.goto("/");
  await openSignIn(page);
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
  await openSignIn(page);
  await expect(page.getByRole("alert")).toContainText("Google sign-in didn’t load");
});

// Error reporting otherwise starts after sign-in. A sign-in page that can't show the button
// must reach us too: on 22 December 2026 nobody could sign in, and nothing said so.
test("reports a button that never came, though nobody is signed in", async ({ page }) => {
  const { reports } = await google(page, "stalls");
  await page.goto("/app-sign-in?challenge=secret-looking&redirect=prism%3A%2F%2Fauth");
  await page.waitForFunction(() => "finishGoogle" in window);
  await page.clock.fastForward(11_000);
  await expect.poll(() => aboutGoogle(reports)).toContain('"code":"no_button"');
  // What the address carried stays here.
  expect(reports.join("\n")).not.toContain("secret-looking");
});

test("reports a script that was blocked", async ({ page }) => {
  const { reports } = await google(page, "fails to load");
  await page.goto("/");
  await openSignIn(page);
  await expect.poll(() => aboutGoogle(reports)).toContain('"code":"no_script"');
});
