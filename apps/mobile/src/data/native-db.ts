import type { SqlDb, SqlTx, SqlValue } from "@prism/sync";

/** The part of expo-sqlite's database we use: asynchronous calls only (architecture D1). */
export interface NativeSqlite {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: readonly SqlValue[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params: readonly SqlValue[]): Promise<T[]>;
  closeAsync(): Promise<void>;
}

/**
 * The sync engine's database on a phone. One connection; every call waits its turn, and a
 * transaction holds the turn until it commits or rolls back, so two never interleave. This is
 * the same contract the web's worker and the Node test database keep.
 */
export async function nativeDb(raw: NativeSqlite): Promise<SqlDb> {
  await raw.execAsync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const direct: SqlTx = {
    run: async (sql, params = []) => {
      await raw.runAsync(sql, params);
    },
    all: <T>(sql: string, params: readonly SqlValue[] = []) => raw.getAllAsync<T>(sql, params),
  };

  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = turn.then(fn, fn);
    turn = next.catch(() => {});
    return next;
  };

  const inTx = <T>(fn: (tx: SqlTx) => Promise<T>, commit: boolean): Promise<T> =>
    inTurn(async () => {
      await raw.execAsync(commit ? "BEGIN IMMEDIATE" : "BEGIN");
      try {
        const out = await fn(direct);
        await raw.execAsync(commit ? "COMMIT" : "ROLLBACK");
        return out;
      } catch (err) {
        await raw.execAsync("ROLLBACK").catch(() => {});
        throw err;
      }
    });

  return {
    run: (sql, params) => inTurn(() => direct.run(sql, params)),
    all: <T>(sql: string, params?: readonly SqlValue[]) => inTurn(() => direct.all<T>(sql, params)),
    transaction: (fn) => inTx(fn, true),
    scratch: (fn) => inTx(fn, false),
  };
}
