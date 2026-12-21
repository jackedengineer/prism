/** Where the API lives. Set VITE_API_URL for anything but local development. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

export function socketUrl(path: string): string {
  const u = new URL(path, API_URL);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  return u.toString();
}
