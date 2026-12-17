export type SqlValue = string | number | null;

/** A transaction handle. All statements in one handle commit or roll back together. */
export interface SqlTx {
  run(sql: string, params?: readonly SqlValue[]): Promise<void>;
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
}

/**
 * The only thing the sync engine needs from a database. Implemented over expo-sqlite on
 * phones, SQLite in a worker on the web, and better-sqlite3 in tests.
 */
export interface SqlDb extends SqlTx {
  /** Runs `fn` in a write transaction; commits if it resolves, rolls back if it throws. */
  transaction<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T>;
  /** Runs `fn` in a transaction that is always rolled back, for reads over unsent changes. */
  scratch<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T>;
}
