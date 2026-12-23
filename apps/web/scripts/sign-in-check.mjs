#!/usr/bin/env node
// Checks that Google's button appears on a deployed site, in a real browser.
//   node apps/web/scripts/sign-in-check.mjs staging.example.com
//
// Only this catches a sign-in page that can't show the button. The browser tests use a stand-in
// for Google's script, because Google refuses localhost. And they run in Playwright's headless
// shell, which doesn't pause hidden frames from other sites as people's browsers do: that is how
// a page that hid Google's frame passed every test and let nobody sign in (docs/runbook.md).
// So this runs full Chromium, against Google itself.
import { chromium } from "@playwright/test";

const host = process.argv[2];
if (!host) {
  console.error("usage: sign-in-check.mjs <host>");
  process.exit(2);
}
// The last is the page the phone app opens to sign in. Nothing is signed in or handed over here.
const PAGES = [
  "/",
  "/delete-account",
  `/app-sign-in?challenge=${"A".repeat(43)}&redirect=${encodeURIComponent("prism://auth")}`,
];
const TRIES = Number(process.env.SIGN_IN_TRIES ?? 3);
const LIMIT_MS = 15_000;

/** Null when the button showed, or what the page showed in its place. */
async function problem(browser, path) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const fromGoogle = [];
  page.on("console", (m) => {
    if (m.text().includes("GSI_LOGGER")) fromGoogle.push(m.text());
  });
  try {
    await page.goto(`https://${host}${path}`, { waitUntil: "load" });
    // The app itself opens on the chat interface: sign-in is the dialog behind "Sign in".
    if (path === "/") await page.click(".top-sign-in", { timeout: LIMIT_MS });
    await page.waitForFunction(
      () => (document.querySelector(".google-button iframe")?.offsetHeight ?? 0) > 0,
      undefined,
      { timeout: LIMIT_MS },
    );
    // Google's stand-in, which our Content Security Policy leaves unstyled, must not show.
    const standIn = await page.evaluate(
      () => document.querySelector('.google-button [role="button"]')?.offsetHeight ?? 0,
    );
    return standIn > 0 ? `Google's stand-in shows as well, ${standIn}px high` : null;
  } catch (err) {
    const said = await page
      .locator('[role="alert"]')
      .first()
      .textContent({ timeout: 1_000 })
      .catch(() => null);
    const why = fromGoogle[0] ?? said ?? String(err).split("\n")[0];
    return `no button after ${LIMIT_MS / 1000}s: ${why}`;
  } finally {
    await context.close();
  }
}

// The full browser in its new headless mode, not the headless shell.
const browser = await chromium.launch({ channel: "chromium" });
let failed = false;
for (const path of PAGES) {
  let found = "";
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    found = await problem(browser, path);
    if (!found) break;
    if (attempt < TRIES) console.log(`trying ${path.split("?")[0]} again: ${found}`);
  }
  if (found) {
    failed = true;
    console.log(`::error::sign-in check: ${path.split("?")[0]}: ${found}`);
  } else {
    console.log(`ok: Google's button shows on ${path.split("?")[0]}`);
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
