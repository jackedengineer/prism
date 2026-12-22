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
import { coarsePointer } from "../tray/input";
import { CopyButton } from "./copy-button";
import { Icon } from "./icon";
import { Markdown } from "./markdown";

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
 * One answer: the saved message once it exists, otherwise the live stream. While it is being
 * written the tray says so; the page only fills with words. Failure and stop states say what
 * happened and what to do next (brief §16). What can be done with a finished answer is in the
 * tray: a tap on the answer (on a touch screen) or its "Answer actions" button opens it.
 */
export function Answer(props: {
  answer: ThreadAnswer;
  saved: MessagePart[] | null;
  isLatest: boolean;
  onRetry: () => void;
  /** Carry on from an answer that stopped early. */
  onContinue: () => void;
  /** Opens this answer's actions in the tray, or puts them away. */
  onActions: () => void;
  /** Its actions are open. */
  chosen: boolean;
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
  const done = !working && hasText;
  // The receipt arrives when an answer ends in front of you; one that was already there has it.
  const [sawWriting] = useState(working);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a touch shortcut; the "Answer actions" button below does the same for keys and screen readers.
    <article
      className={props.selected ? "answer is-selected" : "answer"}
      aria-busy={working}
      aria-label={`Answer from ${model}`}
      data-select-id={props.selectId}
      data-chosen={props.chosen || undefined}
      data-live={working || undefined}
      tabIndex={props.selectId ? -1 : undefined}
      onClick={(e) => {
        // A tap anywhere on a finished answer opens its actions. Never with a mouse, where a
        // click starts a selection, and never on a link, a button or selected text.
        if (!done || !coarsePointer()) return;
        if ((e.target as Element).closest("a, button, pre, table")) return;
        if (!(window.getSelection()?.isCollapsed ?? true)) return;
        props.onActions();
      }}
    >
      {text ? <Markdown text={text} streaming={working} /> : null}
      <AnswerNotice
        answer={answer}
        hasText={hasText}
        onRetry={props.onRetry}
        onContinue={props.onContinue}
        isLatest={props.isLatest}
      />
      {!working && (
        <footer className="answer-footer" data-fresh={sawWriting || undefined}>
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
              <button
                type="button"
                className="icon-btn"
                title="Answer actions"
                aria-expanded={props.chosen}
                aria-controls="tray-actions"
                onClick={(e) => {
                  e.stopPropagation();
                  props.onActions();
                }}
              >
                <Icon name="more" />
                <span className="sr-only">Answer actions</span>
              </button>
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
