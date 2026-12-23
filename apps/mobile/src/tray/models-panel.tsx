import { companiesOf, isAllowed, mustAllow } from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { formatCost, modelInfo, typicalCostMicros } from "@prism/models";
import { tray as trayTokens } from "@prism/tokens";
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
import { ModelChip } from "./model-chip";

const ROW = trayTokens.row;

export interface ModelsPanelProps {
  /** "Answer with" for the next message, "Ask again with" for an answer. */
  title: string;
  /** The model that is ticked: the one in use, or the one that wrote the answer. */
  chosenId: string | null;
  /**
   * What closes the list. "chip": the model's chip, in the place it was pressed to open it.
   * "button": a close button there instead, when the list was opened from an answer.
   */
  closeWith: "chip" | "button";
  onPick: (modelId: string, e: GestureResponderEvent) => void;
  /** With the press, when a press closed it: a second tap in the same place is a slip. */
  onClose: (e?: GestureResponderEvent) => void;
  /** Where a screen reader lands when the list opens: the model that is ticked. */
  landRef?: Ref<HostInstance> | undefined;
}

/**
 * Which model answers (brief A5), in the tray. Each row says what the model is best for and
 * what a typical answer costs; one that needs a yes first says so before it is picked. What
 * the list is for and what closes it are in a row at its foot, where the message box's own
 * row was, so the list closes from where it was opened (ADR 0007, decision 6).
 */
export function ModelsPanel(props: ModelsPanelProps) {
  const { app } = useServices();
  const { options, disallowCompany } = useAnswering();
  const { color } = useTheme();
  const room = useTrayRoom();
  const models = options?.models ?? [];
  const chosen = options ? modelInfo(options.modelId) : undefined;
  const landOn = models.some((m) => m.id === props.chosenId) ? props.chosenId : models[0]?.id;

  return (
    <View style={{ maxHeight: room }}>
      <ScrollView
        bounces={false}
        overScrollMode="never"
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        contentContainerStyle={styles.body}
      >
        <Text variant="meta" color="traySoft" style={styles.note}>
          Prices are for a typical answer.
        </Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={props.title} style={styles.rows}>
          {models.map((m) => {
            const on = m.id === props.chosenId;
            const asks = options ? mustAllow(options, m.id) : null;
            const price =
              m.provider === "sim" ? "" : formatCost(typicalCostMicros(m.id), { estimated: true });
            const status = asks ? `Asks you first, before anything goes to ${asks.name}` : "";
            return (
              <Press
                key={m.id}
                ref={m.id === landOn ? props.landRef : undefined}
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
              <View key={c.id} style={styles.company}>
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
      <View style={styles.foot}>
        <Text variant="row" color="onTray" accessibilityRole="header" style={styles.title}>
          {props.title}
        </Text>
        {props.closeWith === "chip" && chosen ? (
          <>
            <ModelChip
              label={chosen.label}
              short={chosen.short}
              open
              canOpen
              onPress={props.onClose}
            />
            {/* Where Send is in the message box's row, so the chip is where it was. */}
            <View style={styles.round} />
          </>
        ) : (
          <Press accessibilityLabel="Close" onPress={props.onClose} style={styles.round}>
            <Icon name="close" color={color.onTray} />
          </Press>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flexShrink: 1 },
  body: { padding: 8, paddingBottom: 2, gap: 8 },
  note: { paddingLeft: 12, paddingTop: 6 },
  grow: { flex: 1 },
  // The message box's own row, in size and in where its parts are.
  foot: { minHeight: ROW, flexDirection: "row", alignItems: "center", paddingHorizontal: 6 },
  title: { flex: 1, paddingLeft: 14 },
  round: {
    width: size.tap.ios,
    height: size.tap.ios,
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
  company: { gap: 8, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 4 },
  quiet: {
    minHeight: size.tap.android,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: radius.chip,
  },
});
