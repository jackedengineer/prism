import Database from "better-sqlite3";
import type { SqlDb, SqlTx, SqlValue } from "../db";

/** better-sqlite3 behind the async interface, for tests in Node. */
export function nodeDb(path = ":memory:"): SqlDb & { close(): void } {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  let depth = 0;
  const tx: SqlTx = {
    async run(sql: string, params: readonly SqlValue[] = []) {
      db.prepare(sql).run(...params);
    },
    async all<T>(sql: string, params: readonly SqlValue[] = []) {
      const stmt = db.prepare(sql);
      if (stmt.reader) return stmt.all(...params) as T[];
      stmt.run(...params);
      return [] as T[];
    },
  };
  // Calls are serialised so an async transaction can't interleave with another one.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.catch(() => {});
    return next;
  };
  const inTx = <T>(fn: (t: SqlTx) => Promise<T>, commit: boolean): Promise<T> =>
    serial(async () => {
      const name = `sp${depth++}`;
      db.exec(`SAVEPOINT ${name}`);
      try {
        const out = await fn(tx);
        db.exec(commit ? `RELEASE ${name}` : `ROLLBACK TO ${name}; RELEASE ${name}`);
        return out;
      } catch (err) {
        db.exec(`ROLLBACK TO ${name}; RELEASE ${name}`);
        throw err;
      } finally {
        depth--;
      }
    });
  return {
    run: (sql, params) => serial(() => tx.run(sql, params)),
    all: <T>(sql: string, params?: readonly SqlValue[]) => serial(() => tx.all<T>(sql, params)),
    transaction: (fn) => inTx(fn, true),
    scratch: (fn) => inTx(fn, false),
    close: () => db.close(),
  };
}
