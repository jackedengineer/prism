import { COMPANIES, CONSENT_PREFIX, type CompanyId } from "@prism/models";
import type { ClientOp } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import type { ThreadAnswer, ThreadView } from "./queries";
import { type SentMessage, SentMessages } from "./sent";
import type { Timings } from "./timings";
import type { Workspace } from "./workspace";

/** Distributive Omit, so each change keeps its own fields. */
type Body<T> = T extends ClientOp ? Omit<T, "opId" | "deviceId" | "at"> : never;

/** Builds and saves changes for one device. Every user action goes through here. */
export class Actions {
  constructor(
    private readonly ws: Workspace,
    private readonly deviceId: string,
    private readonly now: () => number = Date.now,
    /** Times echo and first words for telemetry; none in tests that don't care. */
    private readonly timings: Timings | null = null,
  ) {}

  private op(body: Body<ClientOp>): ClientOp {
    return { ...body, opId: uuidv7(), deviceId: this.deviceId, at: this.now() } as ClientOp;
  }

  /** One user action: saved in one transaction and shown once. */
  private async save(...bodies: Body<ClientOp>[]): Promise<void> {
    await this.ws.mutate(...bodies.map((b) => this.op(b)));
  }

  /** What this tab just sent, shown at once while each thread's read catches up. */
  readonly sent = new SentMessages();

  /**
   * Starts a thread with its first message and asks for an answer. Returns the thread id at
   * once, so the screen can move there while the changes are still being sent.
   */
  async startThread(text: string, modelId: string): Promise<string> {
    const threadId = uuidv7();
    const messageId = uuidv7();
    const answer = run(threadId, messageId, modelId);
    await this.sending({ threadId, messageId, runId: answer.runId, text }, () =>
      this.save(
        { type: "thread.create", threadId, title: null },
        message(threadId, messageId, null, text),
        answer,
        { type: "draft.delete", threadId: null },
      ),
    );
    return threadId;
  }

  /** Replies at the open end of a thread: to the latest answer if it was saved, else the head. */
  async reply(view: ThreadView, text: string, modelId: string): Promise<void> {
    const { thread } = view;
    const head = thread.head_message_id;
    const answer = head ? view.answers.get(head) : undefined;
    const answered = answer && view.path.some((m) => m.id === answer.answerMessageId);
    const parentId = answered ? answer.answerMessageId : head;
    const messageId = uuidv7();
    const next = run(thread.id, messageId, modelId);
    await this.sending({ threadId: thread.id, messageId, runId: next.runId, text }, () =>
      this.save(message(thread.id, messageId, parentId, text), next, {
        type: "draft.delete",
        threadId: thread.id,
      }),
    );
  }

  /**
   * Shows a message the moment it is sent, before it is saved or read back, and takes it back
   * if saving fails (the composer then gets the text back). Starts its timings.
   */
  private async sending(m: SentMessage, save: () => Promise<void>): Promise<void> {
    this.timings?.sent(m.messageId, m.runId);
    this.sent.add(m);
    try {
      await save();
    } catch (err) {
      this.sent.remove(m.threadId, m.messageId);
      throw err;
    }
  }

  /** Asks again for an answer to the same message, for example after a failure. */
  async retry(threadId: string, promptMessageId: string, modelId: string): Promise<void> {
    await this.save(run(threadId, promptMessageId, modelId));
  }

  /** Asks the same model to carry on from an answer that stopped early. */
  async continueAnswer(threadId: string, answer: ThreadAnswer): Promise<void> {
    await this.save({
      ...run(threadId, answer.promptMessageId, answer.modelId),
      continueMessageId: answer.answerMessageId,
    });
  }

  /**
   * Takes back a message that is still waiting to send, with the answer it asked for and any
   * waiting replies to it. A thread whose first message is withdrawn goes too: it was never
   * sent. The text goes back into the message box as a draft. Throws if the server already
   * has the message.
   */
  async withdraw(threadId: string, messageId: string): Promise<{ threadGone: boolean }> {
    const pending = await this.ws.store.pending();
    const target = pending.find(
      (op) => op.type === "message.append" && op.message.id === messageId,
    );
    const sent = await this.ws.store.everSent();
    if (target?.type !== "message.append" || sent.has(target.opId))
      throw new Error("That message was already sent.");

    const threadIsNew =
      target.message.parentId === null &&
      pending.some((op) => op.type === "thread.create" && op.threadId === threadId);
    const gone = new Set([messageId]);
    for (const op of pending) {
      if (op.type === "message.append" && op.message.parentId && gone.has(op.message.parentId))
        gone.add(op.message.id);
    }
    const runs = new Set(
      pending.flatMap((op) =>
        op.type === "run.start" &&
        (threadIsNew ? op.threadId === threadId : gone.has(op.promptMessageId))
          ? [op.runId]
          : [],
      ),
    );
    const drop = pending.filter((op) => {
      if (threadIsNew && "threadId" in op && op.threadId === threadId) return true;
      switch (op.type) {
        case "message.append":
          return gone.has(op.message.id) || (threadIsNew && op.message.threadId === threadId);
        case "run.start":
        case "run.stop":
          return runs.has(op.runId);
        default:
          return false;
      }
    });
    await this.ws.discard(...drop.map((op) => op.opId));

    // Back into the message box, ahead of anything already drafted there: nothing typed is lost.
    const text = target.message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    const key = threadIsNew ? null : threadId;
    const existing = await this.ws.store.read(async (tx) => {
      const rows = await tx.all<{ text: string }>(
        "SELECT text FROM drafts WHERE thread_key = ? AND device_id = ?",
        [key ?? "new", this.deviceId],
      );
      return rows[0]?.text ?? "";
    });
    await this.saveDraft(key, existing.trim() ? `${text}\n\n${existing}` : text);
    return { threadGone: threadIsNew };
  }

  /** The model the next messages go to, on all of the person's devices. */
  async chooseModel(modelId: string): Promise<void> {
    await this.save({ type: "setting.set", key: "defaultModel", value: modelId });
  }

  /** Records a yes to the words on the permission screen (brief A7). */
  async allowCompany(id: CompanyId): Promise<void> {
    await this.save({
      type: "setting.set",
      key: CONSENT_PREFIX + id,
      value: COMPANIES[id].consentVersion,
    });
  }

  /** Takes the yes back: nothing more is sent to the company until it is given again. */
  async disallowCompany(id: CompanyId): Promise<void> {
    await this.save({ type: "setting.set", key: CONSENT_PREFIX + id, value: "" });
  }

  async stop(runId: string): Promise<void> {
    await this.save({ type: "run.stop", runId });
  }

  async markRead(threadId: string): Promise<void> {
    await this.save({ type: "thread.read", threadId, readAt: this.now() });
  }

  async saveDraft(threadId: string | null, text: string): Promise<void> {
    await this.save(
      text.trim() ? { type: "draft.upsert", threadId, text } : { type: "draft.delete", threadId },
    );
  }

  async pin(threadId: string, pinned: boolean): Promise<void> {
    await this.save({ type: "thread.pin", threadId, pinned });
  }

  async rename(threadId: string, title: string): Promise<void> {
    await this.save({ type: "thread.rename", threadId, title });
  }

  async delete(threadId: string): Promise<void> {
    await this.save({ type: "thread.delete", threadId });
  }
}

function message(
  threadId: string,
  id: string,
  parentId: string | null,
  text: string,
): Body<ClientOp> {
  return {
    type: "message.append",
    message: { id, threadId, parentId, role: "user", parts: [{ type: "text", text }] },
  };
}

function run(
  threadId: string,
  promptMessageId: string,
  modelId: string,
): Extract<Body<ClientOp>, { type: "run.start" }> {
  return {
    type: "run.start",
    runId: uuidv7(),
    threadId,
    promptMessageId,
    answerMessageId: uuidv7(),
    modelId,
  };
}
