import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../app-context";
import { Answer } from "../components/answer";
import { Composer } from "../components/composer";
import { Icon } from "../components/icon";
import { Markdown } from "../components/markdown";
import { StaleWaiting } from "../components/stale-waiting";
import { scrollBehavior } from "../components/use-media";
import { type ThreadMessage, threadView } from "../data/queries";
import { useLiveQuery } from "../data/react";
import { threadRoute } from "../router";

const WORKING = new Set(["queued", "running"]);

export function ThreadScreen() {
  const { threadId } = threadRoute.useParams();
  const { actions } = useApp();
  const view = useLiveQuery((store) => threadView(store, threadId), [threadId]);
  const scroller = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);

  const last = view?.path.at(-1);
  const head = view?.thread.head_message_id ?? null;
  const headAnswer = head ? view?.answers.get(head) : undefined;
  const answering = headAnswer ? WORKING.has(headAnswer.status) : false;

  // Seen it: clear the unread mark here and on the user's other devices (§8).
  useEffect(() => {
    if (!view || answering) return;
    if (view.thread.last_activity_at > view.thread.last_read_at) void actions.markRead(threadId);
  }, [view, answering, actions, threadId]);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (el) setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
  }, []);

  if (view === undefined) return <main className="thread" aria-busy="true" />;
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

  const title = view.thread.title ?? firstText(view.path[0]) ?? "New thread";

  return (
    <main className="thread">
      <div className="thread-scroll" ref={scroller} onScroll={onScroll}>
        <div className="thread-column">
          <h1 className="thread-heading">{title}</h1>
          {view.path.map((m, i) => {
            if (m.role === "user") {
              const answer = view.answers.get(m.id);
              const next = view.path[i + 1];
              const saved = answer && next?.id === answer.answerMessageId ? next.parts : null;
              return (
                <section key={m.id} className="turn" data-message-id={m.id}>
                  <UserMessage message={m} />
                  <StaleWaiting threadId={view.thread.id} message={m} />
                  {answer && (
                    <Answer
                      answer={answer}
                      saved={saved}
                      isLatest={m.id === head}
                      onRetry={() => void actions.retry(view.thread.id, m.id, answer.modelId)}
                    />
                  )}
                </section>
              );
            }
            const prev = view.path[i - 1];
            const isAnswerOfPrev = prev && view.answers.get(prev.id)?.answerMessageId === m.id;
            if (isAnswerOfPrev) return null;
            return (
              <article key={m.id} className="answer">
                <Markdown text={firstText(m) ?? ""} />
              </article>
            );
          })}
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
          threadId={view.thread.id}
          answering={answering}
          onStop={() => headAnswer && void actions.stop(headAnswer.runId)}
          onSend={async (text) => {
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
          {answering ? "Writing an answer" : ""}
        </span>
      )}
    </main>
  );
}

function UserMessage(props: { message: ThreadMessage }) {
  return (
    <div className="user-message" data-waiting={props.message.waiting || undefined}>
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
