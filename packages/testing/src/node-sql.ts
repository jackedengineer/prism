import type { Sql, SqlCursor, SqlVal } from "@prism/api/workspace";
import type Database from "better-sqlite3";

/** Durable Object style SQL over better-sqlite3, so the real workspace store runs in Node. */
export function nodeSql(db: Database.Database): { sql: Sql; transact: <T>(fn: () => T) => T } {
  const sql: Sql = {
    exec<T extends Record<string, SqlVal>>(query: string, ...bindings: unknown[]): SqlCursor<T> {
      let rows: T[] = [];
      if (bindings.length === 0 && query.trim().replace(/;\s*$/, "").includes(";")) {
        db.exec(query);
      } else {
        const stmt = db.prepare(query);
        if (stmt.reader) rows = stmt.all(...bindings) as T[];
        else stmt.run(...bindings);
      }
      return {
        toArray: () => rows,
        one: () => {
          if (rows.length !== 1) throw new Error(`expected one row, got ${rows.length}`);
          return rows[0] as T;
        },
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
  };
  return { sql, transact: (fn) => db.transaction(fn)() };
}
