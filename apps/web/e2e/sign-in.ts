import { expect, type Page } from "@playwright/test";

/** The sign-in dialog, opened from the chat interface someone who isn't signed in lands on. */
export const signInDialog = (page: Page) => page.locator("dialog.ask-sign-in");

/** Signs in from the chat interface: Sign in at the top right, then the development button. */
export async function signIn(page: Page): Promise<void> {
  const open = page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true });
  await open.click();
  await signInDialog(page).getByRole("button", { name: "Continue (development)" }).click();
  await expect(open).toHaveCount(0);
}

/**
 * Signs in when nobody is. A test's first page is the chat interface with Sign in on it; later
 * pages in the same browser context share the session cookie and account. Both have a message
 * box, so the app says which it is on the page itself.
 */
export async function signInIfAsked(page: Page): Promise<void> {
  const shell = page.locator(".shell[data-who]");
  await expect(shell).toBeVisible();
  if ((await shell.getAttribute("data-who")) === "guest") await signIn(page);
  await expect(page.locator('.shell[data-who="member"]')).toBeVisible();
}

/** The account's row at the foot of the sidebar; pressing it opens the account menu. */
export const accountButton = (page: Page) => page.getByRole("button", { name: /account menu$/ });
export const accountMenu = (page: Page) => page.locator('.account-menu[data-at="foot"]');

/** Settings is in the account menu. */
export async function openSettings(page: Page): Promise<void> {
  await accountButton(page).click();
  await accountMenu(page).getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
}
