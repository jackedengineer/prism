import {
  type ComparedAnswer,
  isWorking,
  modelsToAsk,
  openEnd,
  partsText,
  type ThreadMessage,
  type ThreadView,
  type Turn,
  threadTitle,
  threadView,
  turns,
} from "@prism/client";
import { useAnswering, useLiveQuery } from "@prism/client/react";
import { modelInfo } from "@prism/models";
import { motion, size, space } from "@prism/tokens";
import { Link } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useApp } from "../app-context";
import { AiNote } from "../components/ai-note";
import { useAllowance } from "../components/allowance";
import { Answer } from "../components/answer";
import { Compare } from "../components/compare";
import { CopyButton } from "../components/copy-button";
import { Icon } from "../components/icon";
import { Markdown } from "../components/markdown";
import { StaleWaiting } from "../components/stale-waiting";
import { ThreadOptions } from "../components/thread-options";
import { Topbar } from "../components/topbar";
import { scrollBehavior } from "../components/use-media";
import { threadKey } from "../data/keys";
import { threadRoute } from "../router";
import {
  type AnswerHandle,
  type LiveAnswer,
  type TrayScreen,
  useTray,
  useTrayScreen,
} from "../tray/context";
import { prefersReducedMotion } from "../tray/input";
import { springEasing } from "../tray/spring";

/** Where a message you just sent comes to rest, below the bar. */
const TOP_GAP = space.medium;
/** Between two answers side by side (the same as `.compare` in app.css). */
const COLUMN_GAP = space.section;

/** One thing in the thread, top to bottom. A sent message becomes a turn under the same id. */
type Row =
  | { kind: "turn"; id: string; text: string; turn: Extract<Turn, { kind: "turn" }> }
  | { kind: "sent"; id: string; text: string; asked: number }
  | { kind: "message"; id: string; message: ThreadMessage };

export function ThreadScreen() {
  const { threadId } = threadRoute.useParams();
  const { actions, streams } = useApp();
  const { permittedModel, options } = useAnswering();
  const tray = useTray();
  const view = useLiveQuery((store) => threadView(store, threadId), [threadId]);
  const scroller = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  // Where several models answered: which model's answer is in front, for each question, and
  // which questions that were replied to are showing their other answers again. Only on this
  // screen: looking is not a change.
  const [fronts, setFronts] = useState<ReadonlyMap<string, string>>(new Map());
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [width, setWidth] = useState(0);

  const last = view?.path.at(-1);
  // What this tab just sent shows at once, while the thread's read catches up (brief: on screen
  // within 50 ms). Reads queue behind other work, so a message never waits for one.
  const sent = useSyncExternalStore(actions.sent.subscribe, () => actions.sent.of(threadId));
  const shownIds = useMemo(() => (view ? new Set(view.path.map((m) => m.id)) : null), [view]);
  // Kept while its inputs are the same: the tray is told about this screen whenever what it
  // hands over changes, so a new list on every render would have the two re-render each other.
  const { unshown, answering, stopRunId, stopRunIds } = useMemo(
    () => openEnd(view, sent),
    [view, sent],
  );
  const head = view?.thread.head_message_id;
  const headAnswer = head ? view?.answers.get(head) : undefined;
  const headCompared = head ? view?.compared.get(head) : undefined;
  const headFront =
    head && headCompared ? inFront(headCompared, fronts.get(head), headAnswer) : undefined;
  // A reply goes to the answer in front once it is saved; until then to the one the thread
  // leads with. The message box names whichever it is.
  const replyTarget = headFront?.saved
    ? headFront
    : headCompared?.find((a) => a.runId === headAnswer?.runId && a.saved);
  const replyToMessage = replyTarget?.answerMessageId;
  const replyToModel = replyTarget?.modelId;
  const headStatus = (headCompared ?? []).some((a) => a.status === "done")
    ? "done"
    : headAnswer?.status;

  // Seen it: clear the unread mark here and on the user's other devices (§8).
  useEffect(() => {
    if (!view || answering) return;
    if (view.thread.last_activity_at > view.thread.last_read_at) void actions.markRead(threadId);
  }, [view, answering, actions, threadId]);

  // "Answering" once and "Answer ready" once; never word by word (notes: Screen readers).
  // An answer ended, here or before this thread was opened: what is left today may have changed.
  const readAllowance = useAllowance()?.refresh;
  useEffect(() => {
    if (!answering) readAllowance?.();
  }, [answering, readAllowance]);
  const wasAnswering = useRef(false);
  useEffect(() => {
    if (answering && !wasAnswering.current) setAnnounce("Answering");
    if (!answering && wasAnswering.current) {
      setAnnounce(headStatus === "done" ? "Answer ready" : "");
    }
    wasAnswering.current = answering;
  }, [answering, headStatus]);

  useEffect(() => {
    if (shownIds) actions.sent.settle(threadId, shownIds);
  }, [shownIds, actions, threadId]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const t of view ? turns(view) : []) {
      if (t.kind === "message") out.push({ kind: "message", id: t.message.id, message: t.message });
      else out.push({ kind: "turn", id: t.message.id, text: firstText(t.message) ?? "", turn: t });
    }
    for (const m of unshown)
      out.push({ kind: "sent", id: m.messageId, text: m.text, asked: m.runIds?.length ?? 1 });
    return out;
  }, [view, unshown]);

  // ---- What the tray needs from this thread ----
  // The pill follows the answer in front while it is being written, else the first that is.
  const atHead = headCompared ?? (headAnswer ? [headAnswer] : []);
  const working =
    (headFront && isWorking(headFront.status) ? headFront : undefined) ??
    atHead.find((a) => isWorking(a.status));
  const liveRun = working?.runId ?? stopRunId;
  const liveModel = working?.modelId;
  const liveSent = working?.sent ?? false;
  const liveStatus = working?.status ?? null;
  const asked = headCompared?.length ?? unshown.at(-1)?.runIds?.length ?? 0;
  const ended = headCompared?.filter((a) => !isWorking(a.status)).length ?? 0;
  const live = useMemo<LiveAnswer | null>(() => {
    if (!answering) return null;
    const one = { runId: liveRun, modelId: liveModel, sent: liveSent, status: liveStatus };
    return asked > 1 ? { ...one, compare: { total: asked, ended } } : one;
  }, [answering, liveRun, liveModel, liveSent, liveStatus, asked, ended]);

  const answerFor = useCallback(
    (runId: string): AnswerHandle | null => {
      for (const row of rows) {
        if (row.kind !== "turn") continue;
        const { compared, message, isLatest } = row.turn;
        const beside = compared?.find((a) => a.runId === runId);
        const answer = beside ?? (row.turn.answer?.runId === runId ? row.turn.answer : undefined);
        if (!answer) continue;
        const saved = beside ? beside.saved : row.turn.saved;
        const savedText = saved ? partsText(saved) : null;
        const text =
          savedText ?? (answer.status === "blocked" ? "" : streams.get(runId).current.text);
        const models = (compared ?? [answer]).map((a) => a.modelId);
        const handle: AnswerHandle = { text, question: row.text, canReport: !!savedText, models };
        if (isLatest && view) {
          // A model that has answered answers again in its own place; another goes beside.
          handle.retry = (modelId) =>
            models.includes(modelId)
              ? actions.retry(view.thread.id, message.id, modelId, !!compared)
              : actions.askBeside(view.thread.id, message.id, modelId);
        }
        return handle;
      }
      return null;
    },
    [rows, view, actions, streams],
  );

  // The newest message sent from here gets room under it, so it can rest at the top of the
  // page and the answer can grow into the space below, with nothing moving again.
  const newest = unshown.at(-1);
  const [room, setRoom] = useState<{ thread: string; id: string | null }>({
    thread: threadId,
    id: newest?.messageId ?? null,
  });
  if (room.thread !== threadId) setRoom({ thread: threadId, id: newest?.messageId ?? null });
  else if (newest && newest.messageId !== room.id)
    setRoom({ thread: threadId, id: newest.messageId });

  const { flights } = tray;
  const placed = useRef<string | null>(null);
  // The one scroll Prism makes: your new message moves up to where it rests (brief A2; ADR
  // 0006 for the wide window). It is placed at once and everything above slides into place
  // with it, as one movement with the words leaving the tray; nothing scrolls afterwards.
  useLayoutEffect(() => {
    if (!newest || placed.current === newest.messageId) return;
    placed.current = newest.messageId;
    const box = scroller.current;
    const col = column.current;
    const turn = box?.querySelector<HTMLElement>(`[data-message-id="${newest.messageId}"]`);
    if (!box || !col || !turn) return;
    const before = box.scrollTop;
    const top = turn.getBoundingClientRect().top - box.getBoundingClientRect().top + before;
    // How far below the top it rests is the layout's call (--land in app.css): at the top on a
    // phone, lower on a wide window so the end of what came before stays in view.
    const land = Number.parseFloat(getComputedStyle(turn).scrollMarginTop);
    box.scrollTop = Math.max(0, top - (Number.isFinite(land) ? land : TOP_GAP));
    const moved = box.scrollTop - before;
    // Measured before the column moves: the words fly to where the bubble comes to rest.
    const bubble = turn.querySelector<HTMLElement>(".bubble");
    if (bubble) flights.land(bubble, newest.text);
    if (moved > 0 && !prefersReducedMotion()) {
      const { duration, bounce } = motion.spring.send;
      const { easing, ms } = springEasing(duration, bounce);
      col.animate(
        [
          { transform: `translateY(${Math.min(moved, box.clientHeight)}px)` },
          { transform: "translateY(0)" },
        ],
        { duration: ms, easing },
      );
    }
  }, [newest, flights]);

  // For a moment after another thread is opened, the last one's read is still here.
  const current = view?.thread.id === threadId;
  const send = useCallback(
    async (text: string, models: readonly string[]) => {
      // The composer only sends when this thread has been read; if not, it keeps the text.
      if (!view || !current) throw new Error("thread not read yet");
      await actions.reply(view, text, models, replyToMessage);
    },
    [view, current, actions, replyToMessage],
  );
  // Every answer still being written stops together.
  const stop = useCallback(() => void actions.stop(...stopRunIds), [stopRunIds, actions]);
  const ready = !!view && current;
  const screen = useMemo<TrayScreen>(
    () => ({ threadId, ready, send, live, stop, answer: answerFor, replyTo: replyToModel }),
    [threadId, ready, send, live, stop, answerFor, replyToModel],
  );
  // The tray waits until it is known what the thread is doing: a message box that turned
  // into the pill a moment later would take the first words typed into it. A thread that
  // doesn't exist has nothing to reply to.
  const known = view !== null && (view !== undefined || unshown.length > 0);
  useTrayScreen(known ? screen : null);

  // Selectable messages in reading order: each question and each answer.
  const items = useMemo(() => (view ? selectable(view) : []), [view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const selection = window.getSelection();
      const index = selectedId ? items.findIndex((i) => i.id === selectedId) : -1;
      const action = threadKey({
        key: e.key,
        mod: e.metaKey || e.ctrlKey,
        shift: e.shiftKey,
        alt: e.altKey,
        inField: !!target?.closest("textarea, input, [contenteditable='true']"),
        hasTextSelection: !!selection && !selection.isCollapsed,
        selected: index >= 0 ? index : null,
        count: items.length,
        answering,
      });
      if (!action) return;
      e.preventDefault();
      switch (action.type) {
        case "stop":
          void actions.stop(...stopRunIds);
          return;
        case "clearTextSelection":
          selection?.removeAllRanges();
          return;
        case "select":
          setSelectedId(items[action.index]?.id ?? null);
          return;
        case "copy": {
          const item = items[index];
          // An answer still arriving has no saved text yet: copy what is on screen of it, the
          // answer's own text only, not its receipt or buttons.
          const body =
            item && document.querySelector(`[data-select-id="${item.id}"] .prose-answer`);
          const text = item?.text || body?.textContent || "";
          void navigator.clipboard.writeText(text).then(() => setAnnounce("Copied"));
          return;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, selectedId, answering, stopRunIds, actions]);

  // The selected message takes focus, so screen readers and the next key start there.
  useEffect(() => {
    if (!selectedId) return;
    const el = document.querySelector<HTMLElement>(`[data-select-id="${selectedId}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }, [selectedId]);

  // A new thread starts with nothing selected, and each comparison as it is read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the thread changes.
  useEffect(() => {
    setSelectedId(null);
    setFronts(new Map());
    setOpened(new Set());
  }, [threadId]);

  // How much room answers have side by side. Before the first paint, so a comparison is drawn
  // once, in the layout it keeps.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the scroller exists once the thread is read.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    setWidth(box.clientWidth);
    const watch = new ResizeObserver(() => setWidth(box.clientWidth));
    watch.observe(box);
    return () => watch.disconnect();
  }, [view === undefined]);
  /** Side by side only while every column can be read (brief A4): else one at a time. */
  const sideBySide = (count: number) =>
    width >= count * size.compareColumnMin + (count - 1) * COLUMN_GAP + 2 * space.page;

  // Whether the end of what has been written is in view. Measured from the words themselves,
  // not the scroll height: the newest message keeps empty room under it for its answer.
  const onScroll = useCallback(() => {
    const box = scroller.current;
    const col = column.current;
    if (!box || !col) return;
    const last = col.lastElementChild;
    const end = (last?.matches(".turn") ? last.lastElementChild : last) ?? col;
    const floor =
      box.getBoundingClientRect().bottom - Number.parseFloat(getComputedStyle(col).paddingBottom);
    setAtEnd(end.getBoundingClientRect().bottom - floor < 48);
  }, []);
  // An answer growing past the fold counts too, though nothing scrolled.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the column exists once the thread is read.
  useEffect(() => {
    const col = column.current;
    if (!col) return;
    const watch = new ResizeObserver(onScroll);
    watch.observe(col);
    return () => watch.disconnect();
  }, [onScroll, view === undefined]);

  if (view === undefined && unshown.length === 0)
    return <main className="thread" aria-busy="true" />;
  if (view === null) {
    return (
      <main className="thread thread-missing">
        <p>This thread doesn't exist, or it was deleted.</p>
        <Link to="/" className="btn-quiet">
          Go to Home
        </Link>
      </main>
    );
  }

  const title = threadTitle(view, unshown);
  const chosen = tray.state.selected;
  const lastRow = rows.at(-1);
  const settled = !answering && lastRow?.kind !== "sent";

  return (
    <main className="thread">
      <Topbar className="thread-top">
        <h1 className="thread-heading">{title}</h1>
        {view && <ThreadOptions view={view} title={title} />}
      </Topbar>
      <div className="thread-scroll" ref={scroller} onScroll={onScroll}>
        <div className="thread-column" ref={column} data-focus={chosen !== null || undefined}>
          {rows.map((row) => {
            if (row.kind === "message") {
              const m = row.message;
              return (
                <article
                  key={row.id}
                  className={selectedId === m.id ? "answer is-selected" : "answer"}
                  data-select-id={m.id}
                  tabIndex={-1}
                >
                  <Markdown text={firstText(m) ?? ""} />
                </article>
              );
            }
            const turn = row.kind === "turn" ? row.turn : undefined;
            const answer = turn?.answer;
            // Several models answered: all of them at the open end; after a reply, the one
            // replied to, with the others a press away.
            const compared = turn?.compared;
            const comparing = !!compared && (turn?.isLatest || opened.has(row.id));
            const others = compared?.filter((a) => a.runId !== answer?.runId) ?? [];
            const here = compared ?? (answer ? [answer] : []);
            // A message on its way to several models already sits where their columns will
            // be, so its words land in the right place (they fly there from the tray).
            const asked =
              row.kind === "sent"
                ? row.asked
                : !answer && turn?.isLatest && options
                  ? modelsToAsk(options).length
                  : 0;
            const columns = compared ? (comparing ? compared.length : 0) : asked > 1 ? asked : 0;
            return (
              <section
                key={row.id}
                className="turn"
                data-message-id={row.id}
                data-room={room.id === row.id || undefined}
                data-chosen={here.some((a) => a.runId === chosen) || undefined}
                data-columns={columns && sideBySide(columns) ? columns : undefined}
              >
                <UserMessage
                  id={row.id}
                  text={row.text}
                  waiting={turn?.message.waiting ?? false}
                  selected={selectedId === row.id}
                />
                {turn && view && <StaleWaiting threadId={view.thread.id} message={turn.message} />}
                {turn && compared && comparing && view && (
                  <Compare
                    answers={compared}
                    columns={sideBySide(compared.length)}
                    front={inFront(compared, fronts.get(row.id), answer).runId}
                    onFront={(runId) => {
                      const model = compared.find((a) => a.runId === runId)?.modelId;
                      if (model) setFronts((was) => new Map(was).set(row.id, model));
                    }}
                    replying={turn.isLatest}
                    kept={turn.isLatest ? undefined : answer?.runId}
                  >
                    {(a) => (
                      <Answer
                        answer={a}
                        named={sideBySide(compared.length)}
                        selectId={answerSelectId(a.runId)}
                        selected={selectedId === answerSelectId(a.runId)}
                        chosen={chosen === a.runId}
                        onActions={() => tray.dispatch({ type: "select", runId: a.runId })}
                        saved={a.saved}
                        isLatest={turn.isLatest}
                        onRetry={async () => {
                          // The same model again: only its own answer is replaced.
                          if (await permittedModel(a.modelId))
                            await actions.retry(view.thread.id, row.id, a.modelId, true);
                        }}
                        onContinue={async () => {
                          if (await permittedModel(a.modelId))
                            await actions.continueAnswer(view.thread.id, a, true);
                        }}
                      />
                    )}
                  </Compare>
                )}
                {turn && answer && view && !comparing && (
                  <Answer
                    answer={answer}
                    selectId={answerSelectId(answer.runId)}
                    selected={selectedId === answerSelectId(answer.runId)}
                    chosen={chosen === answer.runId}
                    onActions={() => tray.dispatch({ type: "select", runId: answer.runId })}
                    saved={turn.saved}
                    isLatest={turn.isLatest}
                    onRetry={async () => {
                      const modelId = await permittedModel();
                      if (modelId) await actions.retry(view.thread.id, row.id, modelId);
                    }}
                    onContinue={async () => {
                      if (await permittedModel(answer.modelId))
                        await actions.continueAnswer(view.thread.id, answer);
                    }}
                  />
                )}
                {turn && compared && !turn.isLatest && others.length > 0 && (
                  <div className="compare-also">
                    <button
                      type="button"
                      className="btn-quiet"
                      aria-expanded={comparing}
                      onClick={() =>
                        setOpened((was) => {
                          const next = new Set(was);
                          if (!next.delete(row.id)) next.add(row.id);
                          return next;
                        })
                      }
                    >
                      {comparing
                        ? "Show only the answer you replied to"
                        : `${names(others)} also answered`}
                    </button>
                  </div>
                )}
              </section>
            );
          })}
          {settled && <AiNote />}
        </div>
      </div>
      {!atEnd && (
        <button
          type="button"
          className="jump-latest"
          title="Jump to latest"
          onClick={() =>
            scroller.current?.scrollTo({
              top: scroller.current.scrollHeight,
              behavior: scrollBehavior(),
            })
          }
        >
          <Icon name="latest" />
          <span className="sr-only">Jump to latest</span>
        </button>
      )}
      {last && (
        <span className="sr-only" aria-live="polite">
          {announce}
        </span>
      )}
    </main>
  );
}

const answerSelectId = (runId: string) => `a:${runId}`;

/** The answer in front of a comparison: the model chosen here, else the one the thread leads with. */
function inFront(
  answers: readonly ComparedAnswer[],
  modelId: string | undefined,
  lead: { runId: string } | undefined,
): ComparedAnswer {
  const front =
    answers.find((a) => a.modelId === modelId) ??
    answers.find((a) => a.runId === lead?.runId) ??
    answers[0];
  if (!front) throw new Error("a comparison has answers");
  return front;
}

/** "Opus", "Opus and Haiku", "Opus, Sonnet and Haiku". */
function names(answers: readonly ComparedAnswer[]): string {
  const all = answers.map((a) => modelInfo(a.modelId)?.short ?? a.modelId);
  const lastName = all.pop() ?? "";
  return all.length > 0 ? `${all.join(", ")} and ${lastName}` : lastName;
}

/** Questions and answers in reading order, with the text C copies (answers: saved text). */
function selectable(view: ThreadView) {
  const out: { id: string; text: string }[] = [];
  view.path.forEach((m, i) => {
    if (m.role === "user") {
      out.push({ id: m.id, text: firstText(m) ?? "" });
      const answer = view.answers.get(m.id);
      const beside = m.id === view.thread.head_message_id ? view.compared.get(m.id) : undefined;
      if (beside) {
        // The open end of a comparison: every answer, in the order they are shown.
        for (const a of beside)
          out.push({ id: answerSelectId(a.runId), text: a.saved ? partsText(a.saved) : "" });
      } else if (answer) {
        const next = view.path[i + 1];
        const saved = next?.id === answer.answerMessageId ? firstText(next) : undefined;
        out.push({ id: answerSelectId(answer.runId), text: saved ?? "" });
      }
      return;
    }
    const prev = view.path[i - 1];
    if (prev && view.answers.get(prev.id)?.answerMessageId === m.id) return;
    out.push({ id: m.id, text: firstText(m) ?? "" });
  });
  return out;
}

/**
 * Your message, as a bubble. The same element shows it from the moment it is sent, through
 * the thread's read catching up, so the words that flew here from the tray never blink.
 */
function UserMessage(props: { id: string; text: string; waiting: boolean; selected: boolean }) {
  const { timings } = useApp();
  useLayoutEffect(() => timings.shown(props.id), [timings, props.id]);
  return (
    <div
      className={props.selected ? "user-message is-selected" : "user-message"}
      data-waiting={props.waiting || undefined}
      data-select-id={props.id}
      tabIndex={-1}
    >
      <h2 className="sr-only">You asked</h2>
      <div className="bubble-row">
        <p className="bubble">{props.text}</p>
        {/* Beside the bubble on a wide window with a mouse; the keys and the tray do it elsewhere. */}
        <div className="message-actions">
          <CopyButton text={props.text} label="Copy your message" />
        </div>
      </div>
      {props.waiting && <span className="message-waiting">Waiting to send</span>}
    </div>
  );
}

function firstText(m: ThreadMessage | undefined): string | undefined {
  return (m && partsText(m.parts)) || undefined;
}
