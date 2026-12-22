import { threadList } from "@prism/client";
import { useLiveQuery } from "@prism/client/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useApp } from "../app-context";
import { Composer } from "../components/composer";
import { ThreadList } from "../components/thread-list";
import { NARROW, useMedia } from "../components/use-media";

const EXAMPLES = [
  "Compare usage-based and seat pricing for a developer tool",
  "Summarise the trade-offs of local-first sync in five bullet points",
  "Write a SQL query that finds customers who churned last quarter",
];

/** Home (brief A1, web): the composer ready, with recent threads below it. */
export function HomeScreen() {
  const { actions, deviceId } = useApp();
  const navigate = useNavigate();
  const narrow = useMedia(NARROW);
  const threads = useLiveQuery((store) => threadList(store, deviceId), [deviceId]);

  const start = async (text: string) => {
    const threadId = await actions.startThread(text);
    await navigate({ to: "/t/$threadId", params: { threadId } });
  };

  return (
    <main className="home">
      <h1 className="sr-only">Home</h1>
      {/* First in reading order: the composer is the main action. Below 760 it docks at the foot. */}
      <div className="home-composer">
        <Composer threadId={null} answering={false} autoFocus onSend={start} />
      </div>
      <div className="home-column">
        {threads !== undefined && threads.length === 0 && (
          <section className="home-empty">
            <p>
              Ask one question, get the answer from the model best suited to it, and keep your work.
            </p>
            <ul>
              {EXAMPLES.map((e) => (
                <li key={e}>
                  <button type="button" className="example" onClick={() => void start(e)}>
                    {e}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!narrow && threads && threads.length > 0 && (
          <section aria-labelledby="recent" className="home-recent">
            <h2 id="recent">Recent</h2>
            <ul>
              {threads.slice(0, 3).map((t) => (
                <li key={t.id}>
                  <Link to="/t/$threadId" params={{ threadId: t.id }} className="recent-row">
                    {t.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {narrow && threads && threads.length > 0 && <ThreadList threads={threads} />}
      </div>
    </main>
  );
}
