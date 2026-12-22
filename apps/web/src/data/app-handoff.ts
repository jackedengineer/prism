import { ANDROID_PACKAGE, AppCode, AUTH_REQUEST_HEADER } from "@prism/protocol";
import { API_URL } from "./config";
import { SignInError } from "./session";

/**
 * The page the phone app opens to sign in (`/app-sign-in`). The app passes a PKCE challenge
 * and its address; this page, signed in, asks the server for a one-time code for that address
 * and sends the browser there. The server decides which addresses are allowed.
 */
export interface Handoff {
  challenge: string;
  redirect: string;
}

export function parseHandoff(search: string): Handoff | null {
  const q = new URLSearchParams(search);
  const challenge = q.get("challenge");
  const redirect = q.get("redirect");
  if (!challenge || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return null;
  if (!redirect || redirect.length > 512) return null;
  return { challenge, redirect };
}

export async function handOff(
  h: Handoff,
  deps: {
    getToken: () => Promise<string>;
    fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
    userAgent?: string;
  },
): Promise<string> {
  const fetchImpl = deps.fetchImpl ?? ((url, init) => fetch(url, init));
  const res = await fetchImpl(`${API_URL}/v1/auth/app-code`, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      [AUTH_REQUEST_HEADER]: "1",
      Authorization: `Bearer ${await deps.getToken()}`,
    },
    body: JSON.stringify({ challenge: h.challenge, redirect: h.redirect }),
  });
  if (res.status === 403) throw new Error("not_allowed");
  if (res.status === 401) throw new Error("signed_out");
  if (!res.ok) throw new SignInError(res.status);
  const { code } = AppCode.parse(await res.json());
  return appAddressWith(h.redirect, { code }, deps.userAgent);
}

/**
 * The address that opens the app. Any Android app can claim `prism://`, so there the address
 * names our package, and Android opens that one or nothing. Apple's sign-in sheet returns only
 * to the app that opened it, and doesn't know Android's form. Anything that isn't clearly an
 * Apple device gets the strict form: Android tablets often call themselves a Linux computer.
 */
export function appAddressWith(
  redirect: string,
  params: Record<string, string>,
  userAgent: string = navigator.userAgent,
): string {
  const query = new URLSearchParams(params).toString();
  const address = `${redirect}${redirect.includes("?") ? "&" : "?"}${query}`;
  const ours = "prism://";
  if (!address.startsWith(ours) || /iPhone|iPad|iPod|Macintosh/.test(userAgent)) return address;
  return `intent://${address.slice(ours.length)}#Intent;scheme=prism;package=${ANDROID_PACKAGE};end`;
}
