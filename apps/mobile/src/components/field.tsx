import { StyleSheet, TextInput, type TextInputProps, View } from "react-native";
import { radius, size, space, useTheme } from "@/theme";
import { Text } from "./text";

/** A labelled text box, for the few places outside the composer where people type. */
export function Field(props: TextInputProps & { label: string }) {
  const { label, multiline, style, ...rest } = props;
  const { color, text } = useTheme();
  const type = text("body");
  return (
    <View style={styles.field}>
      <Text variant="ui">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        allowFontScaling={false}
        multiline={multiline ?? false}
        textAlignVertical={multiline ? "top" : "center"}
        {...rest}
        style={[
          styles.box,
          { borderColor: color.lineStrong, backgroundColor: color.page, color: color.text },
          { fontFamily: type.fontFamily, fontSize: type.fontSize },
          multiline && { minHeight: type.lineHeight * 3 + space.small * 2 },
          style,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.small },
  box: {
    minHeight: size.tap.android,
    paddingHorizontal: space.medium,
    paddingVertical: space.small,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: radius.control,
  },
});
