import { type as roles, type TypeRole } from "@prism/tokens";

/** Font files loaded at start-up (see fonts.ts), by family and weight. */
const families = {
  text: {
    400: "Figtree_400Regular",
    500: "Figtree_500Medium",
    600: "Figtree_600SemiBold",
    700: "Figtree_700Bold",
  },
  /** The greeting only: one weight. */
  display: { 600: "BricolageGrotesque_600SemiBold" },
  code: { 400: "GeistMono_400Regular", 500: "GeistMono_500Medium" },
} as const;

export interface RnTextStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
}

/**
 * A role's style at the phone's text size setting (`fontScale`). React Native would scale
 * every size fully; "half" roles (headings, the lead sentence) grow half as fast, so callers
 * render with allowFontScaling off and use these sizes. Weight comes from the font file.
 */
export function textStyle(role: TypeRole, fontScale: number): RnTextStyle {
  const t = roles[role];
  const k = t.scales === "full" ? fontScale : 1 + (fontScale - 1) / 2;
  const byWeight = families[t.family] as Record<number, string>;
  const fontFamily = byWeight[t.weight] ?? Object.values(byWeight)[0] ?? families.text[400];
  return { fontFamily, fontSize: t.size * k, lineHeight: t.lineHeight * k };
}
