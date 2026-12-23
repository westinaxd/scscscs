
const { db } = require('./database');
const { getSettings } = require('./settingsService');

// Bütün yeni zaman kayıtları Unix saniyesi olarak tutulur.
function simdi() {
  return Math.floor(Date.now() / 1000);
}

// Eski milisaniyeli kayıtları da saniyeye dönüştürür.
function saniyeyeCevir(value) {
  if (value === null || value === undefined) return 0;

  const timestamp = Number(value);

  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;

  return timestamp > 100000000000
    ? Math.floor(timestamp / 1000)
    : Math.floor(timestamp);
}

function findActiveSession(guildId, userId) {
  return db.prepare(`
    SELECT *
    FROM voice_sessions
    WHERE guild_id = ?
      AND user_id = ?
      AND left_at IS NULL
    ORDER BY id DESC
    LIMIT 1
  `).get(guildId, userId);
}

function isExcluded(settings, member, channelId) {
  const voice = settings.voiceTracking || {};

  if (
    channelId &&
    (voice.excludedChannels || []).includes(channelId)
  ) {
    return true;
  }

  const excludedRoles = voice.excludedRoles || [];

  if (member && excludedRoles.length) {
    const memberRoles = member.roles?.cache;

    if (
      memberRoles &&
      excludedRoles.some(roleId => memberRoles.has(roleId))
    ) {
      return true;
    }
  }

  return false;
}

function insertSession(guildId, userId, channelId, timestamp, state) {
  db.prepare(`
    INSERT INTO voice_sessions (
      guild_id,
      user_id,
      channel_id,
      joined_at,
      self_mute,
      self_deaf,
      server_mute,
      server_deaf
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    guildId,
    userId,
    channelId,
    saniyeyeCevir(timestamp),
    Number(state.selfMute || false),
    Number(state.selfDeaf || false),
    Number(state.serverMute || false),
    Number(state.serverDeaf || false)
  );
}

function updateVoiceStats(guildId, userId, channelId, timestamp) {
  db.prepare(`
    INSERT INTO voice_stats (
      guild_id,
      user_id,
      total_seconds,
      session_count,
      last_channel_id,
      last_join_at,
      last_leave_at
    )
    VALUES (?, ?, 0, 0, ?, ?, NULL)
    ON CONFLICT(guild_id, user_id)
    DO UPDATE SET
      last_channel_id = excluded.last_channel_id,
      last_join_at = excluded.last_join_at
  `).run(
    guildId,
    userId,
    channelId,
    saniyeyeCevir(timestamp)
  );
}

function startSession(guildId, userId, channelId, timestamp, state) {
  const active = findActiveSession(guildId, userId);

  if (active && active.channel_id === channelId) {
    return;
  }

  if (active) {
    closeSession(guildId, userId, timestamp);
  }

  insertSession(guildId, userId, channelId, timestamp, state);
  updateVoiceStats(guildId, userId, channelId, timestamp);
}

// Normal çıkışta oturumu kapatır ve geçen süreyi istatistiklere ekler.
function closeSession(guildId, userId, timestamp) {
  const active = findActiveSession(guildId, userId);

  if (!active) return;

  const joinedAt = saniyeyeCevir(active.joined_at);
  const leftAt = saniyeyeCevir(timestamp);

  const duration = Math.max(0, leftAt - joinedAt);

  const close = db.transaction(() => {
    db.prepare(`
      UPDATE voice_sessions
      SET
        left_at = ?,
        duration_seconds = ?
      WHERE id = ?
        AND left_at IS NULL
    `).run(leftAt, duration, active.id);

    db.prepare(`
      INSERT INTO voice_stats (
        guild_id,
        user_id,
        total_seconds,
        session_count,
        last_channel_id,
        last_join_at,
        last_leave_at
      )
      VALUES (?, ?, ?, 1, ?, ?, ?)
      ON CONFLICT(guild_id, user_id)
      DO UPDATE SET
        total_seconds = total_seconds + excluded.total_seconds,
        session_count = session_count + 1,
        last_leave_at = excluded.last_leave_at
    `).run(
      guildId,
      userId,
      duration,
      active.channel_id,
      joinedAt,
      leftAt
    );

    db.prepare(`
      UPDATE member_stats
      SET
        total_voice_seconds = total_voice_seconds + ?,
        last_voice_at = ?,
        updated_at = ?
      WHERE guild_id = ?
        AND user_id = ?
    `).run(
      duration,
      leftAt,
      leftAt,
      guildId,
      userId
    );
  });

  close();
}

// Bot yeniden başlarken açık kalan oturumu sıfır süreyle kapatır.
// Böylece bot kapalıyken geçen süre istatistiğe eklenmez.
function discardSession(session) {
  const joinedAt = saniyeyeCevir(session.joined_at);

  db.prepare(`
    UPDATE voice_sessions
    SET
      left_at = ?,
      duration_seconds = 0
    WHERE id = ?
      AND left_at IS NULL
  `).run(joinedAt, session.id);
}

function updateSessionFlags(guildId, userId, state) {
  db.prepare(`
    UPDATE voice_sessions
    SET
      self_mute = ?,
      self_deaf = ?,
      server_mute = ?,
      server_deaf = ?
    WHERE guild_id = ?
      AND user_id = ?
      AND left_at IS NULL
  `).run(
    Number(state.selfMute || false),
    Number(state.selfDeaf || false),
    Number(state.serverMute || false),
    Number(state.serverDeaf || false),
    guildId,
    userId
  );
}

function trackVoiceState(oldState, newState) {
  const guild = newState.guild || oldState.guild;
  const member = newState.member || oldState.member;

  if (!guild || !member || member.user.bot) return;

  const guildId = guild.id;
  const userId = member.id;
  const timestamp = simdi();

  const settings = getSettings(guildId);
  const voiceSettings = settings.voiceTracking || {};

  const oldChannelId = oldState.channelId;
  const newChannelId = newState.channelId;

  const active = findActiveSession(guildId, userId);

  // Genel sistem veya ses takibi kapalıysa oturumu kapat.
  if (!settings.enabled || !voiceSettings.enabled) {
    if (active) closeSession(guildId, userId, timestamp);
    return;
  }

  // Hariç tutulan role sahip üyeleri takip etme.
  if (isExcluded(settings, member, null)) {
    if (active) closeSession(guildId, userId, timestamp);
    return;
  }

  // Kanal değişmediyse yalnızca durum bilgilerini güncelle.
  if (oldChannelId === newChannelId) {
    if (newChannelId && active) {
      updateSessionFlags(guildId, userId, newState);
    }
    return;
  }

  // Eski kanaldan çıkış veya kanal değiştirme.
  if (oldChannelId && active) {
    closeSession(guildId, userId, timestamp);
  }

  // Yeni kanal takibe uygunsa oturum başlat.
  if (
    newChannelId &&
    !isExcluded(settings, member, newChannelId)
  ) {
    startSession(
      guildId,
      userId,
      newChannelId,
      timestamp,
      newState
    );
  }
}

function recoverVoiceSessions(client) {
  const timestamp = simdi();

  for (const guild of client.guilds.cache.values()) {
    const settings = getSettings(guild.id);
    const voiceSettings = settings.voiceTracking || {};

    const activeSessions = db.prepare(`
      SELECT *
      FROM voice_sessions
      WHERE guild_id = ?
        AND left_at IS NULL
    `).all(guild.id);

    // Takip kapalıysa açık oturumları süre eklemeden kapat.
    if (!settings.enabled || !voiceSettings.enabled) {
      for (const session of activeSessions) {
        discardSession(session);
      }

      continue;
    }

    // Bot kapalıyken geçen süreyi sayma.
    for (const session of activeSessions) {
      const member = guild.members.cache.get(session.user_id);
      const currentChannelId =
        guild.voiceStates.cache.get(session.user_id)?.channelId ||
        member?.voice?.channelId ||
        null;

      if (
        !member ||
        member.user.bot ||
        currentChannelId !== session.channel_id ||
        isExcluded(settings, member, session.channel_id)
      ) {
        discardSession(session);
      }
    }

    // Bot açıldığında hâlâ ses kanalında bulunan üyeleri yeniden başlat.
    for (const state of guild.voiceStates.cache.values()) {
      const member = state.member;

      if (!member || member.user.bot || !state.channelId) continue;

      if (isExcluded(settings, member, state.channelId)) continue;

      const active = findActiveSession(guild.id, member.id);

      if (!active) {
        startSession(
          guild.id,
          member.id,
          state.channelId,
          timestamp,
          state
        );
      }
    }
  }
}

module.exports = {
  trackVoiceState,
  recoverVoiceSessions,
};
