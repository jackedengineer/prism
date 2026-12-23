import { Workspace } from "@prism/client";
import type { Logger } from "@prism/observability";
import type { SqlDb, SqlTx } from "@prism/sync";

/**
 * A database that holds nothing: every read finds no rows and every write is dropped. It is
 * what the interface reads while nobody is signed in, so the same screens work without an
 * account, a file on this browser, or a connection.
 */
const nothing: SqlTx = {
  run: async () => {},
  all: async () => [],
};
const emptyDb: SqlDb = {
  ...nothing,
  transaction: (fn) => fn(nothing),
  scratch: (fn) => fn(nothing),
};

/**
 * The workspace of someone who isn't signed in (ADR 0006, decision 10): no threads, no saved
 * settings, and never a connection, because this tab is never made the one that syncs.
 */
export function openGuestWorkspace(log: Logger): Promise<Workspace> {
  return Workspace.open({
    db: emptyDb,
    roles: { onRole: () => () => {} },
    makeClient: () => {
      throw new Error("a guest workspace never syncs");
    },
    bus: { postMessage: () => {}, onmessage: null, close: () => {} },
    log,
  });
}
