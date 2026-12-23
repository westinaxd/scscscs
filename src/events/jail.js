// src/events/jail.js
const { Events } = require('discord.js');
const { db, getConfig } = require('../database');
const { unjailMember } = require('../modules/jailManager');

module.exports = function registerJailEvents(client) {
  // 1. Yeni kanal açıldığında @Cezalı rolüne otomatik kapat
  client.on(Events.ChannelCreate, async (channel) => {
    try {
      if (!channel.guild) return;
      const settings = getConfig(channel.guild.id, 'jail', {});
      if (!settings.roleId || channel.id === settings.channelId) return;

      await channel.permissionOverwrites
        .edit(settings.roleId, {
          ViewChannel: false,
          SendMessages: false,
          Connect: false,
        })
        .catch(() => {});
    } catch (err) {
      console.error('[jail:channelCreate] hata:', err);
    }
  });

  // 2. Cezalı üye sunucudan çıkıp geri girerse rolü otomatik geri ver
  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      const activeJail = db
        .prepare('SELECT * FROM active_jails WHERE guild_id = ? AND user_id = ?')
        .get(member.guild.id, member.id);
      if (!activeJail) return;

      const settings = getConfig(member.guild.id, 'jail', {});
      if (!settings.roleId) return;

      await member.roles
        .set([settings.roleId], 'Weston: Aktif jail cezası bulunduğu için rol geri verildi')
        .catch(() => {});
    } catch (err) {
      console.error('[jail:guildMemberAdd] hata:', err);
    }
  });

  // 3. Süresi dolan jailleri her 10 saniyede bir kontrol edip otomatik aç
  const taramaYap = async () => {
    let expired = [];
    try {
      expired = db
        .prepare('SELECT * FROM active_jails WHERE expires_at IS NOT NULL AND expires_at <= ?')
        .all(Date.now());
    } catch {
      return;
    }

    for (const row of expired) {
      const guild =
        client.guilds.cache.get(row.guild_id) ||
        (await client.guilds.fetch(row.guild_id).catch(() => null));
      if (!guild) continue;

      await unjailMember({
        guild,
        targetId: row.user_id,
        moderatorUser: client.user,
        reason: 'Karantina süresi doldu',
        otomatik: true,
      }).catch(() => {});
    }
  };

  setTimeout(taramaYap, 3_000);
  setInterval(taramaYap, 10_000);
};