#!/usr/bin/env node
// Refuses to take over a hostname that something else uses. Wrangler replaces an existing DNS
// record without asking when it runs in CI, so this looks first.
//   node scripts/check-host.mjs <host> <web worker name>
// Env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID.
import { pathToFileURL } from "node:url";

const API = "https://api.cloudflare.com/client/v4";

/** What to do about the host: "ours", "free", or a message naming what holds it. */
export function hostState({ host, worker, domains, records }) {
  const domain = domains.find((d) => d.hostname === host);
  if (domain) {
    return domain.service === worker ? "ours" : `${host} already belongs to ${domain.service}`;
  }
  const record = records.find((r) => r.name === host);
  return record ? `${host} already has a ${record.type} DNS record` : "free";
}

async function main() {
  const [host, worker] = process.argv.slice(2);
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
  if (!host || !worker || !token || !account)
    throw new Error("usage: check-host.mjs <host> <worker>");
  const get = async (path) => {
    const res = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${token}` } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) throw new Error(`Cloudflare answered HTTP ${res.status}`);
    return json.result;
  };
  let zone;
  for (let name = host; name.includes("."); name = name.slice(name.indexOf(".") + 1)) {
    [zone] = await get(`zones?name=${encodeURIComponent(name)}`);
    if (zone) break;
  }
  if (!zone) throw new Error(`the token can't see a zone that holds ${host}`);
  const state = hostState({
    host,
    worker,
    domains: await get(`accounts/${account}/workers/domains?hostname=${encodeURIComponent(host)}`),
    records: await get(`zones/${zone.id}/dns_records?name=${encodeURIComponent(host)}`),
  });
  if (state !== "ours" && state !== "free") throw new Error(`${state}. Nothing was deployed.`);
  console.log(`ok: ${host} is ${state}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err) => {
    console.error(`::error::${err instanceof Error ? err.message : err}`);
    process.exit(1);
  });
}
