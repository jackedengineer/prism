import { type ReactNode, useEffect } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { fadeIn, SPRING } from "@/tray/motion";

/**
 * Something new on the page: it fades in, and can rise into place as it does. The fade runs
 * even with Reduce Motion on (it says that something changed); the rise does not.
 */
export function Appear(props: {
  children: ReactNode;
  /** Points to rise from. 0 for a plain fade. */
  rise?: number;
  /** Milliseconds to wait first, for things that arrive one after another. */
  delay?: number;
  /** Off for something that was already on screen. */
  on?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { rise = 0, delay = 0, on = true } = props;
  const opacity = useSharedValue(on ? 0 : 1);
  const lift = useSharedValue(on ? rise : 0);
  useEffect(() => {
    if (!on) return;
    opacity.set(withDelay(delay, withTiming(1, fadeIn)));
    lift.set(withDelay(delay, withSpring(0, SPRING.send)));
  }, [on, delay, opacity, lift]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: lift.get() }],
  }));
  return <Animated.View style={[props.style, style]}>{props.children}</Animated.View>;
}
