import {
  AppCodeRequest,
  AppRedeem,
  AppRefresh,
  type AppSession,
  type AuthSession,
} from "@prism/protocol";
import { authenticate, issueToken, TOKEN_TTL_SECONDS } from "../auth";
import type { AppEnv } from "../env";
import { fail } from "../http";
import { requireAuthRequest } from "./http";
import { type SessionPrincipal, withAccounts } from "./index";

/**
 * Phone sign-in and sessions. The web page, signed in, makes a one-time code for the app's
 * address; the app redeems it with its PKCE verifier. Apps keep their refresh token in the
 * phone's secure storage and send it in the body; there are no cookies here.
 */

/** From the signed-in web page: a code for the app at `redirect`. */
export async function appCode(request: Request, env: AppEnv, body: unknown): Promise<Response> {
  await requireAuthRequest(request, env);
  const me = await authenticate(request, env.AUTH_SECRET);
  const input = AppCodeRequest.parse(body);
  if (!isAllowedRedirect(input.redirect, env)) {
    throw fail("forbidden", "That app address isn't one of ours.");
  }
  const code = await withAccounts(env.ACCOUNTS.connectionString, (a) =>
    a.createAppCode({
      userId: me.userId,
      deviceId: me.deviceId,
      challenge: input.challenge,
      redirect: input.redirect,
    }),
  );
  return Response.json(code, { headers: { "Cache-Control": "no-store" } });
}

/** From the app: the code and verifier, for a session on this phone. */
export async function appRedeem(request: Request, env: AppEnv, body: unknown): Promise<Response> {
  await requireAuthRequest(request, env);
  const input = AppRedeem.parse(body);
  const s = await withAccounts(env.ACCOUNTS.connectionString, (a) => a.redeemAppCode(input));
  return appSessionResponse(env, s, s.refreshToken);
}

export async function appRefresh(request: Request, env: AppEnv, body: unknown): Promise<Response> {
  await requireAuthRequest(request, env);
  const { refreshToken } = AppRefresh.parse(body);
  const r = await withAccounts(env.ACCOUNTS.connectionString, (a) =>
    a.refresh(refreshToken, { reissue: true }),
  );
  if (!r.refreshToken) throw fail("unauthorized", "Please sign in again.", { action: "sign_in" });
  return appSessionResponse(env, r, r.refreshToken);
}

export async function appSignOut(request: Request, env: AppEnv, body: unknown): Promise<Response> {
  await requireAuthRequest(request, env);
  const { refreshToken } = AppRefresh.parse(body);
  await withAccounts(env.ACCOUNTS.connectionString, (a) => a.signOut(refreshToken));
  return new Response(null, { status: 204 });
}

/**
 * App addresses we hand codes to, listed per environment in APP_REDIRECTS (comma-separated).
 * An entry is an exact address, or a prefix ending in `*`. Only an exact entry may have a
 * query, and then with nothing added. Production lists only
 * `prism://auth`. Expo Go (`exp://`) will open any project a link names, so only exact
 * development addresses and our own Expo project's prefix may be listed, never a bare host.
 */
export function isAllowedRedirect(redirect: string, env: Pick<AppEnv, "APP_REDIRECTS">) {
  if (/[\s\\#]/.test(redirect)) return false;
  const [address] = redirect.split("?");
  if (redirect !== "prism://auth" && !/^exp:\/\/[^/]+(\/.*)?\/--\/auth$/.test(address ?? ""))
    return false;
  const entries = (env.APP_REDIRECTS ?? "prism://auth")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return entries.some((e) =>
    e.endsWith("*")
      ? e.length > 12 && !redirect.includes("?") && redirect.startsWith(e.slice(0, -1))
      : e === redirect,
  );
}

async function appSessionResponse(
  env: AppEnv,
  p: SessionPrincipal,
  refreshToken: string,
): Promise<Response> {
  const now = Date.now();
  const [workspaceId] = p.workspaceIds;
  if (!workspaceId) throw fail("unauthorized", "Please sign in again.", { action: "sign_in" });
  const session: AuthSession = {
    token: await issueToken(
      env.AUTH_SECRET,
      {
        userId: p.userId,
        deviceId: p.deviceId,
        workspaceIds: p.workspaceIds,
        blocked: p.blocked,
      },
      now,
    ),
    expiresAt: Math.floor(now / 1000) * 1000 + TOKEN_TTL_SECONDS * 1000,
    userId: p.userId,
    deviceId: p.deviceId,
    workspaceId,
    workspaceIds: p.workspaceIds,
  };
  const body: AppSession = { ...session, refreshToken };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
