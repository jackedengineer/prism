/**
 * Design tokens shared by the web and phone apps (architecture D7).
 *
 * The source is `tray.json` (ADR 0005). A test keeps its colours equal to the prototype in
 * `prism-design/directions/tray.css`. Everything here is derived from it; components read only
 * these names.
 */
import source from "./tray.json" with { type: "json" };

export { source };

export type Theme = "light" | "dark";

/** Colour roles, named by purpose. Each has one job (design notes: "Decisions"). */
export const colorRoles = [
  "page",
  "surface",
  "surfaceStrong",
  "raised",
  /** Behind a selected answer. */
  "wash",
  /** Behind code. */
  "codeFill",
  "line",
  "lineStrong",
  "text",
  "textSoft",
  "textMuted",
  /** Yellow: the main action and what is chosen. A fill, never text. */
  "accent",
  "accentPressed",
  "onAccent",
  "mark",
  /** Blue: comparison and branches only. */
  "strand",
  "strandQuiet",
  "strandTint",
  /** Red and amber are only for status. */
  "danger",
  "dangerTint",
  "caution",
  "cautionTint",
  "done",
  "focus",
  "scrim",
  /** The tray is the opposite of the page: dark on a light page, light on a dark one. */
  "tray",
  "onTray",
  "traySoft",
  "trayRaised",
  "trayRaisedStrong",
  "trayGrab",
] as const;

export type ColorRole = (typeof colorRoles)[number];
export type Palette = Record<ColorRole, string>;

export const palettes: Record<Theme, Palette> = {
  light: source.theme.light.color,
  dark: source.theme.dark.color,
};

export interface Shadow {
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
}

/** The one shadow: things that truly float (menus, popovers, the Latest button). */
export const shadows: Record<Theme, { raised: readonly Shadow[] }> = {
  light: source.theme.light.shadow,
  dark: source.theme.dark.shadow,
};

export const fonts = {
  text: [...source.font.text.families, "system-ui", "sans-serif"],
  /** The greeting only. */
  display: [...source.font.display.families, "system-ui", "sans-serif"],
  code: [...source.font.code.families, "ui-monospace", "monospace"],
} as const;

export type FontFamily = keyof typeof fonts;

export const weight: Record<keyof typeof source.weight, number> = source.weight;

export type TypeRole = keyof typeof source.type;

export interface TypeStyle {
  family: FontFamily;
  /** px at default browser text size. */
  size: number;
  lineHeight: number;
  weight: number;
  /** "full" follows the browser text size exactly; "half" grows half as fast. */
  scales: "full" | "half";
  use: string;
}

function typeStyle(role: string, t: Record<string, unknown>): TypeStyle {
  const { family, scales, size, lineHeight, weight: w, use } = t;
  if (
    (family !== "text" && family !== "display" && family !== "code") ||
    (scales !== "full" && scales !== "half") ||
    typeof size !== "number" ||
    typeof lineHeight !== "number" ||
    typeof w !== "number" ||
    typeof use !== "string"
  ) {
    throw new Error(`tray.json: type.${role} is malformed`);
  }
  return { family, scales, size, lineHeight, weight: w, use };
}

export const type = Object.fromEntries(
  Object.entries(source.type).map(([role, t]) => [role, typeStyle(role, t)]),
) as Record<TypeRole, TypeStyle>;

/** Spacing in px. It stays put when text grows, so large text gets the room. */
export const space: Record<keyof typeof source.space, number> = source.space;

export const radius: {
  mark: number;
  control: number;
  field: number;
  bubble: number;
  chip: number;
  pill: number;
  tray: number;
  sheet: number;
  round: string;
} = source.radius;

export const size = source.size;
export const strand = source.strand;
export const breakpoint = source.breakpoint;

/** A spring by how long it feels and how much it overshoots (0 = none). */
export interface Spring {
  /** Seconds. */
  duration: number;
  bounce: number;
  /** The same spring for Reanimated's withSpring. */
  reanimated: { mass: number; stiffness: number; damping: number };
  use: string;
}

export const motion: {
  duration: Record<keyof typeof source.motion.duration, number>;
  easing: Record<keyof typeof source.motion.easing, readonly number[]>;
  spring: Record<keyof typeof source.motion.spring, Spring>;
  gesture: typeof source.motion.gesture;
  /** The page behind the open threads sheet. */
  sheet: typeof source.motion.sheet;
  press: typeof source.motion.press;
  reducedMotion: string;
} = source.motion;

/** Sizes of the tray itself. */
export const tray = source.size.tray;

/** Minimum touch target on iPhone, in CSS px (brief §13). */
export const touchTarget = size.tap.ios;

// ---------- CSS ----------

function kebab(s: string): string {
  return s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

const num = (n: number) => String(Number(n.toFixed(5)));
const px = (n: number) => `${num(n)}px`;
const rem = (n: number) => `${num(n / 16)}rem`;
/** Half rem, half px: the browser's text size moves it half as far. */
const half = (n: number) => `calc(${rem(n / 2)} + ${px(n / 2)})`;
const scaled = (n: number, scales: "full" | "half") => (scales === "full" ? rem(n) : half(n));
const GENERIC = new Set(["system-ui", "sans-serif", "ui-monospace", "monospace"]);
const familyList = (f: readonly string[]) =>
  f.map((x) => (GENERIC.has(x) ? x : `"${x}"`)).join(", ");
const shadowCss = (s: readonly Shadow[]) =>
  s.map((x) => `${px(x.x)} ${px(x.y)} ${px(x.blur)} ${px(x.spread)} ${x.color}`).join(", ");
const bezier = (b: readonly number[]) => `cubic-bezier(${b.join(", ")})`;

/** Everything but colour: type, space, corners, sizes and motion. */
function layoutVars(): [string, string][] {
  const v: [string, string][] = [
    ["font-text", familyList(fonts.text)],
    ["font-display", familyList(fonts.display)],
    ["font-code", familyList(fonts.code)],
  ];
  for (const [k, w] of Object.entries(weight)) v.push([`weight-${k}`, String(w)]);
  for (const [k, t] of Object.entries(type)) {
    v.push([`type-${k}-size`, scaled(t.size, t.scales)]);
    v.push([`type-${k}-line`, scaled(t.lineHeight, t.scales)]);
  }
  for (const [k, s] of Object.entries(space)) v.push([`space-${k}`, px(s)]);
  for (const [k, r] of Object.entries(radius)) {
    v.push([`radius-${k}`, typeof r === "number" ? px(r) : r]);
  }
  v.push(
    ["tap", px(size.tap.ios)],
    ["control-height", px(size.controlHeight.touch)],
    ["send-width", px(size.sendWidth)],
    ["send-height", px(size.sendHeight.touch)],
    ["header-height", px(size.headerHeight)],
    ["icon-size", half(size.icon.touch)],
    ["icon-size-small", half(size.iconSmall)],
    ["border", px(size.border)],
    ["border-strong", px(size.borderStrong)],
    // Widths that hold text are in rem, so they grow with it.
    ["measure", rem(size.measure)],
    ["sidebar-width", rem(size.sidebarWidth)],
    ["panel-width", rem(size.panelWidth)],
    ["panel-width-wide", rem(size.panelWidthWide)],
    ["pop-width", rem(size.pickerWidth)],
    ["dialog-width", rem(size.dialogWidth)],
    ["compare-column-min", rem(size.compareColumnMin)],
    ["strand-width", px(strand.width)],
    ["strand-pitch", px(strand.pitch)],
    ["strand-bend", px(strand.bend)],
    ["strand-inset", half(strand.inset)],
    ["tray-edge", px(tray.edge)],
    ["tray-row", px(tray.row)],
    ["tray-pill", px(tray.pill)],
    ["tray-peek", px(tray.peek)],
    ["tray-max-width", px(tray.maxWidth)],
    ["press-scale", String(motion.press.scale)],
    ["ease-out", bezier(motion.easing.out)],
    ["ease-in-out", bezier(motion.easing.inOut)],
    ["ease-grow", bezier(motion.easing.grow)],
  );
  for (const [k, ms] of Object.entries(motion.duration)) v.push([`time-${k}`, `${ms}ms`]);
  return v;
}

/** A mouse needs less room than a thumb. Reading text stays the same size. */
function pointerVars(): [string, string][] {
  return [
    ["tap", px(size.tap.pointer)],
    ["control-height", px(size.controlHeight.pointer)],
    ["send-height", px(size.sendHeight.pointer)],
    ["type-ui-size", rem(size.uiTextPointer.size)],
    ["type-ui-line", rem(size.uiTextPointer.lineHeight)],
    ["icon-size", half(size.icon.pointer)],
  ];
}

function colorVars(theme: Theme): [string, string][] {
  return [
    ...colorRoles.map((r): [string, string] => [kebab(r), palettes[theme][r]]),
    ["shadow-raised", shadowCss(shadows[theme].raised)],
  ];
}

const block = (vars: [string, string][], indent: string) =>
  vars.map(([k, v]) => `${indent}--${k}: ${v};`).join("\n");

/** `47.5em`: the phone layout ends at 760 px, measured in em so larger text moves it too. */
const WIDE = `${num(breakpoint.phoneLayoutBelow / 16)}em`;

/**
 * The web stylesheet for these tokens: custom properties named as in the design's tokens.css
 * (`--page`, `--text-muted`, `--type-body-size`, `--space-page`…), colours light by default and
 * dark by system setting or `data-theme="dark"` on the root, and a Tailwind `@theme` block that
 * maps utilities such as `bg-surface` and `text-text-muted` onto them.
 */
export function toCss(): string {
  const theme = [
    ...colorRoles.map((r) => `  --color-${kebab(r)}: var(--${kebab(r)});`),
    "  --font-sans: var(--font-text);",
    "  --font-mono: var(--font-code);",
  ].join("\n");
  return [
    "/* Generated from @prism/tokens (tray.json) by the web app's Vite plugin. Do not edit. */",
    `:root {\n${block(layoutVars(), "  ")}\n}`,
    `@media (min-width: ${WIDE}) and (pointer: fine) {\n  :root {\n${block(pointerVars(), "    ")}\n  }\n}`,
    `:root {\n  color-scheme: light;\n${block(colorVars("light"), "  ")}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n    color-scheme: dark;\n${block(colorVars("dark"), "    ")}\n  }\n}`,
    `:root[data-theme="dark"] {\n  color-scheme: dark;\n${block(colorVars("dark"), "  ")}\n}`,
    `@theme inline {\n${theme}\n}`,
    "",
  ].join("\n\n");
}
