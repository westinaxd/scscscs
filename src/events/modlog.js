const { Events, AuditLogEvent, ChannelType, PermissionsBitField } = require('discord.js');
const { getConfig, setConfig } = require('../database');
const { modLogGonder } = require('../commands/modlog');
const { snipeKaydetSilinen, snipeKaydetDuzenlenen } = require('../commands/snipe');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'ModLog';
const V2 = ui.V2_FLAG;

const VARSAYILAN_KAPALI_MODLOG = {
  enabled: false,
  channelId: null,
  kanallar: {
    cezaLog: null,
    uyeRolLog: null,
    kanalLog: null,
    mesajLog: null,
    sesLog: null,
    sunucuLog: null,
  },
  durumlar: {
    cezaLog: false,
    uyeRolLog: false,
    kanalLog: false,
    mesajLog: false,
    sesLog: false,
    sunucuLog: false,
  },
};

function varsayilanKapaliModlogKaydet(guildId) {
  const mevcut = getConfig(guildId, 'modlog', null);
  if (!mevcut || typeof mevcut !== 'object') {
    setConfig(guildId, 'modlog', VARSAYILAN_KAPALI_MODLOG);
    return;
  }

  if (mevcut.enabled === undefined) {
    setConfig(guildId, 'modlog', {
      ...VARSAYILAN_KAPALI_MODLOG,
      ...mevcut,
      enabled: false,
    });
  }
}

const KANAL_TURU_ADI = {
  [ChannelType.GuildText]: 'Metin Kanalı',
  [ChannelType.GuildVoice]: 'Ses Kanalı',
  [ChannelType.GuildCategory]: 'Kategori',
  [ChannelType.GuildAnnouncement]: 'Duyuru Kanalı',
  [ChannelType.GuildStageVoice]: 'Sahne Kanalı',
  [ChannelType.GuildForum]: 'Forum Kanalı',
};

const ONEMLI_IZIN_ISIMLERI = {
  Administrator: 'Yönetici',
  ManageGuild: 'Sunucuyu Yönet',
  ManageRoles: 'Rolleri Yönet',
  ManageChannels: 'Kanalları Yönet',
  KickMembers: 'Üyeleri At',
  BanMembers: 'Üyeleri Yasakla',
  ModerateMembers: 'Üyelere Zaman Aşımı Uygula',
  ManageMessages: 'Mesajları Yönet',
  MentionEveryone: '@everyone / @here Bahset',
  MuteMembers: 'Üyeleri Sustur',
  DeafenMembers: 'Üyeleri Sağırlaştır',
  MoveMembers: 'Üyeleri Taşı',
};

function metinKisalt(metin, max = 900) {
  if (!metin) return '`Boş`';
  const temiz = String(metin).replace(/```/g, 'ˋˋˋ').trim();
  if (!temiz) return '`Boş`';
  return temiz.length > max ? `${temiz.slice(0, max)}...` : temiz;
}

async function denetimKaydiBul(guild, tip, hedefId) {
  try {
    const kayitlar = await guild.fetchAuditLogs({ type: tip, limit: 5 });
    const simdi = Date.now();
    return (
      kayitlar.entries.find(
        (entry) =>
          (!hedefId || entry.target?.id === hedefId) &&
          simdi - entry.createdTimestamp < 10_000,
      ) || null
    );
  } catch {
    return null;
  }
}

function logKartOlustur({
  baslik,
  giris,
  maddeler = [],
  bolumBaslik = `${E.liste} Kayıt Detayları`,
  renk = ui.BRAND.color,
  gorselUrl = null,
  client = null,
}) {
  const kart = ui.kart({
    baslik,
    giris,
    gorselUrl: gorselUrl || undefined,
    client,
    renk,
    bolumler:
      maddeler.length > 0
        ? [
            {
              baslik: bolumBaslik,
              cizgi: true,
              maddeler: maddeler.filter(Boolean),
            },
          ]
        : [],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  return { components: [kart], flags: V2 };
}

module.exports = function registerModlogEvents(client) {
  client.on(Events.GuildCreate, (guild) => {
    try {
      if (!guild?.id) return;
      varsayilanKapaliModlogKaydet(guild.id);
    } catch (err) {
      console.error('[modlog:guildCreate] hata:', err);
    }
  });

  // ==========================================
  // 1) MESAJ LOGLARI ('mesajLog') + SNIPE KAYIT
  // ==========================================
  client.on(Events.MessageDelete, async (message) => {
    try {
      if (!message || !message.guild || message.author?.bot) return;

      try {
        snipeKaydetSilinen(message);
      } catch (snipeErr) {
        console.error('[modlog:snipe:messageDelete]', snipeErr);
      }

      const denetim = message.author
        ? await denetimKaydiBul(message.guild, AuditLogEvent.MessageDelete, message.author.id)
        : null;

      const yazar = message.author
        ? `<@${message.author.id}> (\`${message.author.tag}\` • \`${message.author.id}\`)`
        : '`Bilinmeyen Kullanıcı (Önbellek Dışı)`';

      const ekler = message.attachments?.size
        ? [...message.attachments.values()].map((a) => `[${a.name}](${a.url})`).join(', ')
        : null;

      const gonderi = logKartOlustur({
        baslik: `${E.messagedelete} Mesaj Silindi`,
        giris: `${E.member} **Mesaj Sahibi:** ${yazar}\n${E.kanal} **Kanal:** <#${message.channel.id}>`,
        gorselUrl: message.author?.displayAvatarURL?.({ extension: 'png', size: 128 }) || null,
        client,
        renk: ui.BRAND.err,
        maddeler: [
          denetim?.executor && denetim.executor.id !== message.author?.id
            ? `• ${E.developer} **Silen Yetkili:** <@${denetim.executor.id}>`
            : null,
          `• ${E.kod} **Silinen İçerik:**\n\`\`\`${metinKisalt(message.content, 1000)}\`\`\``,
          ekler ? `• ${E.link} **Ekler / Görseller:** ${ekler}` : null,
        ],
      });

      await modLogGonder(message.guild, gonderi, 'mesajLog');
    } catch (err) {
      console.error('[modlog:messageDelete]', err);
    }
  });

  client.on(Events.MessageUpdate, async (oldMessage, newMessage) => {
    try {
      const yeni = newMessage.partial ? await newMessage.fetch().catch(() => null) : newMessage;
      if (!yeni || !yeni.guild || yeni.author?.bot) return;

      const eskiIcerik = oldMessage?.content ?? null;
      const yeniIcerik = yeni.content ?? null;
      if (eskiIcerik !== null && eskiIcerik === yeniIcerik) return;

      try {
        snipeKaydetDuzenlenen(oldMessage, yeni);
      } catch (snipeErr) {
        console.error('[modlog:snipe:messageUpdate]', snipeErr);
      }

      const gonderi = logKartOlustur({
        baslik: `${E.messageupdate} Mesaj Düzenlendi`,
        giris:
          `${E.member} **Mesaj Sahibi:** <@${yeni.author.id}> (\`${yeni.author.tag}\` • \`${yeni.author.id}\`)\n` +
          `${E.kanal} **Kanal:** <#${yeni.channel.id}> • [Mesaja Git](${yeni.url})`,
        gorselUrl: yeni.author.displayAvatarURL({ extension: 'png', size: 128 }),
        client,
        renk: ui.BRAND.warn,
        maddeler: [
          `• ${E.kod} **Eski Mesaj:**\n\`\`\`${eskiIcerik !== null ? metinKisalt(eskiIcerik, 800) : 'Önbellekte bulunamadı'}\`\`\``,
          `• ${E.arti} **Yeni Mesaj:**\n\`\`\`${metinKisalt(yeniIcerik, 800)}\`\`\``,
        ],
      });

      await modLogGonder(yeni.guild, gonderi, 'mesajLog');
    } catch (err) {
      console.error('[modlog:messageUpdate]', err);
    }
  });

  client.on(Events.MessageBulkDelete, async (messages, channel) => {
    try {
      if (!channel?.guild) return;
      const denetim = await denetimKaydiBul(channel.guild, AuditLogEvent.MessageBulkDelete, null);

      const gonderi = logKartOlustur({
        baslik: `${E.trash} Toplu Mesaj Silindi`,
        giris: `${E.kanal} **Kanal:** <#${channel.id}>`,
        client,
        renk: ui.BRAND.err,
        maddeler: [
          `• ${E.liste} **Silinen Mesaj Sayısı:** \`${messages.size}\``,
          denetim?.executor ? `• ${E.developer} **Yetkili:** <@${denetim.executor.id}>` : null,
        ],
      });

      await modLogGonder(channel.guild, gonderi, 'mesajLog');
    } catch (err) {
      console.error('[modlog:messageBulkDelete]', err);
    }
  });

  // ==========================================
  // 2) SES LOGLARI ('sesLog')
  // ==========================================
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    try {
      const guild = newState.guild || oldState.guild;
      const member = newState.member || oldState.member;
      if (!guild || !member || member.user?.bot) return;

      const eskiKanalId = oldState.channelId;
      const yeniKanalId = newState.channelId;

      if (!eskiKanalId && yeniKanalId) {
        const gonderi = logKartOlustur({
          baslik: `${E.giris} Ses Kanalına Katıldı`,
          giris: `${E.member} **Üye:** <@${member.id}> (\`${member.user.tag}\`)`,
          gorselUrl: member.user.displayAvatarURL({ extension: 'png', size: 128 }),
          client,
          renk: ui.BRAND.ok,
          maddeler: [`• ${E.ses} **Kanal:** <#${yeniKanalId}>`],
        });

        return await modLogGonder(guild, gonderi, 'sesLog');
      }

      if (eskiKanalId && !yeniKanalId) {
        const gonderi = logKartOlustur({
          baslik: `${E.cikis} Ses Kanalından Ayrıldı`,
          giris: `${E.member} **Üye:** <@${member.id}> (\`${member.user.tag}\`)`,
          gorselUrl: member.user.displayAvatarURL({ extension: 'png', size: 128 }),
          client,
          renk: ui.BRAND.err,
          maddeler: [`• ${E.ses} **Ayrıldığı Kanal:** <#${eskiKanalId}>`],
        });

        return await modLogGonder(guild, gonderi, 'sesLog');
      }

      if (eskiKanalId && yeniKanalId && eskiKanalId !== yeniKanalId) {
        const gonderi = logKartOlustur({
          baslik: `${E.yenile} Ses Kanalı Değiştirdi`,
          giris: `${E.member} **Üye:** <@${member.id}> (\`${member.user.tag}\`)`,
          gorselUrl: member.user.displayAvatarURL({ extension: 'png', size: 128 }),
          client,
          renk: ui.BRAND.color,
          maddeler: [
            `• ${E.cikis} **Eski Kanal:** <#${eskiKanalId}>`,
            `• ${E.arti} **Yeni Kanal:** <#${yeniKanalId}>`,
          ],
        });

        return await modLogGonder(guild, gonderi, 'sesLog');
      }

      if (oldState.serverMute !== newState.serverMute || oldState.serverDeaf !== newState.serverDeaf) {
        const denetim = await denetimKaydiBul(guild, AuditLogEvent.MemberUpdate, member.id);
        const durumlar = [];

        if (oldState.serverMute !== newState.serverMute) {
          durumlar.push(
            `• ${E.mute} **Sunucu Susturması:** ${newState.serverMute ? `${E.red} \`Susturuldu\`` : `${E.onay} \`Kaldırıldı\``}`,
          );
        }
        if (oldState.serverDeaf !== newState.serverDeaf) {
          durumlar.push(
            `• ${E.kulaklik} **Sunucu Sağırlaştırma:** ${newState.serverDeaf ? `${E.red} \`Sağırlaştırıldı\`` : `${E.onay} \`Kaldırıldı\``}`,
          );
        }

        const gonderi = logKartOlustur({
          baslik: `${E.mute} Ses Durumu Güncellendi`,
          giris: `${E.member} **Üye:** <@${member.id}> (\`${member.user.tag}\`)`,
          gorselUrl: member.user.displayAvatarURL({ extension: 'png', size: 128 }),
          client,
          renk: ui.BRAND.warn,
          maddeler: [
            denetim?.executor ? `• ${E.developer} **Yetkili:** <@${denetim.executor.id}>` : null,
            yeniKanalId ? `• ${E.ses} **Kanal:** <#${yeniKanalId}>` : null,
            ...durumlar,
          ],
        });

        await modLogGonder(guild, gonderi, 'sesLog');
      }
    } catch (err) {
      console.error('[modlog:voiceStateUpdate]', err);
    }
  });

  // ==========================================
  // 3) CEZA LOGLARI ('cezaLog') - Sadece Manuel / Sağ Tık İşlemleri
  // ==========================================
  client.on(Events.GuildBanAdd, async (ban) => {
    try {
      const denetim = await denetimKaydiBul(ban.guild, AuditLogEvent.MemberBanAdd, ban.user.id);
      if (denetim?.executor?.id === client.user.id) return;

      const gonderi = logKartOlustur({
        baslik: `${E.ban2} Üye Sunucudan Yasaklandı (Ban)`,
        giris: `${E.member} **Yasaklanan:** <@${ban.user.id}> (\`${ban.user.tag}\` • \`${ban.user.id}\`)`,
        gorselUrl: ban.user.displayAvatarURL?.({ extension: 'png', size: 128 }) || null,
        client,
        renk: ui.BRAND.cezali,
        maddeler: [
          denetim?.executor ? `• ${E.developer} **Yetkili:** <@${denetim.executor.id}>` : null,
          ban.reason || denetim?.reason
            ? `• ${E.info} **Sebep:** ${ban.reason || denetim.reason}`
            : null,
        ],
      });

      await modLogGonder(ban.guild, gonderi, 'cezaLog');
    } catch (err) {
      console.error('[modlog:guildBanAdd]', err);
    }
  });

  client.on(Events.GuildBanRemove, async (ban) => {
    try {
      const denetim = await denetimKaydiBul(ban.guild, AuditLogEvent.MemberBanRemove, ban.user.id);
      if (denetim?.executor?.id === client.user.id) return;

      const gonderi = logKartOlustur({
        baslik: `${E.onay} Üyenin Yasağı Kaldırıldı (Unban)`,
        giris: `${E.member} **Kullanıcı:** <@${ban.user.id}> (\`${ban.user.tag}\` • \`${ban.user.id}\`)`,
        gorselUrl: ban.user.displayAvatarURL?.({ extension: 'png', size: 128 }) || null,
        client,
        renk: ui.BRAND.ok,
        maddeler: [
          denetim?.executor ? `• ${E.developer} **Yetkili:** <@${denetim.executor.id}>` : null,
        ],
      });

      await modLogGonder(ban.guild, gonderi, 'cezaLog');
    } catch (err) {
      console.error('[modlog:guildBanRemove]', err);
    }
  });

  // ==========================================
  // 4) ÜYE & ROL LOGLARI ('uyeRolLog') + SAĞ TIK KICK/TIMEOUT ('cezaLog')
  // ==========================================
  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      if (!member.guild) return;
      const kurulusUnix = Math.floor(member.user.createdTimestamp / 1000);

      const gonderi = logKartOlustur({
        baslik: `${E.newmember} Sunucuya Yeni Üye Katıldı`,
        giris: `${E.member} **Üye:** <@${member.id}> (\`${member.user.tag}\` • \`${member.id}\`)`,
        gorselUrl: member.user.displayAvatarURL({ extension: 'png', size: 128 }),
        client,
        renk: ui.BRAND.ok,
        maddeler: [
          `• ${E.zaman} **Hesap Kuruluşu:** <t:${kurulusUnix}:D> (<t:${kurulusUnix}:R>)`,
          `• ${E.liste} **Güncel Üye Sayısı:** \`${member.guild.memberCount}\``,
        ],
      });

      await modLogGonder(member.guild, gonderi, 'uyeRolLog');
    } catch (err) {
      console.error('[modlog:guildMemberAdd]', err);
    }
  });

  client.on(Events.GuildMemberRemove, async (member) => {
    try {
      if (!member.guild) return;

      const kickDenetim = await denetimKaydiBul(member.guild, AuditLogEvent.MemberKick, member.id);
      if (kickDenetim && kickDenetim.executor?.id !== client.user.id) {
        const kickGonderi = logKartOlustur({
          baslik: `${E.kick} Üye Sunucudan Atıldı (Kick)`,
          giris: `${E.member} **Atılan Üye:** <@${member.id}> (\`${member.user?.tag || 'Bilinmiyor'}\` • \`${member.id}\`)`,
          gorselUrl: member.user?.displayAvatarURL?.({ extension: 'png', size: 128 }) || null,
          client,
          renk: ui.BRAND.cezali,
          maddeler: [
            kickDenetim.executor ? `• ${E.developer} **Yetkili:** <@${kickDenetim.executor.id}>` : null,
            kickDenetim.reason ? `• ${E.info} **Sebep:** ${kickDenetim.reason}` : null,
          ],
        });

        await modLogGonder(member.guild, kickGonderi, 'cezaLog');
      }

      const roller = member.roles?.cache
        ? member.roles.cache
            .filter((r) => r.id !== member.guild.id)
            .map((r) => `<@&${r.id}>`)
            .join(', ')
        : null;

      const gonderi = logKartOlustur({
        baslik: `${E.cikis} Sunucudan Üye Ayrıldı`,
        giris: `${E.member} **Üye:** <@${member.id}> (\`${member.user?.tag || 'Bilinmiyor'}\` • \`${member.id}\`)`,
        gorselUrl: member.user?.displayAvatarURL?.({ extension: 'png', size: 128 }) || null,
        client,
        renk: ui.BRAND.err,
        maddeler: [
          `• ${E.liste} **Kalan Üye Sayısı:** \`${member.guild.memberCount}\``,
          roller ? `• ${E.perm} **Sahip Olduğu Roller:** ${roller.slice(0, 800)}` : null,
        ],
      });

      await modLogGonder(member.guild, gonderi, 'uyeRolLog');
    } catch (err) {
      console.error('[modlog:guildMemberRemove]', err);
    }
  });

  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    try {
      if (!newMember.guild) return;

      const eskiRoller = oldMember.roles?.cache;
      const yeniRoller = newMember.roles?.cache;

      if (eskiRoller && yeniRoller) {
        const eklenenler = yeniRoller.filter((r) => !eskiRoller.has(r.id));
        const cikarilanlar = eskiRoller.filter((r) => !yeniRoller.has(r.id));

        if (eklenenler.size > 0 || cikarilanlar.size > 0) {
          const denetim = await denetimKaydiBul(
            newMember.guild,
            AuditLogEvent.MemberRoleUpdate,
            newMember.id,
          );

          const gonderi = logKartOlustur({
            baslik: `${E.roleupdate} Üye Rolleri Güncellendi`,
            giris: `${E.member} **Üye:** <@${newMember.id}> (\`${newMember.user.tag}\`)`,
            gorselUrl: newMember.user.displayAvatarURL({ extension: 'png', size: 128 }),
            client,
            renk: ui.BRAND.color,
            maddeler: [
              denetim?.executor ? `• ${E.developer} **İşlemi Yapan:** <@${denetim.executor.id}>` : null,
              eklenenler.size > 0
                ? `• ${E.roleadd} **Verilen Roller:** ${eklenenler.map((r) => `<@&${r.id}>`).join(', ')}`
                : null,
              cikarilanlar.size > 0
                ? `• ${E.roledelete} **Alınan Roller:** ${cikarilanlar.map((r) => `<@&${r.id}>`).join(', ')}`
                : null,
            ],
          });

          await modLogGonder(newMember.guild, gonderi, 'uyeRolLog');
        }
      }

      if (oldMember.nickname !== newMember.nickname) {
        const denetim = await denetimKaydiBul(
          newMember.guild,
          AuditLogEvent.MemberUpdate,
          newMember.id,
        );

        // Kayıt sırasında yapılan isim değişiminde ekstra log atma
        const kayitIslemiMi =
          denetim?.executor?.id === client.user.id &&
          String(denetim?.reason || '').toLocaleLowerCase('tr').includes('kayıt');

        if (!kayitIslemiMi) {
          const gonderi = logKartOlustur({
            baslik: `${E.yenile} Üye Takma Adı Değişti`,
            giris: `${E.member} **Üye:** <@${newMember.id}> (\`${newMember.user.tag}\`)`,
            gorselUrl: newMember.user.displayAvatarURL({ extension: 'png', size: 128 }),
            client,
            renk: ui.BRAND.neutral,
            maddeler: [
              denetim?.executor ? `• ${E.developer} **Değiştiren:** <@${denetim.executor.id}>` : null,
              `• ${E.cikis} **Eski İsim:** \`${oldMember.nickname || oldMember.user.username}\``,
              `• ${E.arti} **Yeni İsim:** \`${newMember.nickname || newMember.user.username}\``,
            ],
          });

          await modLogGonder(newMember.guild, gonderi, 'uyeRolLog');
        }
      }

      if (oldMember.communicationDisabledUntilTimestamp !== newMember.communicationDisabledUntilTimestamp) {
        const denetim = await denetimKaydiBul(
          newMember.guild,
          AuditLogEvent.MemberUpdate,
          newMember.id,
        );
        const aktifMi =
          newMember.communicationDisabledUntilTimestamp &&
          newMember.communicationDisabledUntilTimestamp > Date.now();
        const bitisUnix = aktifMi
          ? Math.floor(newMember.communicationDisabledUntilTimestamp / 1000)
          : null;

        const gonderi = logKartOlustur({
          baslik: aktifMi
            ? `${E.mute} Üyeye Zaman Aşımı Uygulandı`
            : `${E.onay} Üyenin Zaman Aşımı Kaldırıldı`,
          giris: `${E.member} **Üye:** <@${newMember.id}> (\`${newMember.user.tag}\`)`,
          gorselUrl: newMember.user.displayAvatarURL({ extension: 'png', size: 128 }),
          client,
          renk: aktifMi ? ui.BRAND.cezali : ui.BRAND.ok,
          maddeler: [
            denetim?.executor ? `• ${E.developer} **Yetkili:** <@${denetim.executor.id}>` : null,
            aktifMi ? `• ${E.zaman} **Bitiş:** <t:${bitisUnix}:R> (<t:${bitisUnix}:f>)` : null,
            denetim?.reason ? `• ${E.info} **Sebep:** ${denetim.reason}` : null,
          ],
        });

        await modLogGonder(newMember.guild, gonderi, 'cezaLog');
      }
    } catch (err) {
      console.error('[modlog:guildMemberUpdate]', err);
    }
  });

  client.on(Events.RoleCreate, async (role) => {
    try {
      if (!role.guild) return;
      const denetim = await denetimKaydiBul(role.guild, AuditLogEvent.RoleCreate, role.id);

      const gonderi = logKartOlustur({
        baslik: `${E.roleadd} Yeni Rol Oluşturuldu`,
        giris: `${E.perm} **Rol:** <@&${role.id}> (\`${role.name}\`)`,
        client,
        renk: ui.BRAND.ok,
        maddeler: [
          denetim?.executor ? `• ${E.developer} **Oluşturan:** <@${denetim.executor.id}>` : null,
        ],
      });

      await modLogGonder(role.guild, gonderi, 'uyeRolLog');
    } catch (err) {
      console.error('[modlog:roleCreate]', err);
    }
  });

  client.on(Events.RoleDelete, async (role) => {
    try {
      if (!role.guild) return;
      const denetim = await denetimKaydiBul(role.guild, AuditLogEvent.RoleDelete, role.id);

      const gonderi = logKartOlustur({
        baslik: `${E.roledelete} Rol Silindi`,
        giris: `${E.perm} **Silinen Rol:** \`${role.name}\` (\`${role.id}\`)`,
        client,
        renk: ui.BRAND.err,
        maddeler: [
          denetim?.executor ? `• ${E.developer} **Silen Yetkili:** <@${denetim.executor.id}>` : null,
        ],
      });

      await modLogGonder(role.guild, gonderi, 'uyeRolLog');
    } catch (err) {
      console.error('[modlog:roleDelete]', err);
    }
  });

  client.on(Events.RoleUpdate, async (oldRole, newRole) => {
    try {
      if (!newRole.guild) return;

      const degisiklikler = [];

      if (oldRole.name !== newRole.name) {
        degisiklikler.push(
          `• ${E.yenile} **İsim Değişti:** \`${oldRole.name}\` ➔ \`${newRole.name}\``,
        );
      }

      if (oldRole.hexColor !== newRole.hexColor) {
        degisiklikler.push(
          `• ${E.settings} **Renk Değişti:** \`${oldRole.hexColor}\` ➔ \`${newRole.hexColor}\``,
        );
      }

      if (oldRole.permissions.bitfield !== newRole.permissions.bitfield) {
        const eskiIzinler = new PermissionsBitField(oldRole.permissions.bitfield);
        const yeniIzinler = new PermissionsBitField(newRole.permissions.bitfield);

        const eklenenIzinler = [];
        const kaldirilanIzinler = [];

        for (const [izinKey, turkceAd] of Object.entries(ONEMLI_IZIN_ISIMLERI)) {
          const eskidenVardi = eskiIzinler.has(izinKey);
          const simdiVar = yeniIzinler.has(izinKey);
          if (!eskidenVardi && simdiVar) eklenenIzinler.push(turkceAd);
          if (eskidenVardi && !simdiVar) kaldirilanIzinler.push(turkceAd);
        }

        if (eklenenIzinler.length > 0) {
          degisiklikler.push(`• ${E.arti} **Açılan İzinler:** \`${eklenenIzinler.join(', ')}\``);
        }
        if (kaldirilanIzinler.length > 0) {
          degisiklikler.push(`• ${E.eksi} **Kapatılan İzinler:** \`${kaldirilanIzinler.join(', ')}\``);
        }
        if (eklenenIzinler.length === 0 && kaldirilanIzinler.length === 0) {
          degisiklikler.push(`• ${E.perm} **İzinler:** \`Genel rol yetki izinleri güncellendi\``);
        }
      }

      if (degisiklikler.length === 0) return;

      const denetim = await denetimKaydiBul(newRole.guild, AuditLogEvent.RoleUpdate, newRole.id);

      const gonderi = logKartOlustur({
        baslik: `${E.roleupdate} Rol Güncellendi`,
        giris: `${E.settings} **Rol:** <@&${newRole.id}> (\`${newRole.name}\`)`,
        client,
        renk: ui.BRAND.warn,
        maddeler: [
          denetim?.executor ? `• ${E.developer} **Yetkili:** <@${denetim.executor.id}>` : null,
          ...degisiklikler,
        ],
      });

      await modLogGonder(newRole.guild, gonderi, 'uyeRolLog');
    } catch (err) {
      console.error('[modlog:roleUpdate]', err);
    }
  });

  // ==========================================
  // 5) KANAL LOGLARI ('kanalLog')
  // ==========================================
  client.on(Events.ChannelCreate, async (channel) => {
    try {
      if (!channel.guild) return;
      const denetim = await denetimKaydiBul(channel.guild, AuditLogEvent.ChannelCreate, channel.id);
      const tur = KANAL_TURU_ADI[channel.type] || 'Kanal';

      const gonderi = logKartOlustur({
        baslik: `${E.arti} Yeni Kanal Oluşturuldu`,
        giris: `${E.kanal} **Kanal:** <#${channel.id}> (\`${channel.name}\`)`,
        client,
        renk: ui.BRAND.ok,
        maddeler: [
          `• ${E.liste} **Tür:** \`${tur}\``,
          channel.parent ? `• ${E.server} **Kategori:** \`${channel.parent.name}\`` : null,
          denetim?.executor ? `• ${E.developer} **Oluşturan:** <@${denetim.executor.id}>` : null,
        ],
      });

      await modLogGonder(channel.guild, gonderi, 'kanalLog');
    } catch (err) {
      console.error('[modlog:channelCreate]', err);
    }
  });

  client.on(Events.ChannelDelete, async (channel) => {
    try {
      if (!channel.guild) return;
      const denetim = await denetimKaydiBul(channel.guild, AuditLogEvent.ChannelDelete, channel.id);
      const tur = KANAL_TURU_ADI[channel.type] || 'Kanal';

      const gonderi = logKartOlustur({
        baslik: `${E.trash} Kanal Silindi`,
        giris: `${E.kanal} **Silinen Kanal:** \`#${channel.name}\` (\`${channel.id}\`)`,
        client,
        renk: ui.BRAND.err,
        maddeler: [
          `• ${E.liste} **Tür:** \`${tur}\``,
          denetim?.executor ? `• ${E.developer} **Silen Yetkili:** <@${denetim.executor.id}>` : null,
        ],
      });

      await modLogGonder(channel.guild, gonderi, 'kanalLog');
    } catch (err) {
      console.error('[modlog:channelDelete]', err);
    }
  });

  client.on(Events.ChannelUpdate, async (oldChannel, newChannel) => {
    try {
      if (!newChannel.guild) return;

      const degisiklikler = [];

      if (oldChannel.name !== newChannel.name) {
        degisiklikler.push(
          `• ${E.yenile} **İsim Değişti:** \`${oldChannel.name}\` ➔ \`${newChannel.name}\``,
        );
      }

      if (oldChannel.parentId !== newChannel.parentId) {
        const eskiKat = oldChannel.parent ? `\`${oldChannel.parent.name}\`` : '`Kategorisiz`';
        const yeniKat = newChannel.parent ? `\`${newChannel.parent.name}\`` : '`Kategorisiz`';
        degisiklikler.push(`• ${E.server} **Kategori Değişti:** ${eskiKat} ➔ ${yeniKat}`);
      }

      if ('topic' in oldChannel && oldChannel.topic !== newChannel.topic) {
        degisiklikler.push(
          `• ${E.info} **Konu (Açıklama) Güncellendi:** \`${(newChannel.topic || 'Kaldırıldı').slice(0, 120)}\``,
        );
      }

      if ('rateLimitPerUser' in oldChannel && oldChannel.rateLimitPerUser !== newChannel.rateLimitPerUser) {
        degisiklikler.push(
          `• ${E.zaman} **Yavaş Mod:** \`${oldChannel.rateLimitPerUser || 0} sn\` ➔ \`${newChannel.rateLimitPerUser || 0} sn\``,
        );
      }

      if ('nsfw' in oldChannel && oldChannel.nsfw !== newChannel.nsfw) {
        degisiklikler.push(
          `• ${E.uyari} **NSFW Durumu:** ${newChannel.nsfw ? `${E.onay} \`Açıldı\`` : `${E.red} \`Kapatıldı\``}`,
        );
      }

      if ('userLimit' in oldChannel && oldChannel.userLimit !== newChannel.userLimit) {
        degisiklikler.push(
          `• ${E.ses} **Kullanıcı Limiti:** \`${oldChannel.userLimit || 'Sınırsız'}\` ➔ \`${newChannel.userLimit || 'Sınırsız'}\``,
        );
      }

      if ('bitrate' in oldChannel && oldChannel.bitrate !== newChannel.bitrate) {
        degisiklikler.push(
          `• ${E.ses} **Bit Hızı:** \`${Math.round(oldChannel.bitrate / 1000)} kbps\` ➔ \`${Math.round(newChannel.bitrate / 1000)} kbps\``,
        );
      }

      const eskiIzinler = oldChannel.permissionOverwrites?.cache;
      const yeniIzinler = newChannel.permissionOverwrites?.cache;
      if (eskiIzinler && yeniIzinler) {
        const izinDegisti =
          eskiIzinler.size !== yeniIzinler.size ||
          yeniIzinler.some((yeniOw, id) => {
            const eskiOw = eskiIzinler.get(id);
            return (
              !eskiOw ||
              eskiOw.allow.bitfield !== yeniOw.allow.bitfield ||
              eskiOw.deny.bitfield !== yeniOw.deny.bitfield
            );
          });

        if (izinDegisti) {
          degisiklikler.push(`• ${E.perm} **Kanal İzinleri:** \`Rol veya üye izin ayarları güncellendi\``);
        }
      }

      if (degisiklikler.length === 0) return;

      const denetim =
        (await denetimKaydiBul(newChannel.guild, AuditLogEvent.ChannelUpdate, newChannel.id)) ||
        (await denetimKaydiBul(newChannel.guild, AuditLogEvent.ChannelOverwriteUpdate, newChannel.id)) ||
        (await denetimKaydiBul(newChannel.guild, AuditLogEvent.ChannelOverwriteCreate, newChannel.id)) ||
        (await denetimKaydiBul(newChannel.guild, AuditLogEvent.ChannelOverwriteDelete, newChannel.id));

      const tur = KANAL_TURU_ADI[newChannel.type] || 'Kanal';

      const gonderi = logKartOlustur({
        baslik: `${E.kanal} Kanal Güncellendi`,
        giris: `${E.kanal} **Kanal:** <#${newChannel.id}> (\`${newChannel.name}\` • \`${tur}\`)`,
        client,
        renk: ui.BRAND.warn,
        maddeler: [
          denetim?.executor ? `• ${E.developer} **Yetkili:** <@${denetim.executor.id}>` : null,
          ...degisiklikler,
        ],
      });

      await modLogGonder(newChannel.guild, gonderi, 'kanalLog');
    } catch (err) {
      console.error('[modlog:channelUpdate]', err);
    }
  });

  // ==========================================
  // 6) SUNUCU & GENEL LOGLAR ('sunucuLog')
  // ==========================================
  client.on(Events.GuildUpdate, async (oldGuild, newGuild) => {
    try {
      const degisiklikler = [];

      if (oldGuild.name !== newGuild.name) {
        degisiklikler.push(`• ${E.yenile} **Sunucu Adı:** \`${oldGuild.name}\` ➔ \`${newGuild.name}\``);
      }

      if (oldGuild.icon !== newGuild.icon) {
        degisiklikler.push(`• ${E.settings} **Sunucu Simgesi:** \`Güncellendi\``);
      }

      if (oldGuild.verificationLevel !== newGuild.verificationLevel) {
        degisiklikler.push(
          `• ${E.perm} **Doğrulama Seviyesi:** \`${oldGuild.verificationLevel}\` ➔ \`${newGuild.verificationLevel}\``,
        );
      }

      if (degisiklikler.length === 0) return;

      const denetim = await denetimKaydiBul(newGuild, AuditLogEvent.GuildUpdate, newGuild.id);

      const gonderi = logKartOlustur({
        baslik: `${E.server} Sunucu Ayarları Güncellendi`,
        giris: `${E.server} **Sunucu:** \`${newGuild.name}\``,
        gorselUrl: newGuild.iconURL({ extension: 'png', size: 256 }) || null,
        client,
        renk: ui.BRAND.color,
        maddeler: [
          denetim?.executor ? `• ${E.developer} **Yetkili:** <@${denetim.executor.id}>` : null,
          ...degisiklikler,
        ],
      });

      await modLogGonder(newGuild, gonderi, 'sunucuLog');
    } catch (err) {
      console.error('[modlog:guildUpdate]', err);
    }
  });
};
