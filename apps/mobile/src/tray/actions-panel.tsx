import { type Ref, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  type GestureResponderEvent,
  type HostInstance,
  StyleSheet,
  View,
} from "react-native";
import { Icon, type IconName } from "@/components/icon";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";

/** "Copied" stays this long before the tray closes, long enough to read. */
const COPIED_MS = 1000;

export interface ActionsPanelProps {
  /** Only the thread's latest answer can be asked again. */
  canRetry: boolean;
  /** Only an answer the server has saved can be reported: it quotes its own copy. */
  canReport: boolean;
  onCopy: () => Promise<void>;
  /** Copy has said "Copied" for long enough. */
  onCopied: () => void;
  onRetry: (e: GestureResponderEvent) => void;
  onReport: () => void;
  onClose: () => void;
  /** Where a screen reader lands when these open. */
  landRef?: Ref<HostInstance> | undefined;
}

/** What you can do with the answer you tapped. */
export function ActionsPanel(props: ActionsPanelProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const copy = async () => {
    await props.onCopy();
    setCopied(true);
    AccessibilityInfo.announceForAccessibility("Copied");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCopied(false);
      props.onCopied();
    }, COPIED_MS);
  };

  return (
    <View style={styles.tiles}>
      <Tile
        landRef={props.landRef}
        icon={copied ? "check" : "copy"}
        label={copied ? "Copied" : "Copy"}
        hint="Copies this answer"
        onPress={() => void copy()}
      />
      {props.canRetry && <Tile icon="retry" label="Try another model" onPress={props.onRetry} />}
      {props.canReport && <Tile icon="flag" label="Report" onPress={props.onReport} />}
      <Tile icon="close" label="Close" onPress={props.onClose} />
    </View>
  );
}

function Tile(props: {
  icon: IconName;
  label: string;
  hint?: string;
  onPress: (e: GestureResponderEvent) => void;
  landRef?: Ref<HostInstance> | undefined;
}) {
  const { color } = useTheme();
  return (
    <Press
      ref={props.landRef}
      accessibilityLabel={props.label}
      accessibilityHint={props.hint}
      onPress={props.onPress}
      style={[styles.tile, { backgroundColor: color.trayRaised }]}
    >
      <Icon name={props.icon} color={color.onTray} />
      <Text variant="meta" color="onTray" style={styles.label}>
        {props.label}
      </Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: "row", gap: 8, padding: 8 },
  tile: {
    flex: 1,
    minHeight: 72,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  label: { textAlign: "center" },
});
