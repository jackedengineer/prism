import { describe, expect, it } from "vitest";
import { advance, makeSpring, rubber, springEasing, tune } from "./spring";

const FRAME = 1 / 60;

function run(s: ReturnType<typeof makeSpring>, seconds: number): number[] {
  const seen: number[] = [];
  for (let t = 0; t < seconds && !s.rest; t += FRAME) {
    advance(s, FRAME);
    seen.push(s.x);
  }
  return seen;
}

describe("a spring", () => {
  it("starts at rest where it was put", () => {
    const s = makeSpring(10, 0.05);
    expect(s).toMatchObject({ x: 10, to: 10, v: 0, rest: true });
  });

  it("reaches its target and stops exactly there", () => {
    const s = makeSpring(0, 0.05);
    tune(s, 0.5, 0);
    s.to = 100;
    s.rest = false;
    run(s, 3);
    expect(s).toMatchObject({ x: 100, v: 0, rest: true });
  });

  it("without bounce never passes its target", () => {
    const s = makeSpring(0, 0.05);
    tune(s, 0.5, 0);
    s.to = 100;
    s.rest = false;
    expect(Math.max(...run(s, 3))).toBeLessThanOrEqual(100);
  });

  it("with bounce passes it a little, then settles", () => {
    const s = makeSpring(0, 0.05);
    tune(s, 0.5, 0.18);
    s.to = 100;
    s.rest = false;
    const peak = Math.max(...run(s, 3));
    expect(peak).toBeGreaterThan(100);
    expect(peak).toBeLessThan(110);
    expect(s.x).toBe(100);
  });

  it("keeps its speed when the target changes mid-flight", () => {
    const s = makeSpring(0, 0.05);
    tune(s, 0.5, 0);
    s.to = 100;
    s.rest = false;
    for (let i = 0; i < 6; i++) advance(s, FRAME);
    const moving = s.v;
    expect(moving).toBeGreaterThan(0);
    s.to = 0; // turned back half way
    advance(s, FRAME);
    expect(s.v).toBeGreaterThan(0); // still carrying forward for a moment
    expect(s.v).toBeLessThan(moving);
    run(s, 3);
    expect(s.x).toBe(0);
  });

  it("is steady across a long frame (a busy main thread)", () => {
    const a = makeSpring(0, 0.05);
    const b = makeSpring(0, 0.05);
    for (const s of [a, b]) {
      tune(s, 0.5, 0.18);
      s.to = 100;
      s.rest = false;
    }
    advance(a, 0.034);
    advance(b, 0.017);
    advance(b, 0.017);
    expect(a.x).toBeCloseTo(b.x, 0);
  });
});

describe("springEasing", () => {
  it("gives a CSS linear() curve from 0 to 1 and how long it runs", () => {
    const { easing, ms } = springEasing(0.38, 0.15);
    expect(easing.startsWith("linear(0,")).toBe(true);
    expect(easing.endsWith(", 1)")).toBe(true);
    expect(ms).toBeGreaterThan(300);
    expect(ms).toBeLessThan(900);
  });

  it("overshoots only when asked to bounce", () => {
    const points = (e: string) => e.slice(7, -1).split(", ").map(Number);
    expect(Math.max(...points(springEasing(0.38, 0).easing))).toBeLessThanOrEqual(1);
    expect(Math.max(...points(springEasing(0.38, 0.15).easing))).toBeGreaterThan(1);
  });
});

describe("rubber", () => {
  it("follows less and less, and never passes its limit", () => {
    expect(rubber(0, 44)).toBe(0);
    expect(rubber(20, 44)).toBeLessThan(20);
    expect(rubber(40, 44) - rubber(20, 44)).toBeLessThan(rubber(20, 44));
    expect(rubber(10_000, 44)).toBeLessThan(44);
    expect(rubber(-20, 44)).toBe(-rubber(20, 44));
  });
});
