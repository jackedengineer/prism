import { openBrowserDb } from "@prism/db-web";
import type { SessionManager } from "./session";

const LIMIT_MS = 5_000;

/**
 * Erases the copy of an account that left this browser when it couldn't be erased then: the tab
 * closed, or the database didn't answer. Waits a little, so signing in never races with it.
 */
export async function eraseLeftovers(sessions: SessionManager): Promise<void> {
  const userId = sessions.unerased();
  if (!userId) return;
  const erased = sessions.erase(() => openBrowserDb(userId).wipe(), userId);
  await Promise.race([erased.catch(() => {}), new Promise((r) => setTimeout(r, LIMIT_MS))]);
}
