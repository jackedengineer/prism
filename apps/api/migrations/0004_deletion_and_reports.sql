-- Deleting an account. `deleted_at` is set when the person asks, and signs them out everywhere;
-- `purged_at` once their threads and answers are erased. An hourly job retries those between
-- the two, and removes the leftover record (random ids and dates) 31 days after `purged_at`.
ALTER TABLE users ADD COLUMN purged_at timestamptz;
CREATE INDEX users_deleted ON users (deleted_at) WHERE deleted_at IS NOT NULL;

-- Set by hand for serious abuse (docs/runbook.md, "Reports"). A blocked person can read their
-- threads but gets no new answers.
ALTER TABLE users ADD COLUMN blocked_at timestamptz;

-- Answers people reported. The one place outside a workspace that holds what someone wrote:
-- removed with the account, and after 180 days.
CREATE TABLE content_reports (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  run_id uuid NOT NULL,
  model text NOT NULL,
  -- The model that answered, when it wasn't the one asked.
  served_by text,
  reason text NOT NULL CHECK (reason IN ('dangerous', 'hateful', 'sexual', 'private', 'wrong', 'other')),
  note text,
  question text NOT NULL,
  answer text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  -- What was decided, in a few words.
  outcome text
);
CREATE INDEX content_reports_user ON content_reports (user_id);
CREATE INDEX content_reports_open ON content_reports (created_at) WHERE closed_at IS NULL;
