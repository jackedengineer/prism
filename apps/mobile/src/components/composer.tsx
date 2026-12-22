import { useAnswering, useDraft } from "@prism/client/react";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, type TextInputInstance, View } from "react-native";
import { useServices } from "@/app-context";
import { radius, size, space, useTheme } from "@/theme";
import { Icon } from "./icon";
import { ModelPicker } from "./model-picker";

export interface ComposerProps {
  /** null for a new thread. */
  threadId: string | null;
  /** An answer is being written: Stop takes Send's place. */
  answering: boolean;
  /** Called with a model the person has allowed. */
  onSend: (text: string, modelId: string) => Promise<void>;
  onStop?: () => void;
  placeholder?: string;
}

/**
 * The message box (brief A3), under the thumb. It grows to six lines, then scrolls. Drafts
 * are kept on this device a second after typing stops, and a failed send gives the text back.
 */
export function Composer(props: ComposerProps) {
  const { app, actions } = useServices();
  const { permittedModel } = useAnswering();
  const { color, text: type } = useTheme();
  const draft = useDraft(props.threadId, app.account.deviceId, (id, t) => actions.saveDraft(id, t));
  const [sending, setSending] = useState(false);
  const input = useRef<TextInputInstance>(null);
  const canSend = draft.text.trim().length > 0 && !sending && !props.answering;
  const body = type("body");

  const send = async () => {
    if (!canSend) return;
    const value = draft.text;
    setSending(true);
    try {
      const modelId = await permittedModel();
      if (!modelId) return; // said no: nothing was sent, and the text stays in the box
      draft.clear();
      await props.onSend(value, modelId);
    } catch (err) {
      draft.setText(value); // nothing is lost
      app.log.error("composer.send_failed", { err });
    } finally {
      setSending(false);
    }
  };

  const label = props.threadId ? "Reply" : "Ask anything";
  return (
    <View style={[styles.box, { backgroundColor: color.raised, borderColor: color.line }]}>
      <TextInput
        ref={input}
        accessibilityLabel={label}
        placeholder={props.placeholder ?? label}
        placeholderTextColor={color.textMuted}
        value={draft.text}
        onChangeText={draft.setText}
        multiline
        allowFontScaling={false}
        style={[
          styles.input,
          { color: color.text, fontFamily: body.fontFamily, fontSize: body.fontSize },
          { maxHeight: body.lineHeight * 6 + space.small * 2 },
        ]}
        textAlignVertical="top"
      />
      <View style={styles.bar}>
        <View style={styles.model}>
          <ModelPicker />
        </View>
        {props.answering && props.onStop ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop"
            onPress={props.onStop}
            style={({ pressed }) => [
              styles.send,
              {
                backgroundColor: pressed ? color.surfaceStrong : color.surface,
                borderColor: color.lineStrong,
              },
            ]}
          >
            <Icon name="stop" color={color.text} small />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !canSend }}
            disabled={!canSend}
            onPress={() => void send()}
            style={({ pressed }) => [
              styles.send,
              {
                backgroundColor: pressed ? color.accentPressed : color.accent,
                borderColor: color.accent,
              },
              !canSend && styles.off,
            ]}
          >
            <Icon name="send" color={color.onAccent} small />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: radius.field,
    paddingLeft: space.medium,
    paddingRight: space.tight + space.hair,
    paddingTop: space.tight,
    paddingBottom: space.tight,
  },
  input: { paddingVertical: space.small, minHeight: size.tap.android - space.small },
  bar: { flexDirection: "row", alignItems: "center", gap: space.small },
  model: { flex: 1, flexDirection: "row" },
  send: {
    width: size.sendWidth,
    height: size.tap.android - space.small,
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignItems: "center",
    justifyContent: "center",
  },
  off: { opacity: 0.45 },
});
