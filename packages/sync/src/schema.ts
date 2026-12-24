import type { SqlTx } from "./db";

/** Device tables: the same shapes as the server (architecture §7), plus sync bookkeeping. */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE sync_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE outbox (
    op_id TEXT PRIMARY KEY,
    position INTEGER NOT NULL UNIQUE,
    op TEXT NOT NULL,
    created_at INTEGER NOT NULL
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
  CREATE INDEX threads_activity ON threads (last_activity_at DESC) WHERE deleted_at IS NULL;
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
    answer_message_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    status TEXT NOT NULL,
    usage TEXT,
    error TEXT
  );
  CREATE TABLE drafts (
    thread_key TEXT NOT NULL,
    device_id TEXT NOT NULL,
    text TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (thread_key, device_id)
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  // When a change first went out. Once sent, the server may have it, so it can't be taken back.
  `
  ALTER TABLE outbox ADD COLUMN sent_at INTEGER;
  `,
  // An answer asked for beside the question's other answers, not in their place.
  `
  ALTER TABLE runs ADD COLUMN beside INTEGER NOT NULL DEFAULT 0;
  `,
];

/** Tables that mirror the server. Cleared when a fresh copy is loaded. */
export const DATA_TABLES = ["threads", "messages", "runs", "drafts", "settings"] as const;

export async function migrate(tx: SqlTx): Promise<void> {
  await tx.run("CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY)");
  const [row] = await tx.all<{ v: number | null }>("SELECT MAX(version) AS v FROM _migrations");
  for (let i = row?.v ?? 0; i < MIGRATIONS.length; i++) {
    for (const stmt of splitStatements(MIGRATIONS[i] ?? "")) await tx.run(stmt);
    await tx.run("INSERT INTO _migrations (version) VALUES (?)", [i + 1]);
  }
}

/** Some drivers run one statement per call. Our migrations contain no semicolons in strings. */
function splitStatements(sql: string): string[] {
  return sql
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}
