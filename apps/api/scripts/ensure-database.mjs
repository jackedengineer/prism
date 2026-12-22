#!/usr/bin/env node
/**
 * Creates the database DATABASE_NAME on the server DATABASE_URL points at, if it isn't there.
 * Never drops or changes one. Prints names only, never the connection string.
 */
import pg from "pg";
import { databaseUrl } from "../../../scripts/database-url.mjs";

export async function ensureDatabase(env, log = console.log) {
  const name = env.DATABASE_NAME;
  if (!name) throw new Error("DATABASE_NAME is not set");
  databaseUrl(env); // refuses a name that isn't a plain identifier, so it is safe to quote below
  const client = new pg.Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (found.rowCount) {
      log(`ok: database ${name} exists`);
      return false;
    }
    await client.query(`CREATE DATABASE "${name}"`);
    log(`ok: created database ${name}`);
    return true;
  } catch (err) {
    if (err?.code === "42501")
      throw new Error(
        `The database login may not create databases. In Neon, open the project, choose Roles & Databases, and add a database called ${name}.`,
      );
    throw err;
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  ensureDatabase(process.env).catch((err) => {
    console.error(`::error::${err instanceof Error ? err.message : err}`);
    process.exit(1);
  });
}
