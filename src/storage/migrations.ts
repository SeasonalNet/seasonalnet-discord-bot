export const MIGRATIONS: Array<{ name: string; sql: string }> = [
  {
    name: '001_init.sql',
    sql: `
CREATE TABLE IF NOT EXISTS schema_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS command_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  command_name TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  guild_id TEXT,
  channel_id TEXT,
  success INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL,
  error_code TEXT,
  error_message TEXT,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS moderation_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action_name TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  guild_id TEXT,
  channel_id TEXT,
  target_user_id TEXT,
  target_username TEXT,
  details_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS agent_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL UNIQUE,
  target TEXT NOT NULL,
  user_id TEXT NOT NULL,
  guild_id TEXT,
  channel_id TEXT,
  last_used_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`,
  },
  {
    name: '002_model_preferences.sql',
    sql: `
CREATE TABLE IF NOT EXISTS user_model_preferences (
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, provider)
);
`,
  },
  {
    name: '003_fox_posts.sql',
    sql: `
CREATE TABLE IF NOT EXISTS fox_daily_posts (
  guild_id TEXT PRIMARY KEY,
  local_date TEXT NOT NULL
);
`,
  },
  {
    name: '004_community_utilities.sql',
    sql: `
CREATE TABLE IF NOT EXISTS community_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  channel_id TEXT NOT NULL,
  reminder_sent INTEGER NOT NULL DEFAULT 0,
  cancelled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS community_events_due_idx ON community_events(cancelled, reminder_sent, starts_at);
CREATE TABLE IF NOT EXISTS community_event_rsvps (
  event_id INTEGER NOT NULL REFERENCES community_events(id),
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id, user_id)
);
CREATE TABLE IF NOT EXISTS community_suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`,
  },
];
