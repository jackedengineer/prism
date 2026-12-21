import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const signInButton = "Continue (development)";

test("sign in, stay signed in after a reload, and sign out to an empty browser", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in or create an account" })).toBeVisible();
  await expect(page.getByText("By continuing you confirm you are 18 or over")).toBeVisible();
  const violations = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
    .then((r) => r.violations.map((v) => v.id));
  expect(violations).toEqual([]);

  await page.getByRole("button", { name: signInButton }).click();
  await page.fill(".composer textarea", "Only mine");
  await page.press(".composer textarea", "Enter");
  await expect(page.locator(".thread-row")).toContainText("Only mine");

  // The session cookie can't be read by the page.
  expect(await page.evaluate(() => document.cookie)).not.toContain("prism_session");
  await page.reload();
  await expect(page.locator(".thread-row")).toContainText("Only mine");
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: signInButton })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("prism.account"))).toBeNull();

  // Someone else signs in on the same browser and sees none of it.
  await page.getByRole("button", { name: signInButton }).click();
  await expect(page.locator(".composer textarea")).toBeVisible();
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
  await expect(page.locator(".thread-row")).toHaveCount(0);
});

test("a second tab follows when the first signs out", async ({ context }) => {
  const a = await context.newPage();
  await a.goto("/");
  await a.getByRole("button", { name: signInButton }).click();
  await expect(a.locator(".composer textarea")).toBeVisible();
  const b = await context.newPage();
  await b.goto("/");
  await expect(b.locator(".composer textarea")).toBeVisible();
  await a.getByRole("button", { name: "Sign out" }).click();
  await expect(b.getByRole("button", { name: signInButton })).toBeVisible();
});
