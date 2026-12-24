import type { Sql } from "./sql";

/**
 * Workspace tables (architecture §7, step 1 subset). Each migration runs once, in order,
 * inside the object's constructor. Never edit a shipped migration; add a new one.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  INSERT INTO meta (key, value) VALUES ('epoch', '1');

  CREATE TABLE ops (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    op_id TEXT UNIQUE,
    device_id TEXT,
    at INTEGER NOT NULL,
    op TEXT NOT NULL
  );

  CREATE TABLE threads (
    id TEXT PRIMARY KEY,
    title TEXT,
    title_source TEXT NOT NULL DEFAULT 'auto',
    head_message_id TEXT,
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    last_activity_at INTEGER NOT NULL,
    last_read_at INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER
  );

  CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    parent_id TEXT,
    role TEXT NOT NULL,
    parts TEXT NOT NULL,
    run_id TEXT,
    created_seq INTEGER NOT NULL
  );
  CREATE INDEX messages_thread ON messages (thread_id, created_seq);

  CREATE TABLE runs (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    prompt_message_id TEXT NOT NULL,
    answer_message_id TEXT NOT NULL UNIQUE,
    model_id TEXT NOT NULL,
    status TEXT NOT NULL,
    start_seq INTEGER NOT NULL,
    dispatched INTEGER NOT NULL DEFAULT 0,
    usage TEXT,
    error TEXT,
    trace TEXT,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX runs_undispatched ON runs (dispatched) WHERE dispatched = 0;

  CREATE TABLE drafts (
    thread_key TEXT NOT NULL,
    device_id TEXT NOT NULL,
    text TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (thread_key, device_id)
  );

  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE recovered (
    message_id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    parts TEXT NOT NULL,
    recovered_at INTEGER NOT NULL
  );
  `,
  // 2: an answer can continue an earlier one that stopped early.
  "ALTER TABLE runs ADD COLUMN continue_message_id TEXT",
  // 3: permission to send messages to each AI company, and what answers cost per UTC day.
  // `spend` includes what unfinished answers might cost (`held_micros`, on `held_day`).
  `
  CREATE TABLE consents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company TEXT NOT NULL,
    version TEXT NOT NULL,
    device_id TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE TABLE spend (day TEXT PRIMARY KEY, micros INTEGER NOT NULL);
  ALTER TABLE runs ADD COLUMN held_micros INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE runs ADD COLUMN held_day TEXT;
  `,
  // 4: an answer asked for beside the question's other answers, not in their place.
  "ALTER TABLE runs ADD COLUMN beside INTEGER NOT NULL DEFAULT 0",
];

export function migrate(sql: Sql): number {
  sql.exec("CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY)");
  const row = sql.exec<{ v: number | null }>("SELECT MAX(version) AS v FROM _migrations").one();
  const current = row.v ?? 0;
  for (let i = current; i < MIGRATIONS.length; i++) {
    const migration = MIGRATIONS[i];
    if (migration === undefined) break;
    sql.exec(migration);
    sql.exec("INSERT INTO _migrations (version) VALUES (?)", i + 1);
  }
  return MIGRATIONS.length;
}
