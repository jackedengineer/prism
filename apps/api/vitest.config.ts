import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const TEST_DATABASE_URL =
  process.env.PRISM_TEST_DATABASE_URL ?? "postgres://prism:prism@localhost:5432/prism_test";

export default defineConfig({
  test: { globalSetup: ["./test/global-setup.ts"] },
  plugins: [
    cloudflareTest(({ inject }) => ({
      main: "./test/worker.ts",
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        hyperdrives: { ACCOUNTS: TEST_DATABASE_URL },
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
          APP_REDIRECTS:
            "prism://auth,exp://192.168.1.2:8081/--/auth,exp://u.expo.dev/00000000-0000-4000-8000-000000000000/*,exp://u.expo.dev/22222222-0000-4000-8000-000000000000/--/auth?channel-name=preview",
          GOOGLE_CLIENT_IDS: "test-web.apps.googleusercontent.com",
          GOOGLE_TEST_JWKS: inject("googleTestJwks"),
        },
      },
    })),
  ],
});
