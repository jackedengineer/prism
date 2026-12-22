/**
 * Whether the threads sheet ends up open when a finger lets go of it. A flick decides
 * whichever way it was going; otherwise a quarter of the way from where it started does.
 * `progress` is 0 closed, 1 open. `velocity` is the finger's, in px per ms, downward positive.
 * `flick` and `settle` come from the tokens (motion.gesture).
 *
 * The same rule, name and arguments as `sheetRelease` in `@prism/client` (tray.ts). It is
 * repeated here because the phone decides on the UI thread, in the same frame the finger
 * lifts, and only a function marked as a worklet can run there.
 */
export function sheetRelease(p: {
  wasOpen: boolean;
  progress: number;
  velocity: number;
  flick: number;
  settle: number;
}): boolean {
  "worklet";
  if (p.velocity > p.flick) return false;
  if (p.velocity < -p.flick) return true;
  return p.wasOpen ? 1 - p.progress < p.settle : p.progress > p.settle;
}
