import { exports } from "cloudflare:workers";
import { AppCode, AppSession, AuthSession } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { BASE } from "./helpers";

// The phone's sign-in: the web page, signed in, asks for a one-time code for the app's
// address; the app redeems it with its PKCE verifier and gets a session of its own.

function post(
  path: string,
  body: unknown,
  headers: Record<string, string> = { Origin: BASE },
): Promise<Response> {
  return exports.default.fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Prism-Request": "1", ...headers },
    body: JSON.stringify(body),
  });
}

/** What the app sends from a phone: our header, no Origin, no cookie. */
const fromApp = (path: string, body: unknown) => post(path, body, {});

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

async function pkce() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

async function webSession(): Promise<AuthSession> {
  const res = await post("/dev/sign-in", { subject: uuidv7() });
  return AuthSession.parse(await res.json());
}

const REDIRECT = "prism://auth";

async function appCode(web: AuthSession, challenge: string, redirect = REDIRECT) {
  return post(
    "/v1/auth/app-code",
    { challenge, redirect },
    { Origin: BASE, Authorization: `Bearer ${web.token}` },
  );
}

async function codeFor(web: AuthSession, challenge: string, redirect = REDIRECT) {
  const res = await appCode(web, challenge, redirect);
  expect(res.status).toBe(200);
  return AppCode.parse(await res.json()).code;
}

const redeem = (body: Record<string, unknown>) =>
  fromApp("/v1/auth/app-redeem", { redirect: REDIRECT, platform: "android", ...body });

describe("phone sign-in through the web page", () => {
  it("gives the app its own device and session on the same account, token in the body", async () => {
    const web = await webSession();
    const { verifier, challenge } = await pkce();
    const code = await codeFor(web, challenge);

    const res = await redeem({ code, verifier });
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie()).toEqual([]);
    const app = AppSession.parse(await res.json());
    expect(app).toMatchObject({ userId: web.userId, workspaceId: web.workspaceId });
    expect(app.deviceId).not.toBe(web.deviceId);

    const snap = await exports.default.fetch(`${BASE}/v1/workspaces/${app.workspaceId}/snapshot`, {
      headers: { Authorization: `Bearer ${app.token}` },
    });
    expect(snap.status).toBe(200);
  });

  it("keeps the phone's device when it signs in again", async () => {
    const web = await webSession();
    const first = await pkce();
    const one = AppSession.parse(
      await (
        await redeem({ code: await codeFor(web, first.challenge), verifier: first.verifier })
      ).json(),
    );
    const second = await pkce();
    const two = AppSession.parse(
      await (
        await redeem({
          code: await codeFor(web, second.challenge),
          verifier: second.verifier,
          deviceId: one.deviceId,
        })
      ).json(),
    );
    expect(two.deviceId).toBe(one.deviceId);
  });

  it("refuses a code without the right verifier, and the code is then used up", async () => {
    const web = await webSession();
    const { verifier, challenge } = await pkce();
    const code = await codeFor(web, challenge);
    const wrong = await pkce();
    expect((await redeem({ code, verifier: wrong.verifier })).status).toBe(401);
    expect((await redeem({ code, verifier })).status).toBe(401);
  });

  it("refuses a code a second time", async () => {
    const web = await webSession();
    const { verifier, challenge } = await pkce();
    const code = await codeFor(web, challenge);
    expect((await redeem({ code, verifier })).status).toBe(200);
    expect((await redeem({ code, verifier })).status).toBe(401);
  });

  it("refuses a code handed to a different app address than it was made for", async () => {
    const web = await webSession();
    const { verifier, challenge } = await pkce();
    const code = await codeFor(web, challenge);
    const res = await redeem({ code, verifier, redirect: "exp://192.168.1.2:8081/--/auth" });
    expect(res.status).toBe(401);
  });

  it.each([
    "https://evil.example/auth",
    "javascript:alert(1)//x",
    "prismx://auth",
    "intent://auth#Intent;scheme=prism;end",
  ])("won't make a code for an address that isn't ours: %s", async (redirect) => {
    const web = await webSession();
    const { challenge } = await pkce();
    expect((await appCode(web, challenge, redirect)).status).toBe(403);
  });

  it("makes codes for Expo Go's address where that is allowed (here: development)", async () => {
    const web = await webSession();
    const { challenge } = await pkce();
    expect((await appCode(web, challenge, "exp://192.168.1.2:8081/--/auth")).status).toBe(200);
  });

  it("makes codes only for a signed-in page on our own site", async () => {
    const { challenge } = await pkce();
    const web = await webSession();
    const noToken = await post("/v1/auth/app-code", { challenge, redirect: REDIRECT });
    expect(noToken.status).toBe(401);
    const elsewhere = await post(
      "/v1/auth/app-code",
      { challenge, redirect: REDIRECT },
      { Origin: "https://evil.example", Authorization: `Bearer ${web.token}` },
    );
    expect(elsewhere.status).toBe(403);
  });
});

describe("app sessions", () => {
  async function appSession() {
    const web = await webSession();
    const { verifier, challenge } = await pkce();
    const res = await redeem({ code: await codeFor(web, challenge), verifier });
    return AppSession.parse(await res.json());
  }

  it("refreshes with the token in the body and rotates it", async () => {
    const app = await appSession();
    const res = await fromApp("/v1/auth/app-refresh", { refreshToken: app.refreshToken });
    expect(res.status).toBe(200);
    const next = AppSession.parse(await res.json());
    expect(next.refreshToken).not.toBe(app.refreshToken);
    expect(next.deviceId).toBe(app.deviceId);
  });

  it("gives a working token again when the app retries a refresh whose answer it lost", async () => {
    const app = await appSession();
    await fromApp("/v1/auth/app-refresh", { refreshToken: app.refreshToken }); // answer lost
    const retry = await fromApp("/v1/auth/app-refresh", { refreshToken: app.refreshToken });
    expect(retry.status).toBe(200);
    const kept = AppSession.parse(await retry.json());
    const after = await fromApp("/v1/auth/app-refresh", { refreshToken: kept.refreshToken });
    expect(after.status).toBe(200);
  });

  it("signs out with the token in the body", async () => {
    const app = await appSession();
    expect(
      (await fromApp("/v1/auth/app-sign-out", { refreshToken: app.refreshToken })).status,
    ).toBe(204);
    const res = await fromApp("/v1/auth/app-refresh", { refreshToken: app.refreshToken });
    expect(res.status).toBe(401);
  });
});
