/**
 * Where this build talks to. One host serves the web app and the API (`/v1/*`), as on
 * staging. Set EXPO_PUBLIC_PRISM_URL for local development, e.g. http://192.168.1.2:8787.
 */
export const PRISM_URL: string =
  process.env.EXPO_PUBLIC_PRISM_URL ?? "https://prism-staging.jacked.dev";

export function socketUrl(path: string): string {
  const u = new URL(path, PRISM_URL);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  return u.toString();
}
