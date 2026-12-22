-- What stays of a deleted account's sign-in, so deleting can't be used to undo a block or to
-- get another day's allowance: a keyed hash of the provider's id, never the id itself. The
-- hourly job removes it after two days, or a year when the account was blocked.
CREATE TABLE former_identities (
  id_hash text PRIMARY KEY,
  deleted_at timestamptz NOT NULL,
  blocked_at timestamptz,
  -- What its answers had cost on the day of `deleted_at` (UTC), in millionths of a dollar.
  spent_micros bigint NOT NULL DEFAULT 0
);

-- One report per answer and person, whatever the app sends.
ALTER TABLE content_reports ADD CONSTRAINT content_reports_once UNIQUE (user_id, run_id);
