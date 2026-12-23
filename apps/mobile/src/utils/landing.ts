/** The top of the page: where the first message of a thread starts. */
const TOP = 12;
/** The share of the page left above a new message, for the end of the answer before it. */
const SHARE = 0.22;
const LEAST = 72;
const MOST = 168;

/**
 * How far under the bar a message you just sent comes to rest (ADR 0007, decision 3). After
 * the first, the end of the last answer stays in view above it: enough to see where you were,
 * never so much that the new answer has no room.
 */
export function landing(viewport: number, first: boolean): number {
  if (first || viewport <= 0) return TOP;
  return Math.round(Math.min(MOST, Math.max(LEAST, viewport * SHARE)));
}
