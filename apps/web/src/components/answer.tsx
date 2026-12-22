import {
  answerNotice,
  isWorking,
  partsText,
  type StreamState,
  type ThreadAnswer,
} from "@prism/client";
import { apiModelLabel, formatCost, modelInfo } from "@prism/models";
import type { MessagePart } from "@prism/protocol";
import { useEffect, useLayoutEffect, useState } from "react";
import { useApp } from "../app-context";
import { CopyButton } from "./copy-button";
import { Icon } from "./icon";
import { Markdown } from "./markdown";
import { ReportDialog } from "./report-dialog";

const textOf = partsText;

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

/**
 * One answer: the saved message once it exists, otherwise the live stream. Failure and stop
 * states say what happened and what to do next (brief §16).
 */
export function Answer(props: {
  answer: ThreadAnswer;
  saved: MessagePart[] | null;
  /** What it answers, shown when the answer is reported. */
  question: string;
  isLatest: boolean;
  onRetry: () => void;
  /** Carry on from an answer that stopped early. */
  onContinue: () => void;
  /** For keyboard selection (J, K, C, Esc). */
  selectId?: string;
  selected?: boolean;
}) {
  const { answer, saved } = props;
  const working = isWorking(answer.status);
  // Until the server has the request there is nothing to stream (and asking would 404).
  const stream = useStream(answer.runId, answer.sent && (working || saved === null));
  // A declined answer shows nothing of itself, whatever had already arrived.
  const text = saved ? textOf(saved) : answer.status === "blocked" ? "" : (stream?.text ?? "");
  const { timings } = useApp();
  const hasText = text !== "";
  useLayoutEffect(() => {
    if (hasText) timings.firstText(answer.runId);
  }, [hasText, answer.runId, timings]);
  const asked = modelInfo(answer.modelId)?.label ?? answer.modelId;
  const servedBy = answer.usage?.servedBy;
  const model = servedBy ? apiModelLabel(servedBy) : asked;
  const [reporting, setReporting] = useState(false);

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
              : "Thinking"}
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
            {servedBy && <span>Answered because {asked} declined</span>}
            {answer.usage && (
              <span className="receipt-cost">
                {formatCost(answer.usage.costMicros, { estimated: answer.usage.estimated })}
              </span>
            )}
          </p>
          {text && (
            <div className="answer-actions">
              <CopyButton text={text} />
              {/* Only an answer the server has saved can be reported: it quotes its own copy. */}
              {saved && (
                <button
                  type="button"
                  className="copy-btn"
                  aria-haspopup="dialog"
                  onClick={() => setReporting(true)}
                >
                  <Icon name="flag" small />
                  Report
                </button>
              )}
            </div>
          )}
        </footer>
      )}
      {reporting && (
        <ReportDialog
          runId={answer.runId}
          question={props.question}
          answer={text}
          onClose={() => setReporting(false)}
        />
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
  const notice = answerNotice(props.answer, props.hasText, props.isLatest);
  if (!notice) return null;
  const { status } = props.answer;
  const message = notice.message;
  return (
    <div className="answer-notice" role="status" data-status={status}>
      <Icon name="alert" small />
      <p>{message}</p>
      {notice.actions.length > 0 && (
        <div className="answer-notice-actions">
          {notice.actions[0] === "continue" ? (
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
