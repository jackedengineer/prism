import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, space, useTheme } from "@/theme";

/**
 * A sheet from the bottom of the screen. Android's Back, a tap beside it and its own buttons
 * all close it. Everything in it scrolls together, so nothing is cut off at large text sizes.
 */
export function Sheet(props: { label: string; onClose: () => void; children: ReactNode }) {
  const { color } = useTheme();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={still ? "fade" : "slide"}
      onRequestClose={props.onClose}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={props.onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }]}
        />
        <View
          accessibilityViewIsModal
          accessibilityLabel={props.label}
          style={[
            styles.sheet,
            { backgroundColor: color.raised, marginTop: insets.top + space.block },
          ]}
        >
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.page }]}
          >
            {props.children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function useReducedMotion(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setOn(v));
    return () => {
      alive = false;
    };
  }, []);
  return on;
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    flexShrink: 1,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    overflow: "hidden",
  },
  body: { padding: space.page, gap: space.medium },
});
