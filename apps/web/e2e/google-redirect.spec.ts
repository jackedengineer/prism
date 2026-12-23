import { createHash, randomBytes } from "node:crypto";
import { devices, expect, type Page, test } from "@playwright/test";
import { signInDialog } from "./sign-in";

/**
 * On an iPhone or iPad, Google's button can't be relied on: it signs in through a pop-up
 * (ADR 0008). There the whole page goes to Google's own sign-in page and comes back with the
 * token. Google is stood in for: its page answers at once, as it would after a sign-in.
 */
const iphone = devices["iPhone 14"];
test.use({
  userAgent: iphone.userAgent,
  viewport: iphone.viewport,
  hasTouch: true,
  isMobile: true,
});

const box = (page: Page) => page.locator(".composer textarea");
const ours = (page: Page) => page.getByRole("button", { name: "Continue with Google" });

interface Google {
  /** What our page asked Google for, each time it went there. */
  asked: URL[];
  /** Credentials our page sent on to the server. */
  credentials: string[];
  /** True once Google's script or button frame was asked for. */
  script: boolean;
}

/**
 * Google's sign-in page, answering `how`. A token the page brings back is taken by the
 * development sign-in in the server's place, which can't check a made-up token; "refused"
 * lets the real server see it and say no.
 */
async function google(
  page: Page,
  how: "signs in" | "says no" | "refused" = "signs in",
): Promise<Google> {
  const seen: Google = { asked: [], credentials: [], script: false };
  await page.addInitScript(() => {
    Object.assign(window, { prismTestGoogleClient: "test-client" });
  });
  await page.route("https://accounts.google.com/gsi/**", (r) => {
    seen.script = true;
    return r.abort();
  });
  await page.route("https://accounts.google.com/o/oauth2/v2/auth**", (r) => {
    const asked = new URL(r.request().url());
    seen.asked.push(asked);
    const answer = new URLSearchParams({ state: asked.searchParams.get("state") ?? "" });
    if (how === "says no") answer.set("error", "access_denied");
    else answer.set("id_token", "made.up.token");
    const back = `${asked.searchParams.get("redirect_uri")}#${answer}`;
    return r.fulfill({
      contentType: "text/html",
      body: `<script>location.replace(${JSON.stringify(back)})</script>`,
    });
  });
  if (how !== "refused") {
    await page.route("**/v1/auth/google", async (r) => {
      const { credential, ...device } = r.request().postDataJSON() as { credential: string };
      seen.credentials.push(credential);
      const res = await r.fetch({
        url: new URL("/dev/sign-in", r.request().url()).toString(),
        postData: JSON.stringify(device),
      });
      await r.fulfill({ response: res });
    });
  }
  return seen;
}

test("signs in on Google's page and comes back, and what was typed is sent", async ({ page }) => {
  const seen = await google(page);
  await page.goto("/");
  await box(page).fill("What is a prism?");
  // On a touch screen Enter is a new line: Send is the button.
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const dialog = signInDialog(page);
  await expect(dialog.getByRole("heading", { name: "Sign in to send your message" })).toBeVisible();
  // Our own button, as wide as the dialog's others; nothing of Google's is loaded for it.
  await expect(ours(page)).toBeVisible();
  await expect(dialog.locator("iframe")).toHaveCount(0);
  // The dialog rises into place: what is measured in it is measured once it has stopped.
  await dialog.evaluate((d) => Promise.all(d.getAnimations().map((x) => x.finished)));
  const size = await ours(page).boundingBox();
  expect(size?.height).toBeGreaterThanOrEqual(44);

  await ours(page).click();
  await expect(page.locator('.shell[data-who="member"]')).toBeVisible();
  expect(seen.script).toBe(false);

  const asked = seen.asked[0];
  expect(seen.asked).toHaveLength(1);
  expect(asked?.searchParams.get("client_id")).toBe("test-client");
  expect(asked?.searchParams.get("response_type")).toBe("id_token");
  expect(asked?.searchParams.get("scope")).toBe("openid email");
  expect(asked?.searchParams.get("redirect_uri")).toBe("http://localhost:5173/google-return");
  expect(asked?.searchParams.get("nonce")).toMatch(/^[0-9a-f]{64}$/);
  expect(seen.credentials).toEqual(["made.up.token"]);

  // The message they were sending is sent, in a thread of its own.
  await expect(page).toHaveURL(/\/t\//);
  await expect(page.locator(".bubble").first()).toHaveText("What is a prism?");
  // The token is nowhere in the address, now or in what Back returns to.
  expect(page.url()).not.toContain("id_token");
  expect(page.url()).not.toContain("google-return");
});

test("typed but not sent: the words are back in the box, unsent", async ({ page }) => {
  await google(page);
  await page.goto("/");
  await box(page).fill("Not yet");
  await page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true }).click();
  await ours(page).click();
  await expect(page.locator('.shell[data-who="member"]')).toBeVisible();
  await expect(box(page)).toHaveValue("Not yet");
  await expect(page).toHaveURL("/");
  await expect(page.locator(".bubble")).toHaveCount(0);
});

test("the phone app's page comes back to its question, without asking to sign in again", async ({
  page,
}) => {
  const seen = await google(page);
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest().toString("base64url");
  const address = `/app-sign-in?challenge=${challenge}&redirect=${encodeURIComponent("prism://auth")}`;
  await page.goto(address);
  await ours(page).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to Prism on this phone?" }),
  ).toBeVisible();
  await expect(page).toHaveURL(address);
  expect(seen.credentials).toEqual(["made.up.token"]);

  const issued = page.waitForResponse("**/v1/auth/app-code");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const { code } = (await (await issued).json()) as { code: string };
  // An iPhone's sign-in browser returns to the app that opened it, by its plain address.
  await expect(page.getByRole("link", { name: "Open Prism" })).toHaveAttribute(
    "href",
    `prism://auth?code=${code}`,
  );
});

test("saying no at Google comes back to the same place, with the words still there", async ({
  page,
}) => {
  const seen = await google(page, "says no");
  await page.goto("/");
  await box(page).fill("Still here");
  await page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true }).click();
  await ours(page).click();
  await expect(page.locator('.shell[data-who="guest"]')).toBeVisible();
  await expect(page).toHaveURL("/");
  await expect(box(page)).toHaveValue("Still here");
  // They chose not to: nothing is said about it, and nothing was sent to the server.
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(signInDialog(page)).toHaveCount(0);
  expect(seen.credentials).toEqual([]);
});

test("a token the server refuses: says so, in the dialog they can try again from", async ({
  page,
}) => {
  await google(page, "refused");
  await page.goto("/");
  await page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true }).click();
  await ours(page).click();
  const dialog = signInDialog(page);
  await expect(dialog.getByRole("alert")).toHaveText(/^That didn’t work\./);
  await expect(ours(page)).toBeEnabled();
  await expect(page.locator('.shell[data-who="guest"]')).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("someone else's link to the return address signs nobody in", async ({ page }) => {
  const seen = await google(page);
  await page.goto("/google-return#state=theirs&id_token=their.own.token");
  await expect(page.locator('.shell[data-who="guest"]')).toBeVisible();
  await expect(page).toHaveURL("/");
  expect(seen.credentials).toEqual([]);
});

test("Back from Google's page finds the button ready again", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { prismTestGoogleClient: "test-client" });
  });
  await page.route("https://accounts.google.com/o/oauth2/v2/auth**", (r) =>
    r.fulfill({ contentType: "text/html", body: "<h1>Google</h1>" }),
  );
  await page.goto("/");
  await page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true }).click();
  await ours(page).click();
  await expect(page.getByRole("heading", { name: "Google" })).toBeVisible();
  await page.goBack();
  await page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(ours(page)).toBeEnabled();
});
