import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// The database only exists in a real browser (OPFS, Web Locks, workers), so its tests run in
// Chromium rather than against mocks.
export default defineConfig({
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 20_000,
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
});
