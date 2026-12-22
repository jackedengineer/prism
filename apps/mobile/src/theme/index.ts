import { type Palette, palettes, type Theme, type TypeRole } from "@prism/tokens";
import { useColorScheme, useWindowDimensions } from "react-native";
import { type RnTextStyle, textStyle } from "./type";

export { motion, radius, size, space, strand } from "@prism/tokens";

export interface PhoneTheme {
  name: Theme;
  color: Palette;
  text: (role: TypeRole) => RnTextStyle;
}

/** Colours for the phone's light or dark setting, and text at its text size. */
export function useTheme(): PhoneTheme {
  const name: Theme = useColorScheme() === "dark" ? "dark" : "light";
  const { fontScale } = useWindowDimensions();
  return { name, color: palettes[name], text: (role) => textStyle(role, fontScale) };
}
