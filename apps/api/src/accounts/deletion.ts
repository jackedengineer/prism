import type { Logger } from "@prism/observability";
import type { AppEnv } from "../env";
import { type Accounts, withAccounts } from "./index";

const DAY_MS = 24 * 60 * 60 * 1000;
/** The empty record of a deleted account outlives every backup of its content (30 days). */
export const TOMBSTONE_KEEP_MS = 31 * DAY_MS;
export const REPORT_KEEP_MS = 180 * DAY_MS;

/** Accounts one run of the hourly job finishes. The rest wait for the next run. */
const JOB_BATCH = 50;
/** `erase` clears a few hundred answers a call, so one call can't outgrow its limits. */
const MAX_ERASE_CALLS = 20;

interface Deleted {
  userId: string;
  workspaceIds: string[];
  deletedAt: Date;
}

/**
 * Deletes an account now. True when everything is erased; false when some of it is left for
 * the hourly job. Either way the account is gone for its owner: that part is one transaction.
 */
export async function deleteAccount(env: AppEnv, userId: string, log: Logger): Promise<boolean> {
  return withAccounts(env.ACCOUNTS.connectionString, async (accounts) => {
    await accounts.deleteAccount(userId);
    log.info("account.deleted", { userId });
    const [waiting] = await accounts.awaitingPurge(1, userId);
    return waiting ? purge(env, accounts, waiting, log) : true;
  });
}

/**
 * The hourly job: finishes deletions that were cut off, then removes what has reached the end
 * of its time. Safe to run twice at once.
 */
export async function finishDeletions(
  env: AppEnv,
  log: Logger,
  now: () => Date = () => new Date(),
): Promise<void> {
  await withAccounts(
    env.ACCOUNTS.connectionString,
    async (accounts) => {
      let purged = 0;
      const waiting = await accounts.awaitingPurge(JOB_BATCH);
      for (const account of waiting) if (await purge(env, accounts, account, log)) purged++;
      const before = (ms: number) => new Date(now().getTime() - ms);
      const tombstones = await accounts.removeTombstones(before(TOMBSTONE_KEEP_MS));
      const reports = await accounts.removeReports(before(REPORT_KEEP_MS));
      log.info("job.deletions_finished", { waiting: waiting.length, purged, tombstones, reports });
    },
    now,
  );
}

async function purge(
  env: AppEnv,
  accounts: Accounts,
  account: Deleted,
  log: Logger,
): Promise<boolean> {
  const { userId } = account;
  try {
    for (const id of account.workspaceIds) {
      const workspace = env.WORKSPACE.getByName(id);
      let done = false;
      for (let i = 0; i < MAX_ERASE_CALLS && !done; i++) done = (await workspace.erase()).done;
      if (!done) {
        log.warn("account.purge_unfinished", { userId, workspaceId: id });
        return false;
      }
    }
    await accounts.markPurged(userId);
    log.info("account.purged", { userId, workspaces: account.workspaceIds.length });
    return true;
  } catch (err) {
    // An error, so someone hears of a deletion that keeps failing: we promise it within a day.
    const waitingHours = Math.round((Date.now() - account.deletedAt.getTime()) / 3_600_000);
    log.error("account.purge_failed", { userId, waitingHours, err });
    return false;
  }
}
