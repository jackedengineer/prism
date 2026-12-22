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
/** What the Copy tile says: what it does, or how the last try went. */
const COPY = {
  idle: { label: "Copy", icon: "copy" },
  copied: { label: "Copied", icon: "check" },
  failed: { label: "Couldn’t copy", icon: "alert" },
} as const;

export interface ActionsPanelProps {
  /** Only the thread's latest answer can be asked again. */
  canRetry: boolean;
  /** Only an answer the server has saved can be reported: it quotes its own copy. */
  canReport: boolean;
  /** Copies the answer and says whether it worked. It doesn't throw. */
  onCopy: () => Promise<boolean>;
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
  const [copy, setCopy] = useState<keyof typeof COPY>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const copyIt = async () => {
    const went = (await props.onCopy()) ? "copied" : "failed";
    setCopy(went);
    AccessibilityInfo.announceForAccessibility(COPY[went].label);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCopy("idle");
      // Copied: the tray closes. Not copied: it stays, to be tried again.
      if (went === "copied") props.onCopied();
    }, COPIED_MS);
  };

  return (
    <View style={styles.tiles}>
      <Tile
        landRef={props.landRef}
        icon={COPY[copy].icon}
        label={COPY[copy].label}
        hint="Copies this answer"
        onPress={() => void copyIt()}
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
