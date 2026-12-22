import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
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

/** The policy page results of the smoke test, against a site that shows /terms on try `n`. */
async function smokePages(n) {
  const titles = {
    "/privacy": "Privacy policy",
    "/terms": "Terms",
    "/support": "Help",
    "/delete-account": "Delete your Prism account",
  };
  let tries = 0;
  const site = createServer((req, res) => {
    const old = req.url === "/terms" && ++tries < n;
    const title = titles[req.url];
    res.end(title && !old ? `<h1>${title}</h1>` : '<div id="root"></div>');
  }).listen(0, "127.0.0.1");
  await new Promise((r) => site.once("listening", r));
  const env = {
    ...process.env,
    SMOKE_BASE: `http://127.0.0.1:${site.address().port}`,
    SMOKE_TRIES: "3",
    SMOKE_PAUSE_S: "0",
  };
  const out = await new Promise((r) =>
    execFile("scripts/smoke.sh", ["test"], { env }, (_err, stdout) => r(stdout)),
  );
  site.close();
  return out;
}

test("the smoke test waits for a page that a just-deployed site doesn't show yet", async () => {
  const out = await smokePages(3);
  assert.match(out, /ok: \/terms is public/);
  assert.match(out, /ok: \/delete-account is public/);
});

test("the smoke test still fails when a page never shows", async () => {
  assert.match(await smokePages(Number.POSITIVE_INFINITY), /::error::smoke: \/terms/);
});
