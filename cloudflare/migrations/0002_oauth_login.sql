-- Google OAuth login (passwordless, no email sending) + link Google subject to accounts.

ALTER TABLE users ADD COLUMN google_sub TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_idx ON users (google_sub) WHERE google_sub IS NOT NULL;

CREATE TABLE IF NOT EXISTS login_oauth_states (
  state TEXT PRIMARY KEY,
  redirect_to TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_oauth_states_expires_idx ON login_oauth_states (expires_at);
