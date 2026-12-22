import { motion } from "@prism/tokens";
import type { Ref } from "react";
import type { HostInstance, PressableProps, StyleProp, ViewStyle } from "react-native";
import { Pressable } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { ALWAYS, EASE_OUT, MS } from "@/tray/motion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const DOWN = motion.press.scale;
/** With Reduce Motion on nothing shrinks: a press dims instead. */
const DIM = 0.6;
const timing = { duration: MS.press, easing: EASE_OUT, ...ALWAYS } as const;

/**
 * Anything that can be pressed. It answers the finger at once by shrinking a little (tokens:
 * motion.press), on the UI thread, and can be pressed again at any point of that. It is a
 * button unless told otherwise.
 */
export function Press(
  props: Omit<PressableProps, "style"> & {
    style?: StyleProp<ViewStyle>;
    /** Dims instead of shrinking: for something too small to be seen shrinking. */
    flat?: boolean;
    ref?: Ref<HostInstance> | undefined;
  },
) {
  const { style, flat, onPressIn, onPressOut, disabled, accessibilityState, ...rest } = props;
  const down = useSharedValue(0);
  const still = useReducedMotion();
  const pressed = useAnimatedStyle(() =>
    still || flat
      ? { opacity: 1 - (1 - DIM) * down.get() }
      : { transform: [{ scale: 1 - (1 - DOWN) * down.get() }] },
  );
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, ...accessibilityState }}
      disabled={disabled}
      {...rest}
      onPressIn={(e) => {
        down.set(withTiming(1, timing));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        down.set(withTiming(0, timing));
        onPressOut?.(e);
      }}
      style={[style, pressed]}
    />
  );
}
