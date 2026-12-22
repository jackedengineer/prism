import { Pressable, type PressableProps, StyleSheet } from "react-native";
import { radius, size, space, useTheme } from "@/theme";
import { Text } from "./text";

/**
 * A text button at least one touch target tall. "main" is the yellow action (one per screen);
 * "ink" is one that can't be undone; "quiet" is outlined. Pressed and disabled states never rely on colour alone.
 */
export function Button(
  props: Omit<PressableProps, "children"> & { label: string; kind?: "main" | "ink" | "quiet" },
) {
  const { label, kind = "quiet", style, disabled, ...rest } = props;
  const { color } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={4}
      {...rest}
      style={(state) => [
        styles.base,
        kind === "main"
          ? { backgroundColor: state.pressed ? color.accentPressed : color.accent }
          : kind === "ink"
            ? { backgroundColor: state.pressed ? color.textSoft : color.text }
            : { borderColor: color.lineStrong, borderWidth: StyleSheet.hairlineWidth * 2 },
        state.pressed && kind === "quiet" && { backgroundColor: color.surface },
        disabled && styles.disabled,
        typeof style === "function" ? style(state) : style,
      ]}
    >
      <Text variant="ui" color={kind === "main" ? "onAccent" : kind === "ink" ? "page" : "text"}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: size.tap.android,
    paddingHorizontal: space.base,
    borderRadius: radius.control,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.45 },
});
