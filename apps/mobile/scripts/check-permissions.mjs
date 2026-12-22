#!/usr/bin/env node
// Fails when the Android app would ask for a permission that isn't on our list: from the app
// config, or added by one of the native packages it depends on. The list matches what we tell
// Google Play (docs/05-google-play.md); change both together.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ALLOWED = new Set(["INTERNET", "ACCESS_NETWORK_STATE", "VIBRATE"]);
const root = join(import.meta.dirname, "..");
const short = (name) => name.replace(/^android\.permission\./, "");

const config = JSON.parse(
  execFileSync("npx", ["expo", "config", "--type", "introspect", "--json"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
);
const manifest = config._internal.modResults.android.manifest.manifest;
const asked = new Map();
const removed = new Set();
for (const p of manifest["uses-permission"] ?? []) {
  const name = short(p.$["android:name"]);
  if (p.$["tools:node"] === "remove") removed.add(name);
  else asked.set(name, "app config");
}
const { dependencies } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
for (const dep of Object.keys(dependencies)) {
  const file = join(root, "node_modules", dep, "android/src/main/AndroidManifest.xml");
  if (!existsSync(file)) continue;
  for (const [, name] of readFileSync(file, "utf8").matchAll(
    /<uses-permission[^>]*android:name="([^"]+)"/g,
  ))
    asked.set(short(name), dep);
}
const extra = [...asked].filter(([name]) => !ALLOWED.has(name) && !removed.has(name));
if (extra.length) {
  for (const [name, from] of extra)
    console.error(`::error::Permission ${name} (from ${from}) is not on the list`);
  process.exit(1);
}
console.log(`ok: the app asks for ${[...asked.keys()].filter((n) => !removed.has(n)).join(", ")}`);
