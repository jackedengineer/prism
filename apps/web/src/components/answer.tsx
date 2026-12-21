import { formatCost, modelInfo } from "@prism/models";
import type { MessagePart } from "@prism/protocol";
import { useEffect, useLayoutEffect, useState } from "react";
import { useApp } from "../app-context";
import type { ThreadAnswer } from "../data/queries";
import type { StreamState } from "../data/stream";
import { CopyButton } from "./copy-button";
import { Icon } from "./icon";
import { Markdown } from "./markdown";

function textOf(parts: MessagePart[]): string {
  return parts.map((p) => (p.type === "text" ? p.text : "")).join("");
}

/** Follows one answer's live stream while it is being written. */
function useStream(runId: string, live: boolean): StreamState | null {
  const { streams } = useApp();
  const [state, setState] = useState<StreamState | null>(null);
  useEffect(() => {
    if (!live) return;
    return streams.get(runId).subscribe(setState);
  }, [runId, live, streams]);
  return state;
}

const WORKING = new Set(["queued", "running"]);

/**
 * One answer: the saved message once it exists, otherwise the live stream. Failure and stop
 * states say what happened and what to do next (brief §16).
 */
export function Answer(props: {
  answer: ThreadAnswer;
  saved: MessagePart[] | null;
  isLatest: boolean;
  onRetry: () => void;
  /** Carry on from an answer that stopped early. */
  onContinue: () => void;
  /** For keyboard selection (J, K, C, Esc). */
  selectId?: string;
  selected?: boolean;
}) {
  const { answer, saved } = props;
  const working = WORKING.has(answer.status);
  // Until the server has the request there is nothing to stream (and asking would 404).
  const stream = useStream(answer.runId, answer.sent && (working || saved === null));
  const text = saved ? textOf(saved) : (stream?.text ?? "");
  const { timings } = useApp();
  const hasText = text !== "";
  useLayoutEffect(() => {
    if (hasText) timings.firstText(answer.runId);
  }, [hasText, answer.runId, timings]);
  const model = modelInfo(answer.modelId)?.label ?? answer.modelId;

  return (
    <article
      className={props.selected ? "answer is-selected" : "answer"}
      aria-busy={working}
      aria-label={`Answer from ${model}`}
      data-select-id={props.selectId}
      tabIndex={props.selectId ? -1 : undefined}
    >
      {text ? (
        <Markdown text={text} streaming={working} />
      ) : working ? (
        <p className="answer-waiting">
          {!answer.sent
            ? "Starts when your message is sent"
            : answer.status === "queued"
              ? "Starting"
              : "Writing"}
        </p>
      ) : null}
      <AnswerNotice
        answer={answer}
        hasText={text.length > 0}
        onRetry={props.onRetry}
        onContinue={props.onContinue}
        isLatest={props.isLatest}
      />
      {!working && (
        <footer className="answer-footer">
          <p className="receipt">
            <span>{model}</span>
            <span>You chose it</span>
            {answer.usage && (
              <span className="receipt-cost">
                {formatCost(answer.usage.costMicros, { estimated: answer.usage.estimated })}
              </span>
            )}
          </p>
          {text && (
            <div className="answer-actions">
              <CopyButton text={text} />
            </div>
          )}
        </footer>
      )}
    </article>
  );
}

export function AnswerNotice(props: {
  answer: ThreadAnswer;
  hasText: boolean;
  isLatest: boolean;
  onRetry: () => void;
  onContinue: () => void;
}) {
  const { status } = props.answer;
  let message: string | null = null;
  switch (status) {
    case "failed":
      // The server writes this for people and never includes the provider's own words.
      message = props.answer.error ?? "The model couldn't answer. Try again.";
      break;
    case "interrupted":
      message = props.hasText
        ? "This answer stopped early."
        : "This answer stopped before it began.";
      break;
    case "stopped":
      message = props.hasText
        ? "You stopped this answer."
        : "You stopped this answer before it began.";
      break;
    case "blocked":
      message = "This answer was blocked.";
      break;
    default:
      return null;
  }
  return (
    <div className="answer-notice" role="status" data-status={status}>
      <Icon name="alert" small />
      <p>{message}</p>
      {props.isLatest && status !== "blocked" && (
        <div className="answer-notice-actions">
          {status === "interrupted" && props.hasText ? (
            <>
              <button type="button" className="btn" onClick={props.onContinue}>
                Continue
              </button>
              <button type="button" className="btn-quiet" onClick={props.onRetry}>
                Try again
              </button>
            </>
          ) : (
            <button type="button" className="btn" onClick={props.onRetry}>
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}
