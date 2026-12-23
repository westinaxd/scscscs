const { db } = require('./database');
const { getSettings } = require('./settingsService');

const insertMessage = db.transaction((
  guildId,
  userId,
  date,
  timestamp,
  hourStart
) => {
  // Genel mesaj istatistiği
  db.prepare(`
    INSERT INTO member_stats (
      guild_id,
      user_id,
      total_messages,
      last_message_at,
      created_at,
      updated_at
    )
    VALUES (?, ?, 1, ?, ?, ?)
    ON CONFLICT(guild_id, user_id)
    DO UPDATE SET
      total_messages = total_messages + 1,
      last_message_at = excluded.last_message_at,
      updated_at = excluded.updated_at
  `).run(
    guildId,
    userId,
    timestamp,
    timestamp,
    timestamp
  );

  // Mevcut günlük istatistik sistemi
  db.prepare(`
    INSERT INTO message_stats (
      guild_id,
      user_id,
      date,
      message_count,
      last_message_at
    )
    VALUES (?, ?, ?, 1, ?)
    ON CONFLICT(guild_id, user_id, date)
    DO UPDATE SET
      message_count = message_count + 1,
      last_message_at = excluded.last_message_at
  `).run(
    guildId,
    userId,
    date,
    timestamp
  );

  // Yeni saatlik istatistik sistemi
  db.prepare(`
    INSERT INTO message_stats_hourly (
      guild_id,
      user_id,
      hour_start,
      message_count
    )
    VALUES (?, ?, ?, 1)
    ON CONFLICT(guild_id, user_id, hour_start)
    DO UPDATE SET
      message_count = message_count + 1
  `).run(
    guildId,
    userId,
    hourStart
  );
});

async function trackMessage(message) {
  if (!message.guild || !message.author || message.author.bot) return;

  const guildId = message.guild.id;
  const userId = message.author.id;

  const settings = getSettings(guildId);
  const messageSettings = settings.messageTracking || {};

  if (!settings.enabled || !messageSettings.enabled) return;

  if (
    (messageSettings.excludedChannels || [])
      .includes(message.channelId)
  ) {
    return;
  }

  const member = message.member;

  if (
    member?.roles?.cache &&
    (messageSettings.excludedRoles || []).some(roleId =>
      member.roles.cache.has(roleId)
    )
  ) {
    return;
  }

  const timestamp = Date.now();

  // Eski günlük kayıt sistemi UTC tarihini kullanmaya devam eder.
  const date = new Date(timestamp).toISOString().slice(0, 10);

  // Unix saniyesi cinsinden UTC saat başlangıcı.
  // Türkiye'nin gün başlangıcı da bu saat sınırlarına denk gelir.
  const timestampSeconds = Math.floor(timestamp / 1000);
  const hourStart = Math.floor(timestampSeconds / 3600) * 3600;

  insertMessage(
    guildId,
    userId,
    date,
    timestamp,
    hourStart
  );
}

module.exports = {
  trackMessage,
};