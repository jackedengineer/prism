import { AppSession, AUTH_REQUEST_HEADER, ErrorResponse } from "@prism/protocol";

/**
 * Who is signed in on this phone. Sign-in goes through our web page in the system browser
 * (PKCE, see protocol/auth.ts). The refresh token lives in the phone's secure storage; the
 * short access token only in memory. Account and device ids are not secret, but are kept in
 * the same store so one wipe forgets them together.
 */
export interface Account {
  userId: string;
  deviceId: string;
  workspaceId: string;
}

export type SignedOutReason = "signed_out" | "account_deleted";

export class SignedOutError extends Error {
  constructor() {
    super("Signed out");
    this.name = "SignedOutError";
  }
}

export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Opens `url` in an in-app browser session and waits for it to return to `redirect`. */
export type AuthBrowser = (
  url: string,
  redirect: string,
) => Promise<{ type: "success"; url: string } | { type: string }>;

export interface PkceCrypto {
  random(bytes: number): Uint8Array;
  /** SHA-256 of `text`, base64url without padding. */
  sha256(text: string): Promise<string>;
}

/** Web Crypto, where the platform has it (tests in Node). Phones pass expo-crypto. */
export const webCrypto: PkceCrypto = {
  random: (n) => crypto.getRandomValues(new Uint8Array(n)),
  sha256: async (text) =>
    base64url(
      new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))),
    ),
};

export interface PhoneSessionOptions {
  apiUrl: string;
  webUrl: string;
  /** This build's address for the browser to return to: prism://auth, or Expo Go's. */
  redirect: string;
  platform: "ios" | "android";
  secrets: SecretStore;
  browser: AuthBrowser;
  crypto?: PkceCrypto;
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

const REFRESH_KEY = "prism.refresh";
const ACCOUNT_KEY = "prism.account";
/** Kept across sign-outs, so signing in again on this phone keeps its device. */
const DEVICE_KEY = "prism.device";
/** An account whose copy on this phone still has to be erased: see `erase`. */
const ERASE_KEY = "prism.erase";
const REFRESH_MARGIN_MS = 60_000;
/**
 * React Native on Android waits forever on a connection that has gone quiet, and everything
 * that needs a token would wait with it. Well inside the time the server still accepts the
 * token this request used (APP_SESSION_GRACE_MS), so trying again is safe.
 */
const TIMEOUT_MS = 30_000;

export class PhoneSession {
  private token: { value: string; expiresAt: number } | null = null;
  private inflight: Promise<string> | null = null;
  private readonly signedOut = new Set<(why: SignedOutReason) => void>();
  private readonly crypto: PkceCrypto;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly opts: PhoneSessionOptions) {
    this.crypto = opts.crypto ?? webCrypto;
    this.fetchImpl = opts.fetchImpl ?? ((...a) => fetch(...a));
    this.now = opts.now ?? Date.now;
  }

  /** The signed-in account, or null. Known without the network. */
  async account(): Promise<Account | null> {
    if (!(await this.opts.secrets.get(REFRESH_KEY))) return null;
    const raw = await this.opts.secrets.get(ACCOUNT_KEY);
    try {
      const a = raw ? (JSON.parse(raw) as Partial<Account>) : null;
      if (a?.userId && a.deviceId && a.workspaceId) {
        return { userId: a.userId, deviceId: a.deviceId, workspaceId: a.workspaceId };
      }
    } catch {
      // Unreadable: treat as signed out.
    }
    return null;
  }

  /** Signs in through the web page. Null when the person cancels or the page says no. */
  async signIn(): Promise<Account | null> {
    const verifier = base64url(this.crypto.random(48));
    const challenge = await this.crypto.sha256(verifier);
    const { redirect } = this.opts;
    const page = new URL("/app-sign-in", this.opts.webUrl);
    page.searchParams.set("challenge", challenge);
    page.searchParams.set("redirect", redirect);

    const result = await this.opts.browser(page.toString(), redirect);
    if (result.type !== "success" || !("url" in result)) return null;
    const code = new URL(result.url).searchParams.get("code");
    if (!code) return null;

    const deviceId = await this.opts.secrets.get(DEVICE_KEY);
    const res = await this.post("/v1/auth/app-redeem", {
      code,
      verifier,
      redirect,
      platform: this.opts.platform,
      ...(deviceId ? { deviceId } : {}),
    });
    if (!res.ok) throw new SignInError(res.status);
    const s = AppSession.parse(await res.json());
    const account = { userId: s.userId, deviceId: s.deviceId, workspaceId: s.workspaceId };
    await this.opts.secrets.set(ACCOUNT_KEY, JSON.stringify(account));
    await this.opts.secrets.set(DEVICE_KEY, s.deviceId);
    // Back before the old copy was erased: it is theirs, and in use again.
    if ((await this.opts.secrets.get(ERASE_KEY)) === s.userId) {
      await this.opts.secrets.remove(ERASE_KEY);
    }
    await this.keep(s);
    return account;
  }

  /** A token with at least a minute left. Concurrent callers share one refresh. */
  async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt - this.now() > REFRESH_MARGIN_MS)
      return this.token.value;
    this.inflight ??= this.refresh().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  /** Forget the cached token, for example after the server said it expired. */
  invalidate(): void {
    this.token = null;
  }

  /** Ends the session on the server (best effort when offline) and on this phone. */
  async signOut(): Promise<void> {
    const refreshToken = await this.opts.secrets.get(REFRESH_KEY);
    try {
      if (refreshToken) await this.post("/v1/auth/app-sign-out", { refreshToken });
    } catch {
      // Offline: the token expires on its own, and is gone from this phone below.
    } finally {
      await this.forget("signed_out");
    }
  }

  /** The account is gone, deleted here or on another device: nothing of it stays here. */
  async accountDeleted(): Promise<void> {
    await this.opts.secrets.remove(DEVICE_KEY);
    await this.forget("account_deleted");
  }

  /** Erases this account's copy with `wipe`, and remembers that it must until it has worked. */
  async erase(userId: string, wipe: () => Promise<void>): Promise<void> {
    await this.opts.secrets.set(ERASE_KEY, userId);
    await wipe();
    await this.opts.secrets.remove(ERASE_KEY);
  }

  /** An account that left this phone while its copy couldn't be erased, or null. */
  async unerased(): Promise<string | null> {
    const userId = await this.opts.secrets.get(ERASE_KEY);
    return userId && userId !== (await this.account())?.userId ? userId : null;
  }

  onSignedOut(fn: (why: SignedOutReason) => void): () => void {
    this.signedOut.add(fn);
    return () => this.signedOut.delete(fn);
  }

  private async refresh(): Promise<string> {
    const refreshToken = await this.opts.secrets.get(REFRESH_KEY);
    if (!refreshToken) throw new SignedOutError();
    const res = await this.post("/v1/auth/app-refresh", { refreshToken });
    if (res.status === 401) {
      const said = ErrorResponse.safeParse(await res.json().catch(() => null));
      if (said.data?.error.code === "account_deleted") await this.accountDeleted();
      else await this.forget("signed_out");
      throw new SignedOutError();
    }
    if (!res.ok) throw new Error(`refresh failed: ${res.status}`);
    return this.keep(AppSession.parse(await res.json()));
  }

  private async post(path: string, body: Record<string, unknown>): Promise<Response> {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("The server took too long to answer."));
        stop.abort();
      }, this.opts.timeoutMs ?? TIMEOUT_MS);
    });
    const sent = this.fetchImpl(`${this.opts.apiUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", [AUTH_REQUEST_HEADER]: "1" },
      body: JSON.stringify(body),
      signal: stop.signal,
    });
    try {
      return await Promise.race([sent, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async keep(s: AppSession): Promise<string> {
    await this.opts.secrets.set(REFRESH_KEY, s.refreshToken);
    this.token = { value: s.token, expiresAt: s.expiresAt };
    return s.token;
  }

  private async forget(why: SignedOutReason): Promise<void> {
    const had = (await this.account()) !== null;
    this.token = null;
    await this.opts.secrets.remove(REFRESH_KEY);
    await this.opts.secrets.remove(ACCOUNT_KEY);
    if (had) for (const fn of this.signedOut) fn(why);
  }
}

export class SignInError extends Error {
  constructor(readonly status: number) {
    super(`sign-in failed: ${status}`);
    this.name = "SignInError";
  }
}

export function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
