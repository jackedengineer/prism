/**
 * Design tokens shared by the web and phone apps (architecture D7).
 *
 * PROVISIONAL: neutral values until the Strands files from `design/` are in the repo (step 2,
 * task 9). Components read only these names, so restyling changes this file, not behaviour.
 */

export type Theme = "light" | "dark";

/** Colour roles. Each has one job (brief §11). */
export interface Palette {
  /** Page background. */
  bg: string;
  /** Sidebar and quiet areas. */
  surface: string;
  /** Things that truly float: menus, dialogs, sheets. */
  raised: string;
  /** Your own messages: lighter than answers. */
  userMessage: string;
  text: string;
  /** Secondary text. Still at least 4.5:1 on bg. */
  textMuted: string;
  border: string;
  /** The main action and the current selection, nothing else. */
  accent: string;
  /** Text and icons on accent. */
  onAccent: string;
  /** Branches and comparison. */
  strand: string;
  ok: string;
  warn: string;
  danger: string;
  focus: string;
  codeBg: string;
}

export const palettes: Record<Theme, Palette> = {
  light: {
    bg: "#ffffff",
    surface: "#f6f6f5",
    raised: "#ffffff",
    userMessage: "#f1f1ef",
    text: "#1b1b1a",
    textMuted: "#5d5d59",
    border: "#dededa",
    accent: "#1d5bd6",
    onAccent: "#ffffff",
    strand: "#0f7d74",
    ok: "#2a7a3b",
    warn: "#8a5a00",
    danger: "#b3261e",
    focus: "#1d5bd6",
    codeBg: "#f4f4f2",
  },
  dark: {
    bg: "#141413",
    surface: "#1c1c1b",
    raised: "#262625",
    userMessage: "#232322",
    text: "#ececea",
    textMuted: "#a6a6a1",
    border: "#34342f",
    accent: "#7aa7ff",
    onAccent: "#0b1a33",
    strand: "#4fc4b8",
    ok: "#6fcf83",
    warn: "#e3b25a",
    danger: "#ff8a80",
    focus: "#7aa7ff",
    codeBg: "#1f1f1e",
  },
};

export const type = {
  /** System faces until the licensed Strands faces are chosen. */
  sans: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  mono: 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace',
  /** Body text on phones is at least 16 px (brief §11). */
  size: { xs: 12, sm: 14, base: 16, lg: 18, xl: 22, xxl: 28 },
  lineHeight: { tight: 1.25, body: 1.6 },
  /** Answers: about 65–75 characters a line on the web (brief A2). */
  measureCh: 70,
} as const;

export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

/** Not everything fully rounded (brief §11). */
export const radius = { sm: 4, md: 8, lg: 12 } as const;

export const motion = {
  /** Menus and popovers 125–200 ms; panels 200–300 ms; exits faster (brief §12). */
  menuMs: 150,
  panelMs: 240,
  exitMs: 120,
  easeOut: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  easeInOut: "cubic-bezier(0.4, 0, 0.2, 1)",
} as const;

/** Minimum touch target, in CSS px (brief §13). */
export const touchTarget = 44;

function kebab(s: string): string {
  return s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/**
 * The web stylesheet for these tokens: palette custom properties (light by default, dark by
 * system setting or `data-theme="dark"` on the root) and a Tailwind `@theme` block that maps
 * utilities such as `bg-surface` and `text-muted` onto them.
 */
export function toCss(): string {
  const vars = (p: Palette, indent: string) =>
    Object.entries(p)
      .map(([k, v]) => `${indent}--p-${kebab(k)}: ${v};`)
      .join("\n");
  const theme = [
    ...Object.keys(palettes.light).map((k) => `  --color-${kebab(k)}: var(--p-${kebab(k)});`),
    `  --font-sans: ${type.sans};`,
    `  --font-mono: ${type.mono};`,
    ...Object.entries(radius).map(([k, v]) => `  --radius-${k}: ${v}px;`),
  ].join("\n");
  return [
    "/* Generated from @prism/tokens by `pnpm -F @prism/web tokens`. Do not edit. */",
    `:root {\n${vars(palettes.light, "  ")}\n  color-scheme: light;\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n${vars(palettes.dark, "    ")}\n    color-scheme: dark;\n  }\n}`,
    `:root[data-theme="dark"] {\n${vars(palettes.dark, "  ")}\n  color-scheme: dark;\n}`,
    `@theme inline {\n${theme}\n}`,
    "",
  ].join("\n\n");
}
