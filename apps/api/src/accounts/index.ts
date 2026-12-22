import { type AccountInfo, type ReportReason, SUPPORT_EMAIL } from "@prism/protocol";
import pg from "pg";
import { uuidv7 } from "uuidv7";
import { fail } from "../http";
import { type IdentityKey, utcDay } from "./former";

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
/**
 * The same for a phone app, which gives up on a request after 30 seconds and tries again with
 * the token it has. It gets the same new token back, so a longer time gives a thief little.
 */
export const APP_SESSION_GRACE_MS = 2 * 60_000;
/** A session ends after this long without a refresh. */
export const SESSION_IDLE_MS = 30 * 24 * 3600 * 1000;
/** How long a phone sign-in code works. */
export const APP_CODE_TTL_MS = 60_000;
/** A phone sign-in needs a web sign-in this recent, so a stolen or old web session can't. */
export const APP_CODE_FRESH_SIGN_IN_MS = 5 * 60_000;

/** Answers one person can report in a day. Each one reaches the owner. */
export const REPORTS_A_DAY = 20;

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

/** The device a session is for: kept when it is this person's, otherwise a new one. */
type DeviceInput = Pick<SignInInput, "platform" | "deviceId">;

export interface SessionPrincipal {
  userId: string;
  deviceId: string;
  sessionId: string;
  workspaceIds: string[];
  /** Blocked for abuse: may read, but gets no new answers. */
  blocked: boolean;
}

export interface SignedIn extends SessionPrincipal {
  refreshToken: string;
  isNewUser: boolean;
  /**
   * What the answers of an account this person deleted today had cost. The workspace starts
   * from it, so deleting doesn't give another day's allowance.
   */
  spentBefore: number;
}

export interface Refreshed extends SessionPrincipal {
  /** The new refresh token, or null when an earlier one was used inside the grace period. */
  refreshToken: string | null;
}

export interface ReportInput {
  id: string;
  userId: string;
  runId: string;
  model: string;
  servedBy: string | null;
  reason: ReportReason;
  note?: string | undefined;
  question: string;
  answer: string;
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
  now?: () => Date,
): Promise<T> {
  const db = await connectAccounts(connectionString);
  try {
    return await fn(new Accounts(db, now));
  } finally {
    await db.end().catch(() => {});
  }
}

const signedOut = () => fail("unauthorized", "Please sign in again.", { action: "sign_in" });
const accountDeleted = () => fail("account_deleted", "This account was deleted.");

export class Accounts {
  constructor(
    private readonly db: pg.Client,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async signIn(input: SignInInput, identityKey: IdentityKey): Promise<SignedIn> {
    const now = this.now();
    const idHash = await identityKey(input.provider, input.subject);
    return this.transaction(async () => {
      let isNewUser = false;
      const [former] = (
        await this.db.query<{ deleted_at: Date; blocked_at: Date | null; spent_micros: string }>(
          "SELECT deleted_at, blocked_at, spent_micros FROM former_identities WHERE id_hash = $1",
          [idHash],
        )
      ).rows;
      const spentBefore =
        former && utcDay(former.deleted_at) === utcDay(now) ? Number(former.spent_micros) : 0;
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
        await this.db.query("INSERT INTO users (id, created_at, blocked_at) VALUES ($1, $2, $3)", [
          userId,
          now,
          former?.blocked_at ?? null,
        ]);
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
      const session = await this.startSession(userId, input, now, "sign_in");
      return { ...session, isNewUser, spentBefore };
    });
  }

  /**
   * A one-time code that hands this signed-in person to the phone app. Only its hash is kept.
   * `challenge` is the app's PKCE S256 challenge; `redirect` the app address it goes to.
   */
  async createAppCode(input: {
    userId: string;
    /** The web device asking. It must hold a session signed in within the last five minutes. */
    deviceId: string;
    challenge: string;
    redirect: string;
  }): Promise<{ code: string; expiresAt: number }> {
    const now = this.now();
    const fresh = await this.db.query(
      `SELECT 1 FROM sessions s
         JOIN devices d ON d.id = s.device_id AND d.revoked_at IS NULL
         JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
       WHERE s.user_id = $1 AND s.device_id = $2 AND s.revoked_at IS NULL
         AND s.expires_at > $3 AND s.created_at > $4
       LIMIT 1`,
      [input.userId, input.deviceId, now, new Date(now.getTime() - APP_CODE_FRESH_SIGN_IN_MS)],
    );
    if (fresh.rows.length === 0) {
      throw fail("unauthorized", "Please sign in again to continue.", { action: "sign_in" });
    }
    const code = randomToken();
    const expiresAt = new Date(now.getTime() + APP_CODE_TTL_MS);
    await this.db.query("DELETE FROM app_codes WHERE expires_at < $1", [now]);
    await this.db.query(
      `INSERT INTO app_codes (code_hash, user_id, challenge, redirect, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [await sha256(code), input.userId, input.challenge, input.redirect, now, expiresAt],
    );
    return { code, expiresAt: expiresAt.getTime() };
  }

  /**
   * Redeems a code for a session on the phone. The code is used up by the first attempt,
   * right or wrong, so it can't be guessed at.
   */
  async redeemAppCode(input: {
    code: string;
    verifier: string;
    redirect: string;
    platform: "ios" | "android";
    deviceId?: string | undefined;
  }): Promise<SignedIn> {
    const now = this.now();
    // Its own statement, committed at once: the code is spent even when what follows refuses.
    const used = await this.db.query<{
      user_id: string;
      challenge: string;
      redirect: string;
      expires_at: Date;
    }>(
      `UPDATE app_codes SET used_at = $2 WHERE code_hash = $1 AND used_at IS NULL
       RETURNING user_id, challenge, redirect, expires_at`,
      [await sha256(input.code), now],
    );
    const row = used.rows[0];
    const challenge = base64url(await sha256(input.verifier));
    if (
      !row ||
      row.expires_at <= now ||
      !timingSafeEqual(row.challenge, challenge) ||
      row.redirect !== input.redirect
    ) {
      throw signedOut();
    }
    return this.transaction(async () => {
      const user = await this.db.query(
        "SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL FOR SHARE",
        [row.user_id],
      );
      if (user.rows.length === 0) throw signedOut();
      const device: DeviceInput = {
        platform: input.platform,
        ...(input.deviceId ? { deviceId: input.deviceId } : {}),
      };
      return {
        ...(await this.startSession(row.user_id, device, now, "app_sign_in")),
        isNewUser: false,
        spentBefore: 0,
      };
    });
  }

  private async startSession(
    userId: string,
    input: DeviceInput,
    now: Date,
    kind: "sign_in" | "app_sign_in",
  ): Promise<Omit<SignedIn, "isNewUser" | "spentBefore">> {
    const deviceId = await this.device(userId, input, now);
    const refreshToken = randomToken();
    const sessionId = uuidv7();
    await this.db.query(
      `INSERT INTO sessions (id, user_id, device_id, token_hash, rotated_at, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $5, $6)`,
      [sessionId, userId, deviceId, await sha256(refreshToken), now, expiry(now)],
    );
    await this.audit(userId, kind, sessionId, deviceId, now);
    return {
      userId,
      deviceId,
      sessionId,
      ...(await this.access(userId)),
      refreshToken,
    };
  }

  /**
   * Rotates the refresh token. Inside the grace period the previous token still works: the
   * web already holds the newer cookie, so it gets no new token (null). An app can't have
   * kept an answer it never received, so with `reissue` it gets that same new token again.
   */
  async refresh(token: string, options: { reissue?: boolean } = {}): Promise<Refreshed> {
    const now = this.now();
    const hash = await sha256(token);
    const next = randomToken();
    // One statement, so two refreshes can't both rotate the same token.
    const rotated = await this.db.query<{ id: string; user_id: string; device_id: string }>(
      `UPDATE sessions SET previous_hash = token_hash, token_hash = $2, rotated_at = $3, expires_at = $4,
         next_token_enc = $5
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $3
       RETURNING id, user_id, device_id`,
      [hash, await sha256(next), now, expiry(now), await sealWith(token, next)],
    );
    const row = rotated.rows[0];
    if (row) return { ...(await this.principal(row)), refreshToken: next };
    if (await this.endedByDeletion(hash)) throw accountDeleted();

    const earlier = await this.db.query<{
      id: string;
      user_id: string;
      device_id: string;
      rotated_at: Date;
      revoked_at: Date | null;
      expires_at: Date;
      next_token_enc: Uint8Array | null;
    }>(
      "SELECT id, user_id, device_id, rotated_at, revoked_at, expires_at, next_token_enc FROM sessions WHERE previous_hash = $1",
      [hash],
    );
    const old = earlier.rows[0];
    if (!old || old.revoked_at || old.expires_at <= now) throw signedOut();
    const grace = options.reissue ? APP_SESSION_GRACE_MS : SESSION_GRACE_MS;
    if (now.getTime() - old.rotated_at.getTime() <= grace) {
      if (!options.reissue) return { ...(await this.principal(old)), refreshToken: null };
      // The same new token as before, so a replay can't swap out the one the app holds.
      const again = old.next_token_enc ? await openWith(token, old.next_token_enc) : null;
      if (!again) throw signedOut();
      return { ...(await this.principal(old)), refreshToken: again };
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
    const access = await this.access(row.user_id);
    if (access.workspaceIds.length === 0) {
      const { rows } = await this.db.query(
        "SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NOT NULL",
        [row.user_id],
      );
      throw rows.length > 0 ? accountDeleted() : signedOut();
    }
    return { userId: row.user_id, deviceId: row.device_id, sessionId: row.id, ...access };
  }

  private async endedByDeletion(hash: Uint8Array): Promise<boolean> {
    const { rows } = await this.db.query(
      `SELECT 1 FROM sessions
       WHERE (token_hash = $1 OR previous_hash = $1) AND revoked_reason = 'account_deleted'`,
      [hash],
    );
    return rows.length > 0;
  }

  // ---- The account itself ----

  async account(userId: string): Promise<AccountInfo | null> {
    const { rows } = await this.db.query<{
      provider: IdentityProvider;
      email: string | null;
      created_at: Date;
    }>(
      `SELECT i.provider, i.email, u.created_at FROM users u
         JOIN auth_identities i ON i.user_id = u.id
       WHERE u.id = $1 AND u.deleted_at IS NULL ORDER BY i.last_used_at DESC LIMIT 1`,
      [userId],
    );
    const row = rows[0];
    return row
      ? { provider: row.provider, email: row.email, createdAt: row.created_at.getTime() }
      : null;
  }

  /**
   * Records that the account is deleted and ends it here: sign-in details and reports go, and
   * every device is signed out. Its threads live elsewhere and are erased next; until
   * `markPurged` says so, `awaitingPurge` keeps returning it. A block and today's spending
   * (`spentToday`) stay behind for a while under a scrambled id: see `former_identities`.
   */
  async deleteAccount(userId: string, identityKey: IdentityKey, spentToday: number): Promise<void> {
    const now = this.now();
    await this.transaction(async () => {
      const marked = await this.db.query<{ blocked_at: Date | null }>(
        "UPDATE users SET deleted_at = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING blocked_at",
        [userId, now],
      );
      const user = marked.rows[0];
      if (!user) return; // deleted before, or never existed
      // Before the sessions: this waits for a sign-in under way, so its session is seen below.
      const identities = await this.db.query<{ provider: IdentityProvider; subject: string }>(
        "DELETE FROM auth_identities WHERE user_id = $1 RETURNING provider, subject",
        [userId],
      );
      for (const { provider, subject } of identities.rows) {
        await this.db.query(
          `INSERT INTO former_identities (id_hash, deleted_at, blocked_at, spent_micros)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (id_hash) DO UPDATE SET deleted_at = EXCLUDED.deleted_at,
             blocked_at = EXCLUDED.blocked_at, spent_micros = EXCLUDED.spent_micros`,
          [await identityKey(provider, subject), now, user.blocked_at, spentToday],
        );
      }
      await this.db.query("DELETE FROM app_codes WHERE user_id = $1", [userId]);
      await this.db.query("DELETE FROM content_reports WHERE user_id = $1", [userId]);
      await this.db.query(
        `UPDATE sessions SET revoked_at = COALESCE(revoked_at, $2), revoked_reason = 'account_deleted',
           next_token_enc = NULL
         WHERE user_id = $1`,
        [userId, now],
      );
      await this.db.query(
        "INSERT INTO audit_events (user_id, kind, at) VALUES ($1, 'account_deleted', $2)",
        [userId, now],
      );
    });
  }

  /** Deleted accounts whose threads may still exist, oldest first. */
  async awaitingPurge(
    limit: number,
    onlyUser?: string,
  ): Promise<{ userId: string; workspaceIds: string[]; deletedAt: Date }[]> {
    const { rows } = await this.db.query<{
      id: string;
      deleted_at: Date;
      workspace_ids: string[];
    }>(
      // A workspace someone else still belongs to is theirs too, so it stays.
      `SELECT u.id, u.deleted_at, COALESCE(array_agg(m.workspace_id::text) FILTER (
         WHERE m.workspace_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM memberships o JOIN users ou ON ou.id = o.user_id
           WHERE o.workspace_id = m.workspace_id AND ou.deleted_at IS NULL)), '{}') AS workspace_ids
       FROM users u LEFT JOIN memberships m ON m.user_id = u.id
       WHERE u.deleted_at IS NOT NULL AND u.purged_at IS NULL AND ($2::uuid IS NULL OR u.id = $2)
       GROUP BY u.id ORDER BY u.deleted_at LIMIT $1`,
      [limit, onlyUser ?? null],
    );
    return rows.map((r) => ({
      userId: r.id,
      workspaceIds: r.workspace_ids,
      deletedAt: r.deleted_at,
    }));
  }

  async markPurged(userId: string): Promise<void> {
    await this.db.query("UPDATE users SET purged_at = $2 WHERE id = $1", [userId, this.now()]);
  }

  /** Removes what is left of accounts erased before `before`: random ids and dates. */
  async removeTombstones(before: Date): Promise<number> {
    return this.transaction(async () => {
      const gone = "SELECT id FROM users WHERE purged_at < $1";
      await this.db.query(
        `DELETE FROM workspaces w WHERE EXISTS (
           SELECT 1 FROM memberships m WHERE m.workspace_id = w.id AND m.user_id IN (${gone}))
         AND NOT EXISTS (
           SELECT 1 FROM memberships m WHERE m.workspace_id = w.id AND m.user_id NOT IN (${gone}))`,
        [before],
      );
      const removed = await this.db.query("DELETE FROM users WHERE purged_at < $1", [before]);
      return removed.rowCount ?? 0;
    });
  }

  /** Forgets scrambled sign-in ids that have done their job. */
  async removeFormerIdentities(before: Date, blockedBefore: Date): Promise<number> {
    const removed = await this.db.query(
      `DELETE FROM former_identities
       WHERE (blocked_at IS NULL AND deleted_at < $1) OR deleted_at < $2`,
      [before, blockedBefore],
    );
    return removed.rowCount ?? 0;
  }

  // ---- Reports ----

  /** Saves a report. False when this person had already reported the answer. */
  async saveReport(r: ReportInput): Promise<boolean> {
    const today = await this.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM content_reports
       WHERE user_id = $1 AND created_at > $2 AND run_id <> $3`,
      [r.userId, new Date(this.now().getTime() - 24 * 3600 * 1000), r.runId],
    );
    if ((today.rows[0]?.n ?? 0) >= REPORTS_A_DAY) {
      throw fail(
        "rate_limited",
        `You've reported many answers today. Please write to ${SUPPORT_EMAIL} about the rest.`,
      );
    }
    // FOR SHARE: a deletion under way finishes first, so no report is left behind by it.
    const saved = await this.db.query(
      `INSERT INTO content_reports
         (id, user_id, run_id, model, served_by, reason, note, question, answer, created_at)
       SELECT $1, id, $3, $4, $5, $6, $7, $8, $9, $10 FROM users WHERE id = $2 AND deleted_at IS NULL
       FOR SHARE
       ON CONFLICT DO NOTHING`,
      [
        r.id,
        r.userId,
        r.runId,
        r.model,
        r.servedBy,
        r.reason,
        r.note || null,
        r.question,
        r.answer,
        this.now(),
      ],
    );
    return saved.rowCount === 1;
  }

  async removeReports(before: Date): Promise<number> {
    const removed = await this.db.query("DELETE FROM content_reports WHERE created_at < $1", [
      before,
    ]);
    return removed.rowCount ?? 0;
  }

  private async device(userId: string, input: DeviceInput, now: Date): Promise<string> {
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

  private async access(userId: string): Promise<{ workspaceIds: string[]; blocked: boolean }> {
    const { rows } = await this.db.query<{ workspace_id: string; blocked: boolean }>(
      `SELECT m.workspace_id, u.blocked_at IS NOT NULL AS blocked
       FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.user_id = $1 AND u.deleted_at IS NULL ORDER BY m.created_at LIMIT 50`,
      [userId],
    );
    return { workspaceIds: rows.map((r) => r.workspace_id), blocked: rows[0]?.blocked ?? false };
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

/** AES-GCM with a key derived from `keyToken`; returns iv ‖ ciphertext. */
async function sealWith(keyToken: string, plain: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    await sha256(`seal:${keyToken}`),
    "AES-GCM",
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)),
  );
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return out;
}

async function openWith(keyToken: string, sealed: Uint8Array): Promise<string | null> {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      await sha256(`seal:${keyToken}`),
      "AES-GCM",
      false,
      ["decrypt"],
    );
    const bytes = new Uint8Array(sealed);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12) },
      key,
      bytes.slice(12),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256(text: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}
