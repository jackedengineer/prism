import { expect, type Page } from "@playwright/test";

/**
 * Signs in with the development button when the sign-in screen shows. A test's first page
 * shows it; later pages in the same browser context share the session cookie and account.
 */
export async function signInIfAsked(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "Continue (development)" });
  const composer = page.locator(".composer textarea");
  await expect(button.or(composer)).toBeVisible();
  if (await button.isVisible()) await button.click();
}
