import type { Rejection } from "./workspace";

/** What the person reads when the server refused one of their changes (brief §8, §16). */
export interface RejectionNotice {
  title: string;
  /** The server's own words: written for people, at most 500 characters. */
  reason: string;
  /**
   * Text the person typed that exists nowhere else now: the refused change has been dropped
   * from this device. Offered to copy so nothing they wrote is lost.
   */
  copyText: string | null;
  /** The thread it belongs to, if any, so the notice can sit beside it. */
  threadId: string | null;
}

export function describeRejection({ op, error }: Rejection): RejectionNotice {
  const reason = error.message;
  switch (op.type) {
    case "message.append":
      return {
        title: "Your message wasn't saved",
        reason,
        copyText: op.message.parts.map((p) => (p.type === "text" ? p.text : "")).join(""),
        threadId: op.message.threadId,
      };
    case "draft.upsert":
      return { title: "Your draft wasn't saved", reason, copyText: op.text, threadId: op.threadId };
    case "thread.rename":
      return {
        title: "The new name wasn't saved",
        reason,
        copyText: op.title,
        threadId: op.threadId,
      };
    case "thread.create":
      return { title: "The thread wasn't created", reason, copyText: null, threadId: op.threadId };
    case "run.start":
      return { title: "The answer couldn't start", reason, copyText: null, threadId: op.threadId };
    case "run.stop":
      return { title: "The answer couldn't be stopped", reason, copyText: null, threadId: null };
    case "thread.delete":
      return { title: "The thread wasn't deleted", reason, copyText: null, threadId: op.threadId };
    case "thread.pin":
    case "thread.read":
    case "thread.setHead":
      return {
        title: "A change to this thread wasn't saved",
        reason,
        copyText: null,
        threadId: op.threadId,
      };
    case "draft.delete":
    case "setting.set":
      return { title: "A change wasn't saved", reason, copyText: null, threadId: null };
  }
}
