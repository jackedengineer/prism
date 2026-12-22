import type { ThreadAnswer } from "./queries";
import type { TabSyncStatus } from "./workspace";

export interface Waiting {
  /** Messages the person wrote that haven't reached the server. */
  messages: number;
  /** Other changes: renames, drafts, read marks. */
  other: number;
}

/** What the sync line says. Counts what the person did, not the changes behind it. */
export function describeSync(
  s: TabSyncStatus,
  w: Waiting,
  /** How to start sync again on this platform. */
  restart = "Reload to try again.",
): string {
  const queued =
    w.messages > 0
      ? `${w.messages} ${w.messages === 1 ? "message" : "messages"} waiting to send`
      : w.other > 0
        ? "Changes waiting to send"
        : "";
  switch (s) {
    case "live":
      return w.messages > 0 ? queued : w.other > 0 ? "Saving changes" : "Up to date";
    case "offline":
      return queued ? `Offline. ${queued}.` : "Offline. Changes send when you reconnect.";
    case "connecting":
    case "catching_up":
    case "starting":
      return queued ? `Connecting. ${queued}.` : "Connecting";
    case "stopped":
      return `Sync stopped. ${restart}`;
  }
}

export type AnswerAction = "continue" | "retry";

/**
 * What an answer that didn't finish says, and what can be done about it. Null for answers
 * still working or done. Actions are offered only at the thread's open end, first one first.
 */
export function answerNotice(
  answer: Pick<ThreadAnswer, "status" | "error">,
  hasText: boolean,
  isLatest: boolean,
): { message: string; actions: AnswerAction[] } | null {
  let message: string;
  switch (answer.status) {
    case "failed":
      // The server writes this for people and never includes the provider's own words.
      message = answer.error ?? "The model couldn't answer. Try again.";
      break;
    case "interrupted":
      message = hasText ? "This answer stopped early." : "This answer stopped before it began.";
      break;
    case "stopped":
      message = hasText ? "You stopped this answer." : "You stopped this answer before it began.";
      break;
    case "blocked":
      return { message: "This answer was blocked.", actions: [] };
    default:
      return null;
  }
  const actions: AnswerAction[] = !isLatest
    ? []
    : answer.status === "interrupted" && hasText
      ? ["continue", "retry"]
      : ["retry"];
  return { message, actions };
}
