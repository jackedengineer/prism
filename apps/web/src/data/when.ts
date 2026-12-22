/**
 * When a thread was last active, short enough for a list row: the time today, the day this
 * year, the full date before that. Fixed dates rather than "2 hours ago", so a row that
 * stays on screen never goes stale.
 */
export function threadWhen(at: number, now: number, locale?: string): string {
  const then = new Date(at);
  const today = new Date(now);
  const sameYear = then.getFullYear() === today.getFullYear();
  if (sameYear && then.getMonth() === today.getMonth() && then.getDate() === today.getDate()) {
    return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(then);
  }
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(then);
}
