import { describe, expect, it } from "vitest";
import { SessionManager, type SessionStore, SignedOutError } from "./session";

const U = "0193f3b0-0000-7000-8000-0000000000a1";
const D = "0193f3b0-0000-7000-8000-0000000000d1";
const W = "0193f3b0-0000-7000-8000-0000000000e1";

function memoryStore(): SessionStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

interface Call {
  path: string;
  body: Record<string, unknown>;
  headers: Headers;
  credentials: RequestCredentials | undefined;
}

/** A fake API: answers sign-in and refresh with tokens valid for `ttlMs`, and records calls. */
function server(clock: { now: number }, ttlMs = 15 * 60_000) {
  const calls: Call[] = [];
  let issued = 0;
  let userId = U;
  let refresh: "ok" | "signed_out" | "account_deleted" | "offline" = "ok";
  const session = () => {
    issued++;
    return Response.json({
      token: `t${issued}`,
      expiresAt: clock.now + ttlMs,
      userId,
      deviceId: D,
      workspaceId: W,
      workspaceIds: [W],
    });
  };
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    const path = new URL(url, "https://app.test").pathname;
    calls.push({
      path,
      body: JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>,
      headers: new Headers(init.headers),
      credentials: init.credentials,
    });
    if (path === "/v1/auth/refresh") {
      if (refresh === "offline") throw new TypeError("Failed to fetch");
      if (refresh === "signed_out") {
        return Response.json({ error: { code: "unauthorized" } }, { status: 401 });
      }
      if (refresh === "account_deleted") {
        const error = { code: "account_deleted", message: "Gone.", retryable: false };
        return Response.json({ error }, { status: 401 });
      }
    }
    if (path === "/v1/auth/sign-out") return new Response(null, { status: 204 });
    if (path === "/v1/auth/nonce") return Response.json({ nonce: "n".repeat(64) });
    return session();
  }) as typeof fetch;
  return {
    fetchImpl,
    calls,
    issued: () => issued,
    set refresh(v: typeof refresh) {
      refresh = v;
    },
    /** Whose session the browser's cookie is for. */
    set userId(v: string) {
      userId = v;
    },
  };
}

function manager(clock = { now: 1_000_000 }, store = memoryStore()) {
  const api = server(clock);
  const sessions = new SessionManager({
    storage: store,
    fetchImpl: api.fetchImpl,
    now: () => clock.now,
    withLock: (fn) => fn(),
  });
  return { sessions, api, store, clock };
}

describe("SessionManager", () => {
  it("has no account until someone signs in, and stores no token", async () => {
    const { sessions, store } = manager();
    expect(sessions.account()).toBeNull();
    const account = await sessions.signInForDevelopment();
    expect(account).toEqual({ userId: U, deviceId: D, workspaceId: W });
    expect(sessions.account()).toEqual(account);
    expect([...store.data.values()].join()).not.toContain("t1");
  });

  it("signs in with Google, sending the credential and this browser's device", async () => {
    const { sessions, api } = manager();
    await sessions.signInForDevelopment();
    await sessions.signOut();
    await sessions.signInWithGoogle("google-id-token");
    const call = api.calls.find((c) => c.path === "/v1/auth/google");
    expect(call?.body).toEqual({ credential: "google-id-token", deviceId: D });
    expect(call?.headers.get("X-Prism-Request")).toBe("1");
    expect(call?.credentials).toBe("same-origin");
  });

  it("reuses a token until a minute is left, then refreshes through the cookie", async () => {
    const { sessions, api, clock } = manager();
    await sessions.signInForDevelopment();
    expect(await sessions.getToken()).toBe("t1");
    clock.now += 14 * 60_000 + 1;
    expect(await sessions.getToken()).toBe("t2");
    const refresh = api.calls.find((c) => c.path === "/v1/auth/refresh");
    expect(refresh?.headers.get("X-Prism-Request")).toBe("1");
    expect(refresh?.credentials).toBe("same-origin");
  });

  it("starts a reloaded page by refreshing, without signing in again", async () => {
    const clock = { now: 1_000_000 };
    const store = memoryStore();
    await manager(clock, store).sessions.signInForDevelopment();
    const { sessions, api } = manager(clock, store);
    expect(sessions.account()?.userId).toBe(U);
    expect(await sessions.getToken()).toBe("t1");
    expect(api.calls.map((c) => c.path)).toEqual(["/v1/auth/refresh"]);
  });

  it("lets callers who ask at the same time share one refresh", async () => {
    const { sessions, api, clock } = manager();
    await sessions.signInForDevelopment();
    clock.now += 15 * 60_000;
    const [a, b] = await Promise.all([sessions.getToken(), sessions.getToken()]);
    expect(a).toBe(b);
    expect(api.calls.filter((c) => c.path === "/v1/auth/refresh")).toHaveLength(1);
  });

  it("forgets the account and says so when the server has ended the session", async () => {
    const { sessions, api, clock } = manager();
    await sessions.signInForDevelopment();
    let told = 0;
    sessions.onSignedOut(() => told++);
    api.refresh = "signed_out";
    clock.now += 15 * 60_000;
    await expect(sessions.getToken()).rejects.toBeInstanceOf(SignedOutError);
    expect(sessions.account()).toBeNull();
    expect(told).toBe(1);
  });

  it("keeps the account when offline, so the app still opens", async () => {
    const { sessions, api, clock } = manager();
    await sessions.signInForDevelopment();
    api.refresh = "offline";
    clock.now += 15 * 60_000;
    await expect(sessions.getToken()).rejects.toThrow("Failed to fetch");
    expect(sessions.account()).not.toBeNull();
  });

  it("fetches a new token after the server refused the old one", async () => {
    const { sessions } = manager();
    await sessions.signInForDevelopment();
    sessions.invalidate();
    expect(await sessions.getToken()).toBe("t2");
  });

  it("signs out on the server and here, keeping the device for next time", async () => {
    const { sessions, api, store } = manager();
    await sessions.signInForDevelopment();
    let told = 0;
    sessions.onSignedOut(() => told++);
    await sessions.signOut();
    expect(api.calls.at(-1)?.path).toBe("/v1/auth/sign-out");
    expect(sessions.account()).toBeNull();
    expect(told).toBe(1);
    expect([...store.data.values()].join()).toContain(D);
  });

  it("erases this browser before forgetting an account deleted on another device", async () => {
    const { sessions, api, clock, store } = manager();
    await sessions.signInForDevelopment();
    const steps: string[] = [];
    sessions.onAccountDeleted(async () => {
      steps.push(`erase ${sessions.account() !== null}`);
    });
    sessions.onSignedOut((why) => steps.push(why));
    api.refresh = "account_deleted";
    clock.now += 15 * 60_000;
    await expect(sessions.getToken()).rejects.toBeInstanceOf(SignedOutError);
    expect(steps).toEqual(["erase true", "account_deleted"]);
    expect(store.data.size).toBe(0);
  });

  it("keeps this browser's data when a session only expired: some may be unsent", async () => {
    const { sessions, api, clock } = manager();
    await sessions.signInForDevelopment();
    let erased = false;
    sessions.onAccountDeleted(async () => {
      erased = true;
    });
    api.refresh = "signed_out";
    clock.now += 15 * 60_000;
    await expect(sessions.getToken()).rejects.toBeInstanceOf(SignedOutError);
    expect(erased).toBe(false);
  });

  it("leaves a deleted account even when erasing fails", async () => {
    const { sessions } = manager();
    await sessions.signInForDevelopment();
    sessions.onAccountDeleted(() => Promise.reject(new Error("locked")));
    await sessions.accountDeleted();
    expect(sessions.account()).toBeNull();
  });

  describe("when another tab signs in as someone else", () => {
    const OTHER = "0193f3b0-0000-7000-8000-0000000000a2";

    it("never hands this page the other person's token, and says to start again", async () => {
      const { sessions, api, clock } = manager();
      await sessions.signInForDevelopment();
      const told: string[] = [];
      sessions.onSignedOut((why) => told.push(why));
      api.userId = OTHER; // the shared cookie is theirs now
      clock.now += 15 * 60_000;
      await expect(sessions.getToken()).rejects.toBeInstanceOf(SignedOutError);
      expect(told).toEqual(["switched"]);
      // The page that starts again is theirs, not one that switches for ever.
      expect(sessions.account()?.userId).toBe(OTHER);
      await expect(sessions.getToken()).rejects.toBeInstanceOf(SignedOutError);
    });

    it("notices from what is stored, before asking the server", async () => {
      const store = memoryStore();
      const clock = { now: 1_000_000 };
      const { sessions, api } = manager(clock, store);
      await sessions.signInForDevelopment();
      expect(sessions.changedElsewhere()).toBe(false);
      const tab = manager(clock, store);
      tab.api.userId = OTHER;
      await tab.sessions.signInForDevelopment();
      expect(sessions.changedElsewhere()).toBe(true);
      expect(tab.sessions.changedElsewhere()).toBe(false);
      sessions.invalidate();
      const before = api.calls.length;
      await expect(sessions.getToken()).rejects.toBeInstanceOf(SignedOutError);
      expect(api.calls).toHaveLength(before);
    });
  });

  describe("erasing this browser's copy", () => {
    it("remembers an erase that failed until it has worked", async () => {
      const clock = { now: 1_000_000 };
      const store = memoryStore();
      const { sessions } = manager(clock, store);
      await sessions.signInForDevelopment();
      sessions.onAccountDeleted(() => Promise.reject(new Error("the database is busy")));
      await sessions.accountDeleted();
      expect(sessions.account()).toBeNull();

      const next = manager(clock, store).sessions; // the next visit
      expect(next.unerased()).toBe(U);
      await expect(next.erase(() => Promise.reject(new Error("still busy")), U)).rejects.toThrow();
      expect(next.unerased()).toBe(U);
      await next.erase(async () => {}, U);
      expect(next.unerased()).toBeNull();
      expect(store.data.size).toBe(0);
    });

    it("leaves the copy alone when the same person is back", async () => {
      const { sessions, store } = manager();
      store.data.set("prism.erase", U);
      await sessions.signInForDevelopment();
      expect(sessions.unerased()).toBeNull();
      expect(store.data.has("prism.erase")).toBe(false);
    });

    it("tells the server when it is done, which clears the cookie", async () => {
      const { sessions, api } = manager();
      await sessions.signInForDevelopment();
      await sessions.accountDeleted();
      expect(api.calls.at(-1)?.path).toBe("/v1/auth/sign-out");
    });
  });
});
