import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { PAGES, SUPPORT_EMAIL } from "@prism/protocol";
import { openSettings, signIn, signInIfAsked } from "./sign-in";

/** What the stores require: deleting an account, reporting an answer, and the public pages. */

const signInButton = (page: Page) => page.getByRole("button", { name: "Continue (development)" });
const topSignIn = (page: Page) =>
  page.locator(".topbar").getByRole("button", { name: "Sign in", exact: true });
const box = (page: Page) => page.locator(".composer textarea");

async function ready(page: Page) {
  await page.goto("/");
  await signInIfAsked(page);
  await expect(page.locator(".sync-status").first()).toHaveAttribute("data-status", "live");
}

async function ask(page: Page, text: string) {
  await box(page).fill(text);
  await box(page).press("Enter");
  await expect(page.locator(".answer .receipt").last()).toBeVisible();
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`);
}

/** Names of this site's databases on disk: one folder for each account. */
const filesLeft = (page: Page) =>
  page.evaluate(async () => {
    const names: string[] = [];
    const walk = async (dir: FileSystemDirectoryHandle) => {
      for await (const [name, h] of dir as unknown as AsyncIterable<[string, FileSystemHandle]>) {
        names.push(name);
        if (h.kind === "directory") await walk(h as FileSystemDirectoryHandle);
      }
    };
    await walk(await navigator.storage.getDirectory());
    return names.filter((n) => n.includes("db"));
  });

test("the policy pages read without JavaScript and pass the accessibility rules", async ({
  browser,
  baseURL,
}) => {
  const plain = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? "" });
  const page = await plain.newPage();
  for (const path of Object.values(PAGES)) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("main")).toContainText(SUPPORT_EMAIL);
  }
  await plain.close();
  const usual = await browser.newContext({ baseURL: baseURL ?? "" });
  const scripted = await usual.newPage();
  for (const path of Object.values(PAGES)) {
    await scripted.goto(path);
    expect(await axe(scripted), path).toEqual([]);
  }
  await usual.close();
});

test("deleting the account in Settings empties every device and can't be done by accident", async ({
  page,
  context,
}) => {
  await ready(page);
  await ask(page, "Only mine");
  const other = await context.newPage();
  await ready(other);

  await openSettings(page);
  await expect(page.getByRole("main")).toContainText("Signed in as a development account");
  expect(await axe(page)).toEqual([]);
  await page.getByRole("button", { name: "Delete account" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Delete your account?" });
  await expect(dialog).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.keyboard.press("Enter"); // the key that opened it must not also confirm
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Delete account" }).click();
  await dialog.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByRole("heading", { name: "Your account is deleted" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await expect(topSignIn(other)).toBeVisible();
  await expect.poll(() => filesLeft(page)).toEqual([]);
});

test("the deletion page works without the app: sign in, confirm, done", async ({ page }) => {
  await page.goto(PAGES.deleteAccount);
  await signInButton(page).click();
  await expect(page.getByText("You’re signed in as a development account.")).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByRole("heading", { name: "Your account is deleted" })).toBeVisible();
  await page.goto("/");
  await expect(topSignIn(page)).toBeVisible();
});

test("the deletion page never deletes someone who signed in later in another tab", async ({
  page,
  context,
}) => {
  await page.goto(PAGES.deleteAccount);
  await signInButton(page).click();
  await expect(page.getByText("You’re signed in as a development account.")).toBeVisible();
  const first = await page.evaluate(() => localStorage.getItem("prism.account"));

  const app = await context.newPage();
  await ready(app);
  await openSettings(app);
  await app.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(signInButton(page)).toBeVisible(); // the page doesn't keep showing the old one
  await signIn(app);
  await expect(app.locator(".composer textarea")).toBeVisible();
  expect(await app.evaluate(() => localStorage.getItem("prism.account"))).not.toBe(first);
});

test("the deletion page says so when it can't tell whose account it is, and tries again", async ({
  page,
}) => {
  await page.route("**/v1/account", (r) => r.fulfill({ status: 503, json: { error: {} } }));
  await page.goto(PAGES.deleteAccount);
  await signInButton(page).click();
  await expect(page.getByText(/couldn’t see which account this is/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete for good" })).toBeDisabled();
  await page.unroute("**/v1/account");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("You’re signed in as a development account.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete for good" })).toBeEnabled();
});

test("Report is two taps from any answer, and shows what is sent before it is", async ({
  page,
}) => {
  await ready(page);
  await ask(page, "Tell me about tariffs");
  const answer = page.locator(".answer").last();
  await answer.getByRole("button", { name: "Answer actions" }).click();
  await page.locator("#tray-actions").getByRole("button", { name: "Report" }).click();
  const why = page.getByRole("dialog", { name: "What’s wrong with this answer?" });
  await expect(why).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await why.getByRole("button", { name: "Wrong or made up" }).click();
  const send = page.getByRole("dialog", { name: "Send this report?" });
  await expect(send.locator(".evidence")).toContainText("Tell me about tariffs");
  expect(await axe(page)).toEqual([]);
  await send.getByLabel("Anything to add? You can skip this.").fill("The number is wrong.");

  // Nothing is lost when it can't be sent.
  await page.route("**/v1/reports", (r) => r.abort(), { times: 1 });
  await send.getByRole("button", { name: "Send report" }).click();
  await expect(send.getByRole("alert")).toContainText("didn’t send");
  const sent = page.waitForResponse("**/v1/reports");
  await send.getByRole("button", { name: "Send report" }).click();
  expect((await sent).status()).toBe(201);
  await expect(page.getByRole("dialog", { name: /Your report is sent/ })).toContainText(
    SUPPORT_EMAIL,
  );
  await page.getByRole("button", { name: "Done" }).click();
  await expect(answer).toBeVisible();
});

test("renames, pins and deletes a thread", async ({ page }) => {
  await ready(page);
  await ask(page, "First name");
  const options = page.getByRole("button", { name: "Thread options" });
  await options.click();
  const dialog = page.getByRole("dialog", { name: "Thread options" });
  expect(await axe(page)).toEqual([]);
  await dialog.getByLabel("Name").fill("Second name");
  await dialog.getByRole("button", { name: "Save name" }).click();
  await expect(page.locator(".thread-heading")).toHaveText("Second name");
  await expect(page.locator(".thread-row")).toContainText("Second name");

  await options.click();
  await dialog.getByRole("button", { name: "Pin to the top" }).click();
  await expect(page.locator(".thread-row")).toContainText("Pinned");

  await options.click();
  await dialog.getByRole("button", { name: "Delete thread" }).click();
  await page
    .getByRole("dialog", { name: "Delete this thread?" })
    .getByRole("button", { name: "Delete thread" })
    .click();
  await expect(page.locator(".thread-row")).toHaveCount(0);
  await expect(page).toHaveURL("/");
});
