import type { SqlValue } from "@prism/sync";
import { type Call, TX_LOST } from "./protocol";

/** What the engine needs from SQLite: the oo1 DB surface, narrowed. */
export interface RawDb {
  exec(opts: {
    sql: string;
    bind?: readonly SqlValue[];
    rowMode: "object";
    returnValue: "resultRows";
  }): Record<string, SqlValue>[];
  exec(sql: string): unknown;
  changes(total?: boolean): number;
}

const IDLE_TX_MS = 10_000;

/**
 * Saves keep their undo journal on disk, so a crash mid-commit can be rolled back. Scratch
 * transactions are always rolled back and, with cache spilling off, never write the database
 * file, so a crash leaves it untouched: their journal can live in memory, which makes the
 * replay of unsent changes behind every screen read about ten times cheaper.
 */
const DURABLE_JOURNAL = "PRAGMA journal_mode = PERSIST";
const SCRATCH_JOURNAL = "PRAGMA journal_mode = MEMORY";
const DONE_KEEP_MS = 24 * 60 * 60 * 1000;

interface Open {
  tx: string;
  owner: string;
  timer: ReturnType<typeof setTimeout>;
  scratch: boolean;
}

interface Waiting {
  owner: string;
  call: Call;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
}

/**
 * Runs calls from every tab against the one open database, one transaction at a time.
 * Pure logic over a RawDb, so it is tested the same way in a browser and in Node.
 */
export class Engine {
  private open: Open | null = null;
  private readonly queue: Waiting[] = [];

  constructor(
    private readonly db: RawDb,
    private readonly now: () => number = Date.now,
  ) {
    db.exec(`${DURABLE_JOURNAL}; PRAGMA cache_spill = OFF;`);
    db.exec(
      "CREATE TABLE IF NOT EXISTS _rpc_done (id TEXT PRIMARY KEY, result TEXT NOT NULL, at INTEGER NOT NULL)",
    );
    db.exec({
      sql: "DELETE FROM _rpc_done WHERE at < ?",
      bind: [this.now() - DONE_KEEP_MS],
      rowMode: "object",
      returnValue: "resultRows",
    });
  }

  /** `owner` identifies the tab, so a crashed tab's transaction can be released. */
  handle(owner: string, call: Call): Promise<unknown> {
    // Calls inside the open transaction run at once; everything else waits its turn.
    if (call.k === "exec" || call.k === "commit" || call.k === "rollback") {
      return Promise.resolve().then(() => this.inTx(owner, call));
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ owner, call, resolve, reject });
      this.pump();
    });
  }

  /** A tab went away: release its transaction, if it holds one. */
  dropOwner(owner: string): void {
    if (this.open?.owner === owner) this.abort();
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i]?.owner === owner) this.queue.splice(i, 1);
    }
  }

  private pump(): void {
    while (!this.open && this.queue.length > 0) {
      const next = this.queue.shift() as Waiting;
      try {
        next.resolve(this.start(next.owner, next.call));
      } catch (err) {
        next.reject(err);
      }
    }
  }

  private start(owner: string, call: Call): unknown {
    switch (call.k) {
      case "atomic":
        return this.atomic(call.rpcId, call.sql, call.params);
      case "committed":
        return this.done(call.rpcId) !== undefined;
      case "begin": {
        const scratch = call.scratch === true;
        if (scratch) this.db.exec(SCRATCH_JOURNAL);
        this.db.exec("BEGIN IMMEDIATE");
        this.open = { tx: call.tx, owner, timer: this.idleTimer(), scratch };
        return null;
      }
      default:
        throw new Error(`unexpected ${call.k}`);
    }
  }

  private inTx(owner: string, call: Extract<Call, { k: "exec" | "commit" | "rollback" }>) {
    const open = this.open;
    if (!open || open.tx !== call.tx || open.owner !== owner) throw txLost();
    clearTimeout(open.timer);
    if (call.k === "exec") {
      try {
        return this.rows(call.sql, call.params);
      } finally {
        open.timer = this.idleTimer();
      }
    }
    try {
      if (call.k === "commit") {
        if (open.scratch) throw new Error("A scratch transaction can't be committed.");
        this.record(call.rpcId, null);
        this.db.exec("COMMIT");
      } else {
        this.db.exec("ROLLBACK");
      }
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    } finally {
      this.close(open);
    }
    return null;
  }

  private atomic(rpcId: string, sql: string, params: readonly SqlValue[]): unknown {
    const prior = this.done(rpcId);
    if (prior !== undefined) return prior;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const before = this.db.changes(true);
      const rows = this.rows(sql, params);
      if (this.db.changes(true) !== before) this.record(rpcId, rows);
      this.db.exec("COMMIT");
      return rows;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  private rows(sql: string, params: readonly SqlValue[]) {
    return this.db.exec({ sql, bind: params, rowMode: "object", returnValue: "resultRows" });
  }

  private record(rpcId: string, result: unknown): void {
    this.db.exec({
      sql: "INSERT INTO _rpc_done (id, result, at) VALUES (?, ?, ?)",
      bind: [rpcId, JSON.stringify(result), this.now()],
      rowMode: "object",
      returnValue: "resultRows",
    });
  }

  private done(rpcId: string): unknown {
    const row = this.rows("SELECT result FROM _rpc_done WHERE id = ?", [rpcId])[0];
    return row ? JSON.parse(String(row.result)) : undefined;
  }

  private idleTimer() {
    return setTimeout(() => this.abort(), IDLE_TX_MS);
  }

  private abort(): void {
    const open = this.open;
    if (!open) return;
    clearTimeout(open.timer);
    try {
      this.db.exec("ROLLBACK");
    } catch {
      // Already rolled back.
    }
    this.close(open);
  }

  /** Ends the open transaction's bookkeeping and lets the next caller in. */
  private close(open: Open): void {
    this.open = null;
    if (open.scratch) this.db.exec(DURABLE_JOURNAL);
    this.pump();
  }
}

function txLost(): Error {
  const e = new Error("The transaction's database owner changed.");
  e.name = TX_LOST;
  return e;
}
