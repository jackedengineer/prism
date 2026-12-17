/**
 * The slice of Durable Object SQL storage the workspace store uses. Declared here so the
 * store runs unchanged in Node tests, over better-sqlite3.
 */
export type SqlVal = ArrayBuffer | string | number | null;

export interface SqlCursor<T> extends Iterable<T> {
  toArray(): T[];
  one(): T;
}

export interface Sql {
  exec<T extends Record<string, SqlVal>>(query: string, ...bindings: unknown[]): SqlCursor<T>;
}
