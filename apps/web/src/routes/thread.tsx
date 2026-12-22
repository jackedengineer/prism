import { type ThreadMessage, threadView } from "@prism/client";
import { useLiveQuery } from "@prism/client/react";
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
import { Answer } from "../components/answer";
import { Composer } from "../components/composer";
import { Icon } from "../components/icon";
import { Markdown } from "../components/markdown";
import { StaleWaiting } from "../components/stale-waiting";
import { scrollBehavior } from "../components/use-media";
import { threadKey } from "../data/keys";
import { threadRoute } from "../router";

const WORKING = new Set(["queued", "running"]);

export function ThreadScreen() {
  const { threadId } = threadRoute.useParams();
  const { actions } = useApp();
  const view = useLiveQuery((store) => threadView(store, threadId), [threadId]);
  const scroller = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");

  const last = view?.path.at(-1);
  const head = view?.thread.head_message_id ?? null;
  const headAnswer = head ? view?.answers.get(head) : undefined;
  // What this tab just sent shows at once, while the thread's read catches up (brief: on screen
  // within 50 ms). Reads queue behind other work, so a message never waits for one.
  const sent = useSyncExternalStore(actions.sent.subscribe, () => actions.sent.of(threadId));
  const shownIds = useMemo(() => (view ? new Set(view.path.map((m) => m.id)) : null), [view]);
  const unshown = shownIds ? sent.filter((m) => !shownIds.has(m.messageId)) : sent;
  const latestSent = unshown.at(-1);
  // Its answer is about to start: it can be stopped, and nothing else can be sent meanwhile.
  const stopRunId = latestSent?.runId ?? headAnswer?.runId;
  const answering =
    latestSent !== undefined || (headAnswer ? WORKING.has(headAnswer.status) : false);

  // Seen it: clear the unread mark here and on the user's other devices (§8).
  useEffect(() => {
    if (!view || answering) return;
    if (view.thread.last_activity_at > view.thread.last_read_at) void actions.markRead(threadId);
  }, [view, answering, actions, threadId]);

  // "Answering" once and "Answer ready" once; never word by word (notes: Screen readers).
  const wasAnswering = useRef(false);
  useEffect(() => {
    if (answering && !wasAnswering.current) setAnnounce("Answering");
    if (!answering && wasAnswering.current) {
      setAnnounce(headAnswer?.status === "done" ? "Answer ready" : "");
    }
    wasAnswering.current = answering;
  }, [answering, headAnswer?.status]);

  useEffect(() => {
    if (shownIds) actions.sent.settle(threadId, shownIds);
  }, [shownIds, actions, threadId]);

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
          if (stopRunId) void actions.stop(stopRunId);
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
  }, [items, selectedId, answering, stopRunId, actions]);

  // The selected message takes focus, so screen readers and the next key start there.
  useEffect(() => {
    if (!selectedId) return;
    const el = document.querySelector<HTMLElement>(`[data-select-id="${selectedId}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }, [selectedId]);

  // A new thread starts with nothing selected.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the thread changes.
  useEffect(() => setSelectedId(null), [threadId]);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (el) setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
  }, []);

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

  const title = view
    ? (view.thread.title ?? firstText(view.path[0]) ?? "New thread")
    : (unshown[0]?.text ?? "New thread");

  return (
    <main className="thread">
      <div className="thread-scroll" ref={scroller} onScroll={onScroll}>
        <div className="thread-column">
          <h1 className="thread-heading">{title}</h1>
          {view?.path.map((m, i) => {
            if (m.role === "user") {
              const answer = view.answers.get(m.id);
              const next = view.path[i + 1];
              const saved = answer && next?.id === answer.answerMessageId ? next.parts : null;
              return (
                <section key={m.id} className="turn" data-message-id={m.id}>
                  <UserMessage message={m} selected={selectedId === m.id} />
                  <StaleWaiting threadId={view.thread.id} message={m} />
                  {answer && (
                    <Answer
                      answer={answer}
                      selectId={answerSelectId(answer.runId)}
                      selected={selectedId === answerSelectId(answer.runId)}
                      saved={saved}
                      isLatest={m.id === head}
                      onRetry={() => void actions.retry(view.thread.id, m.id, answer.modelId)}
                      onContinue={() => void actions.continueAnswer(view.thread.id, answer)}
                    />
                  )}
                </section>
              );
            }
            const prev = view.path[i - 1];
            const isAnswerOfPrev = prev && view.answers.get(prev.id)?.answerMessageId === m.id;
            if (isAnswerOfPrev) return null;
            return (
              <article
                key={m.id}
                className={selectedId === m.id ? "answer is-selected" : "answer"}
                data-select-id={m.id}
                tabIndex={-1}
              >
                <Markdown text={firstText(m) ?? ""} />
              </article>
            );
          })}
          {unshown.map((m) => (
            <section key={m.messageId} className="turn">
              <JustSent messageId={m.messageId} text={m.text} />
            </section>
          ))}
        </div>
      </div>
      {!atEnd && (
        <button
          type="button"
          className="jump-latest"
          onClick={() =>
            scroller.current?.scrollTo({
              top: scroller.current.scrollHeight,
              behavior: scrollBehavior(),
            })
          }
        >
          <Icon name="latest" small />
          Jump to latest
        </button>
      )}
      <div className="thread-composer">
        <Composer
          threadId={threadId}
          answering={answering}
          onStop={() => stopRunId && void actions.stop(stopRunId)}
          onSend={async (text) => {
            if (!view) return;
            await actions.reply(view, text);
            // The one scroll Prism makes: your new message moves near the top (brief A2).
            requestAnimationFrame(() => {
              const el = scroller.current?.querySelector(".turn:last-of-type");
              el?.scrollIntoView({ block: "start", behavior: scrollBehavior() });
            });
          }}
        />
      </div>
      {last && (
        <span className="sr-only" aria-live="polite">
          {announce}
        </span>
      )}
    </main>
  );
}

const answerSelectId = (runId: string) => `a:${runId}`;

/** Questions and answers in reading order, with the text C copies (answers: saved text). */
function selectable(view: NonNullable<Awaited<ReturnType<typeof threadView>>>) {
  const out: { id: string; text: string }[] = [];
  view.path.forEach((m, i) => {
    if (m.role === "user") {
      out.push({ id: m.id, text: firstText(m) ?? "" });
      const answer = view.answers.get(m.id);
      if (answer) {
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

/** A message this tab just sent, drawn before the thread's read shows it. */
function JustSent(props: { messageId: string; text: string }) {
  const { timings } = useApp();
  useLayoutEffect(() => timings.shown(props.messageId), [timings, props.messageId]);
  return (
    <div className="user-message">
      <h2 className="sr-only">You asked</h2>
      <p className="whitespace-pre-wrap">{props.text}</p>
    </div>
  );
}

function UserMessage(props: { message: ThreadMessage; selected: boolean }) {
  const { timings } = useApp();
  useLayoutEffect(() => timings.shown(props.message.id), [timings, props.message.id]);
  return (
    <div
      className={props.selected ? "user-message is-selected" : "user-message"}
      data-waiting={props.message.waiting || undefined}
      data-select-id={props.message.id}
      tabIndex={-1}
    >
      <h2 className="sr-only">You asked</h2>
      <p className="whitespace-pre-wrap">{firstText(props.message)}</p>
      {props.message.waiting && <span className="message-waiting">Waiting to send</span>}
    </div>
  );
}

function firstText(m: ThreadMessage | undefined): string | undefined {
  if (!m) return undefined;
  const t = m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
  return t || undefined;
}
