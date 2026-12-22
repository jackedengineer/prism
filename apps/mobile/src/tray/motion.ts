import { motion } from "@prism/tokens";
import { Easing, ReduceMotion } from "react-native-reanimated";

/**
 * Tray's motion values (tokens: motion), in the forms Reanimated takes. Nothing here is
 * tuned by hand: change `packages/tokens/src/tray.json` and both apps follow.
 */

const curve = (b: readonly number[]) => Easing.bezier(b[0] ?? 0, b[1] ?? 0, b[2] ?? 1, b[3] ?? 1);

/** Entering, leaving and press feedback. */
export const EASE_OUT = curve(motion.easing.out);
/** Something growing or moving to a new place on screen. */
export const EASE_GROW = curve(motion.easing.grow);

export const MS = motion.duration;

/** Springs as mass, stiffness and damping. A spring that is retargeted keeps its velocity. */
export const SPRING = {
  tray: motion.spring.tray.reanimated,
  resize: motion.spring.trayResize.reanimated,
  send: motion.spring.send.reanimated,
  sheetOpen: motion.spring.sheetOpen.reanimated,
  sheetClose: motion.spring.sheetClose.reanimated,
} as const;

/** A panel's new content waits this long, so the old content is nearly gone first. */
export const PANEL_DELAY_MS = 90;
/** How far new content rises as it fades in. */
export const RISE = 6;

/**
 * Fades explain a change of state, so they run even with Reduce Motion on. Movement uses
 * Reanimated's default instead, which jumps to the end when the setting is on.
 */
export const ALWAYS = { reduceMotion: ReduceMotion.Never } as const;

export const fadeIn = { duration: MS.appear, easing: EASE_OUT, ...ALWAYS } as const;
export const fadeOut = { duration: MS.exit, easing: EASE_OUT, ...ALWAYS } as const;
