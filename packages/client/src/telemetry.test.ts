import { TelemetryBatch } from "@prism/protocol";
import { describe, expect, it } from "vitest";
import { Telemetry } from "./telemetry";

function fakeServer(status = 204) {
  const batches: unknown[] = [];
  let fail = false;
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    if (fail) throw new TypeError("offline");
    batches.push(JSON.parse(String(init?.body)));
    return new Response(null, { status });
  }) as typeof fetch;
  const goOffline = () => {
    fail = true;
  };
  return { batches, fetchImpl, goOffline };
}

function make(fetchImpl: typeof fetch) {
  let tick: () => void = () => {};
  const t = new Telemetry({
    url: "https://api.test/v1/telemetry",
    getToken: async () => "token",
    fetchImpl,
    every: (fn) => {
      tick = fn;
      return () => {};
    },
  });
  return { t, tick: () => tick() };
}

describe("Telemetry", () => {
  it("sends what was recorded as a batch the server accepts", async () => {
    const srv = fakeServer();
    const { t } = make(srv.fetchImpl);
    t.record("echo_ms", 31.4567);
    t.record("cls", 0.012);
    await t.flush();
    expect(srv.batches).toHaveLength(1);
    expect(TelemetryBatch.safeParse(srv.batches[0]).success).toBe(true);
    expect(t.waiting).toBe(0);
  });

  it("sends on its timer, and at once when a full batch is waiting", async () => {
    const srv = fakeServer();
    const { t, tick } = make(srv.fetchImpl);
    t.record("echo_ms", 10);
    expect(srv.batches).toHaveLength(0);
    tick();
    await new Promise((r) => setTimeout(r, 0));
    expect(srv.batches).toHaveLength(1);
    for (let i = 0; i < 50; i++) t.record("echo_ms", i);
    await new Promise((r) => setTimeout(r, 0));
    expect(srv.batches).toHaveLength(2);
  });

  it("drops a batch that can't be sent instead of retrying it", async () => {
    const srv = fakeServer();
    const { t } = make(srv.fetchImpl);
    srv.goOffline();
    t.record("echo_ms", 10);
    await t.flush();
    expect(t.waiting).toBe(0);
  });

  it("stops after a refused batch and keeps the rest for the next send", async () => {
    const srv = fakeServer(500);
    const { t } = make(srv.fetchImpl);
    for (let i = 0; i < 100; i++) t.record("echo_ms", i); // the first 50 start a send
    await t.flush();
    await new Promise((r) => setTimeout(r, 0));
    expect(srv.batches).toHaveLength(1);
    expect(t.waiting).toBe(50);
  });

  it("never holds more than 200 points, and ignores values that aren't timings", async () => {
    const { t } = make((async () => new Promise<Response>(() => {})) as typeof fetch);
    t.record("echo_ms", Number.NaN);
    t.record("echo_ms", -5);
    expect(t.waiting).toBe(0);
    // A hung request holds the first 50; the rest wait, capped.
    for (let i = 0; i < 400; i++) t.record("lcp_ms", i);
    expect(t.waiting).toBeLessThanOrEqual(200);
  });
});

describe("Telemetry platform", () => {
  it("labels points with the app that sent them", async () => {
    const bodies: unknown[] = [];
    const t = new Telemetry({
      url: "https://api.test/v1/telemetry",
      getToken: async () => "t",
      platform: "android",
      every: () => () => {},
      fetchImpl: (async (_u: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 204 });
      }) as unknown as typeof fetch,
    });
    t.record("echo_ms", 12);
    await t.flush();
    expect(bodies).toEqual([{ points: [{ name: "echo_ms", value: 12, platform: "android" }] }]);
  });
});
