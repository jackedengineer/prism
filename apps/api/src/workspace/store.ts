import {
  COMPANIES,
  CONSENT_PREFIX,
  companyOf,
  estimateTokens,
  isCompanyId,
  isKnownModel,
  MAX_INPUT_TOKENS,
  maxCostMicros,
} from "@prism/models";
import {
  type Allowance,
  type Change,
  type ClientOp,
  type ErrorBody,
  MAX_COMPARED,
  type Message,
  type MessagePart,
  type RunStatus,
  Snapshot,
  TERMINAL_RUN_STATUSES,
  type Usage,
} from "@prism/protocol";
import { type AnswerPolicy, policyFrom, type Refusal, refusalMessage } from "./policy";
import type { Sql, SqlVal } from "./sql";

type ServerOp = Change["op"];

export type Effect =
  | { kind: "dispatchRun"; runId: string }
  | { kind: "stopRun"; runId: string }
  /** Delete the answer's stored stream, after its thread was deleted. */
  | { kind: "purgeRun"; runId: string };

export type ApplyResult =
  | {
      ok: true;
      seq: number;
      /** What to send to devices: the change, and anything the server did about it at once. */
      changes: Change[];
      effects: Effect[];
      /** Set when an answer was asked for but not started. */
      refused?: Refusal;
    }
  /** `cause` is set when the change failed unexpectedly, for logging. */
  | { ok: false; error: ErrorBody; cause?: unknown };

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
const reject = (code: ErrorBody["code"], message: string, action?: ErrorBody["action"]): never => {
  throw new Reject({ code, message, retryable: false, ...(action ? { action } : {}) });
};

/** Room for our own instructions to the model, on top of the thread. */
const INSTRUCTION_TOKENS = 500;

interface ThreadRow {
  id: string;
  head_message_id: string | null;
  deleted_at: number | null;
  [key: string]: SqlVal;
}

export interface RunResult {
  status: RunStatus;
  parts: MessagePart[];
  usage?: Usage;
  error?: string;
  /** The model was called, but its cost was never reported. */
  costUnknown?: boolean;
}

export interface RunRecord {
  id: string;
  threadId: string;
  promptMessageId: string;
  answerMessageId: string;
  modelId: string;
  status: RunStatus;
  trace: string | null;
  /** The answer this one carries on from, if any. */
  continueMessageId: string | null;
  /** Asked for next to the answers already there, not in their place. */
  beside: boolean;
}

/**
 * All workspace state changes go through here. Every method that writes runs inside one
 * storage transaction, so a change is either fully applied and logged, or not at all.
 */
export class WorkspaceStore {
  constructor(
    private readonly sql: Sql,
    private readonly transact: <T>(fn: () => T) => T,
    private readonly now: () => number = Date.now,
    private readonly policy: AnswerPolicy = policyFrom({}),
  ) {}

  /** Models the apps can offer. */
  models(): string[] {
    return [...this.policy.offered];
  }

  epoch(): number {
    return Number(
      this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key='epoch'").one().value,
    );
  }

  headSeq(): number {
    return this.sql.exec<{ s: number | null }>("SELECT MAX(seq) AS s FROM ops").one().s ?? 0;
  }

  isThreadDeleted(threadId: string): boolean {
    return Boolean(this.findThread(threadId)?.deleted_at);
  }

  /** Changes up to and including this seq have been pruned; devices behind it need a fresh copy. */
  logFloor(): number {
    const row = this.sql
      .exec<{ value: string }>("SELECT value FROM meta WHERE key = 'log_floor'")
      .toArray()[0];
    return row ? Number(row.value) : 0;
  }

  /**
   * Keeps the change log and Recovered list to `keepMs` (30 days in production, §8). The newest
   * change is always kept so the log's head is known.
   */
  prune(keepMs: number): { ops: number; recovered: number } {
    return this.transact(() => {
      const cutoff = this.now() - keepMs;
      const last = this.sql
        .exec<{ s: number | null }>(
          "SELECT MAX(seq) AS s FROM ops WHERE at < ? AND seq < (SELECT MAX(seq) FROM ops)",
          cutoff,
        )
        .one().s;
      let ops = 0;
      if (last !== null) {
        ops = this.sql
          .exec<{ n: number }>("SELECT COUNT(*) AS n FROM ops WHERE seq <= ?", last)
          .one().n;
        this.sql.exec("DELETE FROM ops WHERE seq <= ?", last);
        this.sql.exec(
          "INSERT INTO meta (key, value) VALUES ('log_floor', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
          String(last),
        );
      }
      const recovered = this.sql
        .exec<{ n: number }>("SELECT COUNT(*) AS n FROM recovered WHERE recovered_at < ?", cutoff)
        .one().n;
      this.sql.exec("DELETE FROM recovered WHERE recovered_at < ?", cutoff);
      return { ops, recovered };
    });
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
  apply(op: ClientOp, traceparent: string | null = null, blocked = false): ApplyResult {
    const existing = this.sql
      .exec<{ seq: number }>("SELECT seq FROM ops WHERE op_id = ?", op.opId)
      .toArray()[0];
    if (existing) return { ok: true, seq: existing.seq, changes: [], effects: [] };
    try {
      return this.transact(() => {
        const effects: Effect[] = [];
        const now = this.now();
        const outcome = this.applyInner(op, effects, traceparent, now, blocked);
        if (outcome.kind === "noop") return { ok: true, seq: outcome.seq, changes: [], effects };
        const change = this.log(op.opId, op.deviceId, op, now);
        const changes = [change];
        if (op.type === "run.start") {
          this.sql.exec("UPDATE runs SET start_seq = ? WHERE id = ?", change.seq, op.runId);
          if (outcome.refused) {
            // Kept as a failed answer, so the question stays and trying again works.
            const error = refusalMessage(outcome.refused, op.modelId);
            changes.push(...this.finishRun(op.runId, { status: "failed", parts: [], error }));
          }
        }
        return {
          ok: true,
          seq: change.seq,
          changes,
          effects,
          ...(outcome.refused ? { refused: outcome.refused } : {}),
        };
      });
    } catch (err) {
      if (err instanceof Reject) {
        if (err.afterRollback) this.transact(err.afterRollback);
        return { ok: false, error: err.body };
      }
      // One broken change must never block the ones queued behind it.
      return {
        ok: false,
        error: { code: "internal", message: "This change couldn't be saved.", retryable: false },
        cause: err,
      };
    }
  }

  private applyInner(
    op: ClientOp,
    effects: Effect[],
    traceparent: string | null,
    now: number,
    blocked: boolean,
  ): { kind: "applied"; refused?: Refusal } | { kind: "noop"; seq: number } {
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
          "UPDATE threads SET deleted_at = ?, title = NULL, title_source = 'auto' WHERE id = ?",
          now,
          op.threadId,
        );
        this.sql.exec("UPDATE messages SET parts = '[]' WHERE thread_id = ?", op.threadId);
        this.sql.exec("DELETE FROM drafts WHERE thread_key = ?", op.threadId);
        this.scrubHistory(op.threadId);
        for (const r of this.sql
          .exec<{ id: string; status: string }>(
            "SELECT id, status FROM runs WHERE thread_id = ?",
            op.threadId,
          )
          .toArray()) {
          if (r.status === "queued" || r.status === "running")
            effects.push({ kind: "stopRun", runId: r.id });
          effects.push({ kind: "purgeRun", runId: r.id });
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
        if (this.messageExists(m.id) || this.answerIdReserved(m.id)) {
          reject("conflict", "That message already exists.");
        }
        if (m.parentId !== null && !this.messageInThread(m.parentId, m.threadId)) {
          reject("not_found", "The message this replies to isn't in this thread.");
        }
        this.insertMessage({ ...m, runId: null });
        // Becomes the open end only if it continues from it; otherwise it is kept as a branch (§8).
        if (this.continuesHead(t?.head_message_id ?? null, m.parentId)) {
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
        this.checkSetting(op.key, op.value);
        if (op.key.startsWith(CONSENT_PREFIX)) {
          this.sql.exec(
            "INSERT INTO consents (company, version, device_id, at) VALUES (?, ?, ?, ?)",
            op.key.slice(CONSENT_PREFIX.length),
            op.value,
            op.deviceId,
            now,
          );
        }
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
        if (this.messageExists(op.answerMessageId) || this.answerIdReserved(op.answerMessageId)) {
          reject("conflict", "That answer id is already used.");
        }
        if (
          op.continueMessageId !== undefined &&
          !this.isAnswerTo(op.continueMessageId, op.promptMessageId)
        ) {
          reject("bad_request", "Only an earlier answer to this question can be continued.");
        }
        if (op.beside && this.modelsBeside(op.promptMessageId, op.modelId) >= MAX_COMPARED) {
          reject("bad_request", `A question can have answers from ${MAX_COMPARED} models at most.`);
        }
        this.sql.exec(
          `INSERT INTO runs (id, thread_id, prompt_message_id, answer_message_id, model_id, status, start_seq, trace, updated_at, continue_message_id, beside)
           VALUES (?, ?, ?, ?, ?, 'queued', 0, ?, ?, ?, ?)`,
          op.runId,
          op.threadId,
          op.promptMessageId,
          op.answerMessageId,
          op.modelId,
          traceparent,
          now,
          op.continueMessageId ?? null,
          op.beside ? 1 : 0,
        );
        const refused = blocked ? "blocked" : this.admit(op.runId, op.modelId, now);
        if (refused) return { kind: "applied", refused };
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
      const now = this.now();
      this.sql.exec(
        "UPDATE runs SET status = ?, usage = COALESCE(?, usage), error = COALESCE(?, error), updated_at = ? WHERE id = ?",
        status,
        extra.usage ? JSON.stringify(extra.usage) : null,
        extra.error ?? null,
        now,
        runId,
      );
      return this.log(
        null,
        null,
        {
          type: "run.update",
          runId,
          threadId: run.threadId,
          status,
          ...(extra.usage ? { usage: extra.usage } : {}),
          ...(extra.error ? { error: extra.error } : {}),
        },
        now,
      );
    });
  }

  /**
   * Saves a finished answer as a message and records the final status, in one step.
   * The thread's open end does not move: only a user action does that (§7).
   */
  completeRun(runId: string, result: RunResult): Change[] {
    return this.transact(() => this.finishRun(runId, result));
  }

  /** Runs inside the caller's transaction. */
  private finishRun(runId: string, result: RunResult): Change[] {
    const run = this.findRun(runId);
    if (!run || TERMINAL_RUN_STATUSES.has(run.status)) return [];
    this.settle(runId, result);
    const now = this.now();
    const out: Change[] = [];
    const thread = this.findThread(run.threadId);
    if (
      thread &&
      !thread.deleted_at &&
      result.parts.length > 0 &&
      !this.messageExists(run.answerMessageId)
    ) {
      const message: Message = {
        id: run.answerMessageId,
        threadId: run.threadId,
        parentId: run.promptMessageId,
        role: "assistant",
        parts: result.parts,
        runId,
      };
      this.insertMessage(message);
      out.push(this.log(null, null, { type: "message.append", message }, now));
    }
    this.sql.exec(
      "UPDATE runs SET status = ?, usage = ?, error = ?, updated_at = ? WHERE id = ?",
      result.status,
      result.usage ? JSON.stringify(result.usage) : null,
      result.error ?? null,
      now,
      runId,
    );
    out.push(
      this.log(
        null,
        null,
        {
          type: "run.update",
          runId,
          threadId: run.threadId,
          status: result.status,
          ...(result.usage ? { usage: result.usage } : {}),
          ...(result.error ? { error: result.error } : {}),
        },
        now,
      ),
    );
    return out;
  }

  // ---- What an answer may do (architecture §12, §17) ----

  private checkSetting(key: string, value: string): void {
    if (key === "defaultModel") {
      if (!isKnownModel(value)) reject("bad_request", "That model isn't available.");
      return;
    }
    if (key === "compareModels") {
      // Empty turns it off. Otherwise two to four models, each once.
      const ids = value === "" ? [] : value.split(",");
      const ok =
        ids.length === 0 ||
        (ids.length >= 2 &&
          ids.length <= MAX_COMPARED &&
          new Set(ids).size === ids.length &&
          ids.every(isKnownModel));
      if (!ok) reject("bad_request", "Those models can't be asked together.");
      return;
    }
    const company = key.startsWith(CONSENT_PREFIX) ? key.slice(CONSENT_PREFIX.length) : "";
    const current = isCompanyId(company) ? COMPANIES[company].consentVersion : null;
    if (current === null) reject("bad_request", "That setting doesn't exist.");
    // A yes counts only for the words we use now. An older app shows older words.
    if (value !== "" && value !== current)
      reject("bad_request", "Update the app to see what is sent now, then choose.", "update_app");
  }

  /**
   * How many other models' answers this question is showing: those asked for since the last
   * answer that took the place of everything before it. Ids are UUIDv7, so they sort by time,
   * as the apps read them.
   */
  private modelsBeside(promptMessageId: string, modelId: string): number {
    return this.sql
      .exec<{ n: number }>(
        `SELECT COUNT(DISTINCT model_id) AS n FROM runs
         WHERE prompt_message_id = ? AND model_id != ?
           AND id >= COALESCE(
             (SELECT MAX(id) FROM runs WHERE prompt_message_id = ? AND beside = 0), '')`,
        promptMessageId,
        modelId,
        promptMessageId,
      )
      .one().n;
  }

  /**
   * Decides whether a new answer may start, and if so holds the most it could cost. In the same
   * transaction as the request, so permission taken back a moment earlier always counts and
   * answers started together can't each see an untouched allowance.
   */
  private admit(runId: string, modelId: string, now: number): Refusal | null {
    if (!this.policy.accepts(modelId)) return "model_unavailable";
    const company = companyOf(modelId);
    // Simulated answers go nowhere and cost nothing.
    if (!company) return null;
    if (this.setting(CONSENT_PREFIX + company.id) !== company.consentVersion)
      return "no_permission";
    const run = this.findRun(runId);
    const words = this.pathTo(run?.continueMessageId ?? run?.promptMessageId ?? "")
      .flatMap((m) => m.parts.map((p) => (p.type === "text" ? p.text : "")))
      .join("\n");
    const inputTokens = estimateTokens(words) + INSTRUCTION_TOKENS;
    if (inputTokens > MAX_INPUT_TOKENS) return "too_long";
    const day = new Date(now).toISOString().slice(0, 10);
    if (this.spentOn(day) >= this.policy.dailyLimitMicros) return "daily_limit";
    const hold = maxCostMicros(modelId, inputTokens);
    this.sql.exec("UPDATE runs SET held_micros = ?, held_day = ? WHERE id = ?", hold, day, runId);
    this.addSpend(day, hold);
    return null;
  }

  /** Replaces what was held for an answer with what it cost. */
  private settle(runId: string, result: RunResult): void {
    const held = this.sql
      .exec<{ micros: number; day: string | null; dispatched: number }>(
        "SELECT held_micros AS micros, held_day AS day, dispatched FROM runs WHERE id = ?",
        runId,
      )
      .one();
    if (!held.day || held.micros === 0) return;
    // Nobody could tell us the cost: the answer was lost midway or its thread was deleted.
    if (!result.usage && (result.status === "interrupted" || result.costUnknown)) return;
    this.addSpend(held.day, (result.usage?.costMicros ?? 0) - held.micros);
    this.sql.exec("UPDATE runs SET held_micros = 0 WHERE id = ?", runId);
  }

  /** Today's spending against the day's limit, and when the UTC day ends. */
  allowance(): Allowance {
    const day = new Date(this.now()).toISOString().slice(0, 10);
    return {
      spentMicros: Math.max(0, this.spentOn(day)),
      limitMicros: this.policy.dailyLimitMicros,
      resetsAt: Date.parse(`${day}T00:00:00Z`) + 24 * 60 * 60 * 1000,
    };
  }

  /** What answers cost on a UTC day, with what unfinished ones might still cost. */
  spentOn(day: string): number {
    const rows = this.sql.exec<{ micros: number }>("SELECT micros FROM spend WHERE day = ?", day);
    return rows.toArray()[0]?.micros ?? 0;
  }

  /** Starts a day from `micros` already spent elsewhere. Repeating it changes nothing. */
  carrySpend(day: string, micros: number): void {
    this.sql.exec(
      "INSERT INTO spend (day, micros) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET micros = MAX(micros, excluded.micros)",
      day,
      micros,
    );
  }

  private addSpend(day: string, micros: number): void {
    this.sql.exec(
      "INSERT INTO spend (day, micros) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET micros = micros + excluded.micros",
      day,
      micros,
    );
  }

  private setting(key: string): string | undefined {
    return this.sql
      .exec<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)
      .toArray()[0]?.value;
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
        continue_message_id: string | null;
        beside: number;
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
          continueMessageId: r.continue_message_id,
          beside: r.beside === 1,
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

  /** An answer in our own copy of its words, with its question. Null if it has none. */
  reportedAnswer(
    runId: string,
  ): { model: string; servedBy: string | null; question: string; answer: string } | null {
    const run = this.findRun(runId);
    if (!run) return null;
    const text = (id: string) =>
      this.sql
        .exec<{ parts: string }>("SELECT parts FROM messages WHERE id = ?", id)
        .toArray()
        .flatMap((r) => JSON.parse(r.parts) as MessagePart[])
        .map((p) => (p.type === "text" ? String(p.text) : ""))
        .join("");
    const answer = text(run.answerMessageId);
    if (answer.trim() === "") return null;
    const { usage } = this.sql
      .exec<{ usage: string | null }>("SELECT usage FROM runs WHERE id = ?", runId)
      .one();
    return {
      model: run.modelId,
      servedBy: usage ? ((JSON.parse(usage) as Usage).servedBy ?? null) : null,
      question: text(run.promptMessageId),
      answer,
    };
  }

  // ---- Erasing the workspace ----

  /** False once everything here has been erased. */
  exists(): boolean {
    return (
      this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'runs'").toArray()
        .length > 0
    );
  }

  runIds(limit: number): string[] {
    return this.sql
      .exec<{ id: string }>("SELECT id FROM runs LIMIT ?", limit)
      .toArray()
      .map((r) => r.id);
  }

  forgetRuns(ids: string[]): void {
    this.transact(() => {
      for (const id of ids) this.sql.exec("DELETE FROM runs WHERE id = ?", id);
    });
  }

  snapshot(): Snapshot {
    const settings: Record<string, string> = {};
    for (const r of this.sql.exec<{ key: string; value: string }>(
      "SELECT key, value FROM settings",
    )) {
      settings[r.key] = r.value;
    }
    return Snapshot.parse({
      epoch: this.epoch(),
      seq: this.headSeq(),
      threads: this.sql.exec("SELECT * FROM threads").toArray(),
      messages: this.sql.exec("SELECT * FROM messages ORDER BY created_seq").toArray(),
      runs: this.sql
        .exec(
          "SELECT id, thread_id, prompt_message_id, answer_message_id, model_id, status, usage, error, beside FROM runs",
        )
        .toArray(),
      drafts: this.sql.exec("SELECT * FROM drafts").toArray(),
      settings,
    });
  }

  // ---- helpers ----

  private log(opId: string | null, deviceId: string | null, op: ServerOp, at: number): Change {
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

  /** True if a run has claimed this id for its answer, even if the answer isn't written yet. */
  private answerIdReserved(id: string): boolean {
    return this.sql.exec("SELECT 1 FROM runs WHERE answer_message_id = ?", id).toArray().length > 0;
  }

  /**
   * A new message continues the thread if it replies to the open end, or to the answer to the
   * open end. Replying to an answer is the normal follow-up, and it is the user's action, so a
   * finishing answer still never moves the open end by itself (§7).
   */
  private isAnswerTo(messageId: string, promptMessageId: string): boolean {
    return (
      this.sql
        .exec(
          "SELECT 1 FROM messages WHERE id = ? AND role = 'assistant' AND parent_id = ?",
          messageId,
          promptMessageId,
        )
        .toArray().length > 0
    );
  }

  private continuesHead(head: string | null, parentId: string | null): boolean {
    if (head === parentId) return true;
    if (parentId === null || head === null) return false;
    return (
      this.sql
        .exec(
          "SELECT 1 FROM messages WHERE id = ? AND role = 'assistant' AND parent_id = ?",
          parentId,
          head,
        )
        .toArray().length > 0
    );
  }

  /**
   * Deleted content must stay deleted (§8), including in the change history that devices
   * catch up from. Changes keep their place in the log, with content replaced by placeholders
   * that still pass validation.
   */
  private scrubHistory(threadId: string): void {
    const rows = this.sql
      .exec<{ seq: number; op: string }>(
        `SELECT seq, op FROM ops
         WHERE json_extract(op, '$.threadId') = ? OR json_extract(op, '$.message.threadId') = ?`,
        threadId,
        threadId,
      )
      .toArray();
    for (const row of rows) {
      const op = JSON.parse(row.op) as ServerOp;
      const scrubbed = scrubOp(op);
      if (scrubbed)
        this.sql.exec("UPDATE ops SET op = ? WHERE seq = ?", JSON.stringify(scrubbed), row.seq);
    }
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

function scrubOp(op: ServerOp): ServerOp | null {
  switch (op.type) {
    case "message.append":
      return {
        ...op,
        message: {
          ...op.message,
          parts: op.message.role === "user" ? [{ type: "text", text: "" }] : [],
        },
      } as ServerOp;
    case "thread.create":
      return { ...op, title: null };
    case "thread.rename":
      return { ...op, title: "Deleted" };
    case "draft.upsert":
      return { ...op, text: "" };
    default:
      return null;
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
