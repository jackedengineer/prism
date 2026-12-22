import { createHash } from "node:crypto";
import { AUTH_REQUEST_HEADER } from "@prism/protocol";
import { type AuthBrowser, PhoneSession, type SecretStore, SignedOutError } from "./session";

const API = "https://api.test";
const WEB = "https://web.test";
const REDIRECT = "prism://auth";
const ids = {
  userId: "0190f0f0-0000-7000-8000-000000000001",
  deviceId: "0190f0f0-0000-7000-8000-0000000000d1",
  workspaceId: "0190f0f0-0000-7000-8000-0000000000a1",
};

function secrets(): SecretStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => void data.set(k, v),
    remove: async (k) => void data.delete(k),
  };
}

const tok = (name: string) => `${name}-refresh-token-long-enough`;

function session(name: string, expiresAt: number) {
  return {
    token: `access-${name}`,
    expiresAt,
    ...ids,
    workspaceIds: [ids.workspaceId],
    refreshToken: tok(name),
  };
}

/** A fake API: records requests and answers from a script. */
function api(routes: Record<string, (body: Record<string, unknown>) => Response>) {
  const calls: { path: string; body: Record<string, unknown>; headers: Record<string, string> }[] =
    [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const path = url.replace(API, "");
    const body = JSON.parse(String(init.body ?? "{}"));
    calls.push({ path, body, headers: init.headers as Record<string, string> });
    const route = routes[path];
    if (!route) return new Response(null, { status: 404 });
    return route(body);
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

function make(opts: {
  routes: Record<string, (body: Record<string, unknown>) => Response>;
  browser?: AuthBrowser;
  store?: ReturnType<typeof secrets>;
  now?: () => number;
}) {
  const store = opts.store ?? secrets();
  const server = api(opts.routes);
  const s = new PhoneSession({
    apiUrl: API,
    webUrl: WEB,
    redirect: REDIRECT,
    platform: "android",
    secrets: store,
    fetchImpl: server.fetchImpl,
    browser: opts.browser ?? (async () => ({ type: "cancel" })),
    now: opts.now ?? (() => 1_000_000),
  });
  return { s, store, server };
}

/** A browser that signs in: returns the code to whatever address the app asked for. */
const signingIn: AuthBrowser = async (url, redirect) => {
  const u = new URL(url);
  expect(u.origin + u.pathname).toBe(`${WEB}/app-sign-in`);
  expect(u.searchParams.get("redirect")).toBe(redirect);
  expect(u.searchParams.get("challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
  return { type: "success", url: `${redirect}?code=abcdefghijklmnopqrstuvwx` };
};

test("signs in through the web page and keeps the refresh token in secure storage", async () => {
  const { s, store, server } = make({
    browser: signingIn,
    routes: { "/v1/auth/app-redeem": () => Response.json(session("r1", 2_000_000)) },
  });
  await expect(s.signIn()).resolves.toEqual(ids);
  const redeem = server.calls[0];
  expect(redeem?.body).toMatchObject({
    code: "abcdefghijklmnopqrstuvwx",
    redirect: REDIRECT,
    platform: "android",
  });
  expect(redeem?.body.verifier).toMatch(/^[A-Za-z0-9._~-]{43,128}$/);
  expect(redeem?.headers[AUTH_REQUEST_HEADER]).toBe("1");
  expect(store.data.get("prism.refresh")).toBe(tok("r1"));
  await expect(s.getToken()).resolves.toBe("access-r1");
  await expect(s.account()).resolves.toEqual(ids);
});

test("sends the challenge for its own verifier", async () => {
  let challenge = "";
  const { s, server } = make({
    browser: async (url, redirect) => {
      challenge = new URL(url).searchParams.get("challenge") ?? "";
      return { type: "success", url: `${redirect}?code=abcdefghijklmnopqrstuvwx` };
    },
    routes: { "/v1/auth/app-redeem": () => Response.json(session("r1", 2_000_000)) },
  });
  await s.signIn();
  const verifier = String(server.calls[0]?.body.verifier);
  expect(createHash("sha256").update(verifier).digest("base64url")).toBe(challenge);
});

test("reuses this phone's device when it signs in again", async () => {
  const store = secrets();
  store.data.set("prism.device", ids.deviceId);
  const { s, server } = make({
    store,
    browser: signingIn,
    routes: { "/v1/auth/app-redeem": () => Response.json(session("r1", 2_000_000)) },
  });
  await s.signIn();
  expect(server.calls[0]?.body.deviceId).toBe(ids.deviceId);
});

test("returns null when the person cancels, and when the page reports an error", async () => {
  const cancelled = make({ routes: {} });
  await expect(cancelled.s.signIn()).resolves.toBeNull();
  const refused = make({
    routes: {},
    browser: async (_u, redirect) => ({ type: "success", url: `${redirect}?error=cancelled` }),
  });
  await expect(refused.s.signIn()).resolves.toBeNull();
  expect(refused.server.calls).toEqual([]);
});

test("refreshes with the stored token, and stores the new one", async () => {
  let t = 1_000_000;
  const { s, store, server } = make({
    browser: signingIn,
    now: () => t,
    routes: {
      "/v1/auth/app-redeem": () => Response.json(session("r1", 1_100_000)),
      "/v1/auth/app-refresh": (b) => {
        expect(b).toEqual({ refreshToken: tok("r1") });
        return Response.json(session("r2", 2_000_000));
      },
    },
  });
  await s.signIn();
  t = 1_050_000; // less than a minute left
  const [a, b] = await Promise.all([s.getToken(), s.getToken()]);
  expect([a, b]).toEqual(["access-r2", "access-r2"]);
  expect(server.calls.filter((c) => c.path === "/v1/auth/app-refresh")).toHaveLength(1);
  expect(store.data.get("prism.refresh")).toBe(tok("r2"));
});

test("opens signed in after a restart, from secure storage alone", async () => {
  const store = secrets();
  store.data.set("prism.refresh", tok("r1"));
  store.data.set("prism.account", JSON.stringify(ids));
  const { s } = make({
    store,
    routes: { "/v1/auth/app-refresh": () => Response.json(session("r2", 2_000_000)) },
  });
  await expect(s.account()).resolves.toEqual(ids);
  await expect(s.getToken()).resolves.toBe("access-r2");
});

test("signs out here when the server refuses the refresh token", async () => {
  const store = secrets();
  store.data.set("prism.refresh", tok("r1"));
  store.data.set("prism.account", JSON.stringify(ids));
  const { s } = make({
    store,
    routes: { "/v1/auth/app-refresh": () => Response.json({}, { status: 401 }) },
  });
  const heard = jest.fn();
  s.onSignedOut(heard);
  await expect(s.getToken()).rejects.toBeInstanceOf(SignedOutError);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(store.data.has("prism.refresh")).toBe(false);
  await expect(s.account()).resolves.toBeNull();
});

test("keeps the session when a refresh fails for another reason, like being offline", async () => {
  const store = secrets();
  store.data.set("prism.refresh", tok("r1"));
  store.data.set("prism.account", JSON.stringify(ids));
  const { s } = make({
    store,
    routes: { "/v1/auth/app-refresh": () => Response.json({}, { status: 503 }) },
  });
  await expect(s.getToken()).rejects.not.toBeInstanceOf(SignedOutError);
  expect(store.data.get("prism.refresh")).toBe(tok("r1"));
});

test("signs out on the server and forgets everything but the device id", async () => {
  const store = secrets();
  store.data.set("prism.refresh", tok("r1"));
  store.data.set("prism.account", JSON.stringify(ids));
  store.data.set("prism.device", ids.deviceId);
  const { s, server } = make({
    store,
    routes: { "/v1/auth/app-sign-out": () => new Response(null, { status: 204 }) },
  });
  await s.signOut();
  expect(server.calls[0]?.body).toEqual({ refreshToken: tok("r1") });
  expect([...store.data.keys()]).toEqual(["prism.device"]);
});

test("keeps nothing of an account that was deleted on another device, and says why", async () => {
  const store = secrets();
  store.data.set("prism.refresh", tok("r1"));
  store.data.set("prism.account", JSON.stringify(ids));
  store.data.set("prism.device", ids.deviceId);
  const error = { code: "account_deleted", message: "Gone.", retryable: false };
  const { s } = make({
    store,
    routes: { "/v1/auth/app-refresh": () => Response.json({ error }, { status: 401 }) },
  });
  const heard = jest.fn();
  s.onSignedOut(heard);
  await expect(s.getToken()).rejects.toBeInstanceOf(SignedOutError);
  expect(heard).toHaveBeenCalledWith("account_deleted");
  expect(store.data.size).toBe(0);
});

test("gives up on a request that stalls, and can try again", async () => {
  const store = secrets();
  store.data.set("prism.refresh", tok("r1"));
  store.data.set("prism.account", JSON.stringify(ids));
  let stalled = true;
  let signal: AbortSignal | null | undefined;
  const s = new PhoneSession({
    apiUrl: API,
    webUrl: WEB,
    redirect: REDIRECT,
    platform: "android",
    secrets: store,
    timeoutMs: 20,
    browser: async () => ({ type: "cancel" }),
    now: () => 1_000_000,
    fetchImpl: ((_url: string, init: RequestInit) => {
      signal = init.signal;
      return stalled ? new Promise(() => {}) : Response.json(session("r2", 2_000_000));
    }) as unknown as typeof fetch,
  });
  await expect(s.getToken()).rejects.toThrow("too long");
  expect(signal?.aborted).toBe(true);
  expect(await s.account()).toEqual(ids); // still signed in
  stalled = false;
  await expect(s.getToken()).resolves.toBe("access-r2");
});

test("remembers an erase that failed until it has worked", async () => {
  const { s, store } = make({ routes: {} });
  await expect(s.erase(ids.userId, () => Promise.reject(new Error("busy")))).rejects.toThrow();
  expect(await s.unerased()).toBe(ids.userId);
  await s.erase(ids.userId, async () => {});
  expect(await s.unerased()).toBeNull();
  expect(store.data.size).toBe(0);
});
