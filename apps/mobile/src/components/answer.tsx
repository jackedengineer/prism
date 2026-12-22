import { answerNotice, isWorking, partsText, type ThreadAnswer } from "@prism/client";
import { apiModelLabel, formatCost, modelInfo } from "@prism/models";
import type { MessagePart } from "@prism/protocol";
import { useLayoutEffect, useRef } from "react";
import { AccessibilityInfo, type HostInstance, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useServices } from "@/app-context";
import { radius, size, space, useTheme } from "@/theme";
import { MS } from "@/tray/motion";
import { useStream } from "@/utils/use-stream";
import { Button } from "./button";
import { Icon } from "./icon";
import { Markdown } from "./markdown";
import { Press } from "./press";
import { Text } from "./text";

/** The answer whose actions the tray is showing, and what they need. */
export interface AnswerPick {
  runId: string;
  modelId: string;
  /** The message it answers: asking again starts there. */
  promptMessageId: string;
  text: string;
  question: string;
  /** Only the thread's open end can be asked again. */
  canRetry: boolean;
  /** Only an answer the server has saved can be reported: it quotes its own copy. */
  canReport: boolean;
  /** Puts a screen reader back on this answer's button when its actions close. */
  refocus: () => void;
}

const nothing = () => {};

/**
 * One answer: the saved message once it exists, else the live stream. A stop or failure says
 * what happened and what to do next (brief §16). A tap on a finished answer opens its actions
 * in the tray; the "···" button under it does the same for people who don't tap text.
 */
export function Answer(props: {
  answer: ThreadAnswer;
  saved: MessagePart[] | null;
  /** What it answers, shown when the answer is reported. */
  question: string;
  isLatest: boolean;
  /** Its actions are open in the tray. */
  selected: boolean;
  onPick: (pick: AnswerPick) => void;
  onRetry: () => void;
  onContinue: () => void;
}) {
  const { answer, saved } = props;
  const { color } = useTheme();
  const working = isWorking(answer.status);
  // Until the server has the request there is nothing to stream (asking would 404).
  const stream = useStream(answer.runId, answer.sent && (working || saved === null));
  // A declined answer shows nothing of itself, whatever had already arrived.
  const text = saved ? partsText(saved) : answer.status === "blocked" ? "" : (stream?.text ?? "");
  const { timings } = useServices();
  const hasText = text !== "";
  useLayoutEffect(() => {
    if (hasText) timings.firstText(answer.runId);
  }, [hasText, answer.runId, timings]);
  const asked = modelInfo(answer.modelId)?.label ?? answer.modelId;
  const servedBy = answer.usage?.servedBy;
  const model = servedBy ? apiModelLabel(servedBy) : asked;
  const notice = answerNotice(answer, hasText, props.isLatest);
  const finished = !working && hasText;
  const more = useRef<HostInstance>(null);
  const pick = () =>
    props.onPick({
      runId: answer.runId,
      modelId: answer.modelId,
      promptMessageId: answer.promptMessageId,
      text,
      question: props.question,
      canRetry: props.isLatest,
      canReport: saved !== null,
      refocus: () => {
        if (more.current) AccessibilityInfo.sendAccessibilityEvent(more.current, "focus");
      },
    });

  return (
    <View accessibilityLabel={`Answer from ${model}`} style={styles.answer}>
      {/* Behind the answer whose actions are open, so it is clear which one they are for. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.wash,
          { backgroundColor: color.wash, opacity: props.selected ? 1 : 0 },
          { transitionProperty: "opacity", transitionDuration: MS.appear },
        ]}
      />
      {hasText && (
        // Not one big button to a screen reader: it reads the answer, then finds "Answer
        // actions" below. A long press does nothing here, so it stays free for selecting text.
        <Pressable accessible={false} disabled={!finished} onPress={pick} onLongPress={nothing}>
          <Markdown text={text} streaming={working} />
        </Pressable>
      )}
      {notice && (
        <View
          accessibilityRole="alert"
          style={[styles.notice, { backgroundColor: color.cautionTint }]}
        >
          <View style={styles.noticeLine}>
            <Icon name="alert" color={color.text} small />
            <Text style={styles.grow}>{notice.message}</Text>
          </View>
          {notice.actions.length > 0 && (
            <View style={styles.row}>
              {notice.actions.map((a, i) => (
                <Button
                  key={a}
                  kind={i === 0 ? "main" : "quiet"}
                  label={a === "continue" ? "Continue" : "Try again"}
                  onPress={a === "continue" ? props.onContinue : props.onRetry}
                />
              ))}
            </View>
          )}
        </View>
      )}
      {!working && (
        <View style={styles.receipt}>
          <Text variant="meta" color="textMuted" style={styles.grow}>
            {model}
            {answer.usage
              ? ` · ${formatCost(answer.usage.costMicros, { estimated: answer.usage.estimated })}`
              : ""}
            {servedBy ? ` · Answered because ${asked} declined` : ""}
          </Text>
          {finished && (
            <Press
              ref={more}
              accessibilityLabel="Answer actions"
              accessibilityHint="Copy, report and more, at the foot of the screen"
              accessibilityState={{ expanded: props.selected }}
              onPress={pick}
              style={styles.more}
            >
              <Icon name="more" color={color.textMuted} />
            </Press>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  answer: { gap: space.medium },
  wash: { position: "absolute", top: -10, bottom: -4, left: -12, right: -12, borderRadius: 18 },
  notice: { gap: space.medium, padding: space.medium, borderRadius: radius.field },
  noticeLine: { flexDirection: "row", gap: space.small, alignItems: "flex-start" },
  row: { flexDirection: "row", gap: space.small, flexWrap: "wrap" },
  receipt: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.small,
    minHeight: size.tap.ios,
  },
  more: {
    width: size.tap.android,
    height: size.tap.android,
    marginRight: -space.medium,
    alignItems: "center",
    justifyContent: "center",
  },
  grow: { flex: 1 },
});
