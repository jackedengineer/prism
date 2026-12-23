import { describe, expect, it } from "vitest";
import { AccountApi, REPORT_REASONS, whatToDo } from "./account-api";

const ID = "0193f3b0-0000-7000-8000-0000000000a1";
const report = { id: ID, workspaceId: ID, runId: ID, reason: "wrong" as const };

function api(respond: (path: string, init: RequestInit) => Response) {
  const calls: { path: string; init: RequestInit }[] = [];
  const client = new AccountApi({
    url: "https://app.test",
    getToken: async () => "tok",
    fetchImpl: (async (url: string, init: RequestInit) => {
      const { pathname, search } = new URL(url);
      const path = pathname + search;
      calls.push({ path, init });
      return respond(path, init);
    }) as typeof fetch,
  });
  return { client, calls };
}

describe("AccountApi", () => {
  it("deletes the account as the signed-in person, with the header a form can't send", async () => {
    const { client, calls } = api(() => Response.json({ status: "deleted" }));
    expect(await client.deleteAccount(ID)).toEqual({ status: "deleted" });
    expect(calls[0]).toMatchObject({ path: `/v1/account?user=${ID}`, init: { method: "DELETE" } });
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get("Authorization")).toBe("Bearer tok");
    expect(headers.get("X-Prism-Request")).toBe("1");
  });

  it("reads today's allowance for a workspace, and refuses a reply that isn't one", async () => {
    const today = { spentMicros: 420_000, limitMicros: 1_000_000, resetsAt: 1_798_070_400_000 };
    const { client, calls } = api(() => Response.json(today));
    expect(await client.allowance(ID)).toEqual(today);
    expect(calls[0]).toMatchObject({
      path: `/v1/workspaces/${ID}/allowance`,
      init: { method: "GET" },
    });
    const wrong = api(() => Response.json({ spentMicros: "a lot" }));
    await expect(wrong.client.allowance(ID)).rejects.toThrow();
    const down = api(() => Response.json({ error: {} }, { status: 503 }));
    await expect(down.client.allowance(ID)).rejects.toThrow("503");
  });

  it("never reports a deletion that didn't happen", async () => {
    const { client } = api(() => Response.json({ error: {} }, { status: 500 }));
    await expect(client.deleteAccount(ID)).rejects.toThrow("500");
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

  it("gives up on a connection that stalls, so nobody is stuck waiting", async () => {
    let signal: AbortSignal | null | undefined;
    const stalled = new AccountApi({
      url: "https://app.test",
      getToken: async () => "tok",
      timeoutMs: 20,
      fetchImpl: ((_url: string, init: RequestInit) => {
        signal = init.signal;
        return new Promise(() => {}); // as React Native's can be on a dead connection
      }) as unknown as typeof fetch,
    });
    await expect(stalled.deleteAccount(ID)).rejects.toThrow("too long");
    expect(signal?.aborted).toBe(true);
    const noToken = new AccountApi({
      url: "https://app.test",
      getToken: () => new Promise(() => {}),
      timeoutMs: 20,
    });
    await expect(noToken.info()).rejects.toThrow("too long");
  });

  it("says what to do about each kind of failure", async () => {
    const failure = async (status: number) => {
      const { client } = api(() => Response.json({ error: {} }, { status }));
      return whatToDo(await client.deleteAccount(ID).catch((err: unknown) => err));
    };
    expect(await failure(429)).toMatch(/Wait a while/);
    expect(await failure(500)).toMatch(/our side/);
    expect(await failure(409)).toMatch(/Reload/);
    expect(whatToDo(new TypeError("Failed to fetch"))).toMatch(/Check your connection/);
  });

  it("offers every reason the server knows, once", () => {
    expect(new Set(REPORT_REASONS.map((r) => r.id)).size).toBe(6);
  });
});
