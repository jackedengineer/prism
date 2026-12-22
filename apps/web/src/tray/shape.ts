import { radius, tray } from "@prism/tokens";

/**
 * Where the tray is, as insets of the stage: top, sides, bottom, and its corner radii. The tray
 * is one full-size element shown through a clip-path of these numbers (ADR 0005).
 */
export interface Box {
  T: number;
  S: number;
  B: number;
  RT: number;
  RB: number;
}

/** The area the tray lives in: the reading column, and the room the home indicator needs. */
export interface Stage {
  W: number;
  H: number;
  safe: number;
}

export const BOX_KEYS = ["T", "S", "B", "RT", "RB"] as const;

/** The pill floats this much above where the island rests. */
const PILL_LIFT = 4;

const islandWidth = (s: Stage) => Math.max(0, Math.min(s.W - 2 * tray.edge, tray.maxWidth));

/** The composer, an answer's actions, the model list: as tall as the panel it holds. */
export function islandBox(s: Stage, panelHeight: number): Box {
  const foot = tray.edge + s.safe;
  const height = Math.min(s.H - tray.peek - foot, Math.max(tray.row, panelHeight));
  return {
    T: s.H - foot - height,
    S: (s.W - islandWidth(s)) / 2,
    B: foot,
    RT: radius.tray,
    RB: radius.tray,
  };
}

/** Thinking and writing: as wide as its words. */
export function pillBox(s: Stage, pillWidth: number): Box {
  const foot = tray.edge + s.safe + PILL_LIFT;
  const width = Math.min(islandWidth(s), pillWidth);
  return {
    T: s.H - foot - tray.pill,
    S: (s.W - width) / 2,
    B: foot,
    RT: radius.pill,
    RB: radius.pill,
  };
}

/** The threads sheet: everything below a strip of the page. */
export function sheetBox(s: Stage): Box {
  return {
    T: tray.peek,
    S: (s.W - Math.min(s.W, tray.maxWidth)) / 2,
    B: 0,
    RT: radius.sheet,
    RB: 0,
  };
}

export function mix(a: Box, b: Box, t: number): Box {
  const at = (k: (typeof BOX_KEYS)[number]) => a[k] + (b[k] - a[k]) * t;
  return { T: at("T"), S: at("S"), B: at("B"), RT: at("RT"), RB: at("RB") };
}

const px = (n: number) => `${Math.round(n * 10) / 10}px`;

export function clipPath(b: Box): string {
  return `inset(${px(b.T)} ${px(b.S)} ${px(b.B)} ${px(b.S)} round ${px(b.RT)} ${px(b.RT)} ${px(b.RB)} ${px(b.RB)})`;
}
