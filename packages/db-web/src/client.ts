import type { SqlDb, SqlTx, SqlValue } from "@prism/sync";
import type { Call, ErrorShape, FromWorker, Storage, ToWorker } from "./protocol";
import { ACCOUNT, TX_LOST } from "./protocol";

export interface DbRole {
  role: "leader" | "follower";
  storage: Storage | null;
  fallbackReason: string | null;
}

export interface WebDb extends SqlDb {
  /** Current role of this tab. The leader tab runs sync; followers only read and write. */
  readonly current: DbRole;
  onRole(fn: (r: DbRole) => void): () => void;
  /** Ends this tab's worker. Another tab takes over the database. */
  close(): void;
  /** Deletes this account's database, for signing out. Every tab must then stop using it. */
  wipe(): Promise<void>;
}

/** A transaction that may have to run again on a new leader. */
const MAX_TX_ATTEMPTS = 3;

export class DbError extends Error {
  constructor(e: ErrorShape) {
    super(e.message);
    this.name = e.name;
  }
}

/** Opens the shared browser database in a new worker for this tab. */
/** Opens one account's database. Each account has its own file, wiped on sign-out. */
export function openBrowserDb(account: string): WebDb {
  return openWebDb(
    new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "prism-db" }),
    account,
  );
}

/** Opens the shared browser database over a given worker running `./worker.ts`. */
export function openWebDb(worker: Worker, account: string): WebDb {
  if (!ACCOUNT.test(account)) throw new Error("account must be a UUID");
  worker.postMessage({ t: "open", account } satisfies ToWorker);
  let nextId = 1;
  const waiting = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: unknown) => void }
  >();
  let role: DbRole = { role: "follower", storage: null, fallbackReason: null };
  const listeners = new Set<(r: DbRole) => void>();

  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data;
    if (m.t === "role") {
      role = { role: m.role, storage: m.storage, fallbackReason: m.fallbackReason };
      for (const fn of listeners) fn(role);
      return;
    }
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.ok) w.resolve(m.value);
    else w.reject(new DbError(m.error));
  };

  const call = <T>(c: Call): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
      worker.postMessage({ t: "call", id, call: c } satisfies ToWorker);
    });

  // One transaction at a time from this tab, like the other adapters. Statements outside a
  // transaction queue behind it, so code inside a transaction must use its `tx` handle.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.catch(() => {});
    return next;
  };

  const runTx = async <T>(fn: (tx: SqlTx) => Promise<T>, commit: boolean): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      const txId = crypto.randomUUID();
      const rpcId = crypto.randomUUID();
      const tx: SqlTx = {
        run: async (sql, params = []) => {
          await call({ k: "exec", tx: txId, sql, params });
        },
        all: <R>(sql: string, params: readonly SqlValue[] = []) =>
          call<R[]>({ k: "exec", tx: txId, sql, params }),
      };
      const box: { result?: { value: T } } = {};
      try {
        await call({ k: "begin", tx: txId, scratch: !commit });
        try {
          box.result = { value: await fn(tx) };
        } catch (err) {
          await call({ k: "rollback", tx: txId }).catch(() => {});
          throw err;
        }
        if (commit) await call({ k: "commit", tx: txId, rpcId });
        else await call({ k: "rollback", tx: txId });
        return box.result.value;
      } catch (err) {
        if (!(err instanceof Error) || err.name !== TX_LOST || attempt >= MAX_TX_ATTEMPTS)
          throw err;
        // The leader changed. If the commit landed before it did, we are done; otherwise run
        // the whole transaction again on the new leader.
        if (commit && box.result && (await call<boolean>({ k: "committed", rpcId }))) {
          return box.result.value;
        }
      }
    }
  };

  const atomic = <R>(sql: string, params: readonly SqlValue[] = []) =>
    serial(() => call<R[]>({ k: "atomic", rpcId: crypto.randomUUID(), sql, params }));

  return {
    get current() {
      return role;
    },
    onRole(fn) {
      listeners.add(fn);
      fn(role);
      return () => listeners.delete(fn);
    },
    run: async (sql, params) => {
      await atomic(sql, params);
    },
    all: atomic,
    transaction: (fn) => serial(() => runTx(fn, true)),
    scratch: (fn) => serial(() => runTx(fn, false)),
    wipe: () => serial(() => call<void>({ k: "wipe" })),
    close: () => {
      worker.terminate();
      for (const w of waiting.values())
        w.reject(new DbError({ name: "Closed", message: "closed" }));
      waiting.clear();
    },
  };
}
