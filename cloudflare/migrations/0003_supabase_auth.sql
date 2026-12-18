-- Link Luna profiles to Supabase Auth users.

ALTER TABLE users ADD COLUMN supabase_user_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_supabase_user_id_idx ON users (supabase_user_id) WHERE supabase_user_id IS NOT NULL;
