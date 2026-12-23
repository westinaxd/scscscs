const { PermissionFlagsBits, ChannelType } = require('discord.js');
const { db, getConfig, setConfig } = require('../database');
const { modLogGonder } = require('../commands/modlog');
const ui = require('../ui');

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;

function sureCozumle(metin) {
  if (!metin) return null;
  const temiz = metin.trim().toLowerCase();
  if (['kalici', 'kalıcı', 'suresiz', 'süresiz', '0', 'perm'].includes(temiz)) {
    return { ms: null, etiket: 'Kalıcı (Süresiz)' };
  }

  const eslesme = temiz.match(/^(\d+)\s*(d|dk|dakika|m|s|sa|saat|h|g|gun|gün|hf|hafta|w|ay)$/);
  if (!eslesme) return false;

  const miktar = Number(eslesme[1]);
  const birim = eslesme[2];
  if (miktar <= 0) return false;

  const carpanlar = {
    d: 60_000, dk: 60_000, dakika: 60_000, m: 60_000,
    s: 3_600_000, sa: 3_600_000, saat: 3_600_000, h: 3_600_000,
    g: 86_400_000, gun: 86_400_000, gün: 86_400_000,
    hf: 604_800_000, hafta: 604_800_000, w: 604_800_000,
    ay: 2_592_000_000,
  };

  const birimIsimleri = {
    d: 'Dakika', dk: 'Dakika', dakika: 'Dakika', m: 'Dakika',
    s: 'Saat', sa: 'Saat', saat: 'Saat', h: 'Saat',
    g: 'Gün', gun: 'Gün', gün: 'Gün',
    hf: 'Hafta', hafta: 'Hafta', w: 'Hafta',
    ay: 'Ay',
  };

  const ms = miktar * carpanlar[birim];
  if (ms > 31_536_000_000) return false;
  return { ms, etiket: `${miktar} ${birimIsimleri[birim]}` };
}

function sicilEkle(guildId, userId, moderatorId, type, reason, duration = null) {
  db.prepare(`
    INSERT INTO sicil (guild_id, user_id, moderator_id, type, reason, duration, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(guildId, userId, moderatorId, type, reason || 'Sebep belirtilmedi', duration, Date.now());
}

async function setupJailSystem(guild) {
  const currentConfig = getConfig(guild.id, 'jail', {});

  let jailRole = currentConfig.roleId ? guild.roles.cache.get(currentConfig.roleId) : null;
  if (!jailRole) {
    jailRole = guild.roles.cache.find((r) => r.name === 'Cezalı');
  }
  if (!jailRole) {
    jailRole = await guild.roles.create({
      name: 'Cezalı',
      color: ui.BRAND.cezali,
      permissions: [],
      reason: 'Weston Jail Sistemi Kurulumu',
    });
  }

  let jailChannel = currentConfig.channelId ? guild.channels.cache.get(currentConfig.channelId) : null;
  if (!jailChannel) {
    jailChannel = await guild.channels.create({
      name: 'cezalı-sohbet',
      type: ChannelType.GuildText,
      topic: 'Karantinaya alınan üyeler için özel alan.',
      permissionOverwrites: [
        {
          id: guild.id,
          deny: [PermissionFlagsBits.ViewChannel],
        },
        {
          id: jailRole.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        },
      ],
      reason: 'Weston Jail Sistemi Kurulumu',
    });
  }

  let kapatilanKanal = 0;
  for (const [, channel] of guild.channels.cache) {
    if (channel.id === jailChannel.id) continue;
    try {
      await channel.permissionOverwrites.edit(jailRole.id, {
        ViewChannel: false,
        SendMessages: false,
        Connect: false,
      });
      kapatilanKanal++;
    } catch {
      // Botun yetkisi yetmeyen kanallar atlanır
    }
  }

  setConfig(guild.id, 'jail', {
    roleId: jailRole.id,
    channelId: jailChannel.id,
  });

  return { jailRole, jailChannel, kapatilanKanal };
}

async function jailMember({ guild, targetMember, moderatorUser, reason, sureMs, sureEtiket, kanalId }) {
  const settings = getConfig(guild.id, 'jail', {});
  if (!settings.roleId || !settings.channelId) throw new Error('JAIL_NOT_CONFIGURED');

  const jailRole = guild.roles.cache.get(settings.roleId);
  if (!jailRole) throw new Error('JAIL_ROLE_MISSING');

  const botHighest = guild.members.me.roles.highest.position;
  if (jailRole.position >= botHighest) throw new Error('JAIL_ROLE_HIERARCHY');

  // Eğer zaten jaildeyse eski yedek rolleri koru, değilse mevcut rollerini yedekle
  const mevcutJail = db
    .prepare('SELECT * FROM active_jails WHERE guild_id = ? AND user_id = ?')
    .get(guild.id, targetMember.id);

  let savedRoleIds;
  if (mevcutJail) {
    savedRoleIds = JSON.parse(mevcutJail.saved_roles || '[]');
  } else {
    const removableRoles = targetMember.roles.cache.filter(
      (r) => r.id !== guild.id && !r.managed && r.position < botHighest && r.id !== jailRole.id,
    );
    savedRoleIds = removableRoles.map((r) => r.id);
  }

  const keptRoles = targetMember.roles.cache.filter((r) => r.managed || r.position >= botHighest);
  const newRoles = [...new Set([...keptRoles.map((r) => r.id), jailRole.id])];

  await targetMember.roles.set(newRoles, `[${moderatorUser.tag}] (${sureEtiket}) ${reason}`.slice(0, 512));

  if (targetMember.voice.channel) {
    await targetMember.voice.disconnect('Weston: Karantinaya alındı').catch(() => {});
  }

  const expiresAt = sureMs ? Date.now() + sureMs : null;

  db.prepare(`
    INSERT INTO active_jails (guild_id, user_id, moderator_id, reason, saved_roles, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      moderator_id = excluded.moderator_id,
      reason = excluded.reason,
      saved_roles = excluded.saved_roles,
      expires_at = excluded.expires_at,
      created_at = excluded.created_at
  `).run(guild.id, targetMember.id, moderatorUser.id, reason, JSON.stringify(savedRoleIds), expiresAt, Date.now());

  sicilEkle(guild.id, targetMember.id, moderatorUser.id, 'JAIL', reason, sureEtiket);

  // DM Bilgilendirme
  const dmEmbed = ui
    .embed(
      MODUL,
      `${E.uyari} ${guild.name} Sunucusunda Karantinaya Alındın`,
      [
        `│ ${E.westonOnay} **Yetkili:** ${moderatorUser.tag}`,
        `│ ${E.zaman} **Süre:** \`${sureEtiket}\``,
        expiresAt ? `│ ${E.tarih} **Bitiş:** <t:${Math.floor(expiresAt / 1000)}:F>` : null,
        `│ ${E.liste} **Sebep:** \`${reason}\``,
      ]
        .filter(Boolean)
        .join('\n'),
      ui.BRAND.warn,
    )
    .setFooter({ text: `© 2026 developed by westina • ${MODUL}` });

  await targetMember.user.send({ embeds: [dmEmbed] }).catch(() => {});

  // ModLog Gönderimi -> cezaLog
  const logEmbed = ui
    .embed(
      MODUL,
      `${E.uyari} Kullanıcı Karantinaya Alındı (Jail)`,
      [
        `│ ${E.member} **Cezalı:** <@${targetMember.id}> (\`${targetMember.user.tag}\` • \`${targetMember.id}\`)`,
        `│ ${E.westonOnay} **Yetkili:** <@${moderatorUser.id}> (\`${moderatorUser.tag}\`)`,
        kanalId ? `│ ${E.kanal} **İşlem Kanalı:** <#${kanalId}>` : null,
        `│ ${E.zaman} **Süre:** \`${sureEtiket}\`${expiresAt ? ` (<t:${Math.floor(expiresAt / 1000)}:R>)` : ''}`,
        `│ ${E.liste} **Sebep:** \`${reason}\``,
      ]
        .filter(Boolean)
        .join('\n'),
      ui.BRAND.warn,
    )
    .setThumbnail(targetMember.user.displayAvatarURL())
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: guild.client.user.displayAvatarURL(),
    });

  await modLogGonder(guild, logEmbed, 'cezaLog');

  // Cezalı kanalına mesaj
  const jailChannel = guild.channels.cache.get(settings.channelId);
  if (jailChannel) {
    const kanalEmbed = ui
      .embed(
        MODUL,
        `${E.uyari} Karantina Bildirimi`,
        [
          `│ ${E.member} **Üye:** <@${targetMember.id}>`,
          `│ ${E.zaman} **Süre:** \`${sureEtiket}\`${expiresAt ? ` (<t:${Math.floor(expiresAt / 1000)}:R>)` : ''}`,
          `│ ${E.liste} **Sebep:** \`${reason}\``,
          ``,
          `${E.info} Cezan bitene kadar sunucudaki diğer kanalları göremezsin.`,
        ].join('\n'),
        ui.BRAND.warn,
      )
      .setFooter({ text: `© 2026 developed by westina • ${MODUL}` });

    await jailChannel.send({ content: `<@${targetMember.id}>`, embeds: [kanalEmbed] }).catch(() => {});
  }

  return { expiresAt, jailChannelId: settings.channelId };
}

async function unjailMember({ guild, targetId, moderatorUser, reason = 'Süre doldu / Yetkili affı', otomatik = false }) {
  const settings = getConfig(guild.id, 'jail', {});
  const activeJail = db
    .prepare('SELECT * FROM active_jails WHERE guild_id = ? AND user_id = ?')
    .get(guild.id, targetId);

  if (!activeJail) throw new Error('NOT_JAILED');

  db.prepare('DELETE FROM active_jails WHERE guild_id = ? AND user_id = ?').run(guild.id, targetId);
  sicilEkle(guild.id, targetId, moderatorUser.id, 'UNJAIL', reason);

  const member = await guild.members.fetch(targetId).catch(() => null);
  if (member) {
    const botHighest = guild.members.me.roles.highest.position;
    const savedRoles = JSON.parse(activeJail.saved_roles || '[]')
      .map((id) => guild.roles.cache.get(id))
      .filter((r) => r && !r.managed && r.position < botHighest);

    const keptRoles = member.roles.cache.filter(
      (r) => (r.managed || r.position >= botHighest) && r.id !== settings.roleId,
    );

    const finalRoles = [...new Set([...keptRoles.map((r) => r.id), ...savedRoles.map((r) => r.id)])];
    await member.roles.set(finalRoles, `[${moderatorUser.tag}] Unjail: ${reason}`.slice(0, 512)).catch(() => {});
  }

  const hedefUser = member?.user || (await guild.client.users.fetch(targetId).catch(() => null));

  const logEmbed = ui
    .embed(
      MODUL,
      `${E.onay} ${otomatik ? 'Karantina Süresi Sona Erdi' : 'Karantina Kaldırıldı (Unjail)'}`,
      [
        `│ ${E.member} **Kullanıcı:** <@${targetId}> (\`${hedefUser?.tag || targetId}\`)`,
        `│ ${E.staff} **Yetkili:** <@${moderatorUser.id}> (\`${moderatorUser.tag}\`)`,
        `│ ${E.liste} **Sebep:** \`${reason}\``,
      ].join('\n'),
      ui.BRAND.ok,
    )
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: guild.client.user.displayAvatarURL(),
    });

  await modLogGonder(guild, logEmbed, 'cezaLog');

  return true;
}

module.exports = {
  sureCozumle,
  sicilEkle,
  setupJailSystem,
  jailMember,
  unjailMember,
};
