import {
  type Change,
  type ClientOp,
  type ErrorBody,
  type Message,
  type MessagePart,
  type RunStatus,
  TERMINAL_RUN_STATUSES,
  type Usage,
} from "@prism/protocol";
import { isKnownModel } from "../models";

type ServerOp = Change["op"];

export type Effect = { kind: "dispatchRun"; runId: string } | { kind: "stopRun"; runId: string };

export type ApplyResult =
  | { ok: true; seq: number; change: Change | null; effects: Effect[] }
  | { ok: false; error: ErrorBody };

/** Thrown inside a transaction to reject a change; the transaction rolls back. */
class Reject extends Error {
  constructor(
    readonly body: ErrorBody,
    /** Work to keep even though the change is rejected; runs after the rollback. */
    readonly afterRollback?: () => void,
  ) {
    super(body.message);
  }
}
const reject = (code: ErrorBody["code"], message: string): never => {
  throw new Reject({ code, message, retryable: false });
};

interface ThreadRow {
  id: string;
  head_message_id: string | null;
  deleted_at: number | null;
  [key: string]: SqlStorageValue;
}

export interface Snapshot {
  epoch: number;
  seq: number;
  threads: Record<string, SqlStorageValue>[];
  messages: Message[];
  runs: Record<string, SqlStorageValue>[];
  drafts: Record<string, SqlStorageValue>[];
  settings: Record<string, string>;
}

export interface RunRecord {
  id: string;
  threadId: string;
  promptMessageId: string;
  answerMessageId: string;
  modelId: string;
  status: RunStatus;
  trace: string | null;
}

/**
 * All workspace state changes go through here. Every method that writes runs inside one
 * storage transaction, so a change is either fully applied and logged, or not at all.
 */
export class WorkspaceStore {
  constructor(
    private readonly sql: SqlStorage,
    private readonly transact: <T>(fn: () => T) => T,
    private readonly now: () => number = Date.now,
  ) {}

  epoch(): number {
    return Number(
      this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key='epoch'").one().value,
    );
  }

  headSeq(): number {
    return this.sql.exec<{ s: number | null }>("SELECT MAX(seq) AS s FROM ops").one().s ?? 0;
  }

  changesAfter(seq: number, limit: number): Change[] {
    return this.sql
      .exec<{
        seq: number;
        op_id: string | null;
        device_id: string | null;
        at: number;
        op: string;
      }>(
        "SELECT seq, op_id, device_id, at, op FROM ops WHERE seq > ? ORDER BY seq LIMIT ?",
        seq,
        limit,
      )
      .toArray()
      .map((r) => ({
        seq: r.seq,
        opId: r.op_id,
        deviceId: r.device_id,
        at: r.at,
        op: JSON.parse(r.op) as ServerOp,
      }));
  }

  /** Apply one device change. Same op id twice returns the first result. */
  apply(op: ClientOp, traceparent: string | null = null): ApplyResult {
    const existing = this.sql
      .exec<{ seq: number }>("SELECT seq FROM ops WHERE op_id = ?", op.opId)
      .toArray()[0];
    if (existing) return { ok: true, seq: existing.seq, change: null, effects: [] };
    try {
      return this.transact(() => {
        const effects: Effect[] = [];
        const outcome = this.applyInner(op, effects, traceparent);
        if (outcome.kind === "noop") return { ok: true, seq: outcome.seq, change: null, effects };
        const change = this.log(op.opId, op.deviceId, op);
        if (op.type === "run.start") {
          this.sql.exec("UPDATE runs SET start_seq = ? WHERE id = ?", change.seq, op.runId);
        }
        return { ok: true, seq: change.seq, change, effects };
      });
    } catch (err) {
      if (err instanceof Reject) {
        if (err.afterRollback) this.transact(err.afterRollback);
        return { ok: false, error: err.body };
      }
      throw err;
    }
  }

  private applyInner(
    op: ClientOp,
    effects: Effect[],
    traceparent: string | null,
  ): { kind: "applied" } | { kind: "noop"; seq: number } {
    const now = this.now();
    switch (op.type) {
      case "thread.create": {
        if (this.findThread(op.threadId)) reject("conflict", "That thread already exists.");
        this.sql.exec(
          `INSERT INTO threads (id, title, title_source, created_at, last_activity_at)
           VALUES (?, ?, ?, ?, ?)`,
          op.threadId,
          op.title,
          op.title === null ? "auto" : "user",
          now,
          now,
        );
        return { kind: "applied" };
      }
      case "thread.rename": {
        this.liveThread(op.threadId);
        // Last change to reach the server wins (§8).
        this.sql.exec(
          "UPDATE threads SET title = ?, title_source = 'user' WHERE id = ?",
          op.title,
          op.threadId,
        );
        return { kind: "applied" };
      }
      case "thread.pin": {
        this.liveThread(op.threadId);
        this.sql.exec("UPDATE threads SET pinned = ? WHERE id = ?", op.pinned ? 1 : 0, op.threadId);
        return { kind: "applied" };
      }
      case "thread.read": {
        this.liveThread(op.threadId);
        this.sql.exec(
          "UPDATE threads SET last_read_at = MAX(last_read_at, ?) WHERE id = ?",
          op.readAt,
          op.threadId,
        );
        return { kind: "applied" };
      }
      case "thread.setHead": {
        this.liveThread(op.threadId);
        if (!this.messageInThread(op.headMessageId, op.threadId)) {
          reject("not_found", "That message isn't in this thread.");
        }
        this.sql.exec(
          "UPDATE threads SET head_message_id = ? WHERE id = ?",
          op.headMessageId,
          op.threadId,
        );
        return { kind: "applied" };
      }
      case "thread.delete": {
        const t = this.findThread(op.threadId);
        if (!t) reject("not_found", "That thread doesn't exist.");
        if (t?.deleted_at) return { kind: "applied" };
        // Deletion clears content but keeps ids, so late changes can be recognised (§7).
        this.sql.exec(
          "UPDATE threads SET deleted_at = ?, title = NULL WHERE id = ?",
          now,
          op.threadId,
        );
        this.sql.exec("UPDATE messages SET parts = '[]' WHERE thread_id = ?", op.threadId);
        this.sql.exec("DELETE FROM drafts WHERE thread_key = ?", op.threadId);
        for (const r of this.sql
          .exec<{ id: string }>(
            "SELECT id FROM runs WHERE thread_id = ? AND status IN ('queued','running')",
            op.threadId,
          )
          .toArray()) {
          effects.push({ kind: "stopRun", runId: r.id });
        }
        return { kind: "applied" };
      }
      case "message.append": {
        const m = op.message;
        const t = this.findThread(m.threadId);
        if (!t) reject("not_found", "That thread doesn't exist.");
        if (t?.deleted_at) {
          // Delete wins; keep the text for 30 days so it isn't silently lost (§8).
          throw new Reject(
            {
              code: "not_found",
              message: "That thread was deleted. Your message was saved in Recovered.",
              retryable: false,
            },
            () =>
              this.sql.exec(
                "INSERT OR IGNORE INTO recovered (message_id, thread_id, parts, recovered_at) VALUES (?, ?, ?, ?)",
                m.id,
                m.threadId,
                JSON.stringify(m.parts),
                now,
              ),
          );
        }
        if (this.messageExists(m.id)) reject("conflict", "That message already exists.");
        if (m.parentId !== null && !this.messageInThread(m.parentId, m.threadId)) {
          reject("not_found", "The message this replies to isn't in this thread.");
        }
        this.insertMessage({ ...m, runId: null });
        // Becomes the open end only if its parent still is; otherwise it is kept as a branch (§8).
        const head = t?.head_message_id ?? null;
        if (head === m.parentId) {
          this.sql.exec(
            "UPDATE threads SET head_message_id = ?, last_activity_at = ? WHERE id = ?",
            m.id,
            now,
            m.threadId,
          );
        } else {
          this.sql.exec("UPDATE threads SET last_activity_at = ? WHERE id = ?", now, m.threadId);
        }
        return { kind: "applied" };
      }
      case "draft.upsert": {
        const key = op.threadId ?? "new";
        if (op.threadId) this.liveThread(op.threadId);
        this.sql.exec(
          `INSERT INTO drafts (thread_key, device_id, text, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (thread_key, device_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`,
          key,
          op.deviceId,
          op.text,
          now,
        );
        return { kind: "applied" };
      }
      case "draft.delete": {
        // Sending clears every copy of the draft, on all devices (§8).
        this.sql.exec("DELETE FROM drafts WHERE thread_key = ?", op.threadId ?? "new");
        return { kind: "applied" };
      }
      case "setting.set": {
        this.sql.exec(
          "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
          op.key,
          op.value,
        );
        return { kind: "applied" };
      }
      case "run.start": {
        const prior = this.sql
          .exec<{ start_seq: number }>("SELECT start_seq FROM runs WHERE id = ?", op.runId)
          .toArray()[0];
        // The same run asked for twice starts once (§9).
        if (prior) return { kind: "noop", seq: prior.start_seq };
        const t = this.liveThread(op.threadId);
        if (!isKnownModel(op.modelId)) reject("bad_request", "That model isn't available.");
        if (!this.messageInThread(op.promptMessageId, op.threadId)) {
          reject("not_found", "The question for this answer isn't in this thread.");
        }
        if (t.head_message_id !== op.promptMessageId) {
          // The thread moved on before this arrived. Keep the question; ask before answering (§8).
          reject(
            "conflict",
            "This thread changed on another device, so your message was kept as a branch. Answer it from there if you still want to.",
          );
        }
        if (this.messageExists(op.answerMessageId)) {
          reject("conflict", "That answer id is already used.");
        }
        this.sql.exec(
          `INSERT INTO runs (id, thread_id, prompt_message_id, answer_message_id, model_id, status, start_seq, trace, updated_at)
           VALUES (?, ?, ?, ?, ?, 'queued', 0, ?, ?)`,
          op.runId,
          op.threadId,
          op.promptMessageId,
          op.answerMessageId,
          op.modelId,
          traceparent,
          now,
        );
        effects.push({ kind: "dispatchRun", runId: op.runId });
        return { kind: "applied" };
      }
      case "run.stop": {
        const run = this.findRun(op.runId);
        if (!run) reject("not_found", "That answer doesn't exist.");
        if (run && !TERMINAL_RUN_STATUSES.has(run.status)) {
          effects.push({ kind: "stopRun", runId: op.runId });
        }
        return { kind: "applied" };
      }
    }
  }

  // ---- Server-made changes ----

  /** Records a run status change from the Run object. Terminal statuses are final. */
  updateRun(
    runId: string,
    status: RunStatus,
    extra: { usage?: Usage; error?: string } = {},
  ): Change | null {
    return this.transact(() => {
      const run = this.findRun(runId);
      if (!run || TERMINAL_RUN_STATUSES.has(run.status) || run.status === status) return null;
      this.sql.exec(
        "UPDATE runs SET status = ?, usage = COALESCE(?, usage), error = COALESCE(?, error), updated_at = ? WHERE id = ?",
        status,
        extra.usage ? JSON.stringify(extra.usage) : null,
        extra.error ?? null,
        this.now(),
        runId,
      );
      return this.log(null, null, {
        type: "run.update",
        runId,
        threadId: run.threadId,
        status,
        ...(extra.usage ? { usage: extra.usage } : {}),
        ...(extra.error ? { error: extra.error } : {}),
      });
    });
  }

  /**
   * Saves a finished answer as a message and records the final status, in one step.
   * The thread's open end does not move: only a user action does that (§7).
   */
  completeRun(
    runId: string,
    result: { status: RunStatus; parts: MessagePart[]; usage?: Usage; error?: string },
  ): Change[] {
    return this.transact(() => {
      const run = this.findRun(runId);
      if (!run || TERMINAL_RUN_STATUSES.has(run.status)) return [];
      const out: Change[] = [];
      const thread = this.findThread(run.threadId);
      if (thread && !thread.deleted_at && result.parts.length > 0) {
        const message: Message = {
          id: run.answerMessageId,
          threadId: run.threadId,
          parentId: run.promptMessageId,
          role: "assistant",
          parts: result.parts,
          runId,
        };
        this.insertMessage(message);
        out.push(this.log(null, null, { type: "message.append", message }));
      }
      this.sql.exec(
        "UPDATE runs SET status = ?, usage = ?, error = ?, updated_at = ? WHERE id = ?",
        result.status,
        result.usage ? JSON.stringify(result.usage) : null,
        result.error ?? null,
        this.now(),
        runId,
      );
      out.push(
        this.log(null, null, {
          type: "run.update",
          runId,
          threadId: run.threadId,
          status: result.status,
          ...(result.usage ? { usage: result.usage } : {}),
          ...(result.error ? { error: result.error } : {}),
        }),
      );
      return out;
    });
  }

  undispatchedRuns(): RunRecord[] {
    return this.sql
      .exec<{ id: string }>("SELECT id FROM runs WHERE dispatched = 0 AND status = 'queued'")
      .toArray()
      .map((r) => this.findRun(r.id))
      .filter((r): r is RunRecord => r !== null);
  }

  markDispatched(runId: string): void {
    this.sql.exec("UPDATE runs SET dispatched = 1 WHERE id = ?", runId);
  }

  findRun(runId: string): RunRecord | null {
    const r = this.sql
      .exec<{
        id: string;
        thread_id: string;
        prompt_message_id: string;
        answer_message_id: string;
        model_id: string;
        status: RunStatus;
        trace: string | null;
      }>("SELECT * FROM runs WHERE id = ?", runId)
      .toArray()[0];
    return r
      ? {
          id: r.id,
          threadId: r.thread_id,
          promptMessageId: r.prompt_message_id,
          answerMessageId: r.answer_message_id,
          modelId: r.model_id,
          status: r.status,
          trace: r.trace,
        }
      : null;
  }

  /** The path from the thread's root to `leafId`, oldest first: what the model is shown. */
  pathTo(leafId: string): Message[] {
    return this.sql
      .exec<{
        id: string;
        thread_id: string;
        parent_id: string | null;
        role: string;
        parts: string;
        run_id: string | null;
      }>(
        `WITH RECURSIVE path(id, depth) AS (
           SELECT id, 0 FROM messages WHERE id = ?
           UNION ALL
           SELECT m.parent_id, p.depth + 1 FROM messages m JOIN path p ON m.id = p.id
           WHERE m.parent_id IS NOT NULL AND p.depth < 10000
         )
         SELECT m.* FROM path p JOIN messages m ON m.id = p.id ORDER BY p.depth DESC`,
        leafId,
      )
      .toArray()
      .map(rowToMessage);
  }

  snapshot(): Snapshot {
    const settings: Record<string, string> = {};
    for (const s of this.sql.exec<{ key: string; value: string }>("SELECT * FROM settings")) {
      settings[s.key] = s.value;
    }
    return {
      epoch: this.epoch(),
      seq: this.headSeq(),
      threads: this.sql.exec("SELECT * FROM threads").toArray(),
      messages: this.sql
        .exec<{
          id: string;
          thread_id: string;
          parent_id: string | null;
          role: string;
          parts: string;
          run_id: string | null;
        }>("SELECT * FROM messages ORDER BY created_seq")
        .toArray()
        .map(rowToMessage),
      runs: this.sql
        .exec(
          "SELECT id, thread_id, prompt_message_id, answer_message_id, model_id, status, usage, error FROM runs",
        )
        .toArray(),
      drafts: this.sql.exec("SELECT * FROM drafts").toArray(),
      settings,
    };
  }

  // ---- helpers ----

  private log(opId: string | null, deviceId: string | null, op: ServerOp): Change {
    const at = this.now();
    const row = this.sql
      .exec<{ seq: number }>(
        "INSERT INTO ops (op_id, device_id, at, op) VALUES (?, ?, ?, ?) RETURNING seq",
        opId,
        deviceId,
        at,
        JSON.stringify(op),
      )
      .one();
    return { seq: row.seq, opId, deviceId, at, op };
  }

  private insertMessage(m: Message): void {
    this.sql.exec(
      `INSERT INTO messages (id, thread_id, parent_id, role, parts, run_id, created_seq)
       VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM ops))`,
      m.id,
      m.threadId,
      m.parentId,
      m.role,
      JSON.stringify(m.parts),
      m.runId ?? null,
    );
  }

  private findThread(id: string): ThreadRow | null {
    return this.sql.exec<ThreadRow>("SELECT * FROM threads WHERE id = ?", id).toArray()[0] ?? null;
  }

  private liveThread(id: string): ThreadRow {
    const t = this.findThread(id);
    if (!t || t.deleted_at) return reject("not_found", "That thread doesn't exist.");
    return t;
  }

  private messageExists(id: string): boolean {
    return this.sql.exec("SELECT 1 FROM messages WHERE id = ?", id).toArray().length > 0;
  }

  private messageInThread(id: string, threadId: string): boolean {
    return (
      this.sql.exec("SELECT 1 FROM messages WHERE id = ? AND thread_id = ?", id, threadId).toArray()
        .length > 0
    );
  }
}

function rowToMessage(r: {
  id: string;
  thread_id: string;
  parent_id: string | null;
  role: string;
  parts: string;
  run_id: string | null;
}): Message {
  return {
    id: r.id,
    threadId: r.thread_id,
    parentId: r.parent_id,
    role: r.role as Message["role"],
    parts: JSON.parse(r.parts) as MessagePart[],
    runId: r.run_id,
  };
}
