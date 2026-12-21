import type { TabSyncStatus } from "./workspace";

/** After this long unsent, a message may no longer be what the person wants to ask (brief §9). */
export const STALE_WAITING_MS = 10 * 60_000;

/** Connected: changes may already be on the wire, so taking one back isn't safe. */
const SENDING: ReadonlySet<TabSyncStatus> = new Set(["live", "catching_up"]);

export function shouldAskToSend(
  message: { waiting: boolean; withdrawable: boolean; waitingSince: number | null },
  now: number,
  status: TabSyncStatus,
): boolean {
  if (!message.withdrawable || message.waitingSince === null || SENDING.has(status)) return false;
  return now - message.waitingSince >= STALE_WAITING_MS;
}
