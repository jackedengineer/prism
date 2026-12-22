import { createHash, randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The page the phone app opens to sign in. It signs in here if needed, asks, and hands a
// one-time code to the app's address; the app redeems it with its verifier.

const b64url = (b: Buffer) => b.toString("base64url");

test("signs in, asks, and hands the phone a code that redeems for its own session", async ({
  page,
}) => {
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const redirect = "prism://auth";
  await page.goto(`/app-sign-in?challenge=${challenge}&redirect=${encodeURIComponent(redirect)}`);

  await page.getByRole("button", { name: "Continue (development)" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to Prism on this phone?" }),
  ).toBeVisible();
  await expect(
    page.getByText("Only continue if you just tapped “Continue with Google”"),
  ).toBeVisible();
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);

  const issued = page.waitForResponse("**/v1/auth/app-code");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const { code } = (await (await issued).json()) as { code: string };

  // Only our Android app can take this address, and a tap works where a redirect is blocked.
  await expect(page.getByRole("link", { name: "Open Prism" })).toHaveAttribute(
    "href",
    `intent://auth?code=${code}#Intent;scheme=prism;package=dev.jacked.prism;end`,
  );

  // What the app does with the code it receives at prism://auth?code=…
  const redeemed = await page.request.post("/v1/auth/app-redeem", {
    headers: { "X-Prism-Request": "1" },
    data: { code, verifier, redirect, platform: "android" },
  });
  expect(redeemed.status()).toBe(200);
  const app = (await redeemed.json()) as { refreshToken: string; deviceId: string };
  expect(app.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
});

test("a link with a foreign address can't sign anyone in", async ({ page }) => {
  const challenge = b64url(createHash("sha256").update("x".repeat(43)).digest());
  await page.goto(
    `/app-sign-in?challenge=${challenge}&redirect=${encodeURIComponent("https://evil.example/auth")}`,
  );
  await page.getByRole("button", { name: "Continue (development)" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "This link didn't come from the Prism app, so it can't sign in.",
  );
});

test("a broken link says what to do", async ({ page }) => {
  await page.goto("/app-sign-in");
  await page.getByRole("button", { name: "Continue (development)" }).click();
  await expect(page.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
});
