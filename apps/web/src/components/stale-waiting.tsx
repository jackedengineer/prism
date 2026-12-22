import type { ThreadMessage } from "@prism/client";
import { shouldAskToSend } from "@prism/client";
import { useSyncStatus } from "@prism/client/react";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useApp } from "../app-context";

/** The time, updated every `ms`. Only for coarse checks like "waiting ten minutes". */
function useNow(ms: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/**
 * Asks about a message that has waited ten minutes offline: it will still send when the
 * connection returns, unless the person says not to (brief §9).
 */
export function StaleWaiting(props: { threadId: string; message: ThreadMessage }) {
  const { actions, log } = useApp();
  const status = useSyncStatus();
  const now = useNow(30_000);
  const [kept, setKept] = useState(false);
  const navigate = useNavigate();
  if (kept || !shouldAskToSend(props.message, now, status)) return null;
  return (
    <div className="stale">
      <p>
        Still want to send this? It will go when you're back online. If not, it goes back in the
        message box.
      </p>
      <div className="stale-actions">
        <button type="button" className="btn" onClick={() => setKept(true)}>
          Keep waiting
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            actions.withdraw(props.threadId, props.message.id).then(
              // The text is back in the message box; a thread that was never sent is gone.
              ({ threadGone }) => {
                if (threadGone) void navigate({ to: "/" });
              },
              (err: unknown) => {
                // Sent in the meantime: nothing to take back.
                log.info("composer.withdraw_skipped", { reason: String(err).slice(0, 80) });
                setKept(true);
              },
            );
          }}
        >
          Don't send
        </button>
      </div>
    </div>
  );
}
