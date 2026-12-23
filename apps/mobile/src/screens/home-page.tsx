import { ScrollView, StyleSheet, View } from "react-native";
import { AiNote } from "@/components/ai-note";
import { Appear } from "@/components/appear";
import { Icon } from "@/components/icon";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import type { Guest } from "@/guest";
import { radius, space, useTheme } from "@/theme";

const EXAMPLES = [
  "Compare usage-based and seat pricing for a developer tool",
  "Summarise the trade-offs of local-first sync in five bullet points",
  "Write a SQL query that finds customers who churned last quarter",
];
/** Each line arrives this long after the one above it. */
const STEP_MS = 60;
const RISE = 8;

/**
 * Home (brief A1): a new thread, before its first message. The greeting rests on the tray, so
 * it is by the thumb and moves up when the tray grows. Earlier threads are in the tray's sheet.
 */
export function HomePage(props: {
  room: number;
  /** Said once to someone who just signed out, or whose account is gone. */
  note?: Guest["note"];
  onExample: (text: string) => void;
}) {
  const { color } = useTheme();
  return (
    <ScrollView
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.page, { paddingBottom: props.room + space.base }]}
    >
      {props.note && (
        <Text variant="ui" color="textSoft" accessibilityRole="alert">
          {props.note === "deleted"
            ? "Your account is deleted. If you sign in again, you start with a new, empty one."
            : "You’re signed out. Your threads are no longer kept on this phone."}
        </Text>
      )}
      <Appear rise={RISE}>
        <Text variant="display" accessibilityRole="header">
          What do you want to figure out?
        </Text>
      </Appear>
      <View style={styles.examples}>
        {EXAMPLES.map((e, i) => (
          <Appear key={e} rise={RISE} delay={(i + 1) * STEP_MS}>
            <Press
              onPress={() => props.onExample(e)}
              style={[styles.example, { backgroundColor: color.raised }]}
            >
              <Text variant="ui" style={styles.grow}>
                {e}
              </Text>
              <Icon name="arrow" color={color.textMuted} small />
            </Press>
          </Appear>
        ))}
      </View>
      <Appear delay={(EXAMPLES.length + 1) * STEP_MS}>
        <AiNote />
      </Appear>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "flex-end", paddingHorizontal: space.page, gap: space.page },
  examples: { gap: space.small },
  example: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: space.medium,
    paddingVertical: space.medium,
    paddingHorizontal: space.base,
    borderRadius: radius.chip,
  },
  grow: { flex: 1 },
});
