#!/usr/bin/env node
// Finds or creates the Hyperdrive config for an environment's accounts database, keeps its
// connection details in step with DATABASE_URL, and prints only its id. Caching stays off:
// sessions and sign-ins must never read a stale row.
//
// Env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, DATABASE_URL, HYPERDRIVE_NAME, and
// DATABASE_NAME for another database on the same server.
// The password is never printed; errors show Cloudflare's error codes only.

import { databaseUrl } from "./database-url.mjs";

const {
  CLOUDFLARE_API_TOKEN: token,
  CLOUDFLARE_ACCOUNT_ID: account,
  DATABASE_URL,
  HYPERDRIVE_NAME: name,
} = process.env;
for (const [key, value] of Object.entries({ token, account, DATABASE_URL, name })) {
  if (!value) fail(`${key} is not set`);
}

export function originFrom(url) {
  const u = new URL(url);
  if (!/^postgres(ql)?:$/.test(u.protocol)) fail("DATABASE_URL must be a postgres:// URL");
  if (!u.password) fail("DATABASE_URL has no password");
  if (/-pooler\./.test(u.hostname))
    fail("Use the direct (unpooled) connection string, not the -pooler host");
  return {
    scheme: "postgres",
    host: u.hostname,
    port: Number(u.port || 5432),
    database: decodeURIComponent(u.pathname.slice(1)),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
  };
}

const base = `https://api.cloudflare.com/client/v4/accounts/${account}/hyperdrive/configs`;

async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const codes = (json.errors ?? []).map((e) => `${e.code}: ${e.message}`).join("; ");
    fail(`${method} hyperdrive failed (HTTP ${res.status}) ${codes}`);
  }
  return json.result;
}

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

const body = { name, origin: originFrom(databaseUrl()), caching: { disabled: true } };
const existing = (await call("GET", base)).find((c) => c.name === name);
const config = existing
  ? await call("PUT", `${base}/${existing.id}`, body)
  : await call("POST", base, body);
console.error(
  existing ? `ok: updated Hyperdrive config ${name}` : `ok: created Hyperdrive config ${name}`,
);
process.stdout.write(config.id);
