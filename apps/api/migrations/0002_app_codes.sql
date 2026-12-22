-- One-time codes that hand a signed-in web session to the phone app (PKCE, S256).
-- Only the hash of a code is kept. A code works once, for 60 seconds, for the app address it
-- was made for, and only with the verifier behind its challenge.
CREATE TABLE app_codes (
  code_hash bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  challenge text NOT NULL,
  redirect text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
CREATE INDEX app_codes_expires ON app_codes (expires_at);
