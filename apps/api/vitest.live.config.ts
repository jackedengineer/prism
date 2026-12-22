import { defineConfig } from "vitest/config";

/** Real calls to AI companies, which cost money: never part of `pnpm test`. */
export default defineConfig({
  test: { include: ["live/**/*.live.ts"], testTimeout: 90_000, retry: 0, passWithNoTests: false },
});
