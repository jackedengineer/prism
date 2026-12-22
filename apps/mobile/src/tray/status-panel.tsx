import { type AnswerPhase, countWords, statusLabel, type ThreadAnswer } from "@prism/client";
import { modelInfo } from "@prism/models";
import { tray as trayTokens } from "@prism/tokens";
import type { Ref } from "react";
import { type GestureResponderEvent, type HostInstance, StyleSheet, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { Icon } from "@/components/icon";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";
import { useStream } from "@/utils/use-stream";
import { pill } from "./geometry";
import { MS } from "./motion";

const DOT = pill.dot;
/** A new sentence fades in. */
const appear = { from: { opacity: 0 }, to: { opacity: 1 } };
/** The dot's ring grows to 2.8 times the dot as it fades: "still working". */
const pulse = {
  from: { opacity: 0.5, transform: [{ scale: 1 }] },
  to: { opacity: 0, transform: [{ scale: 2.8 }] },
};

/** Where the answer at the end of the thread has got to, and how many words it has. */
function useProgress(answer: ThreadAnswer | undefined): { phase: AnswerPhase; words: number } {
  const live = !!answer?.sent && (answer.status === "queued" || answer.status === "running");
  const stream = useStream(answer?.runId ?? null, live);
  const words = live && stream ? countWords(stream.text) : 0;
  if (!answer) return { phase: "starting", words };
  if (!answer.sent) return { phase: "unsent", words };
  if (answer.status === "queued") return { phase: "starting", words };
  return { phase: words > 0 ? "writing" : "thinking", words };
}

/**
 * The tray while an answer is being written: the way to the threads (an answer can take
 * minutes; ADR 0005, decision 8), what is happening, and Stop. The words change as the answer
 * does, so they are not a live region: the thread announces "Answering" and "Answer ready"
 * once each instead. This is the only part of the screen that follows the answer word by word,
 * besides the answer itself.
 */
export function StatusPanel(props: {
  /** The tray is this shape now. Hidden, the pill stays mounted but nothing in it moves. */
  active: boolean;
  /** The answer being written, once the thread has it. */
  answer: ThreadAnswer | undefined;
  /** The model a message just sent will be answered by, until the thread has its answer. */
  nextModelId: string | undefined;
  onStop: (() => void) | null;
  onThreads: (e: GestureResponderEvent) => void;
  /** Where a screen reader lands when a person brings the tray back to this shape. */
  landRef?: Ref<HostInstance> | undefined;
}) {
  const { color } = useTheme();
  const still = useReducedMotion();
  const { phase, words } = useProgress(props.answer);
  const model = modelInfo(props.answer?.modelId ?? props.nextModelId ?? "")?.short ?? "The model";
  const label = statusLabel({ model, phase, words });
  // "Thinking" and "Writing" are different sentences: the new one fades in. A new count isn't.
  const sentence = phase === "writing" ? "writing" : label;
  return (
    <View style={styles.pill}>
      <Press
        accessibilityLabel="Threads"
        onPress={props.onThreads}
        hitSlop={pill.padStart}
        style={styles.threads}
      >
        <Icon name="threads" color={color.onTray} />
      </Press>
      <View style={styles.dotBox}>
        {props.active && !still && (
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
      <Animated.View
        key={sentence}
        style={[
          styles.words,
          {
            animationName: appear,
            animationDuration: MS.appear,
            animationTimingFunction: "ease-out",
          },
        ]}
      >
        <Text
          ref={props.landRef}
          variant="ui"
          color="onTray"
          numberOfLines={2}
          style={styles.tabular}
        >
          {label}
        </Text>
      </Animated.View>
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
    gap: pill.gap,
    paddingLeft: pill.padStart,
    paddingRight: pill.padEnd,
  },
  threads: {
    width: pill.threads,
    height: pill.threads,
    marginRight: -pill.threadsPull,
    alignItems: "center",
    justifyContent: "center",
  },
  dotBox: { width: DOT, height: DOT },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  ring: { position: "absolute" },
  words: { flexGrow: 1, flexShrink: 1 },
  tabular: { fontVariant: ["tabular-nums"] },
  stop: {
    width: pill.stop,
    height: pill.stop,
    borderRadius: pill.stop / 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
