import { motion } from "@prism/tokens";
import { sheetRelease } from "./sheet-release";

const rule = { flick: motion.gesture.flickVelocity, settle: motion.gesture.settleFraction };

it("lets a flick decide, whichever way it was going", () => {
  expect(sheetRelease({ wasOpen: false, progress: 0.05, velocity: -0.5, ...rule })).toBe(true);
  expect(sheetRelease({ wasOpen: true, progress: 0.95, velocity: 0.5, ...rule })).toBe(false);
});

it("without a flick, a quarter of the way decides", () => {
  expect(sheetRelease({ wasOpen: false, progress: 0.3, velocity: 0, ...rule })).toBe(true);
  expect(sheetRelease({ wasOpen: false, progress: 0.2, velocity: 0, ...rule })).toBe(false);
  expect(sheetRelease({ wasOpen: true, progress: 0.7, velocity: 0, ...rule })).toBe(false);
  expect(sheetRelease({ wasOpen: true, progress: 0.8, velocity: 0, ...rule })).toBe(true);
});

it("doesn't count a slow drag as a flick", () => {
  expect(sheetRelease({ wasOpen: false, progress: 0.1, velocity: -0.3, ...rule })).toBe(false);
});
