import {
  type Change,
  ClientOp,
  type MessageRow,
  type Snapshot,
  type ThreadRow,
} from "@prism/protocol";
import type { SqlDb, SqlTx, SqlValue } from "./db";
import { applyOp } from "./reducer";
import { DATA_TABLES, migrate } from "./schema";

/** Unsent changes sort after every confirmed one. */
const PENDING_SEQ = Number.MAX_SAFE_INTEGER;

export class GapError extends Error {
  constructor(
    readonly expected: number,
    readonly got: number,
  ) {
    super(`change log gap: expected ${expected}, got ${got}`);
    this.name = "GapError";
  }
}

/**
 * The device's copy of a workspace. Tables hold exactly what the server confirmed; unsent
 * changes live in the outbox and are applied on top at read time, inside a transaction that
 * is always rolled back. A rejected change therefore never leaves anything to undo.
 */
interface QueuedRead {
  fn: (tx: SqlTx, pending: readonly ClientOp[]) => Promise<unknown>;
  resolve: (v: unknown) => void;
  reject: (err: unknown) => void;
}

export class LocalStore {
  private constructor(private readonly db: SqlDb) {}

  static async open(db: SqlDb): Promise<LocalStore> {
    await db.transaction((tx) => migrate(tx));
    return new LocalStore(db);
  }

  // ---- sync position ----

  async position(): Promise<{ lastSeq: number; epoch: number }> {
    const rows = await this.db.all<{ key: string; value: string }>(
      "SELECT key, value FROM sync_meta",
    );
    const get = (k: string, d: number) => Number(rows.find((r) => r.key === k)?.value ?? d);
    return { lastSeq: get("last_seq", 0), epoch: get("epoch", 1) };
  }

  /** Models the server can answer with, as it last said. Null if it never has. */
  async models(): Promise<string[] | null> {
    const [r] = await this.db.all<{ value: string }>(
      "SELECT value FROM sync_meta WHERE key = 'models'",
    );
    return r ? (JSON.parse(r.value) as string[]) : null;
  }

  /** Keeps the server's list for when this device is offline. True if it changed. */
  async setModels(ids: readonly string[]): Promise<boolean> {
    const next = JSON.stringify(ids);
    if (JSON.stringify(await this.models()) === next) return false;
    await this.db.transaction((tx) => setMeta(tx, "models", next));
    return true;
  }

  // ---- outbox ----

  /** Saves a change the user just made. The screen can show it as soon as this resolves. */
  /**
   * Queues changes in one transaction, in order: one user action is saved whole or not at all.
   * Every change is checked before anything is written.
   */
  async enqueue(...ops: ClientOp[]): Promise<void> {
    const valid = ops.map((op) => ClientOp.parse(op));
    await this.db.transaction(async (tx) => {
      for (const op of valid) {
        await tx.run(
          `INSERT OR IGNORE INTO outbox (op_id, position, op, created_at)
           VALUES (?, (SELECT COALESCE(MAX(position), 0) + 1 FROM outbox), ?, ?)`,
          [op.opId, JSON.stringify(op), op.at],
        );
      }
    });
  }

  pending(): Promise<ClientOp[]> {
    return pendingIn(this.db);
  }

  /**
   * Marks changes as having gone out. Called before they are sent, so a change is never on the
   * wire without the mark; the first time is kept.
   */
  async markSent(opIds: readonly string[], at: number): Promise<void> {
    if (opIds.length === 0) return;
    await this.db.transaction(async (tx) => {
      for (const id of opIds)
        await tx.run("UPDATE outbox SET sent_at = COALESCE(sent_at, ?) WHERE op_id = ?", [at, id]);
    });
  }

  /** Unconfirmed changes that have gone out at least once: the server may already have them. */
  async everSent(): Promise<Set<string>> {
    const rows = await this.db.all<{ op_id: string }>(
      "SELECT op_id FROM outbox WHERE sent_at IS NOT NULL",
    );
    return new Set(rows.map((r) => r.op_id));
  }

  /** Removes unsent changes, together. */
  async drop(...opIds: string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const id of opIds) await tx.run("DELETE FROM outbox WHERE op_id = ?", [id]);
    });
  }

  // ---- confirmed changes ----

  /**
   * Applies server changes in order, removing the matching outbox entries in the same
   * transaction so a change is never shown twice or not at all. Throws GapError on a hole.
   */
  async applyConfirmed(changes: Change[]): Promise<number> {
    if (changes.length === 0) return 0;
    return this.db.transaction(async (tx) => {
      let { lastSeq } = await positionIn(tx);
      let applied = 0;
      for (const c of changes) {
        if (c.seq <= lastSeq) continue;
        if (c.seq !== lastSeq + 1) throw new GapError(lastSeq + 1, c.seq);
        await applyOp(tx, c.op, { deviceId: c.deviceId, at: c.at, seq: c.seq });
        if (c.opId) await tx.run("DELETE FROM outbox WHERE op_id = ?", [c.opId]);
        lastSeq = c.seq;
        applied++;
      }
      await setMeta(tx, "last_seq", lastSeq);
      return applied;
    });
  }

  /** Replaces everything with a fresh copy. The outbox is kept and replayed afterwards (§8). */
  async loadSnapshot(snap: Snapshot): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const t of DATA_TABLES) await tx.run(`DELETE FROM ${t}`);
      for (const r of snap.threads) await insertRow(tx, "threads", r);
      for (const r of snap.messages) await insertRow(tx, "messages", r);
      // An older server's copy has no `beside`: the column's default stands.
      for (const r of snap.runs) await insertRow(tx, "runs", { ...r, beside: r.beside ?? 0 });
      for (const r of snap.drafts) await insertRow(tx, "drafts", r);
      for (const [key, value] of Object.entries(snap.settings)) {
        await tx.run("INSERT INTO settings (key, value) VALUES (?, ?)", [key, value]);
      }
      await setMeta(tx, "last_seq", snap.seq);
      await setMeta(tx, "epoch", snap.epoch);
    });
  }

  // ---- reading ----

  /**
   * Reads the state the user should see: confirmed data with unsent changes on top, all from one
   * moment, so an answer's status and its text always agree. Reads asked
   * for in the same tick share one transaction and one replay of the unsent changes, because
   * replaying is the expensive part and one change wakes every open screen at once.
   */
  read<T>(fn: (tx: SqlTx, pending: readonly ClientOp[]) => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (!this.reads) {
        this.reads = [];
        queueMicrotask(() => void this.runReads());
      }
      this.reads.push({ fn, resolve, reject } as QueuedRead);
    });
  }

  private reads: QueuedRead[] | null = null;

  private async runReads(): Promise<void> {
    const batch = this.reads ?? [];
    this.reads = null;
    type Outcome = { ok: true; value: unknown } | { ok: false; error: unknown };
    // Each read's outcome is kept apart so one failing read can't fail the others. Nothing is
    // settled until the transaction ends: the database may run it again (for example when the
    // tab that owns it closes), and only the attempt that finished counts.
    const runAll = async (tx: SqlTx, pending: readonly ClientOp[]): Promise<Outcome[]> => {
      const outcomes: Outcome[] = [];
      for (const r of batch) {
        try {
          outcomes.push({ ok: true, value: await r.fn(tx, pending) });
        } catch (error) {
          outcomes.push({ ok: false, error });
        }
      }
      return outcomes;
    };
    try {
      const outcomes = await this.db.scratch(async (tx) => {
        const pending = await pendingIn(tx);
        for (const op of pending)
          await applyOp(tx, op, { deviceId: op.deviceId, at: op.at, seq: PENDING_SEQ });
        return runAll(tx, pending);
      });
      batch.forEach((r, i) => {
        const o = outcomes[i];
        if (o?.ok) r.resolve(o.value);
        else r.reject(o?.error);
      });
    } catch (err) {
      for (const r of batch) r.reject(err);
    }
  }

  threads(): Promise<ThreadRow[]> {
    return this.read((tx) =>
      tx.all<ThreadRow>(
        "SELECT * FROM threads WHERE deleted_at IS NULL ORDER BY pinned DESC, last_activity_at DESC",
      ),
    );
  }

  messages(threadId: string): Promise<MessageRow[]> {
    return this.read((tx) =>
      tx.all<MessageRow>("SELECT * FROM messages WHERE thread_id = ? ORDER BY created_seq", [
        threadId,
      ]),
    );
  }

  /** Confirmed state only, for comparing with the server in tests. */
  confirmed<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T> {
    return fn(this.db);
  }
}

async function pendingIn(tx: SqlTx): Promise<ClientOp[]> {
  const rows = await tx.all<{ op: string }>("SELECT op FROM outbox ORDER BY position");
  return rows.map((r) => JSON.parse(r.op) as ClientOp);
}

async function positionIn(tx: SqlTx): Promise<{ lastSeq: number }> {
  const [r] = await tx.all<{ value: string }>("SELECT value FROM sync_meta WHERE key = 'last_seq'");
  return { lastSeq: Number(r?.value ?? 0) };
}

async function setMeta(tx: SqlTx, key: string, value: number | string): Promise<void> {
  await tx.run(
    "INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    [key, String(value)],
  );
}

async function insertRow(tx: SqlTx, table: string, row: Record<string, SqlValue>): Promise<void> {
  const cols = Object.keys(row);
  await tx.run(
    `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
    cols.map((c) => row[c] ?? null),
  );
}
