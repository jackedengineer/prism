-- The newest refresh token, encrypted with a key derived from the token it replaced. An app
-- that retries a refresh whose answer it lost presents the old token again and gets the same
-- new one back, instead of a different token that would sign out whoever holds the first.
-- Only someone holding the old token can decrypt it.
ALTER TABLE sessions ADD COLUMN next_token_enc bytea;
