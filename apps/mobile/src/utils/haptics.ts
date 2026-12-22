import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/**
 * One light tap, for a change the person just caused: sending, opening or closing the tray.
 * Never for something the app did by itself (an answer finishing), and never the only sign
 * that something happened: many phones have it switched off.
 */
export function tap(): void {
  const done =
    Platform.OS === "android"
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Virtual_Key)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  // No motor, or the setting is off: nothing to tell anyone.
  done.catch(() => {});
}
