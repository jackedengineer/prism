import pg from "pg";
import { uuidv7 } from "uuidv7";
import { fail } from "../http";

/**
 * Accounts and sessions in Postgres (architecture D5). Who someone is lives here; their
 * threads live in Durable Objects. Refresh tokens are 32 random bytes; only their SHA-256 is
 * stored. Each use rotates the token. The one before stays valid for a few seconds so two tabs
 * refreshing at once don't sign each other out; after that, seeing it again means it was
 * copied, so the whole session is revoked.
 */

export type IdentityProvider = "google" | "apple" | "email" | "dev";
export type Platform = "web" | "ios" | "android";

/** How long the token before the current one is still accepted. */
export const SESSION_GRACE_MS = 10_000;
/** A session ends after this long without a refresh. */
export const SESSION_IDLE_MS = 30 * 24 * 3600 * 1000;

export interface SignInInput {
  provider: IdentityProvider;
  /** The provider's stable id for the person, such as Google's `sub`. */
  subject: string;
  email?: string | null;
  emailVerified?: boolean;
  platform: Platform;
  /** The device this browser or phone already has, reused if it belongs to the same person. */
  deviceId?: string;
}

export interface SessionPrincipal {
  userId: string;
  deviceId: string;
  sessionId: string;
  workspaceIds: string[];
}

export interface SignedIn extends SessionPrincipal {
  refreshToken: string;
  isNewUser: boolean;
}

export interface Refreshed extends SessionPrincipal {
  /** The new refresh token, or null when an earlier one was used inside the grace period. */
  refreshToken: string | null;
}

/** A connected client; call `end()` when done. Hyperdrive pools the real connections. */
export async function connectAccounts(connectionString: string): Promise<pg.Client> {
  const client = new pg.Client({ connectionString });
  // A connection error outside a query (including the socket reporting its own close after
  // `end()`) would otherwise be an unhandled error. Queries in flight still reject.
  client.on("error", () => {});
  await client.connect();
  return client;
}

/** Runs `fn` with a fresh client and always closes it. */
export async function withAccounts<T>(
  connectionString: string,
  fn: (accounts: Accounts) => Promise<T>,
): Promise<T> {
  const db = await connectAccounts(connectionString);
  try {
    return await fn(new Accounts(db));
  } finally {
    await db.end().catch(() => {});
  }
}

const signedOut = () => fail("unauthorized", "Please sign in again.", { action: "sign_in" });

export class Accounts {
  constructor(
    private readonly db: pg.Client,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async signIn(input: SignInInput): Promise<SignedIn> {
    const now = this.now();
    return this.transaction(async () => {
      let isNewUser = false;
      const found = await this.db.query<{ user_id: string }>(
        `UPDATE auth_identities SET last_used_at = $3,
           email = COALESCE($4, email), email_verified = $5 OR email_verified
         WHERE provider = $1 AND subject = $2
         RETURNING user_id`,
        [input.provider, input.subject, now, input.email ?? null, input.emailVerified ?? false],
      );
      let userId = found.rows[0]?.user_id;
      if (!userId) {
        isNewUser = true;
        userId = uuidv7();
        const workspaceId = uuidv7();
        await this.db.query("INSERT INTO users (id, created_at) VALUES ($1, $2)", [userId, now]);
        await this.db.query(
          `INSERT INTO auth_identities (provider, subject, user_id, email, email_verified, created_at, last_used_at)
           VALUES ($1, $2, $3, $4, $5, $6, $6)`,
          [
            input.provider,
            input.subject,
            userId,
            input.email ?? null,
            input.emailVerified ?? false,
            now,
          ],
        );
        await this.db.query("INSERT INTO workspaces (id, created_at) VALUES ($1, $2)", [
          workspaceId,
          now,
        ]);
        await this.db.query(
          "INSERT INTO memberships (workspace_id, user_id, role, created_at) VALUES ($1, $2, 'owner', $3)",
          [workspaceId, userId, now],
        );
      }
      const deviceId = await this.device(userId, input, now);
      const refreshToken = randomToken();
      const sessionId = uuidv7();
      await this.db.query(
        `INSERT INTO sessions (id, user_id, device_id, token_hash, rotated_at, created_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $5, $6)`,
        [sessionId, userId, deviceId, await sha256(refreshToken), now, expiry(now)],
      );
      await this.audit(userId, "sign_in", sessionId, deviceId, now);
      return {
        userId,
        deviceId,
        sessionId,
        workspaceIds: await this.workspaces(userId),
        refreshToken,
        isNewUser,
      };
    });
  }

  async refresh(token: string): Promise<Refreshed> {
    const now = this.now();
    const hash = await sha256(token);
    const next = randomToken();
    // One statement, so two refreshes can't both rotate the same token.
    const rotated = await this.db.query<{ id: string; user_id: string; device_id: string }>(
      `UPDATE sessions SET previous_hash = token_hash, token_hash = $2, rotated_at = $3, expires_at = $4
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $3
       RETURNING id, user_id, device_id`,
      [hash, await sha256(next), now, expiry(now)],
    );
    const row = rotated.rows[0];
    if (row) return { ...(await this.principal(row)), refreshToken: next };

    const earlier = await this.db.query<{
      id: string;
      user_id: string;
      device_id: string;
      rotated_at: Date;
      revoked_at: Date | null;
      expires_at: Date;
    }>(
      "SELECT id, user_id, device_id, rotated_at, revoked_at, expires_at FROM sessions WHERE previous_hash = $1",
      [hash],
    );
    const old = earlier.rows[0];
    if (!old || old.revoked_at || old.expires_at <= now) throw signedOut();
    if (now.getTime() - old.rotated_at.getTime() <= SESSION_GRACE_MS) {
      return { ...(await this.principal(old)), refreshToken: null };
    }
    await this.db.query(
      "UPDATE sessions SET revoked_at = $2, revoked_reason = 'reuse' WHERE id = $1 AND revoked_at IS NULL",
      [old.id, now],
    );
    await this.audit(old.user_id, "refresh_reused", old.id, old.device_id, now);
    throw signedOut();
  }

  /** Ends the session. Quiet when the token is unknown or already ended. */
  async signOut(token: string): Promise<void> {
    const now = this.now();
    const ended = await this.db.query<{ id: string; user_id: string; device_id: string }>(
      `UPDATE sessions SET revoked_at = $2, revoked_reason = 'sign_out'
       WHERE (token_hash = $1 OR previous_hash = $1) AND revoked_at IS NULL
       RETURNING id, user_id, device_id`,
      [await sha256(token), now],
    );
    const row = ended.rows[0];
    if (row) await this.audit(row.user_id, "sign_out", row.id, row.device_id, now);
  }

  private async principal(row: {
    id: string;
    user_id: string;
    device_id: string;
  }): Promise<SessionPrincipal> {
    const workspaceIds = await this.workspaces(row.user_id);
    if (workspaceIds.length === 0) throw signedOut();
    return { userId: row.user_id, deviceId: row.device_id, sessionId: row.id, workspaceIds };
  }

  private async device(userId: string, input: SignInInput, now: Date): Promise<string> {
    if (input.deviceId) {
      const kept = await this.db.query(
        `UPDATE devices SET last_seen_at = $3
         WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id`,
        [input.deviceId, userId, now],
      );
      if (kept.rows.length > 0) return input.deviceId;
    }
    const id = uuidv7();
    await this.db.query(
      "INSERT INTO devices (id, user_id, platform, created_at, last_seen_at) VALUES ($1, $2, $3, $4, $4)",
      [id, userId, input.platform, now],
    );
    return id;
  }

  private async workspaces(userId: string): Promise<string[]> {
    const { rows } = await this.db.query<{ workspace_id: string }>(
      `SELECT m.workspace_id FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.user_id = $1 AND u.deleted_at IS NULL ORDER BY m.created_at LIMIT 50`,
      [userId],
    );
    return rows.map((r) => r.workspace_id);
  }

  private async audit(
    userId: string,
    kind: string,
    sessionId: string,
    deviceId: string,
    at: Date,
  ): Promise<void> {
    await this.db.query(
      "INSERT INTO audit_events (user_id, kind, session_id, device_id, at) VALUES ($1, $2, $3, $4, $5)",
      [userId, kind, sessionId, deviceId, at],
    );
  }

  private async transaction<T>(fn: () => Promise<T>): Promise<T> {
    await this.db.query("BEGIN");
    try {
      const out = await fn();
      await this.db.query("COMMIT");
      return out;
    } catch (err) {
      await this.db.query("ROLLBACK").catch(() => {});
      throw err;
    }
  }
}

function expiry(now: Date): Date {
  return new Date(now.getTime() + SESSION_IDLE_MS);
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}
