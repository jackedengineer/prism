import type { MessagePart, RunStatus } from "@prism/protocol";
import type { ThreadAnswer, ThreadMessage, ThreadState, ThreadView } from "./queries";
import type { SentMessage } from "./sent";

/** What each thread state says in a list row. Idle says nothing. */
export const THREAD_STATE_LABEL: Record<ThreadState, string | null> = {
  answering: "Answering",
  failed: "Failed",
  unread: "New answer",
  waiting: "Waiting to send",
  idle: null,
};

export function isWorking(status: RunStatus): boolean {
  return status === "queued" || status === "running";
}

export function partsText(parts: readonly MessagePart[]): string {
  return parts.map((p) => (p.type === "text" ? p.text : "")).join("");
}

export interface OpenEnd {
  /** Sent from this device and not in the thread's read yet: shown at once. */
  unshown: readonly SentMessage[];
  /** An answer is coming at the end: it can be stopped, and nothing else sent meanwhile. */
  answering: boolean;
  /** The answer Stop stops. */
  stopRunId: string | undefined;
}

/** The end of a thread, where the composer is: what is still arriving and what Stop stops. */
export function openEnd(
  view: ThreadView | null | undefined,
  sent: readonly SentMessage[],
): OpenEnd {
  const shown = view ? new Set(view.path.map((m) => m.id)) : null;
  const unshown = shown ? sent.filter((m) => !shown.has(m.messageId)) : sent;
  const latestSent = unshown.at(-1);
  const head = view?.thread.head_message_id ?? null;
  const headAnswer = head ? view?.answers.get(head) : undefined;
  return {
    unshown,
    answering: latestSent !== undefined || (headAnswer ? isWorking(headAnswer.status) : false),
    stopRunId: latestSent?.runId ?? headAnswer?.runId,
  };
}

export type Turn =
  | {
      kind: "turn";
      message: ThreadMessage;
      answer: ThreadAnswer | undefined;
      /** The answer's saved parts, once the answer message is on the main path. */
      saved: MessagePart[] | null;
      /** The thread's open end, where Try again and Continue apply. */
      isLatest: boolean;
    }
  | { kind: "message"; message: ThreadMessage };

/** The main path as the screen shows it: each question with its answer, in reading order. */
export function turns(view: ThreadView): Turn[] {
  const head = view.thread.head_message_id;
  const out: Turn[] = [];
  view.path.forEach((m, i) => {
    if (m.role === "user") {
      const answer = view.answers.get(m.id);
      const next = view.path[i + 1];
      const saved = answer && next?.id === answer.answerMessageId ? next.parts : null;
      out.push({ kind: "turn", message: m, answer, saved, isLatest: m.id === head });
      return;
    }
    const prev = view.path[i - 1];
    if (prev && view.answers.get(prev.id)?.answerMessageId === m.id) return;
    out.push({ kind: "message", message: m });
  });
  return out;
}

export function threadTitle(
  view: ThreadView | null | undefined,
  unshown: readonly SentMessage[],
): string {
  if (!view) return unshown[0]?.text || "New thread";
  const first = view.path[0];
  return view.thread.title ?? ((first && partsText(first.parts)) || "New thread");
}
