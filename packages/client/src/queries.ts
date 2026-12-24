import type { ClientOp } from "@prism/protocol";
import {
  type MessagePart,
  type MessageRow,
  partsOf,
  type RunRow,
  type RunStatus,
  type ThreadRow,
  type Usage,
} from "@prism/protocol";
import type { LocalStore } from "@prism/sync";
import { isWorking } from "./open-end";

/** What a thread row in the list shows at a glance (brief A1). */
export type ThreadState = "answering" | "failed" | "unread" | "waiting" | "idle";

export interface ThreadSummary {
  id: string;
  title: string;
  pinned: boolean;
  lastActivityAt: number;
  state: ThreadState;
  hasDraft: boolean;
}

const UNTITLED = "New thread";
const TITLE_CHARS = 80;

/** Threads by last activity, with the state each row shows. */
export async function threadList(store: LocalStore, deviceId: string): Promise<ThreadSummary[]> {
  return store.read(async (tx, pending) => {
    const waiting = waitingThreadIds(pending);
    const threads = await tx.all<ThreadRow>(
      "SELECT * FROM threads WHERE deleted_at IS NULL ORDER BY pinned DESC, last_activity_at DESC",
    );
    const runs = await tx.all<Pick<RunRow, "thread_id" | "status" | "model_id" | "beside">>(
      // The answers to each thread's newest question decide answering or failed.
      `SELECT r.thread_id, r.status, r.model_id, r.beside FROM runs r
       JOIN messages m ON m.id = r.prompt_message_id
       WHERE m.created_seq = (
         SELECT MAX(m2.created_seq) FROM runs r2 JOIN messages m2 ON m2.id = r2.prompt_message_id
         WHERE r2.thread_id = r.thread_id
       )
       ORDER BY r.id`,
    );
    const latestRun = newestStatus(runs);
    const drafts = new Set(
      (
        await tx.all<{ thread_key: string }>(
          "SELECT thread_key FROM drafts WHERE device_id = ? AND text != ''",
          [deviceId],
        )
      ).map((d) => d.thread_key),
    );
    const firstMessages = await tx.all<{ thread_id: string; parts: string }>(
      `SELECT thread_id, parts FROM messages m
       WHERE role = 'user' AND parent_id IS NULL`,
    );
    const firstText = new Map(firstMessages.map((m) => [m.thread_id, m.parts]));
    return threads.map((t) => {
      const run = latestRun.get(t.id);
      let state: ThreadState = "idle";
      if (waiting.has(t.id)) state = "waiting";
      else if (run === "queued" || run === "running") state = "answering";
      else if (run === "failed" || run === "interrupted") state = "failed";
      else if (run === "done" && t.last_activity_at > t.last_read_at) state = "unread";
      return {
        id: t.id,
        title: t.title ?? titleFrom(firstText.get(t.id)),
        pinned: t.pinned === 1,
        lastActivityAt: t.last_activity_at,
        state,
        hasDraft: drafts.has(t.id),
      };
    });
  });
}

/**
 * What each thread's newest question has come to. One answer: its status. Several beside each
 * other: answering while any is being written, then done if any finished, else how the last
 * one ended.
 */
function newestStatus(
  runs: readonly Pick<RunRow, "thread_id" | "status" | "model_id" | "beside">[],
): Map<string, RunStatus> {
  const byThread = new Map<string, Map<string, RunStatus>>();
  for (const r of runs) {
    let models = byThread.get(r.thread_id);
    if (!models || !r.beside) {
      models = new Map();
      byThread.set(r.thread_id, models);
    }
    models.set(r.model_id, r.status);
  }
  const out = new Map<string, RunStatus>();
  for (const [threadId, models] of byThread) {
    const all = [...models.values()];
    const status = all.find(isWorking) ?? all.find((s) => s === "done") ?? all.at(-1);
    if (status) out.set(threadId, status);
  }
  return out;
}

/** Thread ids with changes this device hasn't had confirmed yet. */
function waitingThreadIds(pending: readonly ClientOp[]): Set<string> {
  const ids = new Set<string>();
  for (const op of pending) {
    if ("threadId" in op && op.threadId) ids.add(op.threadId);
    else if (op.type === "message.append") ids.add(op.message.threadId);
  }
  return ids;
}

function titleFrom(parts: string | undefined): string {
  if (!parts) return UNTITLED;
  const text = (JSON.parse(parts) as MessagePart[])
    .map((p) => (p.type === "text" ? p.text : ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return UNTITLED;
  return text.length > TITLE_CHARS ? `${text.slice(0, TITLE_CHARS - 1)}…` : text;
}

export interface ThreadMessage {
  id: string;
  role: "user" | "assistant";
  parts: MessagePart[];
  /** True while only on this device. */
  waiting: boolean;
  /** When it was written, while it is waiting to send. */
  waitingSince: number | null;
  /** Waiting and never sent, so it can still be taken back. */
  withdrawable: boolean;
}

export interface ThreadAnswer {
  runId: string;
  promptMessageId: string;
  answerMessageId: string;
  modelId: string;
  status: RunStatus;
  usage: Usage | null;
  error: string | null;
  /** The server has the request, so its live stream exists. False while it waits to send. */
  sent: boolean;
  /** Asked for beside the question's other answers, not in their place. */
  beside: boolean;
  /**
   * How a later try ended when it wrote nothing. This answer stays on screen, because the
   * later one has nothing to show in its place.
   */
  lastTry?: { status: RunStatus; error: string | null };
}

/** One of several answers to the same question. */
export interface ComparedAnswer extends ThreadAnswer {
  /** Its saved parts, once the server has saved it. */
  saved: MessagePart[] | null;
}

export interface ThreadView {
  thread: ThreadRow;
  /** The main path, root first: head back to the first message (architecture D4). */
  path: ThreadMessage[];
  /**
   * The one answer the thread's line goes through for each question, keyed by the question.
   * Where several models answered: the one that was replied to, or until then the first with
   * something to show.
   */
  answers: Map<string, ThreadAnswer>;
  /** Questions several models answered: every answer, in the order they were asked for. */
  compared: Map<string, ComparedAnswer[]>;
  /** True if the thread has messages off the main path. */
  hasBranches: boolean;
}

/** One thread as the user should see it, or null if it doesn't exist (or was deleted). */
export async function threadView(store: LocalStore, threadId: string): Promise<ThreadView | null> {
  return store.read(async (tx, pending) => {
    const sentOps = new Set(
      (await tx.all<{ op_id: string }>("SELECT op_id FROM outbox WHERE sent_at IS NOT NULL")).map(
        (r) => r.op_id,
      ),
    );
    const sentMessages = new Set(
      pending.flatMap((op) =>
        op.type === "message.append" && sentOps.has(op.opId) ? [op.message.id] : [],
      ),
    );
    // Message id → when it was written, for messages only on this device.
    const pendingAt = new Map(
      pending.flatMap((op) =>
        op.type === "message.append" ? [[op.message.id, op.at] as const] : [],
      ),
    );
    const pendingRuns = new Set(
      pending.flatMap((op) => (op.type === "run.start" ? [op.runId] : [])),
    );
    const thread = (
      await tx.all<ThreadRow>("SELECT * FROM threads WHERE id = ? AND deleted_at IS NULL", [
        threadId,
      ])
    )[0];
    if (!thread) return null;
    const rows = await tx.all<MessageRow>("SELECT * FROM messages WHERE thread_id = ?", [threadId]);
    // Ids are UUIDv7, so ordering by id puts the newest run for a message last.
    const runs = await tx.all<RunRow>("SELECT * FROM runs WHERE thread_id = ? ORDER BY id", [
      threadId,
    ]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    // Every answer on show for each question: one, or one for each model asked beside it.
    const shown = new Map<string, ThreadAnswer[]>();
    for (const r of runs) {
      const answer: ThreadAnswer = {
        runId: r.id,
        promptMessageId: r.prompt_message_id,
        answerMessageId: r.answer_message_id,
        modelId: r.model_id,
        status: r.status,
        usage: r.usage ? (JSON.parse(r.usage) as Usage) : null,
        error: r.error,
        sent: !pendingRuns.has(r.id),
        beside: !!r.beside,
      };
      const list = shown.get(r.prompt_message_id) ?? [];
      shown.set(r.prompt_message_id, list);
      // Beside the others it takes its own model's place, or a new one. Otherwise it takes
      // the place of everything there, as trying again always has.
      const same = list.findIndex((a) => a.modelId === r.model_id);
      const at = !r.beside ? list.length - 1 : same;
      const earlier = list[at];
      const wroteNothing =
        !isWorking(r.status) && r.status !== "done" && !byId.has(r.answer_message_id);
      if (earlier && wroteNothing && byId.has(earlier.answerMessageId)) {
        list[at] = { ...earlier, lastTry: { status: r.status, error: r.error } };
      } else if (!r.beside) {
        list.splice(0, list.length, answer);
      } else if (same >= 0) {
        list[same] = answer;
      } else {
        list.push(answer);
      }
    }
    const line = lineFrom(byId, thread.head_message_id);
    const onLine = new Set(line.map((m) => m.id));
    const answers = new Map<string, ThreadAnswer>();
    const compared = new Map<string, ComparedAnswer[]>();
    for (const [promptId, list] of shown) {
      const replied = list.find((a) => onLine.has(a.answerMessageId));
      const something = list.find((a) => isWorking(a.status) || byId.has(a.answerMessageId));
      const lead = replied ?? something ?? list[0];
      if (lead) answers.set(promptId, lead);
      if (list.length > 1) {
        compared.set(
          promptId,
          list.map((a) => {
            const saved = byId.get(a.answerMessageId);
            return { ...a, saved: saved ? partsOf(saved) : null };
          }),
        );
      }
    }
    const path = mainPath(byId, line, answers);
    return {
      thread,
      path: path.map((m) => ({
        id: m.id,
        role: m.role === "assistant" ? "assistant" : "user",
        parts: partsOf(m),
        waiting: pendingAt.has(m.id),
        waitingSince: pendingAt.get(m.id) ?? null,
        withdrawable: pendingAt.has(m.id) && !sentMessages.has(m.id),
      })),
      answers,
      compared,
      hasBranches: rows.length > path.length,
    };
  });
}

/** Walks from the head, the latest user message, to the root. Root first. */
function lineFrom(byId: Map<string, MessageRow>, head: string | null): MessageRow[] {
  const out: MessageRow[] = [];
  const seen = new Set<string>();
  let cursor = head ? byId.get(head) : undefined;
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    out.push(cursor);
    cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
  }
  return out.reverse();
}

/** The line to the head, and the head's answer at the end once it is saved. */
function mainPath(
  byId: Map<string, MessageRow>,
  line: readonly MessageRow[],
  answers: Map<string, ThreadAnswer>,
): MessageRow[] {
  const out = [...line];
  const last = out.at(-1);
  const answer = last ? answers.get(last.id) : undefined;
  const saved = answer ? byId.get(answer.answerMessageId) : undefined;
  if (saved) out.push(saved);
  return out;
}
