import { describeSync, type TabSyncStatus, type Waiting } from "@prism/client";
import { useSyncStatus, useWorkspace } from "@prism/client/react";
import type { ColorRole } from "@prism/tokens";
import { useEffect, useState } from "react";
import { Text } from "./text";

const QUIET_MS = 2_000;

/**
 * One quiet line in the threads sheet, only when something is off: offline, connecting or
 * changes waiting. Short blips stay silent for two seconds (brief §9).
 */
export function SyncLine(props: { color?: ColorRole }) {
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

  if (shown === "live" && waiting.messages === 0) return null;
  if (shown === "starting") return null;
  return (
    <Text
      variant="meta"
      color={props.color ?? "textMuted"}
      accessibilityLiveRegion="polite"
      style={{ paddingHorizontal: 12 }}
    >
      {describeSync(shown, waiting, "Close and reopen Prism to try again.")}
    </Text>
  );
}
