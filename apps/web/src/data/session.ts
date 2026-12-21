import { API_URL } from "./config";

/**
 * Who this browser is. Development sign-in only: the real one arrives in Phase 1 and replaces
 * `signIn` and `fetchToken`; everything else reads the session through `getToken`.
 */
export interface Session {
  userId: string;
  deviceId: string;
  workspaceId: string;
}

const KEY = "prism.session";
/** Fetch a new token when the current one has less than this left. */
const REFRESH_MARGIN_MS = 60_000;

export interface SessionStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface TokenResponse extends Session {
  token: string;
}

export class SessionManager {
  private token: { value: string; expiresAt: number } | null = null;
  private inflight: Promise<string> | null = null;

  constructor(
    private readonly storage: SessionStore = localStorage,
    private readonly fetchImpl: typeof fetch = (...a) => fetch(...a),
    private readonly now: () => number = Date.now,
  ) {}

  /** The stored session, or a new development one. */
  async session(): Promise<Session> {
    const stored = this.read();
    if (stored) return stored;
    const res = await this.request({});
    const s = { userId: res.userId, deviceId: res.deviceId, workspaceId: res.workspaceId };
    this.storage.setItem(KEY, JSON.stringify(s));
    this.keep(res.token);
    return s;
  }

  /** A token with at least a minute left. Concurrent callers share one request. */
  async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt - this.now() > REFRESH_MARGIN_MS)
      return this.token.value;
    this.inflight ??= (async () => {
      try {
        const s = await this.session();
        if (this.token && this.token.expiresAt - this.now() > REFRESH_MARGIN_MS)
          return this.token.value;
        const res = await this.request(s);
        return this.keep(res.token);
      } finally {
        this.inflight = null;
      }
    })();
    return this.inflight;
  }

  /** Forget the cached token, for example after the server said it expired. */
  invalidate(): void {
    this.token = null;
  }

  private read(): Session | null {
    const raw = this.storage.getItem(KEY);
    if (!raw) return null;
    try {
      const s = JSON.parse(raw) as Partial<Session>;
      if (s.userId && s.deviceId && s.workspaceId) {
        return { userId: s.userId, deviceId: s.deviceId, workspaceId: s.workspaceId };
      }
    } catch {
      // Unreadable: start a new session.
    }
    return null;
  }

  private async request(body: Partial<Session>): Promise<TokenResponse> {
    const res = await this.fetchImpl(`${API_URL}/dev/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`sign-in failed: ${res.status}`);
    return (await res.json()) as TokenResponse;
  }

  private keep(token: string): string {
    this.token = { value: token, expiresAt: expiryOf(token) };
    return token;
  }
}

/** Reads `exp` from a JWT without verifying it; the server verifies. */
export function expiryOf(token: string): number {
  const part = token.split(".")[1];
  if (!part) return 0;
  try {
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    const exp = (JSON.parse(json) as { exp?: number }).exp;
    return typeof exp === "number" ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}
