import { companiesOf, isAllowed, mustAllow } from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { formatCost, typicalCostMicros } from "@prism/models";
import type { Ref } from "react";
import {
  type GestureResponderEvent,
  type HostInstance,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useServices } from "@/app-context";
import { Icon } from "@/components/icon";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { radius, size, useTheme } from "@/theme";
import { useTrayRoom } from "./island";

export interface ModelsPanelProps {
  /** "Answer with" for the next message, "Ask again with" for an answer. */
  title: string;
  /** The model that is ticked: the one in use, or the one that wrote the answer. */
  chosenId: string | null;
  onPick: (modelId: string, e: GestureResponderEvent) => void;
  onClose: () => void;
  /** Where a screen reader lands when the list opens. */
  landRef?: Ref<HostInstance> | undefined;
}

/**
 * Which model answers (brief A5), in the tray. Each row says what the model is best for and
 * what a typical answer costs; one that needs a yes first says so before it is picked.
 */
export function ModelsPanel(props: ModelsPanelProps) {
  const { app } = useServices();
  const { options, disallowCompany } = useAnswering();
  const { color } = useTheme();
  const room = useTrayRoom();
  const models = options?.models ?? [];

  return (
    <ScrollView
      bounces={false}
      overScrollMode="never"
      keyboardShouldPersistTaps="handled"
      style={{ maxHeight: room }}
      contentContainerStyle={styles.body}
    >
      <View style={styles.head}>
        <View style={styles.grow}>
          <Text ref={props.landRef} variant="row" color="onTray" accessibilityRole="header">
            {props.title}
          </Text>
          <Text variant="meta" color="traySoft">
            Prices are for a typical answer.
          </Text>
        </View>
        <Press accessibilityLabel="Close" onPress={props.onClose} style={styles.close}>
          <Icon name="close" color={color.onTray} />
        </Press>
      </View>
      <View accessibilityRole="radiogroup" style={styles.rows}>
        {models.map((m) => {
          const on = m.id === props.chosenId;
          const asks = options ? mustAllow(options, m.id) : null;
          const price =
            m.provider === "sim" ? "" : formatCost(typicalCostMicros(m.id), { estimated: true });
          const status = asks ? `Asks you first, before anything goes to ${asks.name}` : "";
          return (
            <Press
              key={m.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={[m.label, m.bestFor, price, status].filter(Boolean).join(", ")}
              onPress={(e) => props.onPick(m.id, e)}
              style={[styles.model, { backgroundColor: color.trayRaised }]}
            >
              <View style={styles.grow}>
                <Text variant="row" color="onTray">
                  {m.label}
                </Text>
                <Text variant="meta" color="traySoft">
                  {[m.bestFor, price].filter(Boolean).join(" · ")}
                </Text>
                {asks && (
                  <Text variant="meta" color="onTray">
                    {status}
                  </Text>
                )}
              </View>
              {/* What is chosen gets the yellow tick, never colour alone. */}
              {on && (
                <View style={[styles.tick, { backgroundColor: color.accent }]}>
                  <Icon name="check" color={color.onAccent} small />
                </View>
              )}
            </Press>
          );
        })}
      </View>
      {options &&
        companiesOf(models)
          .filter((c) => isAllowed(options, c))
          .map((c) => (
            <View key={c.id} style={styles.foot}>
              <Text variant="meta" color="traySoft">
                {c.name} can receive your messages.
              </Text>
              <Press
                accessibilityLabel={`Stop sending to ${c.name}`}
                onPress={() => {
                  void disallowCompany(c.id).catch((err: unknown) =>
                    app.log.error("models.save_failed", { err }),
                  );
                  props.onClose();
                }}
                style={[styles.quiet, { backgroundColor: color.trayRaised }]}
              >
                <Text variant="ui" color="onTray">
                  Stop sending to {c.name}
                </Text>
              </Press>
            </View>
          ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 8, gap: 8 },
  head: { flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingTop: 4 },
  grow: { flex: 1 },
  close: {
    width: size.tap.android,
    height: size.tap.android,
    alignItems: "center",
    justifyContent: "center",
  },
  rows: { gap: 6 },
  model: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: radius.chip,
  },
  tick: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  foot: { gap: 8, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 4 },
  quiet: {
    minHeight: size.tap.android,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: radius.chip,
  },
});
