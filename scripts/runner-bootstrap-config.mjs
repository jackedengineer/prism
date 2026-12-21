#!/usr/bin/env node
// First deploy of an environment only. The runner and the API bind each other's Durable
// Objects, and Cloudflare refuses a binding to a Worker that doesn't exist yet. This writes
// apps/runner/wrangler.bootstrap.json: the runner's config without its WORKSPACE binding, so
// it can be created first. The workflow then deploys the API and the full runner straight after.
//   node scripts/runner-bootstrap-config.mjs <env>
import { readFileSync, writeFileSync } from "node:fs";

const env = process.argv[2];
if (!env) throw new Error("usage: runner-bootstrap-config.mjs <env>");
const dir = new URL("../apps/runner/", import.meta.url);
const config = JSON.parse(stripComments(readFileSync(new URL("wrangler.jsonc", dir), "utf8")));
const target = config.env?.[env];
if (!target) throw new Error(`no env.${env} in apps/runner/wrangler.jsonc`);
const before = target.durable_objects.bindings.length;
target.durable_objects.bindings = target.durable_objects.bindings.filter(
  (b) => b.name !== "WORKSPACE",
);
if (target.durable_objects.bindings.length !== before - 1)
  throw new Error("WORKSPACE binding not found");
writeFileSync(new URL("wrangler.bootstrap.json", dir), JSON.stringify(config, null, 2));

/** Removes // and /* *\/ comments outside strings, and trailing commas. */
export function stripComments(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++;
      out += text.slice(start, i + 1);
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}
