const { Events, AuditLogEvent, PermissionFlagsBits } = require('discord.js');
const { setConfig, getConfig } = require('../database');
const { modLogGonder } = require('../commands/modlog');
const {
  korumaAyarGetir,
  guvenliMi,
  sunucuYedegiAl,
  yedektenGeriYukle,
  sunucuLockdownUygula,
  VARSAYILAN_KORUMA,
} = require('../commands/koruma');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Guard Kalkanı';
const V2 = ui.V2_FLAG;

const islemSayaclari = new Map();
const raidKatilimGecmisi = new Map();
const kurtarmaKilidi = new Set();

const TEHLIKELI_IZINLER = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageWebhooks,
];

function varsayilanKapaliGuardKaydet(guildId) {
  const taban = {
    ...(VARSAYILAN_KORUMA && typeof VARSAYILAN_KORUMA === 'object' ? VARSAYILAN_KORUMA : {}),
    enabled: false,
  };

  const mevcut = getConfig(guildId, 'guard', null);
  if (!mevcut || typeof mevcut !== 'object') {
    setConfig(guildId, 'guard', taban);
    return;
  }

  if (mevcut.enabled === undefined) {
    setConfig(guildId, 'guard', {
      ...taban,
      ...mevcut,
      enabled: false,
    });
  }
}

function sayacArtir(guildId, userId, tur, pencereMs = 10_000) {
  const anahtar = `${guildId}:${userId}:${tur}`;
  const simdi = Date.now();
  const liste = (islemSayaclari.get(anahtar) || []).filter((ts) => simdi - ts < pencereMs);
  liste.push(simdi);
  islemSayaclari.set(anahtar, liste);
  return liste.length;
}

async function auditYetkiliBul(guild, tip, hedefId = null) {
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

async function sunucuSahibineAcilDmGonder(guild, kart) {
  try {
    if (!guild?.ownerId) return;
    const ownerMember = await guild.fetchOwner().catch(() => null);
    const ownerUser =
      ownerMember?.user || (await guild.client.users.fetch(guild.ownerId).catch(() => null));
    if (!ownerUser) return;

    await ownerUser
      .send({
        components: [kart],
        flags: V2,
      })
      .catch(() => {});
  } catch {
    /* Sunucu sahibinin DM'i kapalıysa sessizce geç */
  }
}

async function saldirganaMudahaleEt(guild, executorUser, ayar, ihlalSebebi, otoKurtarmaYap = false) {
  if (!executorUser) return;
  const member = await guild.members.fetch(executorUser.id).catch(() => null);
  if (member && guvenliMi(guild, member, ayar)) return;
  if (!member && guvenliMi(guild, executorUser, ayar)) return;

  let uygulananCeza = 'Müdahale edilemedi (Rol sırası yetersiz)';

  if (ayar.punishment === 'ban') {
    const banlandi = await guild.members
      .ban(executorUser.id, {
        deleteMessageSeconds: 0,
        reason: `Weston Guard Anti-Nuke: ${ihlalSebebi}`,
      })
      .then(() => true)
      .catch(() => false);

    if (banlandi) {
      uygulananCeza = `${E.bans} Kalıcı Yasaklandı (Ban)`;
    }
  } else if (member) {
    const botEnYuksek = guild.members.me?.roles.highest.position || 0;
    const cekilecekRoller = member.roles.cache.filter(
      (r) => r.id !== guild.id && !r.managed && r.position < botEnYuksek,
    );

    if (cekilecekRoller.size > 0) {
      const cekildi = await member.roles
        .remove(cekilecekRoller, `Weston Guard Anti-Nuke: ${ihlalSebebi}`)
        .then(() => true)
        .catch(() => false);

      if (cekildi) {
        uygulananCeza = `${E.jail} Tüm Yetkili Rolleri Çekildi (\`${cekilecekRoller.size} rol\`)`;
      }
    }
  }

  let kurtarmaMetni = null;
  if (otoKurtarmaYap && ayar.autoRestore && !kurtarmaKilidi.has(guild.id)) {
    kurtarmaKilidi.add(guild.id);
    try {
      const sonuc = await yedektenGeriYukle(guild);
      kurtarmaMetni = `${E.onay} Yedekten geri yüklendi (\`${sonuc.kurulanRol}\` rol, \`${sonuc.kurulanKategori}\` kategori, \`${sonuc.kurulanKanal}\` kanal)`;
    } catch {
      kurtarmaMetni = `${E.uyari} Kayıtlı yedek olmadığı için otomatik geri yükleme atlandı`;
    } finally {
      setTimeout(() => kurtarmaKilidi.delete(guild.id), 5000);
    }
  }

  const zamanUnix = Math.floor(Date.now() / 1000);
  const alarmKart = ui.kart({
    baslik: `${E.uyari} GUARD MÜDAHALESİ • Saldırı Engellendi!`,
    giris: `${E.server} **Sunucu:** \`${guild.name}\` (\`${guild.id}\`)\nŞüpheli yetkili/bot aktivitesi tespit edildi ve otomatik koruma kalkanı devreye girdi.`,
    client: guild.client,
    renk: ui.BRAND.cezali,
    bolumler: [
      {
        baslik: `${E.perm} Müdahale Raporu`,
        cizgi: true,
        maddeler: [
          `• **Saldırgan:** <@${executorUser.id}> (\`${executorUser.tag}\` • \`${executorUser.id}\`)`,
          `• **Tespit Edilen İhlal:** \`${ihlalSebebi}\``,
          `• **Uygulanan Yaptırım:** ${uygulananCeza}`,
          kurtarmaMetni ? `• **Oto-Kurtarma:** ${kurtarmaMetni}` : null,
          `• **Zaman:** <t:${zamanUnix}:F> (<t:${zamanUnix}:R>)`,
        ].filter(Boolean),
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  await Promise.allSettled([
    modLogGonder(guild, { components: [alarmKart], flags: V2 }, 'cezaLog'),
    sunucuSahibineAcilDmGonder(guild, alarmKart),
  ]);
}

module.exports = function registerKorumaEvents(client) {
  client.on(Events.GuildCreate, (guild) => {
    try {
      if (!guild?.id) return;
      varsayilanKapaliGuardKaydet(guild.id);
    } catch (err) {
      console.error('[koruma:guildCreate] hata:', err);
    }
  });

  // Sistem açıksa (ayar.enabled === true) ve daha önce yedek alındıysa 6 saatte bir otomatik tazele;
  // sistem kapalıysa yedek alma işlemi kesinlikle çalışmaz.
  setInterval(async () => {
    for (const [, guild] of client.guilds.cache) {
      const ayar = korumaAyarGetir(guild.id);
      if (!ayar.enabled) continue;

      const mevcutYedek = getConfig(guild.id, 'guard_backup', null);
      if (mevcutYedek?.createdAt) {
        await sunucuYedegiAl(guild).catch(() => {});
      }
    }
  }, 6 * 60 * 60 * 1000);

  // ==========================================
  // 1) KANAL SİLME & OLUŞTURMA KORUMASI (ANTI-NUKE)
  // ==========================================
  client.on(Events.ChannelDelete, async (channel) => {
    try {
      if (!channel.guild) return;
      const ayar = korumaAyarGetir(channel.guild.id);
      if (!ayar.enabled || !ayar.antiNuke) return;

      const denetim = await auditYetkiliBul(
        channel.guild,
        AuditLogEvent.ChannelDelete,
        channel.id,
      );
      if (!denetim?.executor) return;
      if (guvenliMi(channel.guild, denetim.executor, ayar)) return;

      const adet = sayacArtir(channel.guild.id, denetim.executor.id, 'channel_delete');
      if (adet >= ayar.channelLimit) {
        await saldirganaMudahaleEt(
          channel.guild,
          denetim.executor,
          ayar,
          `Hızlı Kanal Silme (${adet}/${ayar.channelLimit} - #${channel.name})`,
          true,
        );
      }
    } catch (err) {
      console.error('[koruma:channelDelete]', err);
    }
  });

  client.on(Events.ChannelCreate, async (channel) => {
    try {
      if (!channel.guild) return;
      const ayar = korumaAyarGetir(channel.guild.id);
      if (!ayar.enabled || !ayar.antiNuke) return;

      const denetim = await auditYetkiliBul(
        channel.guild,
        AuditLogEvent.ChannelCreate,
        channel.id,
      );
      if (!denetim?.executor) return;
      if (guvenliMi(channel.guild, denetim.executor, ayar)) return;

      const adet = sayacArtir(channel.guild.id, denetim.executor.id, 'channel_create');
      if (adet >= ayar.channelLimit) {
        await channel.delete('Weston Guard: İzinsiz spam kanal oluşturma engellendi').catch(() => {});
        await saldirganaMudahaleEt(
          channel.guild,
          denetim.executor,
          ayar,
          `Spam Kanal Oluşturma (${adet}/${ayar.channelLimit})`,
          false,
        );
      }
    } catch (err) {
      console.error('[koruma:channelCreate]', err);
    }
  });

  // ==========================================
  // 2) ROL SİLME & TEHLİKELİ YETKİ VERME KORUMASI
  // ==========================================
  client.on(Events.RoleDelete, async (role) => {
    try {
      if (!role.guild) return;
      const ayar = korumaAyarGetir(role.guild.id);
      if (!ayar.enabled || !ayar.antiNuke) return;

      const denetim = await auditYetkiliBul(role.guild, AuditLogEvent.RoleDelete, role.id);
      if (!denetim?.executor) return;
      if (guvenliMi(role.guild, denetim.executor, ayar)) return;

      const adet = sayacArtir(role.guild.id, denetim.executor.id, 'role_delete');
      if (adet >= ayar.roleLimit) {
        await saldirganaMudahaleEt(
          role.guild,
          denetim.executor,
          ayar,
          `Hızlı Rol Silme (${adet}/${ayar.roleLimit} - @${role.name})`,
          true,
        );
      }
    } catch (err) {
      console.error('[koruma:roleDelete]', err);
    }
  });

  client.on(Events.RoleUpdate, async (oldRole, newRole) => {
    try {
      if (!newRole.guild) return;
      const ayar = korumaAyarGetir(newRole.guild.id);
      if (!ayar.enabled || !ayar.antiNuke) return;

      const yeniAcilanTehlikeli = TEHLIKELI_IZINLER.some(
        (perm) => !oldRole.permissions.has(perm) && newRole.permissions.has(perm),
      );
      if (!yeniAcilanTehlikeli) return;

      const denetim = await auditYetkiliBul(newRole.guild, AuditLogEvent.RoleUpdate, newRole.id);
      if (!denetim?.executor) return;
      if (guvenliMi(newRole.guild, denetim.executor, ayar)) return;

      await newRole
        .setPermissions(oldRole.permissions, 'Weston Guard: İzinsiz tehlikeli yetki yükseltmesi geri alındı')
        .catch(() => {});

      await saldirganaMudahaleEt(
        newRole.guild,
        denetim.executor,
        ayar,
        `İzinsiz Rol Yetki Yükseltmesi (@${newRole.name})`,
        false,
      );
    } catch (err) {
      console.error('[koruma:roleUpdate]', err);
    }
  });

  // ==========================================
  // 3) SAĞ TIK BAN / KICK LİMİT KORUMASI
  // ==========================================
  client.on(Events.GuildBanAdd, async (ban) => {
    try {
      const ayar = korumaAyarGetir(ban.guild.id);
      if (!ayar.enabled || !ayar.antiNuke) return;

      const denetim = await auditYetkiliBul(ban.guild, AuditLogEvent.MemberBanAdd, ban.user.id);
      if (!denetim?.executor) return;
      if (guvenliMi(ban.guild, denetim.executor, ayar)) return;

      const adet = sayacArtir(ban.guild.id, denetim.executor.id, 'ban_kick');
      if (adet >= ayar.banKickLimit) {
        await saldirganaMudahaleEt(
          ban.guild,
          denetim.executor,
          ayar,
          `Toplu Sağ Tık Yasaklama Limiti Aşıldı (${adet}/${ayar.banKickLimit})`,
          false,
        );
      }
    } catch (err) {
      console.error('[koruma:guildBanAdd]', err);
    }
  });

  client.on(Events.GuildMemberRemove, async (member) => {
    try {
      if (!member.guild) return;
      const ayar = korumaAyarGetir(member.guild.id);
      if (!ayar.enabled || !ayar.antiNuke) return;

      const denetim = await auditYetkiliBul(member.guild, AuditLogEvent.MemberKick, member.id);
      if (!denetim?.executor) return;
      if (guvenliMi(member.guild, denetim.executor, ayar)) return;

      const adet = sayacArtir(member.guild.id, denetim.executor.id, 'ban_kick');
      if (adet >= ayar.banKickLimit) {
        await saldirganaMudahaleEt(
          member.guild,
          denetim.executor,
          ayar,
          `Toplu Sağ Tık Kick Limiti Aşıldı (${adet}/${ayar.banKickLimit})`,
          false,
        );
      }
    } catch (err) {
      console.error('[koruma:guildMemberRemove]', err);
    }
  });

  // ==========================================
  // 4) İZİNSİZ BOT EKLEME & ANTI-RAID BASKIN KORUMASI
  // ==========================================
  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      const guild = member.guild;
      if (!guild) return;
      const ayar = korumaAyarGetir(guild.id);
      if (!ayar.enabled) return;

      // A) İzinsiz Bot Ekleme Koruması
      if (member.user.bot && ayar.botGuard) {
        const denetim = await auditYetkiliBul(guild, AuditLogEvent.BotAdd, member.id);
        if (denetim?.executor && !guvenliMi(guild, denetim.executor, ayar)) {
          await member.kick('Weston Guard: Whitelist dışı yetkili tarafından eklenen bot atıldı').catch(() => {});
          await saldirganaMudahaleEt(
            guild,
            denetim.executor,
            ayar,
            `İzinsiz Bot Ekleme (${member.user.tag})`,
            false,
          );
          return;
        }
      }

      // B) Anti-Raid (Ani Üye Baskını) Koruması
      if (!member.user.bot && ayar.antiRaid) {
        const simdi = Date.now();
        const pencereMs = ayar.raidWindowSeconds * 1000;
        const katilimlar = (raidKatilimGecmisi.get(guild.id) || []).filter(
          (ts) => simdi - ts < pencereMs,
        );
        katilimlar.push(simdi);
        raidKatilimGecmisi.set(guild.id, katilimlar);

        if (katilimlar.length >= ayar.raidJoinCount && !ayar.lockdownActive) {
          ayar.lockdownActive = true;
          setConfig(guild.id, 'guard', ayar);
          await sunucuLockdownUygula(guild, true);

          const zamanUnix = Math.floor(Date.now() / 1000);
          const raidKart = ui.kart({
            baslik: `${E.lock} ANTİ-RAİD DEVREDE • Sunucu Otomatik Kilitlendi!`,
            giris: `${E.server} **Sunucu:** \`${guild.name}\` (\`${guild.id}\`)\n\`${ayar.raidWindowSeconds} saniye\` içinde \`${katilimlar.length} üye\` girişi tespit edildiği için sunucu otomatik **Lockdown** moduna alındı.`,
            client,
            renk: ui.BRAND.warn,
            bolumler: [
              {
                baslik: `${E.uyari} Alınan Önlemler`,
                cizgi: true,
                maddeler: [
                  `• **Mesaj & Ses İzinleri:** \`@everyone\` için geçici olarak kapatıldı.`,
                  `• **Doğrulama Seviyesi:** \`Yüksek (High)\` seviyesine çıkarıldı.`,
                  `• **Zaman:** <t:${zamanUnix}:F> (<t:${zamanUnix}:R>)`,
                  `• **Kilidi Kaldırmak İçin:** \`/koruma\` panelinden **Lockdown Kaldır** butonuna basın.`,
                ],
              },
            ],
            altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
          });

          await Promise.allSettled([
            modLogGonder(guild, { components: [raidKart], flags: V2 }, 'cezaLog'),
            sunucuSahibineAcilDmGonder(guild, raidKart),
          ]);
        }
      }
    } catch (err) {
      console.error('[koruma:guildMemberAdd]', err);
    }
  });

  // ==========================================
  // 5) WEBHOOK SALDIRI KORUMASI
  // ==========================================
  client.on(Events.WebhooksUpdate, async (channel) => {
    try {
      if (!channel.guild) return;
      const ayar = korumaAyarGetir(channel.guild.id);
      if (!ayar.enabled || !ayar.webhookGuard) return;

      const denetim = await auditYetkiliBul(channel.guild, AuditLogEvent.WebhookCreate, null);
      if (!denetim?.executor) return;
      if (guvenliMi(channel.guild, denetim.executor, ayar)) return;

      const webhooks = await channel.fetchWebhooks().catch(() => null);
      if (webhooks) {
        for (const [, wh] of webhooks) {
          if (wh.owner?.id === denetim.executor.id) {
            await wh.delete('Weston Guard: İzinsiz webhook silindi').catch(() => {});
          }
        }
      }

      await saldirganaMudahaleEt(
        channel.guild,
        denetim.executor,
        ayar,
        `İzinsiz Webhook Oluşturma (#${channel.name})`,
        false,
      );
    } catch (err) {
      console.error('[koruma:webhooksUpdate]', err);
    }
  });
};
