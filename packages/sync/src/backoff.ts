/** Exponential backoff with full jitter, so many devices don't reconnect in step. */
export function backoffDelay(
  attempt: number,
  random: () => number,
  baseMs = 500,
  maxMs = 30_000,
): number {
  const cap = Math.min(maxMs, baseMs * 2 ** Math.min(attempt, 16));
  return Math.floor(random() * cap);
}
