import { AUTH_REQUEST_HEADER, AuthNonce, AuthSession, ErrorResponse } from "@prism/protocol";
import { API_URL } from "./config";

/**
 * Who is signed in on this browser. The refresh token is an HttpOnly cookie that scripts can't
 * read; this keeps only the short access token, in memory. What is stored (account and device
 * ids) is not secret, and lets the app open offline.
 */
export interface Account {
  userId: string;
  deviceId: string;
  workspaceId: string;
}

/** `switched`: this browser is signed in as someone else now. This page must start again. */
export type SignedOutReason = "signed_out" | "account_deleted" | "switched";

/** The session ended on the server (signed out elsewhere, expired, or revoked). */
export class SignedOutError extends Error {
  constructor() {
    super("Signed out");
    this.name = "SignedOutError";
  }
}

export interface SessionStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const ACCOUNT_KEY = "prism.account";
/** Kept across sign-outs, so the same person signing in again gets the same device. */
const DEVICE_KEY = "prism.device";
/** An account whose copy on this browser still has to be erased: see `erase`. */
const ERASE_KEY = "prism.erase";
/** Fetch a new token when the current one has less than this left. */
const REFRESH_MARGIN_MS = 60_000;
const ERASE_LIMIT_MS = 5_000;
/** Tabs refresh one at a time, so each sends the cookie the one before it received. */
const REFRESH_LOCK = "prism-auth-refresh";

export interface SessionOptions {
  storage?: SessionStore;
  fetchImpl?: typeof fetch;
  now?: () => number;
  withLock?: <T>(fn: () => Promise<T>) => Promise<T>;
}

export class SessionManager {
  private token: { value: string; expiresAt: number } | null = null;
  private inflight: Promise<string> | null = null;
  /** Who this page is for. Another tab can sign in as someone else at any time. */
  private userId: string | null;
  private readonly signedOut = new Set<(why: SignedOutReason) => void>();
  private readonly deleted = new Set<() => Promise<void>>();
  private readonly storage: SessionStore;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly withLock: <T>(fn: () => Promise<T>) => Promise<T>;

  constructor(opts: SessionOptions = {}) {
    this.storage = opts.storage ?? localStorage;
    this.fetchImpl = opts.fetchImpl ?? ((...a) => fetch(...a));
    this.now = opts.now ?? Date.now;
    this.withLock = opts.withLock ?? ((fn) => navigator.locks.request(REFRESH_LOCK, () => fn()));
    this.userId = this.account()?.userId ?? null;
  }

  /** The signed-in account, or null. Known without the network. */
  account(): Account | null {
    const raw = this.storage.getItem(ACCOUNT_KEY);
    if (!raw) return null;
    try {
      const a = JSON.parse(raw) as Partial<Account>;
      if (a.userId && a.deviceId && a.workspaceId) {
        return { userId: a.userId, deviceId: a.deviceId, workspaceId: a.workspaceId };
      }
    } catch {
      // Unreadable: treat as signed out.
    }
    return null;
  }

  /** A nonce for Google's ID token, tied to this browser by a cookie the server set. */
  async googleNonce(): Promise<string> {
    const res = await this.fetchImpl(`${API_URL}/v1/auth/nonce`, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`nonce failed: ${res.status}`);
    return AuthNonce.parse(await res.json()).nonce;
  }

  signInWithGoogle(credential: string): Promise<Account> {
    return this.signIn("/v1/auth/google", { credential, ...this.device() });
  }

  /** Development builds only; the server refuses it anywhere else. */
  signInForDevelopment(): Promise<Account> {
    return this.signIn("/dev/sign-in", this.device());
  }

  /** A token with at least a minute left. Concurrent callers share one request. */
  async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt - this.now() > REFRESH_MARGIN_MS)
      return this.token.value;
    if (!this.account()) throw new SignedOutError();
    if (this.changedElsewhere()) throw this.switched();
    this.inflight ??= this.withLock(async () => {
      const res = await this.post("/v1/auth/refresh", {});
      if (res.status === 401) {
        const said = ErrorResponse.safeParse(await res.json().catch(() => null));
        if (said.data?.error.code === "account_deleted") await this.accountDeleted();
        else this.forget("signed_out");
        throw new SignedOutError();
      }
      if (!res.ok) throw new Error(`refresh failed: ${res.status}`);
      const s = AuthSession.parse(await res.json());
      if (s.userId !== this.userId) {
        // The cookie is what counts: this browser is theirs now, whatever was stored.
        this.remember(s);
        throw this.switched();
      }
      return this.keep(s);
    }).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  /** Forget the cached token, for example after the server said it expired. */
  invalidate(): void {
    this.token = null;
  }

  /** Ends the session on the server (best effort when offline) and here. */
  async signOut(): Promise<void> {
    try {
      await this.post("/v1/auth/sign-out", {});
    } finally {
      this.forget("signed_out");
    }
  }

  /** The account is gone, deleted here or on another device: erase what this browser holds. */
  async accountDeleted(): Promise<void> {
    const erasing = this.erase(async () => {
      await Promise.all([...this.deleted].map((erase) => erase()));
    });
    // A database that won't answer must not keep someone in an account that no longer exists.
    // What is left is erased at the next start (`unerased`).
    const late = new Promise((r) => setTimeout(r, ERASE_LIMIT_MS));
    await Promise.race([erasing.catch(() => {}), late]);
    this.storage.removeItem(DEVICE_KEY);
    // The server keeps the dead cookie until now, so that an erase cut off before this point
    // is asked for again. This clears it.
    void this.post("/v1/auth/sign-out", {}).catch(() => {});
    this.forget("account_deleted");
  }

  /**
   * Erases this account's copy on this browser with `wipe`, and remembers that it must until
   * it has worked.
   */
  async erase(wipe: () => Promise<void>, userId = this.userId): Promise<void> {
    if (userId) this.storage.setItem(ERASE_KEY, userId);
    await wipe();
    this.storage.removeItem(ERASE_KEY);
  }

  /** An account that left this browser while its copy couldn't be erased, or null. */
  unerased(): string | null {
    const userId = this.storage.getItem(ERASE_KEY);
    return userId && userId !== this.account()?.userId ? userId : null;
  }

  /** Another tab signed out, or signed in as someone else. */
  changedElsewhere(): boolean {
    return this.userId !== null && this.account()?.userId !== this.userId;
  }

  /** `erase` runs before the account is forgotten, so a closing tab can't cut it short. */
  onAccountDeleted(erase: () => Promise<void>): void {
    this.deleted.add(erase);
  }

  onSignedOut(fn: (why: SignedOutReason) => void): () => void {
    this.signedOut.add(fn);
    return () => this.signedOut.delete(fn);
  }

  private async signIn(path: string, body: Record<string, unknown>): Promise<Account> {
    const res = await this.post(path, body);
    if (!res.ok) throw new SignInError(res.status);
    const s = AuthSession.parse(await res.json());
    this.userId = s.userId;
    // Back before the old copy was erased: it is theirs, and in use again.
    if (this.storage.getItem(ERASE_KEY) === s.userId) this.storage.removeItem(ERASE_KEY);
    this.keep(s);
    return this.remember(s);
  }

  private remember(s: AuthSession): Account {
    const account = { userId: s.userId, deviceId: s.deviceId, workspaceId: s.workspaceId };
    this.storage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    this.storage.setItem(DEVICE_KEY, s.deviceId);
    return account;
  }

  private switched(): SignedOutError {
    this.token = null;
    for (const fn of this.signedOut) fn("switched");
    return new SignedOutError();
  }

  private device(): { deviceId?: string } {
    const id = this.storage.getItem(DEVICE_KEY);
    return id ? { deviceId: id } : {};
  }

  private post(path: string, body: Record<string, unknown>): Promise<Response> {
    return this.fetchImpl(`${API_URL}${path}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", [AUTH_REQUEST_HEADER]: "1" },
      body: JSON.stringify(body),
    });
  }

  private keep(s: AuthSession): string {
    this.token = { value: s.token, expiresAt: s.expiresAt };
    return s.token;
  }

  private forget(why: SignedOutReason): void {
    const had = this.account() !== null;
    this.token = null;
    this.userId = null;
    this.storage.removeItem(ACCOUNT_KEY);
    if (had) for (const fn of this.signedOut) fn(why);
  }
}

export class SignInError extends Error {
  constructor(readonly status: number) {
    super(`sign-in failed: ${status}`);
    this.name = "SignInError";
  }
}
