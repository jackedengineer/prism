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
