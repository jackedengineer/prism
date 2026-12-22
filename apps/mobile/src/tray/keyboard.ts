import { type SharedValue, useAnimatedKeyboard } from "react-native-reanimated";

/**
 * The keyboard's height above the foot of the screen, frame by frame on the UI thread, so the
 * tray rides it instead of chasing it. Android draws edge to edge (SDK 58), so the height is
 * measured from the very bottom there too.
 *
 * Reanimated marks this hook as superseded by react-native-keyboard-controller. That is a
 * native module the app doesn't ship; this one is already in Expo Go and in the Android build.
 */
export function useKeyboardHeight(): SharedValue<number> {
  return useAnimatedKeyboard({
    isStatusBarTranslucentAndroid: true,
    isNavigationBarTranslucentAndroid: true,
  }).height;
}
