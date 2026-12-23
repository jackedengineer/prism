import { z } from "zod";
import { Id } from "./ids";

/**
 * Sign-in and session refresh (staging plan, tasks 2 and 3). The web app keeps its refresh
 * token in an HttpOnly cookie, so these bodies never carry it.
 */

/** Every auth POST carries this header, which a cross-site form or image can't send. */
export const AUTH_REQUEST_HEADER = "X-Prism-Request";

export const GoogleSignIn = z.object({
  /** The ID token from Google Identity Services. */
  credential: z.string().min(1).max(4096),
  deviceId: Id.optional(),
});
export type GoogleSignIn = z.infer<typeof GoogleSignIn>;

/** Development only: signs in as a made-up person through the real session code. */
export const DevSignIn = z.object({
  subject: z.string().min(1).max(64).optional(),
  deviceId: Id.optional(),
});
export type DevSignIn = z.infer<typeof DevSignIn>;

export const AuthNonce = z.object({ nonce: z.string().regex(/^[0-9a-f]{64}$/) });
export type AuthNonce = z.infer<typeof AuthNonce>;

export const AuthSession = z.object({
  /** A short-lived access token for the API and sync socket. */
  token: z.string(),
  /** When `token` stops working, in ms since the epoch. */
  expiresAt: z.number().int(),
  userId: Id,
  deviceId: Id,
  /** The personal workspace, opened by default. */
  workspaceId: Id,
  workspaceIds: z.array(Id).min(1).max(50),
});
export type AuthSession = z.infer<typeof AuthSession>;

// Phone sign-in. The app can't run Google's web button, so it opens our sign-in page in the
// system browser with a PKCE challenge (RFC 7636, S256). The page, signed in, asks for a
// one-time code for the app's address and hands it over; the app redeems it with the verifier.

/** base64url, as PKCE uses: a SHA-256 digest is 43 characters. */
const Challenge = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
/** PKCE verifier: 43 to 128 unreserved characters. */
const Verifier = z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/);
/** Where the browser hands the code back to the app, for example prism://auth. */
const AppRedirect = z.string().min(8).max(512);
/** Our refresh tokens: 32 random bytes, base64url. */
const RefreshToken = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);

export const AppCodeRequest = z.object({ challenge: Challenge, redirect: AppRedirect });
export type AppCodeRequest = z.infer<typeof AppCodeRequest>;

export const AppCode = z.object({
  code: z.string(),
  /** When the code stops working, in ms since the epoch. */
  expiresAt: z.number().int(),
});
export type AppCode = z.infer<typeof AppCode>;

export const AppRedeem = z.object({
  code: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  verifier: Verifier,
  redirect: AppRedirect,
  platform: z.enum(["ios", "android"]),
  /** This phone's device, when it was signed in before. */
  deviceId: Id.optional(),
});
export type AppRedeem = z.infer<typeof AppRedeem>;

/** A session for an app: like the web's, with the refresh token in the body, not a cookie. */
export const AppSession = AuthSession.extend({ refreshToken: RefreshToken });
export type AppSession = z.infer<typeof AppSession>;

/** Refresh or sign out with the token the app keeps in its secure storage. */
export const AppRefresh = z.object({ refreshToken: RefreshToken });
export type AppRefresh = z.infer<typeof AppRefresh>;

/** `GET /v1/account`: which account this is, for Settings and before deleting it. */
export const AccountInfo = z.object({
  provider: z.enum(["google", "apple", "email", "dev"]),
  email: z.string().nullable(),
  /** When the account was made, in ms since the epoch. */
  createdAt: z.number().int(),
});
export type AccountInfo = z.infer<typeof AccountInfo>;

/**
 * `GET /v1/workspaces/:id/allowance`: what today's answers have cost against the day's limit.
 * `spentMicros` counts an answer still being written at the most it can cost, as the limit does,
 * so it can fall when that answer ends. The day is a UTC day; `resetsAt` is when it ends.
 */
export const Allowance = z.object({
  spentMicros: z.number().int().nonnegative(),
  limitMicros: z.number().int().nonnegative(),
  /** In ms since the epoch. */
  resetsAt: z.number().int(),
});
export type Allowance = z.infer<typeof Allowance>;

/**
 * `DELETE /v1/account`. The account is gone in both cases. "deleting" means some of its content
 * is still being erased, which finishes within a day without anyone doing anything.
 */
export const AccountDeletion = z.object({ status: z.enum(["deleted", "deleting"]) });
export type AccountDeletion = z.infer<typeof AccountDeletion>;
