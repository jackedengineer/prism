import { StyleSheet, View } from "react-native";
import { space } from "@/theme";
import { AllowanceNote } from "./allowance";
import { Text } from "./text";

/**
 * Says who is answering, wherever a question can be asked (Anthropic's usage policy; brief
 * §16), under what is left of today's allowance once that is worth saying.
 */
export function AiNote() {
  return (
    <View style={styles.notes}>
      <AllowanceNote />
      <Text variant="small" color="textMuted" style={styles.note}>
        AI answers can be wrong. Check what matters.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notes: { gap: space.small },
  note: { textAlign: "left" },
});
