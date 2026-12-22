const DAY_MS = 86_400_000;

/** A thread row's time: the time today, the weekday this week, else the date (design: Home). */
export function rowTime(at: number, now: number, locale?: string): string {
  const d = new Date(at);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (at >= today.getTime()) {
    return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(d);
  }
  if (at >= today.getTime() - 6 * DAY_MS) {
    return new Intl.DateTimeFormat(locale, { weekday: "short" }).format(d);
  }
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(d);
}
