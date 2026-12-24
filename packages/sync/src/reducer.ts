import { type Change, type RunStatus, TERMINAL_RUN_STATUSES } from "@prism/protocol";
import type { SqlTx } from "./db";

type Op = Change["op"];

export interface ApplyMeta {
  /** Device that made the change, or null for the server. */
  deviceId: string | null;
  /** Server time for confirmed changes; device time for unsent ones. */
  at: number;
  /** Log position for confirmed changes; a large number for unsent ones, so they sort last. */
  seq: number;
}

/**
 * Applies one change to the device tables, with the same effects as the server's store.
 * Confirmed changes are already valid. Unsent ones may not be: those are skipped, returning
 * false, the same way the server would reject them.
 */
export async function applyOp(tx: SqlTx, op: Op, meta: ApplyMeta): Promise<boolean> {
  const live = async (id: string) =>
    (
      await tx.all<{ head: string | null }>(
        "SELECT head_message_id AS head FROM threads WHERE id = ? AND deleted_at IS NULL",
        [id],
      )
    )[0];
  const inThread = async (id: string, threadId: string) =>
    (await tx.all("SELECT 1 FROM messages WHERE id = ? AND thread_id = ?", [id, threadId])).length >
    0;

  switch (op.type) {
    case "thread.create": {
      if ((await tx.all("SELECT 1 FROM threads WHERE id = ?", [op.threadId])).length) return false;
      await tx.run(
        "INSERT INTO threads (id, title, title_source, created_at, last_activity_at) VALUES (?, ?, ?, ?, ?)",
        [op.threadId, op.title, op.title === null ? "auto" : "user", meta.at, meta.at],
      );
      return true;
    }
    case "thread.rename":
      if (!(await live(op.threadId))) return false;
      await tx.run("UPDATE threads SET title = ?, title_source = 'user' WHERE id = ?", [
        op.title,
        op.threadId,
      ]);
      return true;
    case "thread.pin":
      if (!(await live(op.threadId))) return false;
      await tx.run("UPDATE threads SET pinned = ? WHERE id = ?", [op.pinned ? 1 : 0, op.threadId]);
      return true;
    case "thread.read":
      if (!(await live(op.threadId))) return false;
      await tx.run("UPDATE threads SET last_read_at = MAX(last_read_at, ?) WHERE id = ?", [
        op.readAt,
        op.threadId,
      ]);
      return true;
    case "thread.setHead":
      if (!(await live(op.threadId)) || !(await inThread(op.headMessageId, op.threadId)))
        return false;
      await tx.run("UPDATE threads SET head_message_id = ? WHERE id = ?", [
        op.headMessageId,
        op.threadId,
      ]);
      return true;
    case "thread.delete": {
      const t = await tx.all<{ deleted_at: number | null }>(
        "SELECT deleted_at FROM threads WHERE id = ?",
        [op.threadId],
      );
      if (!t[0]) return false;
      if (t[0].deleted_at !== null) return true;
      await tx.run(
        "UPDATE threads SET deleted_at = ?, title = NULL, title_source = 'auto' WHERE id = ?",
        [meta.at, op.threadId],
      );
      await tx.run("UPDATE messages SET parts = '[]' WHERE thread_id = ?", [op.threadId]);
      await tx.run("DELETE FROM drafts WHERE thread_key = ?", [op.threadId]);
      return true;
    }
    case "message.append": {
      const m = op.message;
      const t = await live(m.threadId);
      if (!t) return false;
      if ((await tx.all("SELECT 1 FROM messages WHERE id = ?", [m.id])).length) return false;
      if (m.parentId !== null && !(await inThread(m.parentId, m.threadId))) return false;
      await tx.run(
        "INSERT INTO messages (id, thread_id, parent_id, role, parts, run_id, created_seq) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
          m.id,
          m.threadId,
          m.parentId,
          m.role,
          JSON.stringify(m.parts),
          "runId" in m ? (m.runId ?? null) : null,
          meta.seq,
        ],
      );
      // Only a user's message can become the open end, and only if it continues from it: its
      // parent is the open end, or the answer to it (§7, §8). Mirrors the server's rule.
      if (m.role === "user" && (await continuesHead(tx, t.head, m.parentId))) {
        await tx.run("UPDATE threads SET head_message_id = ?, last_activity_at = ? WHERE id = ?", [
          m.id,
          meta.at,
          m.threadId,
        ]);
      } else if (m.role === "user") {
        await tx.run("UPDATE threads SET last_activity_at = ? WHERE id = ?", [meta.at, m.threadId]);
      }
      return true;
    }
    case "draft.upsert": {
      if (op.threadId && !(await live(op.threadId))) return false;
      await tx.run(
        `INSERT INTO drafts (thread_key, device_id, text, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (thread_key, device_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`,
        [op.threadId ?? "new", op.deviceId, op.text, meta.at],
      );
      return true;
    }
    case "draft.delete":
      await tx.run("DELETE FROM drafts WHERE thread_key = ?", [op.threadId ?? "new"]);
      return true;
    case "setting.set":
      await tx.run(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        [op.key, op.value],
      );
      return true;
    case "run.start": {
      if ((await tx.all("SELECT 1 FROM runs WHERE id = ?", [op.runId])).length) return true;
      const t = await live(op.threadId);
      if (!t || t.head !== op.promptMessageId) return false;
      await tx.run(
        `INSERT INTO runs (id, thread_id, prompt_message_id, answer_message_id, model_id, status, beside)
         VALUES (?, ?, ?, ?, ?, 'queued', ?)`,
        [
          op.runId,
          op.threadId,
          op.promptMessageId,
          op.answerMessageId,
          op.modelId,
          op.beside ? 1 : 0,
        ],
      );
      return true;
    }
    case "run.stop":
      // The server decides the final status; nothing changes on the device until it does.
      return true;
    case "run.update": {
      const [r] = await tx.all<{ status: RunStatus }>("SELECT status FROM runs WHERE id = ?", [
        op.runId,
      ]);
      if (!r || TERMINAL_RUN_STATUSES.has(r.status)) return false;
      await tx.run(
        "UPDATE runs SET status = ?, usage = COALESCE(?, usage), error = COALESCE(?, error) WHERE id = ?",
        [op.status, op.usage ? JSON.stringify(op.usage) : null, op.error ?? null, op.runId],
      );
      return true;
    }
  }
}

async function continuesHead(
  tx: SqlTx,
  head: string | null,
  parentId: string | null,
): Promise<boolean> {
  if (head === parentId) return true;
  if (head === null || parentId === null) return false;
  const rows = await tx.all(
    "SELECT 1 FROM messages WHERE id = ? AND role = 'assistant' AND parent_id = ?",
    [parentId, head],
  );
  return rows.length > 0;
}
