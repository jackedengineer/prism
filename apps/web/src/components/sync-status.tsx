import { useEffect, useState } from "react";
import { useSyncStatus, useWorkspace } from "../data/react";
import type { TabSyncStatus } from "../data/workspace";

const QUIET_MS = 2_000;

/**
 * Sync state, always visible but quiet. Short blips stay silent for two seconds
 * (brief §9: "a slow network: say nothing for two seconds").
 */
export function SyncStatus() {
  const status = useSyncStatus();
  const ws = useWorkspace();
  const [waiting, setWaiting] = useState(0);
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

  const label = describe(shown, waiting);
  return (
    <p className="sync-status" data-status={shown} aria-live="polite">
      <span className="sync-dot" aria-hidden="true" />
      {label}
    </p>
  );
}

function describe(s: TabSyncStatus, waiting: number): string {
  const queued = waiting > 0 ? `${waiting} waiting to send` : "";
  switch (s) {
    case "live":
      return queued || "Up to date";
    case "offline":
      return waiting > 0 ? `Offline. ${queued}.` : "Offline. Changes send when you reconnect.";
    case "connecting":
    case "catching_up":
    case "starting":
      return queued ? `Connecting. ${queued}.` : "Connecting";
    case "stopped":
      return "Sync stopped. Reload to try again.";
  }
}
