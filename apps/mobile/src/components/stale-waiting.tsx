import { shouldAskToSend, type ThreadMessage } from "@prism/client";
import { useSyncStatus } from "@prism/client/react";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useServices } from "@/app-context";
import { radius, space, useTheme } from "@/theme";
import { Button } from "./button";
import { Text } from "./text";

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
 * connection returns, unless the person says not to (brief §9). The same question, in the
 * same words, as on the web.
 */
export function StaleWaiting(props: {
  threadId: string;
  message: ThreadMessage;
  /** The thread was never sent, so taking its first message back removed it. */
  onThreadGone: () => void;
}) {
  const { actions, app } = useServices();
  const { color } = useTheme();
  const status = useSyncStatus();
  const now = useNow(30_000);
  const [kept, setKept] = useState(false);
  if (kept || !shouldAskToSend(props.message, now, status)) return null;
  return (
    <View style={[styles.box, { backgroundColor: color.raised }]}>
      <Text variant="ui">
        Still want to send this? It will go when you're back online. If not, it goes back in the
        message box.
      </Text>
      <View style={styles.row}>
        <Button label="Keep waiting" onPress={() => setKept(true)} />
        <Button
          label="Don't send"
          onPress={() => {
            actions.withdraw(props.threadId, props.message.id).then(
              // The text is back in the message box; a thread that was never sent is gone.
              ({ threadGone }) => {
                if (threadGone) props.onThreadGone();
              },
              (err: unknown) => {
                // Sent in the meantime: nothing to take back.
                app.log.info("composer.withdraw_skipped", { reason: String(err).slice(0, 80) });
                setKept(true);
              },
            );
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignSelf: "stretch",
    gap: space.medium,
    padding: space.medium,
    borderRadius: radius.field,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.small },
});
