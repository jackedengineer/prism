import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;

/**
 * End-to-end tests of the web app against the real API under `wrangler dev` (step 2, task 8).
 * The web app is served from a production build. Each test opens a new browser context, which signs in as a new device and workspace.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: CI,
  retries: 0,
  reporter: CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: "http://localhost:5173",
    trace: "off",
    ...devices["Desktop Chrome"],
  },
  webServer: [
    {
      // The API and the runner Worker, in one process, as they run when deployed.
      command:
        "pnpm -F @prism/api exec wrangler dev -c wrangler.jsonc -c ../runner/wrangler.jsonc --port 8787",
      url: "http://localhost:8787/health",
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      // The production build: speed budgets are about what people get, not React's debug build.
      command:
        "pnpm -F @prism/web exec vite build && pnpm -F @prism/web exec vite preview --port 5173 --strictPort",
      // Development sign-in only: the button is left out of every other build.
      env: { VITE_DEV_SIGN_IN: "1" },
      url: "http://localhost:5173",
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
  ],
});
