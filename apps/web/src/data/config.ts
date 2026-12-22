/**
 * Where the API lives. The web app and API share one origin (staging routes `/v1/*` to the
 * API Worker; local development proxies it), so this is empty unless VITE_API_URL says
 * otherwise. Same origin is what lets the session cookie be `__Host-` and `SameSite=Strict`.
 */
export const API_URL: string = import.meta.env.VITE_API_URL ?? "";

/**
 * Where errors are sent (Sentry); nowhere without it. Browser tests name a stand-in, which
 * only a build with development sign-in reads.
 */
export const SENTRY_DSN: string | undefined =
  import.meta.env.VITE_SENTRY_DSN ||
  (import.meta.env.VITE_DEV_SIGN_IN === "1"
    ? (globalThis as { prismTestSentryDsn?: string }).prismTestSentryDsn
    : undefined);

export function socketUrl(path: string): string {
  const u = new URL(path, API_URL || location.origin);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  return u.toString();
}
