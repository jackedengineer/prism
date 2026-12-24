import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;

/**
 * End-to-end tests of the web app against the real API under `wrangler dev` (step 2, task 8).
 * The web app is served from a production build. Each test opens a new browser context, which signs in as a new device and workspace.
 *
 * Two copies run side by side. "simulated" answers with the simulated models, as a machine
 * without a key does. "claude" answers through the real Anthropic code, talking to a stand-in
 * for its API on this machine, so permission, choosing a model and refusals are tested too.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: CI,
  retries: 0,
  reporter: CI ? [["list"], ["github"]] : "list",
  use: { trace: "off", ...devices["Desktop Chrome"] },
  projects: [
    {
      name: "simulated",
      testIgnore: ["claude.spec.ts", "compare.spec.ts"],
      use: { baseURL: "http://localhost:5173" },
    },
    {
      // Three models to choose from, so asking several at once is tested here too.
      name: "claude",
      testMatch: ["claude.spec.ts", "compare.spec.ts"],
      use: { baseURL: "http://localhost:5174" },
    },
  ],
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
    {
      command: "node ../api/test/fake-anthropic-server.ts 8790",
      url: "http://localhost:8790",
      reuseExistingServer: !CI,
    },
    {
      command:
        "pnpm exec wrangler dev -c wrangler.jsonc -c ../web/e2e/claude/runner.wrangler.jsonc --port 8788 --persist-to .wrangler/state-claude --env-file .dev.vars --env-file ../web/e2e/claude/api.env",
      // Node reads --env-file too, before Wrangler does, so both must start in the same folder.
      cwd: "../api",
      // Local Workers find each other by name; keep these apart from the pair above.
      env: { WRANGLER_REGISTRY_PATH: ".wrangler/registry-claude" },
      url: "http://localhost:8788/health",
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      // Servers start in order, so the build above is ready. Vite allows one preview for each
      // project unless told otherwise; this second one only reads the same files.
      command: "pnpm -F @prism/web exec vite preview --port 5174 --strictPort --bypass-lock",
      env: { PRISM_API_ORIGIN: "http://localhost:8788" },
      url: "http://localhost:5174",
      reuseExistingServer: !CI,
    },
  ],
});
