-- Short-lived server-side OAuth login sessions: PKCE verifier in, Supabase session out.

CREATE TABLE IF NOT EXISTS auth_pending_sessions (
  handle TEXT PRIMARY KEY,
  verifier_encrypted TEXT NOT NULL,
  verifier_iv TEXT NOT NULL,
  session_encrypted TEXT,
  session_iv TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'error')),
  error TEXT,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_pending_sessions_expires_idx ON auth_pending_sessions (expires_at);
