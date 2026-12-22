import { radius, tray } from "@prism/tokens";
import {
  type Frame,
  islandFrame,
  type Measured,
  openTop,
  PILL_MIN_WIDTH,
  pill,
  restBase,
  rubber,
  shapeTarget,
  travel,
} from "./geometry";

const frame: Frame = { width: 390, height: 844, top: 47, bottom: 34 };
const measured: Measured = {
  compose: 56,
  status: { width: PILL_MIN_WIDTH, height: 48 },
  actions: 88,
  models: 320,
};

describe("the tray's shape at rest", () => {
  it("is a 56-point island, 10 points from the sides and the foot's safe area", () => {
    const s = shapeTarget("compose", measured, frame);
    expect(s).toEqual({ height: tray.row, gap: 0, side: tray.edge, radius: radius.tray });
    expect(islandFrame(s, 0, 0, frame)).toMatchObject({
      top: 844 - 34 - 10 - 56,
      left: 10,
      width: 370,
      height: 56,
      bottom: 44,
      radiusTop: 28,
      radiusBottom: 28,
    });
  });

  it("grows with what is typed, but never under the page's peek", () => {
    expect(shapeTarget("compose", { ...measured, compose: 148 }, frame).height).toBe(148);
    const most = 844 - (47 + tray.peek) - restBase(frame);
    expect(shapeTarget("compose", { ...measured, compose: 5000 }, frame).height).toBe(most);
  });

  it("is a centred pill, lifted 4 points, while an answer is written", () => {
    const s = shapeTarget("status", measured, frame);
    expect(s).toEqual({
      height: tray.pill,
      gap: 4,
      side: (390 - PILL_MIN_WIDTH) / 2,
      radius: radius.pill,
    });
  });

  it("has room in its narrowest pill for a 44-point threads button, the words and Stop", () => {
    expect(pill.threads).toBeGreaterThanOrEqual(44);
    expect(PILL_MIN_WIDTH).toBeGreaterThanOrEqual(pill.threads + pill.words + pill.stop);
    // And that pill still fits the narrowest phone, inside the tray's edges.
    const narrow = { ...frame, width: 320 };
    const least = { ...measured, status: { width: PILL_MIN_WIDTH, height: 48 } };
    expect(shapeTarget("status", least, narrow).side).toBeGreaterThanOrEqual(tray.edge);
  });

  it("keeps a long status label inside the screen", () => {
    const s = shapeTarget("status", { ...measured, status: { width: 900, height: 48 } }, frame);
    expect(s.side).toBe(tray.edge);
  });

  it("takes the model list's height and the sheet's corners", () => {
    expect(shapeTarget("models", measured, frame)).toMatchObject({
      height: 320,
      radius: radius.sheet,
    });
    expect(shapeTarget("actions", measured, frame)).toMatchObject({
      height: 88,
      radius: radius.tray,
    });
  });
});

describe("opening into the threads sheet", () => {
  const rest = shapeTarget("compose", measured, frame);

  it("ends edge to edge, under the status bar and the peek, square at the foot", () => {
    expect(islandFrame(rest, 1, 0, frame)).toEqual({
      top: openTop(frame),
      left: 0,
      width: 390,
      height: 844 - openTop(frame),
      bottom: 0,
      radiusTop: radius.sheet,
      radiusBottom: 0,
    });
    expect(openTop(frame)).toBe(47 + tray.peek);
  });

  it("moves its top edge one to one with the finger", () => {
    const d = travel(rest, frame);
    const a = islandFrame(rest, 100 / d, 0, frame);
    const b = islandFrame(rest, 150 / d, 0, frame);
    expect(a.top - b.top).toBeCloseTo(50);
  });

  it("stretches by the pull past fully open", () => {
    expect(islandFrame(rest, 1, 20, frame).top).toBe(openTop(frame) - 20);
    expect(islandFrame(rest, 1, 20, frame).height).toBe(844 - openTop(frame) + 20);
  });
});

describe("rubber band", () => {
  it("follows less and less, and never passes its limit", () => {
    expect(rubber(0, 44)).toBe(0);
    expect(rubber(10, 44)).toBeLessThan(10);
    expect(rubber(10, 44)).toBeGreaterThan(0);
    expect(rubber(100, 44) - rubber(90, 44)).toBeLessThan(rubber(20, 44) - rubber(10, 44));
    expect(rubber(100_000, 44)).toBeLessThan(44);
  });

  it("matches the prototype's curve", () => {
    // prism-design/directions/shared.js: limit * (1 - 1 / (d * 0.55 / limit + 1))
    expect(rubber(40, 44)).toBeCloseTo(44 * (1 - 1 / ((40 * 0.55) / 44 + 1)));
  });
});
