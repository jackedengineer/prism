import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";
import { z } from "zod";
import { fail } from "../http";

/**
 * Checks a Google ID token the way Google documents: signature from Google's published keys,
 * issuer, audience (one of our client IDs), expiry, and our nonce, which ties the token to the
 * browser that asked for it. Only `sub` identifies the person; email is kept for support.
 * https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
 */

const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
/** Cached for the life of the isolate; jose refetches when Google rotates keys. */
const GOOGLE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

const Claims = z.object({
  sub: z.string().min(1).max(255),
  nonce: z.string(),
  email: z.string().max(320).optional(),
  email_verified: z.boolean().optional(),
});

export interface GoogleIdentity {
  subject: string;
  email: string | null;
  emailVerified: boolean;
}

export async function verifyGoogleIdToken(
  token: string,
  opts: { clientIds: string[]; nonce: string; keys?: JWTVerifyGetKey },
): Promise<GoogleIdentity> {
  const refused = () =>
    fail("unauthorized", "Google sign-in didn't work. Please try again.", {
      action: "sign_in",
    });
  if (opts.clientIds.length === 0) throw fail("unavailable", "Google sign-in isn't set up.");
  let claims: z.infer<typeof Claims>;
  try {
    const { payload } = await jwtVerify(token, opts.keys ?? GOOGLE_KEYS, {
      issuer: ISSUERS,
      audience: opts.clientIds,
      algorithms: ["RS256"],
      clockTolerance: 30,
    });
    claims = Claims.parse(payload);
  } catch {
    throw refused();
  }
  if (!timingSafeEqual(claims.nonce, opts.nonce)) throw refused();
  return {
    subject: claims.sub,
    email: claims.email ?? null,
    emailVerified: claims.email_verified === true,
  };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
