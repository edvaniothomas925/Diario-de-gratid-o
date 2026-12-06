-- Diário da Gratidão: Neon Postgres schema
-- Apply with: npm run db:migrate (uses DIRECT_URL when available)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT,
  display_name TEXT NOT NULL,
  streak INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  last_entry_date DATE,
  avatar_url TEXT,
  notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  notification_time TEXT NOT NULL DEFAULT '20:00',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Maps Neon Auth subjects to existing imported profile IDs without changing
-- primary keys or breaking the foreign keys used by the legacy journal data.
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_subject TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_auth_subject_unique_idx
  ON users(auth_subject) WHERE auth_subject IS NOT NULL;

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 20000),
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  timestamp BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS entries_user_timestamp_idx ON entries(user_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Inspiração',
  date TEXT NOT NULL DEFAULT '',
  timestamp BIGINT NOT NULL,
  image_url TEXT
);
CREATE INDEX IF NOT EXISTS posts_timestamp_idx ON posts(timestamp DESC);
CREATE INDEX IF NOT EXISTS posts_category_timestamp_idx ON posts(category, timestamp DESC);

CREATE TABLE IF NOT EXISTS missions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 10 CHECK (points BETWEEN 0 AND 1000),
  category TEXT NOT NULL DEFAULT 'Diário',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  timestamp BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS missions_active_points_idx ON missions(active, points DESC);

CREATE TABLE IF NOT EXISTS practical_exercises (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  time TEXT NOT NULL DEFAULT '5 min',
  difficulty TEXT NOT NULL DEFAULT 'Iniciante',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  timestamp BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS practical_exercises_active_timestamp_idx ON practical_exercises(active, timestamp DESC);

CREATE TABLE IF NOT EXISTS completions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reference_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('mission', 'exercise')),
  timestamp BIGINT NOT NULL,
  PRIMARY KEY (user_id, reference_id)
);
CREATE INDEX IF NOT EXISTS completions_user_timestamp_idx ON completions(user_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS post_comments (
  id TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 2000),
  timestamp BIGINT NOT NULL,
  PRIMARY KEY (post_id, id)
);
CREATE INDEX IF NOT EXISTS post_comments_post_timestamp_idx ON post_comments(post_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  timestamp BIGINT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS contacts_timestamp_idx ON contacts(timestamp DESC);

CREATE TABLE IF NOT EXISTS global_achievements (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '🏆',
  timestamp BIGINT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS global_achievements_timestamp_idx ON global_achievements(timestamp DESC);

CREATE TABLE IF NOT EXISTS ai_usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  PRIMARY KEY (user_id, usage_date)
);
