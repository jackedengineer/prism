import type { AccountInfo } from "@prism/protocol";
import type { SessionStore } from "./session";

/**
 * Which account is signed in, kept on this browser so the app can say so at once and offline.
 * The server is asked again each time the app opens; this is only what it said last. It is
 * removed on signing out, and never shown to another account.
 */
export type Who = Pick<AccountInfo, "provider" | "email">;

const KEY = "prism.who";
const PROVIDERS: readonly string[] = ["google", "apple", "email", "dev"];

export function remember(storage: SessionStore, who: Who & { userId: string }): void {
  const { userId, provider, email } = who;
  storage.setItem(KEY, JSON.stringify({ userId, provider, email }));
}

export function remembered(storage: SessionStore, userId: string): Who | null {
  try {
    const v: unknown = JSON.parse(storage.getItem(KEY) ?? "null");
    if (typeof v !== "object" || v === null) return null;
    const { userId: id, provider, email } = v as Record<string, unknown>;
    if (id !== userId || typeof provider !== "string" || !PROVIDERS.includes(provider)) return null;
    if (email !== null && typeof email !== "string") return null;
    return { provider: provider as Who["provider"], email };
  } catch {
    return null;
  }
}

export function forget(storage: SessionStore): void {
  storage.removeItem(KEY);
}

/** What the account is called where it is shown. */
export function whoLabel(who: Who | null): string {
  if (!who) return "Signed in";
  return who.email ?? "Development account";
}

/** The letter in the account's round mark, when there is an address to take it from. */
export function initialOf(who: Who | null): string | null {
  const first = who?.email ? Array.from(who.email.trim())[0] : undefined;
  return first ? first.toLocaleUpperCase() : null;
}
