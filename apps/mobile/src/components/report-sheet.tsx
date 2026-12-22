import { REPORT_REASONS, whatToDo } from "@prism/client";
import { MAX_REPORT_NOTE, type ReportReason, SUPPORT_EMAIL } from "@prism/protocol";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { uuidv7 } from "uuidv7";
import { useServices } from "@/app-context";
import { radius, size, space, useTheme } from "@/theme";
import { Button } from "./button";
import { Field } from "./field";
import { Sheet } from "./sheet";
import { Text } from "./text";

/**
 * Reports an answer without leaving Prism (brief B11; Google Play and the App Store require
 * it). Choosing a reason moves on, and nothing is sent before what we'll receive is shown.
 */
export function ReportSheet(props: {
  runId: string;
  question: string;
  answer: string;
  onClose: () => void;
}) {
  const { account, app } = useServices();
  const { color } = useTheme();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"ask" | "sending" | "sent" | "gone" | "failed">("ask");
  // One id for every try, so a report whose reply was lost isn't recorded twice.
  const [id] = useState(uuidv7);
  const [advice, setAdvice] = useState("");
  const { runId, onClose } = props;
  const outcome =
    state === "sent"
      ? "Thank you. Your report is sent."
      : state === "gone"
        ? "That answer is gone"
        : null;
  // The button that had the focus is gone, so say it for people who can't see the change.
  useEffect(() => {
    if (outcome) AccessibilityInfo.announceForAccessibility(outcome);
  }, [outcome]);

  if (outcome) {
    return (
      <Sheet label={outcome} onClose={onClose}>
        <Text variant="lead" accessibilityRole="header">
          {outcome}
        </Text>
        <Text variant="ui" color="textSoft">
          {state === "sent"
            ? `Someone will read it. If it’s urgent, or you want a reply, write to us at ${SUPPORT_EMAIL}.`
            : `It was deleted before your report arrived, so there was nothing to send. You can write to us at ${SUPPORT_EMAIL}.`}
        </Text>
        <Button kind="main" label="Done" onPress={onClose} />
      </Sheet>
    );
  }

  if (!reason) {
    return (
      <Sheet label="What’s wrong with this answer?" onClose={onClose}>
        <Text variant="lead" accessibilityRole="header">
          What’s wrong with this answer?
        </Text>
        <View>
          {REPORT_REASONS.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              onPress={() => setReason(r.id)}
              style={({ pressed }) => [
                styles.reason,
                { borderColor: color.line },
                pressed && { backgroundColor: color.surface },
              ]}
            >
              <Text variant="ui">{r.label}</Text>
            </Pressable>
          ))}
        </View>
        <Button label="Cancel" onPress={onClose} />
      </Sheet>
    );
  }

  const send = async () => {
    setState("sending");
    try {
      const trimmed = note.trim();
      setState(
        await account.report({
          id,
          workspaceId: app.account.workspaceId,
          runId,
          reason,
          ...(trimmed ? { note: trimmed } : {}),
        }),
      );
    } catch (err) {
      app.log.warn("report.failed", { runId, err });
      setAdvice(whatToDo(err));
      setState("failed");
    }
  };

  return (
    <Sheet label="Send this report?" onClose={onClose}>
      <Text variant="lead" accessibilityRole="header">
        Send this report?
      </Text>
      <View style={styles.chosen}>
        <Text variant="ui" color="textSoft">
          Reason: {REPORT_REASONS.find((r) => r.id === reason)?.label}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change the reason"
          hitSlop={8}
          onPress={() => setReason(null)}
          style={styles.change}
        >
          <Text variant="ui" style={styles.underlined}>
            Change
          </Text>
        </Pressable>
      </View>
      <Field
        label="Anything to add? You can skip this."
        multiline
        maxLength={MAX_REPORT_NOTE}
        value={note}
        onChangeText={setNote}
      />
      <Text variant="ui" style={styles.strong}>
        What we’ll receive
      </Text>
      <ScrollView
        nestedScrollEnabled
        style={[styles.evidence, { borderColor: color.line, backgroundColor: color.surface }]}
        contentContainerStyle={styles.evidenceBody}
      >
        <Text variant="meta" color="textSoft">
          Your question
        </Text>
        <Text variant="ui">{props.question}</Text>
        <Text variant="meta" color="textSoft">
          The answer
        </Text>
        <Text variant="ui">{props.answer}</Text>
      </ScrollView>
      <Text variant="ui" color="textSoft">
        The rest of the thread isn’t sent.
      </Text>
      {state === "failed" && (
        <Text variant="ui" color="danger" accessibilityRole="alert">
          That didn’t send. {advice}
        </Text>
      )}
      <Button
        kind="main"
        label={state === "sending" ? "Sending" : "Send report"}
        disabled={state === "sending"}
        onPress={() => void send()}
      />
      <Button label="Cancel" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reason: {
    minHeight: size.tap.android,
    justifyContent: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  chosen: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.small },
  change: { minHeight: size.tap.android, justifyContent: "center" },
  underlined: { textDecorationLine: "underline" },
  strong: { fontFamily: "Commissioner_600SemiBold" },
  evidence: { maxHeight: 220, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control },
  evidenceBody: { padding: space.medium, gap: space.tight },
});
