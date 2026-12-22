import Database from "better-sqlite3";
import type { NativeSqlite } from "./native-db";

/** expo-sqlite's async surface over better-sqlite3, for tests in Node. */
export function fakeSqlite(): NativeSqlite & { closed: boolean } {
  const db = new Database(":memory:");
  const fake = {
    closed: false,
    async execAsync(sql: string) {
      db.exec(sql);
    },
    async runAsync(sql: string, params: readonly (string | number | null)[]) {
      db.prepare(sql).run(...params);
    },
    async getAllAsync<T>(sql: string, params: readonly (string | number | null)[]) {
      const stmt = db.prepare(sql);
      if (stmt.reader) return stmt.all(...params) as T[];
      stmt.run(...params);
      return [] as T[];
    },
    async closeAsync() {
      fake.closed = true;
      db.close();
    },
  };
  return fake;
}
