import type { Allowance } from "@prism/protocol";

/** From here on, what is left is said beside the message box. */
const NEAR = 0.8;

export interface AllowanceView {
  state: "ok" | "near" | "out";
  /** How much of the day's allowance is used, as the bar draws it: 0 to 100. */
  percent: number;
  /** "42% used". */
  figure: string;
  /** For Settings, under the bar: when the day starts again. */
  sentence: string;
  /** For beside the message box: nothing until there is something to say. */
  note: string | null;
}

/**
 * Today's allowance, as a share of the day and never as an amount of money: what one answer
 * costs is on its receipt, and a balance in cents reads as a bill. The day is a UTC day; when
 * it ends is said in this device's time, because "midnight UTC" is a sum nobody should have
 * to do.
 */
export function allowanceView(
  today: Allowance,
  now: number,
  where: { locale?: string; timeZone?: string } = {},
): AllowanceView {
  // The day ended since this was read: nothing is used yet, and the next one ends a day later.
  const over = now >= today.resetsAt;
  const spent = over ? 0 : today.spentMicros;
  const day = 24 * 60 * 60 * 1000;
  const resetsAt = over
    ? today.resetsAt + Math.ceil((now - today.resetsAt + 1) / day) * day
    : today.resetsAt;
  const at = new Intl.DateTimeFormat(where.locale, {
    hour: "2-digit",
    minute: "2-digit",
    ...(where.timeZone ? { timeZone: where.timeZone } : {}),
  }).format(resetsAt);
  const fraction = today.limitMicros > 0 ? Math.min(1, spent / today.limitMicros) : 1;
  if (fraction >= 1) {
    return {
      state: "out",
      percent: 100,
      figure: "100% used",
      sentence: `You can ask again at ${at}.`,
      note: `You’ve used today’s allowance. You can ask again at ${at}.`,
    };
  }
  // Rounded, but never to "nothing used" once something is, or to "all used" before it is.
  const percent = spent > 0 ? Math.min(99, Math.max(1, Math.round(fraction * 100))) : 0;
  const view = { percent, figure: `${percent}% used`, sentence: `Resets at ${at}.` };
  if (fraction < NEAR) return { state: "ok", ...view, note: null };
  return { state: "near", ...view, note: `${100 - percent}% of today’s allowance left.` };
}
