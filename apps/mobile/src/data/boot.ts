import { Workspace } from "@prism/client";
import { consoleSink, createLogger, type ErrorReporter, type Logger } from "@prism/observability";
import { Snapshot } from "@prism/protocol";
import { SyncClient, webSocketTransport } from "@prism/sync";
import type { Account, PhoneSession } from "@/auth/session";
import { PRISM_URL, socketUrl } from "@/config";
import { type AccountDb, openAccountDb } from "./account-db";
import { expoFiles } from "./expo-files";
import { alwaysLeader, noTabs } from "./single-process";

export interface App {
  workspace: Workspace;
  account: Account;
  session: PhoneSession;
  db: AccountDb;
  log: Logger;
}

/**
 * Opens this account's database and workspace. Works offline: the account is known from
 * secure storage and sync catches up when it can.
 */
export async function boot(
  session: PhoneSession,
  account: Account,
  reporter?: ErrorReporter,
): Promise<App> {
  const log = createLogger({
    service: "mobile",
    sink: consoleSink,
    level: __DEV__ ? "debug" : "warn",
    ...(reporter ? { reporter } : {}),
  });
  const db = await openAccountDb(account, expoFiles);
  const workspace = await openWorkspace({
    db,
    roles: alwaysLeader,
    bus: noTabs,
    log,
    makeClient: (store) =>
      new SyncClient({
        store,
        transport: webSocketTransport({
          url: socketUrl(`/v1/workspaces/${account.workspaceId}/sync`),
          getToken: () => session.getToken(),
        }),
        fetchSnapshot: async () => {
          const res = await fetch(`${PRISM_URL}/v1/workspaces/${account.workspaceId}/snapshot`, {
            headers: { Authorization: `Bearer ${await session.getToken()}` },
          });
          if (!res.ok) throw new Error(`snapshot failed: ${res.status}`);
          return Snapshot.parse(await res.json());
        },
        onTokenRefused: () => session.invalidate(),
        log,
      }),
  });
  return { workspace, account, session, db, log };
}

/** A database left open by a failed start can't be deleted later, so it is closed first. */
async function openWorkspace(
  deps: Parameters<typeof Workspace.open>[0] & { db: AccountDb },
): Promise<Workspace> {
  try {
    return await Workspace.open(deps);
  } catch (err) {
    await deps.db.close().catch(() => {});
    throw err;
  }
}
