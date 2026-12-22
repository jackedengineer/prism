import { StyleSheet } from "react-native";
import { Text } from "./text";

/** Says who is answering, wherever a question can be asked (Anthropic's usage policy; brief §16). */
export function AiNote() {
  return (
    <Text variant="small" color="textMuted" style={styles.note}>
      AI answers can be wrong. Check what matters.
    </Text>
  );
}

const styles = StyleSheet.create({ note: { textAlign: "center" } });
