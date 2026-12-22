import { companiesOf, isAllowed, mustAllow } from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { formatCost, modelInfo, typicalCostMicros } from "@prism/models";
import { useState } from "react";
import { Keyboard, Pressable, StyleSheet, View } from "react-native";
import { useServices } from "@/app-context";
import { radius, size, space, useTheme } from "@/theme";
import { Button } from "./button";
import { Icon } from "./icon";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Which model answers next (brief A5): a button in the message box that opens a sheet. */
export function ModelPicker() {
  const { app } = useServices();
  const { options, chooseModel, disallowCompany } = useAnswering();
  const { color } = useTheme();
  const [open, setOpen] = useState(false);
  const models = options?.models ?? [];
  const none = options?.models?.length === 0;
  const name = none
    ? "No model available"
    : options
      ? (modelInfo(options.modelId)?.label ?? "")
      : "";
  const save = (work: Promise<void>) =>
    void work.catch((err: unknown) => app.log.error("models.save_failed", { err }));

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Model: ${name}`}
        accessibilityState={{ disabled: models.length === 0 }}
        disabled={models.length === 0}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
        style={({ pressed }) => [styles.key, pressed && { backgroundColor: color.surface }]}
      >
        <Text variant="meta" color="textSoft" numberOfLines={1} style={styles.name}>
          {name}
        </Text>
        {models.length > 0 && <Icon name="down" color={color.textSoft} small />}
      </Pressable>
      {open && options && (
        <Sheet label="Model" onClose={() => setOpen(false)}>
          <Text variant="heading" accessibilityRole="header">
            Model
          </Text>
          <Text variant="meta" color="textMuted">
            Prices are for a typical answer.
          </Text>
          <View accessibilityRole="radiogroup">
            {models.map((m) => {
              const on = m.id === options.modelId;
              const asks = mustAllow(options, m.id);
              const price =
                m.provider === "sim"
                  ? ""
                  : formatCost(typicalCostMicros(m.id), { estimated: true });
              const status = asks ? `Asks you first, before anything goes to ${asks.name}` : "";
              return (
                <Pressable
                  key={m.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={[m.label, m.bestFor, price, status]
                    .filter(Boolean)
                    .join(", ")}
                  onPress={() => {
                    if (!on) save(chooseModel(m.id));
                    setOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.option,
                    { borderColor: color.line },
                    pressed && { backgroundColor: color.surface },
                  ]}
                >
                  <View style={styles.top}>
                    {/* What is chosen gets the highlighter and a tick, never colour alone. */}
                    <View style={[styles.title, on && { backgroundColor: color.accent }]}>
                      {on && <Icon name="check" color={color.onAccent} small />}
                      <Text
                        variant="ui"
                        color={on ? "onAccent" : "text"}
                        style={on ? styles.chosen : styles.strong}
                      >
                        {m.label}
                      </Text>
                    </View>
                    <Text variant="meta" color="textSoft">
                      {price}
                    </Text>
                  </View>
                  <Text variant="meta" color="textMuted">
                    {m.bestFor}
                  </Text>
                  {asks && <Text variant="meta">{status}</Text>}
                </Pressable>
              );
            })}
          </View>
          {companiesOf(models)
            .filter((c) => isAllowed(options, c))
            .map((c) => (
              <View key={c.id} style={[styles.foot, { borderColor: color.lineStrong }]}>
                <Text variant="meta" color="textMuted">
                  {c.name} can receive your messages.
                </Text>
                <Button
                  label={`Stop sending to ${c.name}`}
                  onPress={() => {
                    save(disallowCompany(c.id));
                    setOpen(false);
                  }}
                />
              </View>
            ))}
        </Sheet>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  key: {
    flexShrink: 1,
    minHeight: size.tap.android,
    flexDirection: "row",
    alignItems: "center",
    gap: space.tight,
    marginLeft: -space.small,
    paddingHorizontal: space.small,
    borderRadius: radius.control,
  },
  name: { flexShrink: 1 },
  option: {
    minHeight: size.tap.android + space.medium,
    paddingVertical: space.small,
    gap: space.hair,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  top: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space.medium,
  },
  title: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.tight,
    marginLeft: -space.tight,
    paddingHorizontal: space.tight,
    borderRadius: space.hair,
  },
  strong: { fontFamily: "Commissioner_600SemiBold" },
  chosen: { fontFamily: "Commissioner_700Bold" },
  foot: {
    gap: space.small,
    paddingTop: space.medium,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
  },
});
