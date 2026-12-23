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

/** The account's row at the foot of the sidebar; pressing it opens the account menu. */
export const accountButton = (page: Page) => page.getByRole("button", { name: /account menu$/ });
export const accountMenu = (page: Page) => page.locator(".account-menu");

/** Settings is in the account menu. */
export async function openSettings(page: Page): Promise<void> {
  await accountButton(page).click();
  await accountMenu(page).getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
}
