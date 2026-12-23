import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { useApp } from "../app-context";
import { AiNote } from "../components/ai-note";
import { useGuest } from "../components/guest";
import { Icon } from "../components/icon";
import { Topbar } from "../components/topbar";
import { type TrayScreen, useTray, useTrayScreen } from "../tray/context";

const EXAMPLES = [
  "Compare usage-based and seat pricing for a developer tool",
  "Summarise the trade-offs of local-first sync in five bullet points",
  "Write a SQL query that finds customers who churned last quarter",
];

/** The greeting arrives with a little movement once a visit, not every time Home is opened. */
let greeted = false;

/**
 * Home (brief A1): one question, and three ways to start. Everything rests on the tray, where
 * the message box is; a suggestion drops its words into it, to send or change.
 */
export function HomeScreen() {
  const { actions } = useApp();
  const navigate = useNavigate();
  const { fill } = useTray();
  const guest = useGuest();
  const first = useMemo(() => {
    const was = greeted;
    greeted = true;
    return !was;
  }, []);

  const screen = useMemo<TrayScreen>(
    () => ({
      threadId: null,
      ready: true,
      send: async (text, modelId) => {
        const threadId = await actions.startThread(text, modelId);
        await navigate({ to: "/t/$threadId", params: { threadId } });
      },
      live: null,
      stop: () => {},
      answer: () => null,
    }),
    [actions, navigate],
  );
  useTrayScreen(screen);

  return (
    <main className="home" data-first={first || undefined}>
      <Topbar>
        <p className="brand-mark">
          <Icon name="prism" small />
          Prism
        </p>
      </Topbar>
      <div className="home-scroll">
        <div className="home-in">
          {guest?.signedOut && (
            <p className="sign-in-note" role="status">
              You’re signed out. Your threads are no longer kept on this browser.
            </p>
          )}
          <h1 className="greet">What do you want to figure out?</h1>
          <ul className="sugs">
            {EXAMPLES.map((e) => (
              <li key={e}>
                <button type="button" className="sug" onClick={(ev) => fill(e, ev.currentTarget)}>
                  <span data-words="">{e}</span>
                  <Icon name="into" small />
                </button>
              </li>
            ))}
          </ul>
          <AiNote />
        </div>
      </div>
    </main>
  );
}
