import { AUTH_REQUEST_HEADER, type AuthSession, DevSignIn, GoogleSignIn } from "@prism/protocol";
import { createLocalJWKSet, type JSONWebKeySet } from "jose";
import { authenticate, issueToken, type Principal, TOKEN_TTL_SECONDS } from "../auth";
import type { AppEnv } from "../env";
import { errorResponse, fail, HttpError } from "../http";
import { identityKey, utcDay } from "./former";
import { verifyGoogleIdToken } from "./google";
import { SESSION_IDLE_MS, type SessionPrincipal, type SignInInput, withAccounts } from "./index";

/**
 * Sign-in endpoints for the web app. The refresh token lives in an HttpOnly cookie on our own
 * origin (the web app and API share one hostname), so page scripts never see it. `__Host-`
 * means the cookie is Secure, has no Domain and covers the whole origin.
 */
export const SESSION_COOKIE = "__Host-prism_session";
export const NONCE_COOKIE = "__Host-prism_nonce";
const NONCE_MAX_AGE_S = 600;

/**
 * Every auth POST must carry our header (a cross-site form or image can't) and, when the
 * browser names an origin, come from our own or an allowed one.
 */
export async function requireAuthRequest(request: Request, env: AppEnv): Promise<void> {
  // Cloudflare always sets this in front of a deployed Worker; without it (local tools) there
  // is no one to count.
  await limit(env, request.headers.get("CF-Connecting-IP"));
  requireOurApp(request, env);
}

/**
 * The same check for a call from someone signed in. It counts per account, not per address: a
 * valid token leaves nothing to guess, and many people can share one office or mobile address.
 */
export async function requireAccountRequest(request: Request, env: AppEnv): Promise<Principal> {
  requireOurApp(request, env);
  const p = await authenticate(request, env.AUTH_SECRET);
  await limit(env, `user:${p.userId}`);
  return p;
}

function requireOurApp(request: Request, env: AppEnv): void {
  const forbidden = () => fail("forbidden", "That request wasn't allowed.");
  if (request.headers.get(AUTH_REQUEST_HEADER) !== "1") throw forbidden();
  const origin = request.headers.get("Origin");
  if (origin === null) return; // Native apps send none; the cookie is SameSite=Strict anyway.
  const allowed = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (origin !== new URL(request.url).origin && !allowed.includes(origin)) throw forbidden();
}

export async function googleSignIn(request: Request, env: AppEnv, body: unknown) {
  await requireAuthRequest(request, env);
  const input = GoogleSignIn.parse(body);
  const nonce = readCookie(request, NONCE_COOKIE);
  if (!nonce) {
    throw fail("unauthorized", "Google sign-in took too long. Please try again.", {
      action: "sign_in",
    });
  }
  const testKeys = googleTestKeys(env);
  const who = await verifyGoogleIdToken(input.credential, {
    clientIds: splitList(env.GOOGLE_CLIENT_IDS),
    nonce: await sha256Hex(nonce),
    ...(testKeys ? { keys: testKeys } : {}),
  });
  const res = await signIn(env, {
    provider: "google",
    subject: who.subject,
    email: who.email,
    emailVerified: who.emailVerified,
    platform: "web",
    ...(input.deviceId ? { deviceId: input.deviceId } : {}),
  });
  res.headers.append("Set-Cookie", clearCookie(NONCE_COOKIE));
  return res;
}

/** Development only: a made-up person, through the same session code as Google. */
export async function devSignIn(request: Request, env: AppEnv, body: unknown) {
  if (env.ENVIRONMENT !== "development") throw fail("not_found", "Not found.");
  await requireAuthRequest(request, env);
  const input = DevSignIn.parse(body);
  return signIn(env, {
    provider: "dev",
    subject: input.subject ?? crypto.randomUUID(),
    platform: "web",
    ...(input.deviceId ? { deviceId: input.deviceId } : {}),
  });
}

/** A nonce for Google to put in its ID token, tied to this browser by a cookie. */
export async function authNonce(request: Request, env: AppEnv): Promise<Response> {
  await limit(env, request.headers.get("CF-Connecting-IP"));
  const value = randomToken();
  return Response.json(
    { nonce: await sha256Hex(value) },
    {
      headers: {
        "Set-Cookie": sessionCookie(NONCE_COOKIE, value, NONCE_MAX_AGE_S),
        "Cache-Control": "no-store",
      },
    },
  );
}

export async function refreshSession(request: Request, env: AppEnv): Promise<Response> {
  await requireAuthRequest(request, env);
  const token = readCookie(request, SESSION_COOKIE);
  try {
    if (!token) throw fail("unauthorized", "Please sign in.", { action: "sign_in" });
    const r = await withAccounts(env.ACCOUNTS.connectionString, (a) => a.refresh(token));
    const res = await sessionResponse(env, r);
    // Inside the grace period the browser already holds the newer cookie: leave it alone.
    if (r.refreshToken) {
      res.headers.append(
        "Set-Cookie",
        sessionCookie(SESSION_COOKIE, r.refreshToken, SESSION_IDLE_MS / 1000),
      );
    }
    return res;
  } catch (err) {
    if (!(err instanceof HttpError) || err.status !== 401) throw err;
    const res = errorResponse(err);
    // A deleted account keeps its (dead) cookie until the browser says it has erased its copy
    // by signing out. Without it, an erase cut off halfway could never be asked for again.
    if (err.body.code === "account_deleted") return res;
    const headers = new Headers(res.headers);
    headers.append("Set-Cookie", clearCookie(SESSION_COOKIE));
    return new Response(res.body, { status: res.status, headers });
  }
}

export async function signOut(request: Request, env: AppEnv): Promise<Response> {
  await requireAuthRequest(request, env);
  const token = readCookie(request, SESSION_COOKIE);
  if (token) await withAccounts(env.ACCOUNTS.connectionString, (a) => a.signOut(token));
  return new Response(null, {
    status: 204,
    headers: { "Set-Cookie": clearCookie(SESSION_COOKIE) },
  });
}

async function signIn(env: AppEnv, input: SignInInput): Promise<Response> {
  const key = identityKey(env.AUTH_SECRET);
  const s = await withAccounts(env.ACCOUNTS.connectionString, (a) => a.signIn(input, key));
  const [workspaceId] = s.workspaceIds;
  if (s.spentBefore > 0 && workspaceId) {
    await env.WORKSPACE.getByName(workspaceId).carrySpend(utcDay(Date.now()), s.spentBefore);
  }
  const res = await sessionResponse(env, s);
  res.headers.append(
    "Set-Cookie",
    sessionCookie(SESSION_COOKIE, s.refreshToken, SESSION_IDLE_MS / 1000),
  );
  return res;
}

async function sessionResponse(env: AppEnv, p: SessionPrincipal): Promise<Response> {
  const now = Date.now();
  const token = await issueToken(
    env.AUTH_SECRET,
    {
      userId: p.userId,
      deviceId: p.deviceId,
      workspaceIds: p.workspaceIds,
      blocked: p.blocked,
    },
    now,
  );
  const [workspaceId] = p.workspaceIds;
  if (!workspaceId) throw fail("unauthorized", "Please sign in again.", { action: "sign_in" });
  const body: AuthSession = {
    token,
    expiresAt: Math.floor(now / 1000) * 1000 + TOKEN_TTL_SECONDS * 1000,
    userId: p.userId,
    deviceId: p.deviceId,
    workspaceId,
    workspaceIds: p.workspaceIds,
  };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

async function limit(env: AppEnv, key: string | null): Promise<void> {
  if (!key) return;
  const { success } = await env.AUTH_RATE_LIMIT.limit({ key });
  if (!success) {
    throw fail("rate_limited", "Too many tries. Please wait a minute and try again.");
  }
}

/** The stand-in for Google's keys that tests sign with. Never trusted outside development. */
function googleTestKeys(env: AppEnv) {
  if (env.ENVIRONMENT !== "development" || !env.GOOGLE_TEST_JWKS) return undefined;
  return createLocalJWKSet(JSON.parse(env.GOOGLE_TEST_JWKS) as JSONWebKeySet);
}

function sessionCookie(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${value}; Max-Age=${Math.floor(maxAgeSeconds)}; Path=/; Secure; HttpOnly; SameSite=Strict`;
}

export function clearCookie(name: string): string {
  return `${name}=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict`;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) {
      const value = v.join("=");
      return /^[A-Za-z0-9_-]{16,128}$/.test(value) ? value : null;
    }
  }
  return null;
}

function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
