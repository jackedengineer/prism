#!/usr/bin/env node
/**
 * Applies apps/api/migrations/*.sql to the accounts database, each once, in name order, each
 * in its own transaction. Usage: DATABASE_URL=postgres://... node scripts/migrate.mjs
 * DATABASE_NAME, when set, picks another database on the same server.
 * Prints names and counts only, never the connection string.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { databaseUrl } from "../../../scripts/database-url.mjs";

const DIR = join(import.meta.dirname, "..", "migrations");
// Two deploys at once must not both migrate: an advisory lock serialises them.
const LOCK_KEY = 7_265_301;

export async function migrate(connectionString, log = console.log) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const done = new Set(
      (await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name),
    );
    const files = (await readdir(DIR)).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
    let applied = 0;
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await readFile(join(DIR, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`migration ${file} failed: ${err instanceof Error ? err.message : err}`);
      }
      log(`applied ${file}`);
      applied++;
    }
    log(`migrations: ${applied} applied, ${files.length} total`);
    return applied;
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const run = async () => migrate(databaseUrl());
  run().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
