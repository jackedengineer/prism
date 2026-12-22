import {
  answerNotice,
  isWorking,
  partsText,
  type StreamState,
  type ThreadAnswer,
} from "@prism/client";
import { apiModelLabel, formatCost, modelInfo } from "@prism/models";
import type { MessagePart } from "@prism/protocol";
import * as Clipboard from "expo-clipboard";
import { useEffect, useLayoutEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { useServices } from "@/app-context";
import { radius, space, useTheme } from "@/theme";
import { Button } from "./button";
import { Icon } from "./icon";
import { Markdown } from "./markdown";
import { ReportSheet } from "./report-sheet";
import { Text } from "./text";

/** Follows one answer's live stream while it is being written. */
function useStream(runId: string, live: boolean): StreamState | null {
  const { streams } = useServices();
  const [state, setState] = useState<StreamState | null>(null);
  useEffect(() => {
    if (!live) return;
    return streams.get(runId).subscribe(setState);
  }, [runId, live, streams]);
  return state;
}

/**
 * One answer: the saved message once it exists, else the live stream. A stop or failure
 * says what happened and what to do next (brief §16).
 */
export function Answer(props: {
  answer: ThreadAnswer;
  saved: MessagePart[] | null;
  /** What it answers, shown when the answer is reported. */
  question: string;
  isLatest: boolean;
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
  const [reporting, setReporting] = useState(false);
  const notice = answerNotice(answer, text !== "", props.isLatest);

  return (
    <View accessibilityLabel={`Answer from ${model}`} style={styles.answer}>
      {text ? (
        <Markdown text={text} streaming={working} />
      ) : working ? (
        <Text color="textMuted">
          {!answer.sent
            ? "Starts when your message is sent"
            : answer.status === "queued"
              ? "Starting"
              : "Thinking"}
        </Text>
      ) : null}
      {notice && (
        <View
          accessibilityRole="alert"
          style={[
            styles.notice,
            { backgroundColor: color.cautionTint, borderColor: color.caution },
          ]}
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
        <View style={styles.footer}>
          <Text variant="meta" color="textMuted" style={styles.grow}>
            {model}
            {answer.usage
              ? ` · ${formatCost(answer.usage.costMicros, { estimated: answer.usage.estimated })}`
              : ""}
            {servedBy ? ` · Answered because ${asked} declined` : ""}
          </Text>
          {text !== "" && (
            <Button
              label="Copy"
              accessibilityHint="Copies this answer"
              onPress={() =>
                void Clipboard.setStringAsync(text).then(() =>
                  AccessibilityInfo.announceForAccessibility("Copied"),
                )
              }
            />
          )}
          {/* Only an answer the server has saved can be reported: it quotes its own copy. */}
          {text !== "" && saved && <Button label="Report" onPress={() => setReporting(true)} />}
        </View>
      )}
      {reporting && (
        <ReportSheet
          runId={answer.runId}
          question={props.question}
          answer={text}
          onClose={() => setReporting(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  answer: { gap: space.medium },
  notice: {
    gap: space.medium,
    padding: space.medium,
    borderRadius: radius.field,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  noticeLine: { flexDirection: "row", gap: space.small, alignItems: "flex-start" },
  row: { flexDirection: "row", gap: space.small, flexWrap: "wrap" },
  footer: { flexDirection: "row", alignItems: "center", gap: space.small },
  grow: { flex: 1 },
});
