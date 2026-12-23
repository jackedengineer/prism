import type { Carried } from "@prism/client";

/**
 * Signing in on Google's own page, and coming back (ADR 0008). Google's button signs in
 * through a pop-up window, which Google says can't be relied on on an iPhone or iPad, in
 * Safari or in the sign-in browser the phone app opens. There the whole page goes to Google
 * and returns here with an ID token after the #: the same token the button gives, checked by
 * the server in the same way, with the same nonce tying it to this browser.
 */
export const GOOGLE_RETURN_PATH = "/google-return";

const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
/** This tab's note of what it asked Google, read once when Google answers. */
const PENDING_KEY = "prism.google";
/** As long as the server keeps the nonce. */
const PENDING_MS = 10 * 60_000;

interface Pending {
  state: string;
  next: string;
  at: number;
  carried?: Carried;
}

export type GoogleReturn =
  | { credential: string; next: string; carried: Carried | null }
  /** Back without a token: they said no at Google, or Google answered with an error. */
  | { credential: null; next: string; carried: Carried | null; cancelled: boolean };

/** An iPhone or iPad. An iPad calls itself a Mac; a Mac has no touch screen. */
export function needsGoogleRedirect(
  nav: Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints"> = navigator,
): boolean {
  return (
    /iPhone|iPad|iPod/.test(nav.userAgent) ||
    (nav.platform === "MacIntel" && nav.maxTouchPoints > 1)
  );
}

/**
 * The address of Google's sign-in page for this client, after noting in this tab what was
 * asked: a state only this tab knows, where to go on to afterwards, and what was typed.
 */
export function leaveForGoogle(o: {
  clientId: string;
  /** From the server, which keeps its other half in a cookie. */
  nonce: string;
  origin: string;
  /** This page: its path and query. */
  next: string;
  carried: Carried | null;
  storage: Storage;
  now?: number;
  random?: () => string;
}): string {
  const state = (o.random ?? randomState)();
  const pending: Pending = {
    state,
    next: o.next,
    at: o.now ?? Date.now(),
    ...(o.carried ? { carried: o.carried } : {}),
  };
  o.storage.setItem(PENDING_KEY, JSON.stringify(pending));
  const url = new URL(AUTHORIZE);
  url.search = new URLSearchParams({
    client_id: o.clientId,
    redirect_uri: `${o.origin}${GOOGLE_RETURN_PATH}`,
    response_type: "id_token",
    scope: "openid email",
    nonce: o.nonce,
    state,
    prompt: "select_account",
  }).toString();
  return url.toString();
}

/**
 * What Google answered, if it is the answer to what this tab asked. Null for anything else:
 * no note, a note too old to use, or a state that isn't ours (someone else's link to this
 * address). The note is spent either way, so an answer works once.
 */
export function takeGoogleReturn(
  answer: string,
  storage: Storage,
  now: number = Date.now(),
): GoogleReturn | null {
  const raw = storage.getItem(PENDING_KEY);
  storage.removeItem(PENDING_KEY);
  if (!raw) return null;
  let pending: Partial<Pending>;
  try {
    pending = JSON.parse(raw) as Partial<Pending>;
  } catch {
    return null;
  }
  const q = new URLSearchParams(answer.replace(/^[#?]/, ""));
  if (typeof pending.state !== "string" || q.get("state") !== pending.state) return null;
  if (typeof pending.at !== "number" || now - pending.at > PENDING_MS) return null;
  // Only ever a page of ours.
  const next =
    typeof pending.next === "string" && /^\/(?![/\\])/.test(pending.next) ? pending.next : "/";
  const carried = pending.carried ?? null;
  const credential = q.get("id_token");
  if (credential) return { credential, next, carried };
  return { credential: null, next, carried, cancelled: q.get("error") === "access_denied" };
}

function randomState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
