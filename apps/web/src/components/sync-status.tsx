import { describeSync, type TabSyncStatus, type Waiting } from "@prism/client";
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
