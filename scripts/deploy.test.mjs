import assert from "node:assert/strict";
import { test } from "node:test";
import { hostState } from "./check-host.mjs";
import { databaseUrl } from "./database-url.mjs";

const base = "postgresql://user:p%40ss@ep-x.eu.neon.tech/neondb?sslmode=require";

test("another database on the same server keeps the login and the options", () => {
  assert.equal(
    databaseUrl({ DATABASE_URL: base, DATABASE_NAME: "prism_production" }),
    "postgresql://user:p%40ss@ep-x.eu.neon.tech/prism_production?sslmode=require",
  );
  assert.equal(databaseUrl({ DATABASE_URL: base }), base);
});

test("a database name that could carry SQL is refused", () => {
  for (const DATABASE_NAME of ['x"; DROP DATABASE neondb; --', "Prism", "a-b", "../x"])
    assert.throws(() => databaseUrl({ DATABASE_URL: base, DATABASE_NAME }));
});

test("a deploy takes a free hostname or its own, and nothing else's", () => {
  const ask = (domains, records) =>
    hostState({ host: "app.example.com", worker: "web", domains, records });
  assert.equal(ask([], []), "free");
  assert.equal(ask([{ hostname: "app.example.com", service: "web" }], []), "ours");
  assert.match(ask([{ hostname: "app.example.com", service: "blog" }], []), /belongs to blog/);
  assert.match(ask([], [{ name: "app.example.com", type: "CNAME" }]), /CNAME/);
});
