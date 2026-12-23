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

export type ThreadGroup = "Today" | "Yesterday" | "Previous 7 days" | "Previous 30 days" | "Older";

const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);

/**
 * Which heading a thread is listed under: days counted on this device's calendar, so a
 * thread from 23:59 last night is under Yesterday a minute later. Rounded, because a day
 * with a clock change is 23 or 25 hours long.
 */
export function threadGroup(at: number, now: number): ThreadGroup {
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days <= 7) return "Previous 7 days";
  if (days <= 30) return "Previous 30 days";
  return "Older";
}
