import { Id } from "@prism/protocol";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { fail } from "./http";

const ISSUER = "prism";
const AUDIENCE = "prism-api";
export const TOKEN_TTL_SECONDS = 15 * 60;
/** Browsers can't set headers on sockets, so the token rides in a subprotocol, never the URL. */
export const SOCKET_PROTOCOL = "prism.v1";
const AUTH_PROTOCOL_PREFIX = "prism.auth.";

export interface Principal {
  userId: string;
  deviceId: string;
  workspaceIds: string[];
  /** When the token stops being valid, in ms since the epoch. A socket gets nothing after it and closes on its next frame. */
  expiresAt?: number;
  /** Blocked for abuse: may read, but gets no new answers. Takes effect with the next token. */
  blocked?: boolean;
}

const Claims = z.object({
  sub: Id,
  did: Id,
  wss: z.array(Id).min(1).max(50),
  exp: z.number(),
  blk: z.boolean().optional(),
});

function key(secret: string): Uint8Array {
  if (secret.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
}

export async function issueToken(
  secret: string,
  p: Principal,
  now = Date.now(),
  ttlSeconds = TOKEN_TTL_SECONDS,
): Promise<string> {
  return new SignJWT({
    did: p.deviceId,
    wss: p.workspaceIds,
    ...(p.blocked ? { blk: true } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(p.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor(now / 1000) + ttlSeconds)
    .sign(key(secret));
}

export async function verifyToken(secret: string, token: string): Promise<Principal> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["HS256"],
    });
    const c = Claims.parse(payload);
    return {
      userId: c.sub,
      deviceId: c.did,
      workspaceIds: c.wss,
      expiresAt: c.exp * 1000,
      blocked: c.blk ?? false,
    };
  } catch {
    throw fail("unauthorized", "Please sign in again.", { action: "sign_in" });
  }
}

/** Reads the bearer token from the Authorization header or the socket subprotocol list. */
export function tokenFrom(request: Request): string | null {
  const auth = request.headers.get("Authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();
  const protocols = request.headers.get("Sec-WebSocket-Protocol") ?? "";
  for (const p of protocols.split(",")) {
    const v = p.trim();
    if (v.startsWith(AUTH_PROTOCOL_PREFIX)) return v.slice(AUTH_PROTOCOL_PREFIX.length);
  }
  return null;
}

export function socketProtocols(token: string): string[] {
  return [SOCKET_PROTOCOL, `${AUTH_PROTOCOL_PREFIX}${token}`];
}

export async function authenticate(request: Request, secret: string): Promise<Principal> {
  const token = tokenFrom(request);
  if (!token) throw fail("unauthorized", "Please sign in.", { action: "sign_in" });
  return verifyToken(secret, token);
}

export function requireWorkspace(p: Principal, workspaceId: string): void {
  if (!p.workspaceIds.includes(workspaceId)) {
    // Same answer as a missing workspace, so ids can't be probed.
    throw fail("not_found", "That workspace doesn't exist.");
  }
}
