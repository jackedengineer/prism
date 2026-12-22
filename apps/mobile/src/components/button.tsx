import type { PressableProps, StyleProp, ViewStyle } from "react-native";
import { StyleSheet } from "react-native";
import { radius, size, space, useTheme } from "@/theme";
import { Press } from "./press";
import { Text } from "./text";

/**
 * A text button at least one touch target tall. "main" is the yellow action (one per screen);
 * "ink" is one that can't be undone; "quiet" is everything else. Every kind is a filled shape
 * that shrinks a little under the finger, and a disabled one fades: never colour alone.
 */
export function Button(
  props: Omit<PressableProps, "children" | "style"> & {
    label: string;
    kind?: "main" | "ink" | "quiet";
    style?: StyleProp<ViewStyle>;
  },
) {
  const { label, kind = "quiet", style, disabled, ...rest } = props;
  const { color } = useTheme();
  const fill = kind === "main" ? color.accent : kind === "ink" ? color.text : color.surface;
  return (
    <Press
      disabled={disabled}
      hitSlop={4}
      {...rest}
      style={[styles.base, { backgroundColor: fill }, disabled && styles.disabled, style]}
    >
      <Text variant="ui" color={kind === "main" ? "onAccent" : kind === "ink" ? "page" : "text"}>
        {label}
      </Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: size.tap.android,
    paddingHorizontal: space.base,
    borderRadius: radius.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.45 },
});
