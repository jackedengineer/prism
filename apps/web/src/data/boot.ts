import { Workspace } from "@prism/client";
import { openBrowserDb, type WebDb } from "@prism/db-web";
import { consoleSink, createLogger, type ErrorReporter, type Logger } from "@prism/observability";
import { Snapshot } from "@prism/protocol";
import { SyncClient, webSocketTransport } from "@prism/sync";
import { API_URL, socketUrl } from "./config";
import type { Account, SessionManager } from "./session";

export interface App {
  workspace: Workspace;
  session: Account;
  sessions: SessionManager;
  db: WebDb;
  log: Logger;
}

/**
 * Opens this tab's database and workspace for the signed-in account. Called once at start-up,
 * and works offline: the account is known locally and sync catches up when it can.
 */
export async function boot(
  sessions: SessionManager,
  session: Account,
  reporter?: ErrorReporter,
): Promise<App> {
  const log = createLogger({
    service: "web",
    sink: consoleSink,
    level: import.meta.env.DEV ? "debug" : "warn",
    ...(reporter ? { reporter } : {}),
  });
  const db = openBrowserDb(session.userId);
  db.onRole((r) => {
    if (r.storage === "memory") log.warn("db.memory_fallback", { reason: r.fallbackReason });
  });
  const workspace = await Workspace.open({
    db,
    roles: db,
    bus: new BroadcastChannel(`prism-app:${session.workspaceId}`),
    log,
    makeClient: (store) =>
      new SyncClient({
        store,
        transport: webSocketTransport({
          url: socketUrl(`/v1/workspaces/${session.workspaceId}/sync`),
          getToken: () => sessions.getToken(),
        }),
        fetchSnapshot: async () => {
          const res = await fetch(`${API_URL}/v1/workspaces/${session.workspaceId}/snapshot`, {
            headers: { Authorization: `Bearer ${await sessions.getToken()}` },
          });
          if (!res.ok) throw new Error(`snapshot failed: ${res.status}`);
          return Snapshot.parse(await res.json());
        },
        onTokenRefused: () => sessions.invalidate(),
        log,
      }),
  });
  return { workspace, session, sessions, db, log };
}
