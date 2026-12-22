import { tray as trayTokens } from "@prism/tokens";
import type { Ref } from "react";
import { type HostInstance, StyleSheet, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { Icon } from "@/components/icon";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";

const DOT = 8;
/** The dot's ring grows to this many times the dot and fades: "still working". */
const pulse = {
  from: { opacity: 0.5, transform: [{ scale: 1 }] },
  to: { opacity: 0, transform: [{ scale: 2.8 }] },
};

/**
 * The tray while an answer is being written: what is happening, and Stop. The words change as
 * the answer does, so they are not a live region: the thread announces "Answering" and "Answer
 * ready" once each instead.
 */
export function StatusPanel(props: {
  label: string;
  onStop: (() => void) | null;
  /** The pill has no threads button: a drag up opens them, and so does this, for a screen reader. */
  onThreads: () => void;
  /** Where a screen reader lands when a person brings the tray back to this shape. */
  landRef?: Ref<HostInstance> | undefined;
}) {
  const { color } = useTheme();
  const still = useReducedMotion();
  return (
    <View style={styles.pill}>
      <View style={styles.dotBox}>
        {!still && (
          <Animated.View
            style={[
              styles.dot,
              styles.ring,
              { backgroundColor: color.accent },
              {
                animationName: pulse,
                animationDuration: 1400,
                animationIterationCount: "infinite",
                animationTimingFunction: "ease-out",
              },
            ]}
          />
        )}
        <View style={[styles.dot, { backgroundColor: color.accent }]} />
      </View>
      <Text
        ref={props.landRef}
        variant="ui"
        color="onTray"
        numberOfLines={2}
        accessibilityActions={[{ name: "threads", label: "Threads" }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "threads") props.onThreads();
        }}
        style={styles.label}
      >
        {props.label}
      </Text>
      {props.onStop && (
        <Press
          accessibilityLabel="Stop"
          onPress={props.onStop}
          hitSlop={6}
          style={[styles.stop, { backgroundColor: color.trayRaised }]}
        >
          <Icon name="stop" color={color.onTray} />
        </Press>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: trayTokens.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 18,
    paddingRight: 6,
  },
  dotBox: { width: DOT, height: DOT },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  ring: { position: "absolute" },
  label: { flexGrow: 1, flexShrink: 1, fontVariant: ["tabular-nums"] },
  stop: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});
