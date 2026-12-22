import type { TrayShape } from "@prism/client";
import { motion, radius, tray } from "@prism/tokens";

/**
 * Where the tray is, as numbers (ADR 0005). Everything here is pure and most of it runs on the
 * UI thread each frame, so the functions the animation calls are worklets and read only
 * plain numbers.
 *
 * Coordinates are the screen's: y grows downward from the top of the window.
 */

const EDGE = tray.edge;
const ROW = tray.row;
const PILL = tray.pill;
const PEEK = tray.peek;
const RADIUS_TRAY = radius.tray;
const RADIUS_PILL = radius.pill;
const RADIUS_SHEET = radius.sheet;
const RUBBER = motion.gesture.rubberBand;
/** The status pill floats this far above where the composer rests. */
const PILL_LIFT = 4;

/**
 * The status pill's parts, left to right: the threads button, the dot, the words, Stop. The
 * pill draws from these, so its least width here is the one it has on screen.
 */
export const pill = {
  padStart: 2,
  /** A 44-point target; its icon sits where the pill's round end is centred. */
  threads: 44,
  /** The icon is narrower than its target, so what follows is drawn in a little closer. */
  threadsPull: 6,
  gap: 10,
  dot: 8,
  /** Room for "Writing · 1,234 words" at the usual text size; more makes the pill wider. */
  words: 138,
  stop: 36,
  padEnd: 6,
} as const;

/** The pill is at least this wide, so its words can change without it twitching. */
export const PILL_MIN_WIDTH =
  pill.padStart +
  pill.threads -
  pill.threadsPull +
  pill.gap +
  pill.dot +
  pill.gap +
  pill.words +
  pill.gap +
  pill.stop +
  pill.padEnd;

/** The window, and how much of it the system keeps at the top and the foot. */
export interface Frame {
  width: number;
  height: number;
  top: number;
  bottom: number;
}

/** What each shape's content measures, from layout. */
export interface Measured {
  compose: number;
  status: { width: number; height: number };
  actions: number;
  models: number;
}

/** One island shape: the four numbers a spring moves. */
export interface ShapeTarget {
  height: number;
  /** Extra room under the island, above where the composer rests. */
  gap: number;
  /** Distance from each side of the screen. */
  side: number;
  radius: number;
}

/** The island as it is drawn. */
export interface IslandFrame {
  top: number;
  left: number;
  width: number;
  height: number;
  /** Distance from the foot of the screen. */
  bottom: number;
  radiusTop: number;
  radiusBottom: number;
}

/** Distance from the foot of the screen to the resting island. */
export function restBase(f: Frame): number {
  "worklet";
  return EDGE + f.bottom;
}

/** The top edge of the open threads sheet: the page still shows above it. */
export function openTop(f: Frame): number {
  "worklet";
  return f.top + PEEK;
}

/** The shape the tray settles into for what it is showing. */
export function shapeTarget(shape: TrayShape, m: Measured, f: Frame): ShapeTarget {
  const most = Math.max(ROW, f.height - openTop(f) - restBase(f));
  const within = (h: number) => Math.min(most, Math.max(ROW, h));
  switch (shape) {
    case "status": {
      const width = Math.min(f.width - 2 * EDGE, m.status.width);
      return {
        height: Math.min(most, Math.max(PILL, m.status.height)),
        gap: PILL_LIFT,
        side: (f.width - width) / 2,
        radius: RADIUS_PILL,
      };
    }
    case "models":
      return { height: within(m.models), gap: 0, side: EDGE, radius: RADIUS_SHEET };
    case "actions":
      return { height: within(m.actions), gap: 0, side: EDGE, radius: RADIUS_TRAY };
    case "compose":
      return { height: within(m.compose), gap: 0, side: EDGE, radius: RADIUS_TRAY };
  }
}

/** How far the island's top edge travels between resting as `s` and the open sheet. */
export function travel(s: ShapeTarget, f: Frame): number {
  "worklet";
  return Math.max(1, f.height - restBase(f) - s.gap - s.height - openTop(f));
}

/**
 * The island for shape `s`, opened `open` of the way into the threads sheet (0 to 1) and
 * pulled `over` points past fully open.
 */
export function islandFrame(s: ShapeTarget, open: number, over: number, f: Frame): IslandFrame {
  "worklet";
  const restBottom = restBase(f) + s.gap;
  const restTop = f.height - restBottom - s.height;
  const top = restTop + (openTop(f) - restTop) * open - over;
  const bottom = restBottom * (1 - open);
  const left = s.side * (1 - open);
  return {
    top,
    left,
    width: f.width - 2 * left,
    height: f.height - top - bottom,
    bottom,
    radiusTop: s.radius + (RADIUS_SHEET - s.radius) * open,
    radiusBottom: s.radius * (1 - open),
  };
}

/** Past an edge, follow the finger less and less and never reach `limit`. */
export function rubber(distance: number, limit: number): number {
  "worklet";
  const d = Math.abs(distance);
  return Math.sign(distance) * limit * (1 - 1 / ((d * RUBBER) / limit + 1));
}

export function clamp01(n: number): number {
  "worklet";
  return Math.min(1, Math.max(0, n));
}
