import type { ColorRole, TypeRole } from "@prism/tokens";
import { Text as RNText, type TextProps } from "react-native";
import { useTheme } from "@/theme";

/**
 * Text in a Strands role. Sizes come from the theme, already scaled to the phone's text size,
 * so React Native's own scaling is off here (it would scale headings fully).
 */
export function Text(props: Omit<TextProps, "role"> & { variant?: TypeRole; color?: ColorRole }) {
  const { variant = "body", color = "text", style, ...rest } = props;
  const theme = useTheme();
  return (
    <RNText
      {...rest}
      allowFontScaling={false}
      style={[theme.text(variant), { color: theme.color[color] }, style]}
    />
  );
}
