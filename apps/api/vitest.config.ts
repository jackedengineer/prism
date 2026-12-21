import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./test/worker.ts",
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        // Deployed, RUN points at the runner Worker; here it is a class in this one.
        durableObjects: {
          WORKSPACE: { className: "WorkspaceObject", useSQLite: true },
          RUN: { className: "RunObject", useSQLite: true },
        },
        bindings: {
          AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
          SIM_TOKEN_DELAY_MS: "0",
          RUN_STALL_MS: "200",
          LOG_LEVEL: "warn",
          ENVIRONMENT: "development",
          ALLOWED_ORIGINS: "http://localhost:5173",
        },
      },
    }),
  ],
});
