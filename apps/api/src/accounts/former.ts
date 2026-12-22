import type { IdentityProvider } from "./index";

/** Scrambles a sign-in identity so it can be recognised again but not read back. */
export type IdentityKey = (provider: IdentityProvider, subject: string) => Promise<string>;

/** Keyed with the Worker's secret, so a copy of the database can't be checked against guesses. */
export function identityKey(secret: string): IdentityKey {
  return async (provider, subject) => {
    const text = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      text.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const mac = await crypto.subtle.sign("HMAC", key, text.encode(`former ${provider} ${subject}`));
    return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  };
}

export const utcDay = (at: Date | number): string => new Date(at).toISOString().slice(0, 10);
