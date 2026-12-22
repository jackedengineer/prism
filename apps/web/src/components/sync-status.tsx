import type { TabSyncStatus } from "@prism/client";
import { useSyncStatus, useWorkspace } from "@prism/client/react";
import { useEffect, useState } from "react";

const QUIET_MS = 2_000;

/**
 * Sync state, always visible but quiet. Short blips stay silent for two seconds
 * (brief §9: "a slow network: say nothing for two seconds").
 */
export function SyncStatus() {
  const status = useSyncStatus();
  const ws = useWorkspace();
  const [waiting, setWaiting] = useState<Waiting>({ messages: 0, other: 0 });
  const [shown, setShown] = useState<TabSyncStatus>(status);

  useEffect(() => {
    let alive = true;
    const read = () => void ws.waitingCount().then((n) => alive && setWaiting(n));
    read();
    const off = ws.onChange(read);
    return () => {
      alive = false;
      off();
    };
  }, [ws]);

  useEffect(() => {
    if (status === "live" || status === "stopped") {
      setShown(status);
      return;
    }
    const t = setTimeout(() => setShown(status), QUIET_MS);
    return () => clearTimeout(t);
  }, [status]);

  const label = describeSync(shown, waiting);
  return (
    <p className="sync-status" data-status={shown} aria-live="polite">
      <span className="sync-dot" aria-hidden="true" />
      {label}
    </p>
  );
}

export interface Waiting {
  /** Messages the person wrote that haven't reached the server. */
  messages: number;
  /** Other changes: renames, drafts, read marks. */
  other: number;
}

/** What the sync line says. Counts what the person did, not the changes behind it. */
export function describeSync(s: TabSyncStatus, w: Waiting): string {
  const queued =
    w.messages > 0
      ? `${w.messages} ${w.messages === 1 ? "message" : "messages"} waiting to send`
      : w.other > 0
        ? "Changes waiting to send"
        : "";
  switch (s) {
    case "live":
      return w.messages > 0 ? queued : w.other > 0 ? "Saving changes" : "Up to date";
    case "offline":
      return queued ? `Offline. ${queued}.` : "Offline. Changes send when you reconnect.";
    case "connecting":
    case "catching_up":
    case "starting":
      return queued ? `Connecting. ${queued}.` : "Connecting";
    case "stopped":
      return "Sync stopped. Reload to try again.";
  }
}
