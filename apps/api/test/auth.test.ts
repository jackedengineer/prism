import { exports } from "cloudflare:workers";
import { AuthNonce, AuthSession } from "@prism/protocol";
import { importJWK, SignJWT } from "jose";
import { uuidv7 } from "uuidv7";
import { describe, expect, inject, it } from "vitest";
import { BASE } from "./helpers";

const SESSION_COOKIE = "__Host-prism_session";
const NONCE_COOKIE = "__Host-prism_nonce";

function post(
  path: string,
  init: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
) {
  return exports.default.fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Prism-Request": "1",
      Origin: BASE,
      ...(init.cookie ? { Cookie: init.cookie } : {}),
      ...init.headers,
    },
    body: JSON.stringify(init.body ?? {}),
  });
}

/** The named cookie from a response, as `name=value`, with its attributes. */
function cookie(res: Response, name: string) {
  const line = res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));
  if (!line) return null;
  const [pair = "", ...attrs] = line.split(";").map((s) => s.trim());
  return { pair, value: pair.slice(name.length + 1), attrs: attrs.map((a) => a.toLowerCase()) };
}

async function devSignIn(subject = uuidv7()) {
  const res = await post("/dev/sign-in", { body: { subject } });
  expect(res.status).toBe(200);
  const session = AuthSession.parse(await res.json());
  const c = cookie(res, SESSION_COOKIE);
  if (!c) throw new Error("no session cookie");
  return { session, cookie: c.pair, res };
}

describe("sign-in and sessions", () => {
  it("signs in with a session cookie scripts can't read, and a working access token", async () => {
    const { session, res } = await devSignIn();
    const c = cookie(res, SESSION_COOKIE);
    expect(c?.attrs).toEqual(
      expect.arrayContaining(["httponly", "secure", "samesite=strict", "path=/"]),
    );
    const snap = await exports.default.fetch(
      `${BASE}/v1/workspaces/${session.workspaceId}/snapshot`,
      { headers: { Authorization: `Bearer ${session.token}` } },
    );
    expect(snap.status).toBe(200);
  });

  it("signs the same person into the same workspace on the same device", async () => {
    const subject = uuidv7();
    const first = await devSignIn(subject);
    const res = await post("/dev/sign-in", {
      body: { subject, deviceId: first.session.deviceId },
    });
    const again = AuthSession.parse(await res.json());
    expect(again).toMatchObject({
      userId: first.session.userId,
      deviceId: first.session.deviceId,
      workspaceId: first.session.workspaceId,
    });
  });

  it("refreshes with the cookie and replaces it", async () => {
    const { session, cookie: old } = await devSignIn();
    const res = await post("/v1/auth/refresh", { cookie: old });
    expect(res.status).toBe(200);
    const next = AuthSession.parse(await res.json());
    expect(next.userId).toBe(session.userId);
    const replaced = cookie(res, SESSION_COOKIE);
    expect(replaced?.pair).toBeTruthy();
    expect(replaced?.pair).not.toBe(old);
    // A second tab with the old cookie, moments later: still signed in, cookie left alone.
    const racing = await post("/v1/auth/refresh", { cookie: old });
    expect(racing.status).toBe(200);
    expect(cookie(racing, SESSION_COOKIE)).toBeNull();
  });

  it("signs out: the cookie is cleared and can't be used again", async () => {
    const { cookie: c } = await devSignIn();
    const out = await post("/v1/auth/sign-out", { cookie: c });
    expect(out.status).toBe(204);
    expect(cookie(out, SESSION_COOKIE)?.attrs).toContain("max-age=0");
    const after = await post("/v1/auth/refresh", { cookie: c });
    expect(after.status).toBe(401);
    expect(cookie(after, SESSION_COOKIE)?.attrs).toContain("max-age=0");
  });

  it("asks to sign in when there is no session cookie", async () => {
    const res = await post("/v1/auth/refresh");
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: "unauthorized", action: "sign_in" } });
  });

  it("refuses auth requests without our header or from another site", async () => {
    const bare = await post("/v1/auth/refresh", { headers: { "X-Prism-Request": "" } });
    expect(bare.status).toBe(403);
    const foreign = await post("/v1/auth/refresh", { headers: { Origin: "https://evil.example" } });
    expect(foreign.status).toBe(403);
  });
});

describe("Google sign-in", () => {
  async function googleToken(nonce: string, sub = uuidv7()) {
    const key = await importJWK(inject("googleTestKey"), "RS256");
    return new SignJWT({ nonce, email: "person@gmail.com", email_verified: true })
      .setProtectedHeader({ alg: "RS256", kid: "test-google" })
      .setIssuer("https://accounts.google.com")
      .setAudience("test-web.apps.googleusercontent.com")
      .setSubject(sub)
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);
  }

  async function nonce() {
    const res = await exports.default.fetch(`${BASE}/v1/auth/nonce`);
    expect(res.status).toBe(200);
    const c = cookie(res, NONCE_COOKIE);
    expect(c?.attrs).toEqual(expect.arrayContaining(["httponly", "secure", "samesite=strict"]));
    return { nonce: AuthNonce.parse(await res.json()).nonce, cookie: c?.pair ?? "" };
  }

  it("signs in with a Google ID token carrying our nonce", async () => {
    const n = await nonce();
    const res = await post("/v1/auth/google", {
      cookie: n.cookie,
      body: { credential: await googleToken(n.nonce) },
    });
    expect(res.status).toBe(200);
    AuthSession.parse(await res.json());
    expect(cookie(res, SESSION_COOKIE)).not.toBeNull();
    // The nonce is used up.
    expect(cookie(res, NONCE_COOKIE)?.attrs).toContain("max-age=0");
  });

  it("refuses a Google token when this browser didn't ask for it", async () => {
    const mine = await nonce();
    const theirs = await nonce();
    const res = await post("/v1/auth/google", {
      cookie: theirs.cookie,
      body: { credential: await googleToken(mine.nonce) },
    });
    expect(res.status).toBe(401);
    const none = await post("/v1/auth/google", {
      body: { credential: await googleToken(mine.nonce) },
    });
    expect(none.status).toBe(401);
  });
});

describe("sign-in limits", () => {
  it("slows down one address that keeps trying", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 35; i++) {
      const res = await post("/v1/auth/refresh", {
        headers: { "CF-Connecting-IP": "203.0.113.9" },
      });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 30).every((s) => s === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    // Someone else is unaffected.
    const other = await post("/v1/auth/refresh", {
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });
    expect(other.status).toBe(401);
  });

  it("never keeps someone from deleting their account: signed-in calls count per account", async () => {
    // An office or a mobile network, where many people share one address.
    const shared = { "CF-Connecting-IP": "203.0.113.20" };
    const signIn = await post("/dev/sign-in", { headers: { Origin: BASE }, body: {} });
    const { token } = AuthSession.parse(await signIn.json());
    let last = 0;
    for (let i = 0; i < 35; i++)
      last = (await post("/v1/auth/refresh", { headers: shared })).status;
    expect(last).toBe(429);

    const mine = { ...shared, Authorization: `Bearer ${token}` };
    const invalid = await post("/v1/reports", { headers: mine, body: {} });
    expect(invalid.status).toBe(400);
    for (let i = 0; i < 35; i++)
      last = (await post("/v1/reports", { headers: mine, body: {} })).status;
    expect(last).toBe(429); // one account can't flood the owner with reports

    const next = await post("/dev/sign-in", { headers: { Origin: BASE }, body: {} });
    const other = AuthSession.parse(await next.json());
    const gone = await exports.default.fetch(`${BASE}/v1/account?user=${other.userId}`, {
      method: "DELETE",
      headers: { ...shared, "X-Prism-Request": "1", Authorization: `Bearer ${other.token}` },
    });
    expect(gone.status).toBe(200);
  });
});
