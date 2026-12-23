const { db } = require('../../database');

db.exec(`
  CREATE TABLE IF NOT EXISTS member_stats (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    total_messages INTEGER NOT NULL DEFAULT 0,
    total_voice_seconds INTEGER NOT NULL DEFAULT 0,
    last_message_at INTEGER,
    last_voice_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS message_stats (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    message_count INTEGER NOT NULL DEFAULT 0,
    last_message_at INTEGER,
    PRIMARY KEY (guild_id, user_id, date)
  );

  CREATE TABLE IF NOT EXISTS message_stats_hourly (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    hour_start INTEGER NOT NULL,
    message_count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, hour_start)
  );

  CREATE TABLE IF NOT EXISTS voice_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    joined_at INTEGER NOT NULL,
    left_at INTEGER,
    duration_seconds INTEGER,
    self_mute INTEGER NOT NULL DEFAULT 0,
    self_deaf INTEGER NOT NULL DEFAULT 0,
    server_mute INTEGER NOT NULL DEFAULT 0,
    server_deaf INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS voice_stats (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    total_seconds INTEGER NOT NULL DEFAULT 0,
    session_count INTEGER NOT NULL DEFAULT 0,
    last_channel_id TEXT,
    last_join_at INTEGER,
    last_leave_at INTEGER,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS member_management_report_runs (
    guild_id TEXT NOT NULL,
    report_type TEXT NOT NULL,
    period_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'sending',
    claimed_at INTEGER NOT NULL,
    sent_at INTEGER,
    PRIMARY KEY (guild_id, report_type, period_key)
  );

  CREATE INDEX IF NOT EXISTS idx_message_stats_guild_date
    ON message_stats(guild_id, date);

  CREATE INDEX IF NOT EXISTS idx_message_stats_user
    ON message_stats(guild_id, user_id);

  CREATE INDEX IF NOT EXISTS idx_message_hourly_period
    ON message_stats_hourly(guild_id, hour_start);

  CREATE INDEX IF NOT EXISTS idx_voice_sessions_user
    ON voice_sessions(guild_id, user_id);

  CREATE INDEX IF NOT EXISTS idx_voice_sessions_active
    ON voice_sessions(guild_id, user_id, left_at);

  CREATE INDEX IF NOT EXISTS idx_voice_sessions_period
    ON voice_sessions(guild_id, joined_at, left_at);
`);

module.exports = { db };