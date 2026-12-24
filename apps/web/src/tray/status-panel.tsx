import { type AnswerPhase, comparingLabel, countWords, statusLabel } from "@prism/client";
import { useAnswering, useSyncStatus } from "@prism/client/react";
import { modelInfo } from "@prism/models";
import { type Ref, useEffect, useRef, useState } from "react";
import { useApp } from "../app-context";
import { Icon } from "../components/icon";
import { type LiveAnswer, useTray } from "./context";

/** How much of the live answer has arrived, for the pill. Counted, never shown. */
function useWords(runId: string | undefined, listen: boolean): number {
  const { streams } = useApp();
  const [words, setWords] = useState(0);
  useEffect(() => {
    setWords(0);
    if (!runId || !listen) return;
    return streams.get(runId).subscribe((s) => setWords(countWords(s.text)));
  }, [runId, listen, streams]);
  return words;
}

/**
 * The tray while an answer is being written: a pill that says who is thinking, then how much
 * has been written, with Stop, and the way to threads when they live in the tray. The words
 * are for the eye; the thread announces "Answering" and "Answer ready" to screen readers once
 * each.
 */
export function StatusPanel(props: {
  ref: Ref<HTMLDivElement>;
  on: boolean;
  /** Threads are reached through the tray: the phone layout, or the sidebar hidden. */
  threadsInTray: boolean;
}) {
  const { screen, dispatch } = useTray();
  const { options } = useAnswering();
  const sync = useSyncStatus();
  // The last answer stays in the pill while it fades out, so its words don't blank first.
  const kept = useRef<LiveAnswer | null>(null);
  if (screen?.live) kept.current = screen.live;
  const live = screen?.live ?? kept.current;

  const words = useWords(live?.runId, props.on && live?.sent === true);
  const online = sync === "live" || sync === "catching_up";
  const phase: AnswerPhase = !live
    ? "starting"
    : !live.sent
      ? online
        ? "starting"
        : "unsent"
      : words > 0
        ? "writing"
        : live.status === "queued"
          ? "starting"
          : "thinking";
  const model = modelInfo(live?.modelId ?? options?.modelId ?? "")?.short ?? "Prism";
  // Several models at once: how many have answered, not one model's words.
  const comparing = live?.compare && phase !== "unsent" ? live.compare : null;
  const label = comparing ? comparingLabel(comparing) : statusLabel({ model, phase, words });
  // "Opus is thinking" and "Writing" swap with a fade; the counts tick in place.
  const kind = comparing
    ? comparing.ended === 0
      ? label
      : "answered"
    : phase === "writing"
      ? "writing"
      : label;

  return (
    <div
      ref={props.ref}
      className="tray-panel tray-pill tray-status"
      data-on={props.on || undefined}
      data-threads={props.threadsInTray || undefined}
      inert={!props.on}
    >
      {/* An answer can take minutes: the way to other threads stays where it was. */}
      {props.threadsInTray && (
        <button
          type="button"
          className="tray-ic tray-threads"
          aria-haspopup="dialog"
          title="Threads"
          onClick={() => dispatch({ type: "sheet", open: true })}
        >
          <Icon name="threads" />
          <span className="sr-only">Threads</span>
        </button>
      )}
      <span className="tray-dot" aria-hidden="true" />
      <span className="tray-status-label" aria-hidden="true">
        <Swap id={kind}>{label}</Swap>
      </span>
      <button type="button" className="tray-stop" title="Stop (Esc)" onClick={() => screen?.stop()}>
        <Icon name="stop" />
        <span className="sr-only">Stop</span>
      </button>
    </div>
  );
}

/** A label whose words change: the old ones fade where they are, the new ones rise in. */
function Swap(props: { id: string; children: string }) {
  const [shown, setShown] = useState({
    id: props.id,
    text: props.children,
    leaving: null as string | null,
    swapped: false,
  });
  if (shown.id !== props.id) {
    setShown({ id: props.id, text: props.children, leaving: shown.text, swapped: true });
  } else if (shown.text !== props.children) {
    setShown({ ...shown, text: props.children });
  }
  const { leaving } = shown;
  useEffect(() => {
    if (leaving === null) return;
    const t = setTimeout(() => setShown((s) => ({ ...s, leaving: null })), 140);
    return () => clearTimeout(t);
  }, [leaving]);
  return (
    <span className="tray-swap">
      {leaving !== null && (
        <span key={`out:${leaving}`} className="tray-swap-out">
          {leaving}
        </span>
      )}
      {/* The first words arrive with the pill; only a change of words moves. */}
      <span key={shown.id} className={shown.swapped ? "tray-swap-in" : undefined}>
        {props.children}
      </span>
    </span>
  );
}
