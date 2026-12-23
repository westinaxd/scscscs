const Database = require('better-sqlite3');
const path = require('node:path');

const db = new Database(path.join(__dirname, '..', 'data.db'));
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -16000');
db.pragma('temp_store = MEMORY');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    guild_id TEXT NOT NULL,
    module   TEXT NOT NULL,
    data     TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (guild_id, module)
  );

  CREATE TABLE IF NOT EXISTS active_jails (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    reason       TEXT,
    saved_roles  TEXT NOT NULL DEFAULT '[]',
    expires_at   INTEGER,
    created_at   INTEGER NOT NULL,
    UNIQUE(guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS sicil (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    type         TEXT NOT NULL,
    reason       TEXT,
    duration     TEXT,
    created_at   INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS isim_gecmisi (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    old_name     TEXT,
    new_name     TEXT NOT NULL,
    gender       TEXT,
    created_at   INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS kayit_sayaci (
    guild_id     TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    erkek        INTEGER NOT NULL DEFAULT 0,
    kiz          INTEGER NOT NULL DEFAULT 0,
    toplam       INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, moderator_id)
  );

  CREATE TABLE IF NOT EXISTS davet_kayitlari (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id    TEXT NOT NULL,
    member_id   TEXT NOT NULL,
    inviter_id  TEXT,
    invite_code TEXT,
    status      TEXT NOT NULL DEFAULT 'valid', -- 'valid' | 'fake' | 'left'
    is_fake     INTEGER NOT NULL DEFAULT 0,
    joined_at   INTEGER NOT NULL,
    left_at     INTEGER
  );

  CREATE TABLE IF NOT EXISTS davet_duzeltmeleri (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    action_type  TEXT NOT NULL, -- 'bonus_add' | 'bonus_sub' | 'reset'
    bonus_delta  INTEGER NOT NULL DEFAULT 0,
    reason       TEXT,
    created_at   INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sicil_guild_user
    ON sicil (guild_id, user_id, id);

  CREATE INDEX IF NOT EXISTS idx_isim_guild_user
    ON isim_gecmisi (guild_id, user_id, id);

  CREATE INDEX IF NOT EXISTS idx_jails_expires
    ON active_jails (expires_at);

  CREATE INDEX IF NOT EXISTS idx_davet_duzeltme_guild_user
    ON davet_duzeltmeleri (guild_id, user_id, id);

  CREATE INDEX IF NOT EXISTS idx_davet_guild_inviter
    ON davet_kayitlari (guild_id, inviter_id, joined_at);

  CREATE INDEX IF NOT EXISTS idx_davet_guild_member
    ON davet_kayitlari (guild_id, member_id, id);
`);

const getStmt = db.prepare('SELECT data FROM settings WHERE guild_id = ? AND module = ?');
const setStmt = db.prepare(`
  INSERT INTO settings (guild_id, module, data) VALUES (?, ?, ?)
  ON CONFLICT(guild_id, module) DO UPDATE SET data = excluded.data
`);

function guvenliParse(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function getConfig(guildId, module, defaults = {}) {
  const row = getStmt.get(guildId, module);
  return { ...defaults, ...(row ? guvenliParse(row.data) : {}) };
}

function setConfig(guildId, module, patch) {
  const current = getConfig(guildId, module);
  setStmt.run(guildId, module, JSON.stringify({ ...current, ...patch }));
}

function replaceConfig(guildId, module, value = {}) {
  setStmt.run(guildId, module, JSON.stringify(value && typeof value === 'object' ? value : {}));
}

module.exports = { db, getConfig, setConfig, replaceConfig };
