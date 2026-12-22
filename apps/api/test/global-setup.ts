import { exportJWK, generateKeyPair, type JWK } from "jose";
import pg from "pg";
import type { TestProject } from "vitest/node";
// @ts-expect-error: a plain .mjs script shared with CI.
import { migrate } from "../scripts/migrate.mjs";
import { startFakeAnthropic } from "./fake-anthropic-server.ts";

/** A real Postgres for the accounts tests, emptied and migrated before each run. */
export const TEST_DATABASE_URL =
  process.env.PRISM_TEST_DATABASE_URL ?? "postgres://prism:prism@localhost:5432/prism_test";

declare module "vitest" {
  export interface ProvidedContext {
    /** Public key set that stands in for Google's, trusted only in development. */
    googleTestJwks: string;
    /** Its private half, for tests that sign ID tokens as Google would. */
    googleTestKey: JWK;
    /** Address of the stand-in for Anthropic's server. */
    anthropicUrl: string;
  }
}

export async function setup(project: TestProject): Promise<() => void> {
  const anthropic = await startFakeAnthropic();
  project.provide("anthropicUrl", anthropic.url);

  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const kid = "test-google";
  project.provide(
    "googleTestJwks",
    JSON.stringify({ keys: [{ ...(await exportJWK(publicKey)), kid, alg: "RS256", use: "sig" }] }),
  );
  project.provide("googleTestKey", { ...(await exportJWK(privateKey)), kid, alg: "RS256" });

  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  try {
    await client.connect();
  } catch (err) {
    throw new Error(
      `The API tests need Postgres at ${new URL(TEST_DATABASE_URL).host} (set PRISM_TEST_DATABASE_URL). ${String(err)}`,
    );
  }
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await client.end();
  await migrate(TEST_DATABASE_URL, () => {});
  return () => void anthropic.server.close();
}
