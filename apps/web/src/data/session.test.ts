import { describe, expect, it } from "vitest";
import { expiryOf, SessionManager, type SessionStore } from "./session";

/** A JWT-shaped token: only `exp` matters to the client, which never verifies it. */
function jwt(expSeconds: number, n: number): string {
  const body = btoa(JSON.stringify({ exp: expSeconds, n }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `h.${body}.s`;
}

function memoryStore(): SessionStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

/** A fake sign-in server: issues tokens valid for `ttlMs`, and records what it was sent. */
function server(clock: { now: number }, ttlMs = 15 * 60_000) {
  const bodies: Record<string, unknown>[] = [];
  let issued = 0;
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    bodies.push(body);
    issued++;
    return new Response(
      JSON.stringify({
        userId: body.userId ?? "u1",
        deviceId: body.deviceId ?? "d1",
        workspaceId: body.workspaceId ?? "w1",
        token: jwt(Math.floor((clock.now + ttlMs) / 1000), issued),
      }),
      { status: 200 },
    );
  }) as typeof fetch;
  return { fetchImpl, bodies, issued: () => issued };
}

describe("SessionManager", () => {
  it("signs in once on a first visit and keeps the same device after a reload", async () => {
    const clock = { now: 1_000_000 };
    const store = memoryStore();
    const srv = server(clock);
    const first = await new SessionManager(store, srv.fetchImpl, () => clock.now).session();
    const again = await new SessionManager(store, srv.fetchImpl, () => clock.now).session();
    expect(again).toEqual(first);
    expect(srv.issued()).toBe(1);
  });

  it("reuses a token until a minute is left, then fetches one for the same session", async () => {
    const clock = { now: 1_000_000 };
    const srv = server(clock);
    const s = new SessionManager(memoryStore(), srv.fetchImpl, () => clock.now);
    const a = await s.getToken();
    clock.now += 13 * 60_000; // two minutes left
    expect(await s.getToken()).toBe(a);
    clock.now += 61_000; // under a minute left
    const b = await s.getToken();
    expect(b).not.toBe(a);
    expect(expiryOf(b)).toBeGreaterThan(clock.now + 60_000);
    expect(srv.bodies.at(-1)).toEqual({ userId: "u1", deviceId: "d1", workspaceId: "w1" });
  });

  it("lets callers who ask at the same time share one request", async () => {
    const clock = { now: 1_000_000 };
    const srv = server(clock);
    const s = new SessionManager(memoryStore(), srv.fetchImpl, () => clock.now);
    const tokens = await Promise.all([s.getToken(), s.getToken(), s.getToken()]);
    expect(new Set(tokens).size).toBe(1);
    expect(srv.issued()).toBe(1);
  });

  it("fetches a new token after the server said the old one was refused", async () => {
    const clock = { now: 1_000_000 };
    const srv = server(clock);
    const s = new SessionManager(memoryStore(), srv.fetchImpl, () => clock.now);
    const a = await s.getToken();
    s.invalidate();
    expect(await s.getToken()).not.toBe(a);
  });

  it("starts a new session when the stored one can't be read", async () => {
    const clock = { now: 1_000_000 };
    const store = memoryStore();
    store.setItem("prism.session", "{not json");
    const srv = server(clock);
    const s = await new SessionManager(store, srv.fetchImpl, () => clock.now).session();
    expect(s.deviceId).toBe("d1");
    expect(srv.bodies[0]).toEqual({});
  });
});
