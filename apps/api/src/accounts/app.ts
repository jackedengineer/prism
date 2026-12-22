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
    a.createAppCode({ userId: me.userId, challenge: input.challenge, redirect: input.redirect }),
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
 * App addresses we hand codes to. `prism://auth` is the app itself. `exp://…/--/auth` is Expo
 * Go, which any developer can point anywhere, so it is allowed only where
 * APP_REDIRECT_SCHEMES lists it (development and staging, never production).
 */
export function isAllowedRedirect(redirect: string, env: Pick<AppEnv, "APP_REDIRECT_SCHEMES">) {
  const schemes = (env.APP_REDIRECT_SCHEMES ?? "prism").split(",").map((s) => s.trim());
  if (/[\s\\]/.test(redirect)) return false;
  let url: URL;
  try {
    url = new URL(redirect);
  } catch {
    return false;
  }
  const scheme = url.protocol.slice(0, -1);
  if (!schemes.includes(scheme)) return false;
  if (scheme === "prism") return redirect === "prism://auth";
  if (scheme === "exp")
    return url.search === "" && url.hash === "" && redirect.endsWith("/--/auth");
  return false;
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
      { userId: p.userId, deviceId: p.deviceId, workspaceIds: p.workspaceIds },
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
