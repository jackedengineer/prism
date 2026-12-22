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
    const runs = await tx.all<{ thread_id: string; status: RunStatus }>(
      // The newest run of each thread decides answering or failed.
      `SELECT r.thread_id, r.status FROM runs r
       JOIN messages m ON m.id = r.prompt_message_id
       WHERE m.created_seq = (
         SELECT MAX(m2.created_seq) FROM runs r2 JOIN messages m2 ON m2.id = r2.prompt_message_id
         WHERE r2.thread_id = r.thread_id
       )`,
    );
    const latestRun = new Map(runs.map((r) => [r.thread_id, r.status]));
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
  /**
   * How a later try ended when it wrote nothing. This answer stays on screen, because the
   * later one has nothing to show in its place.
   */
  lastTry?: { status: RunStatus; error: string | null };
}

export interface ThreadView {
  thread: ThreadRow;
  /** The main path, root first: head back to the first message (architecture D4). */
  path: ThreadMessage[];
  /** Answers keyed by the message they answer. */
  answers: Map<string, ThreadAnswer>;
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
    const answers = new Map<string, ThreadAnswer>();
    for (const r of runs) {
      const earlier = answers.get(r.prompt_message_id);
      const wroteNothing =
        !isWorking(r.status) && r.status !== "done" && !byId.has(r.answer_message_id);
      if (earlier && wroteNothing && byId.has(earlier.answerMessageId)) {
        answers.set(r.prompt_message_id, {
          ...earlier,
          lastTry: { status: r.status, error: r.error },
        });
        continue;
      }
      answers.set(r.prompt_message_id, {
        runId: r.id,
        promptMessageId: r.prompt_message_id,
        answerMessageId: r.answer_message_id,
        modelId: r.model_id,
        status: r.status,
        usage: r.usage ? (JSON.parse(r.usage) as Usage) : null,
        error: r.error,
        sent: !pendingRuns.has(r.id),
      });
    }
    const path = mainPath(byId, thread.head_message_id, answers);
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
      hasBranches: rows.length > path.length,
    };
  });
}

/**
 * Walks from the head to the root. The head is the latest user message; its answer, when
 * saved, hangs below it and is added at the end.
 */
function mainPath(
  byId: Map<string, MessageRow>,
  head: string | null,
  answers: Map<string, ThreadAnswer>,
): MessageRow[] {
  const out: MessageRow[] = [];
  const seen = new Set<string>();
  let cursor = head ? byId.get(head) : undefined;
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    out.push(cursor);
    cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
  }
  out.reverse();
  const last = out.at(-1);
  const answer = last ? answers.get(last.id) : undefined;
  const saved = answer ? byId.get(answer.answerMessageId) : undefined;
  if (saved) out.push(saved);
  return out;
}
