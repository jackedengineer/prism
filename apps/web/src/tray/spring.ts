import { motion } from "@prism/tokens";

/**
 * A value that chases a target like a spring (ADR 0005). Stepped by hand, a frame at a time,
 * so a new target keeps the speed it had and a finger can hand over to it without a jump.
 * CSS transitions restart or retime instead.
 */
export interface Spring {
  x: number;
  v: number;
  to: number;
  /** Stiffness and damping, set by tune(). */
  k: number;
  c: number;
  /** Closer than this to the target, and slow, counts as arrived. */
  eps: number;
  rest: boolean;
}

export function makeSpring(x: number, eps: number): Spring {
  return { x, v: 0, to: x, k: 158, c: 25, eps, rest: true };
}

/** Sets how the spring feels: roughly how long it takes, and how much it overshoots (0 = none). */
export function tune(s: Spring, duration: number, bounce: number): void {
  const w = (2 * Math.PI) / duration;
  s.k = w * w;
  s.c = 2 * (1 - bounce) * w;
}

/** At most this long per step, so a long frame is as steady as two short ones. */
const STEP = 0.004;

export function advance(s: Spring, dt: number): void {
  const n = Math.max(1, Math.ceil(dt / STEP));
  const step = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += (-s.k * (s.x - s.to) - s.c * s.v) * step;
    s.x += s.v * step;
  }
  if (Math.abs(s.x - s.to) < s.eps && Math.abs(s.v) < s.eps * 20) {
    s.x = s.to;
    s.v = 0;
    s.rest = true;
  }
}

const trim = (n: number) => n.toFixed(4).replace(/\.?0+$/, "") || "0";

/**
 * The same spring as a CSS `linear()` easing, for one-off flights that run on the compositor
 * (your message travelling from the tray to its place).
 */
export function springEasing(duration: number, bounce: number): { easing: string; ms: number } {
  const w0 = (2 * Math.PI) / duration;
  const zeta = Math.max(0.05, 1 - bounce);
  const settle = Math.log(1000) / (zeta * w0);
  const at = (t: number) => {
    if (zeta >= 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return (
      1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t))
    );
  };
  const n = 48;
  const points: string[] = [];
  for (let i = 0; i <= n; i++) points.push(i === n ? "1" : trim(at((settle * i) / n)));
  return { easing: `linear(${points.join(", ")})`, ms: Math.round(settle * 1000) };
}

/** How far something follows a pull past its end: less and less, never past `limit`. */
export function rubber(distance: number, limit: number): number {
  const d = Math.abs(distance);
  return Math.sign(distance) * limit * (1 - 1 / ((d * motion.gesture.rubberBand) / limit + 1));
}
