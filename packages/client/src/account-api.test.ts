import { describe, expect, it } from "vitest";
import { AccountApi, REPORT_REASONS } from "./account-api";

const ID = "0193f3b0-0000-7000-8000-0000000000a1";
const report = { id: ID, workspaceId: ID, runId: ID, reason: "wrong" as const };

function api(respond: (path: string, init: RequestInit) => Response) {
  const calls: { path: string; init: RequestInit }[] = [];
  const client = new AccountApi({
    url: "https://app.test",
    getToken: async () => "tok",
    fetchImpl: (async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      calls.push({ path, init });
      return respond(path, init);
    }) as typeof fetch,
  });
  return { client, calls };
}

describe("AccountApi", () => {
  it("deletes the account as the signed-in person, with the header a form can't send", async () => {
    const { client, calls } = api(() => Response.json({ status: "deleted" }));
    expect(await client.deleteAccount()).toEqual({ status: "deleted" });
    expect(calls[0]).toMatchObject({ path: "/v1/account", init: { method: "DELETE" } });
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get("Authorization")).toBe("Bearer tok");
    expect(headers.get("X-Prism-Request")).toBe("1");
  });

  it("never reports a deletion that didn't happen", async () => {
    const { client } = api(() => Response.json({ error: {} }, { status: 500 }));
    await expect(client.deleteAccount()).rejects.toThrow("500");
  });

  it("sends a report, and tells apart an answer that is gone from a failure", async () => {
    let status = 201;
    const { client, calls } = api(() => new Response(null, { status }));
    expect(await client.report(report)).toBe("sent");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(report);
    status = 404;
    expect(await client.report(report)).toBe("gone");
    status = 503;
    await expect(client.report(report)).rejects.toThrow("503");
  });

  it("offers every reason the server knows, once", () => {
    expect(new Set(REPORT_REASONS.map((r) => r.id)).size).toBe(6);
  });
});
