import { type ComparedAnswer, isWorking } from "@prism/client";
import { modelInfo } from "@prism/models";
import { type KeyboardEvent, type ReactNode, useId } from "react";
import { Icon } from "./icon";

/** What a model's answer is doing, in a word. Nothing once it is simply there. */
function stateWord(a: ComparedAnswer): string | null {
  if (isWorking(a.status)) return a.sent ? "Answering" : "Waiting to send";
  switch (a.status) {
    case "failed":
      return a.saved ? null : "Failed";
    case "blocked":
      return "Declined";
    case "interrupted":
      return "Cut off";
    case "stopped":
      return "Stopped";
    default:
      return null;
  }
}

const nameOf = (a: ComparedAnswer) => modelInfo(a.modelId)?.label ?? a.modelId;
const shortOf = (a: ComparedAnswer) => modelInfo(a.modelId)?.short ?? a.modelId;

function State(props: { answer: ComparedAnswer }) {
  const word = stateWord(props.answer);
  if (!word) return null;
  const working = isWorking(props.answer.status);
  return (
    <span className="compare-state" data-working={working || undefined}>
      {working ? (
        <span className="compare-dot" aria-hidden="true" />
      ) : (
        // Stopping it was your doing, not something that went wrong.
        props.answer.status !== "stopped" && <Icon name="alert" small />
      )}
      <span className="compare-state-word">{word}</span>
    </span>
  );
}

/**
 * Several models' answers to one question (brief A4). Side by side while each column has room
 * to be read; otherwise one at a time, under a row that names every model and what it is
 * doing. Never by swiping. The answer in front is the one the next message replies to: its
 * model is pressed in, and the message box names it.
 */
export function Compare(props: {
  answers: readonly ComparedAnswer[];
  columns: boolean;
  /** The answer in front, by run. */
  front: string;
  onFront: (runId: string) => void;
  /** The thread's open end: the answer in front is the one the next message replies to. */
  replying: boolean;
  /** The answer the thread went on from, once it has. */
  kept?: string | undefined;
  children: (answer: ComparedAnswer) => ReactNode;
}) {
  const { answers, columns, front, onFront, replying } = props;
  const id = useId();
  const mark = (a: ComparedAnswer) =>
    a.runId === props.kept ? <span className="compare-kept">Replied to</span> : null;

  if (columns) {
    return (
      <div className="compare" data-layout="columns" data-count={answers.length}>
        {answers.map((a) => (
          <section
            key={a.modelId}
            className="compare-col"
            aria-label={nameOf(a)}
            data-front={(replying && a.runId === front) || undefined}
          >
            <header className="compare-head">
              {replying ? (
                <button
                  type="button"
                  className="compare-pick"
                  aria-pressed={a.runId === front}
                  aria-label={`Reply to ${nameOf(a)}`}
                  title={`Reply to ${shortOf(a)}`}
                  onClick={() => onFront(a.runId)}
                >
                  {nameOf(a)}
                </button>
              ) : (
                <h3 className="compare-pick" data-kept={a.runId === props.kept || undefined}>
                  {nameOf(a)}
                </h3>
              )}
              {mark(a)}
              <State answer={a} />
            </header>
            {props.children(a)}
          </section>
        ))}
      </div>
    );
  }

  const shown = answers.find((a) => a.runId === front) ?? answers[0];
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
    const at = tabs.indexOf(document.activeElement as HTMLElement);
    const to =
      e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : step && at >= 0 ? at + step : -1;
    if (to < 0) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    next?.focus();
    next?.click();
  };
  return (
    <div className="compare" data-layout="tabs" data-count={answers.length}>
      <div
        className="compare-tabs"
        role="tablist"
        aria-label={replying ? "Answers. The one on show is the one you reply to." : "Answers"}
        onKeyDown={onKeyDown}
      >
        {answers.map((a) => (
          <button
            key={a.modelId}
            type="button"
            role="tab"
            id={`${id}-tab-${a.modelId}`}
            className="compare-pick"
            aria-selected={a.runId === shown?.runId}
            aria-controls={`${id}-panel`}
            tabIndex={a.runId === shown?.runId ? 0 : -1}
            data-kept={a.runId === props.kept || undefined}
            onClick={() => onFront(a.runId)}
          >
            {shortOf(a)}
            <State answer={a} />
          </button>
        ))}
      </div>
      {shown && (
        <div
          className="compare-panel"
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-tab-${shown.modelId}`}
        >
          {mark(shown)}
          {props.children(shown)}
        </div>
      )}
    </div>
  );
}
