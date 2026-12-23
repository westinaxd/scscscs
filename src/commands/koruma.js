// src/commands/koruma.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  GuildVerificationLevel,
  ActionRowBuilder,
  ButtonStyle,
  UserSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig, replaceConfig } = require('../database');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Guard & Koruma';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

const VARSAYILAN_KORUMA = {
  enabled: false, // Başlangıçta kapalı gelir; panelden açılana kadar aktif olmaz
  antiNuke: true,
  antiRaid: true,
  botGuard: true,
  webhookGuard: true,
  autoRestore: true,
  punishment: 'strip', // 'strip' (Rolleri Çek) | 'ban' (Yasakla)
  channelLimit: 2,
  roleLimit: 2,
  banKickLimit: 3,
  raidJoinCount: 8,
  raidWindowSeconds: 15,
  lockdownActive: false,
  whitelistUsers: [],
  whitelistRoles: [],
};

function korumaAyarGetir(guildId) {
  const kayitli = getConfig(guildId, 'guard', {});
  const merged = {
    ...VARSAYILAN_KORUMA,
    ...(kayitli && typeof kayitli === 'object' ? kayitli : {}),
  };

  merged.enabled = Boolean(merged.enabled);
  merged.whitelistUsers = Array.isArray(merged.whitelistUsers) ? merged.whitelistUsers.slice(0, 15) : [];
  merged.whitelistRoles = Array.isArray(merged.whitelistRoles) ? merged.whitelistRoles.slice(0, 10) : [];
  merged.channelLimit = Math.min(10, Math.max(1, Number(merged.channelLimit) || 2));
  merged.roleLimit = Math.min(10, Math.max(1, Number(merged.roleLimit) || 2));
  merged.banKickLimit = Math.min(15, Math.max(1, Number(merged.banKickLimit) || 3));
  merged.raidJoinCount = Math.min(50, Math.max(3, Number(merged.raidJoinCount) || 8));
  merged.raidWindowSeconds = Math.min(60, Math.max(5, Number(merged.raidWindowSeconds) || 15));
  merged.punishment = merged.punishment === 'ban' ? 'ban' : 'strip';

  return merged;
}

function guvenliMi(guild, memberOrUser, ayar) {
  const id = memberOrUser?.id;
  if (!id) return false;
  if (id === guild.ownerId) return true;
  if (id === guild.client.user.id) return true;
  if (ayar.whitelistUsers.includes(id)) return true;

  const member =
    memberOrUser?.roles?.cache
      ? memberOrUser
      : guild.members.cache.get(id);

  if (member?.roles?.cache?.some((r) => ayar.whitelistRoles.includes(r.id))) {
    return true;
  }

  return false;
}

// Sunucunun tam yedeğini alır (Roller, İzinler, Kategoriler, Kanallar, Kanal Overwrites)
async function sunucuYedegiAl(guild) {
  await guild.roles.fetch().catch(() => {});
  await guild.channels.fetch().catch(() => {});

  const roller = [...guild.roles.cache.values()]
    .filter((r) => r.id !== guild.id && !r.managed)
    .sort((a, b) => a.position - b.position)
    .map((r) => ({
      oldId: r.id,
      name: r.name,
      color: r.color,
      hoist: r.hoist,
      permissions: r.permissions.bitfield.toString(),
      mentionable: r.mentionable,
      position: r.position,
    }));

  const kategoriler = [...guild.channels.cache.values()]
    .filter((c) => c.type === ChannelType.GuildCategory)
    .sort((a, b) => a.position - b.position)
    .map((c) => ({
      oldId: c.id,
      name: c.name,
      position: c.position,
      overwrites: [...c.permissionOverwrites.cache.values()]
        .filter((ow) => ow.type === 0)
        .map((ow) => ({
          roleId: ow.id,
          roleName: guild.roles.cache.get(ow.id)?.name || null,
          allow: ow.allow.bitfield.toString(),
          deny: ow.deny.bitfield.toString(),
        })),
    }));

  const desteklenenTurler = new Set([
    ChannelType.GuildText,
    ChannelType.GuildVoice,
    ChannelType.GuildAnnouncement,
    ChannelType.GuildStageVoice,
    ChannelType.GuildForum,
  ]);

  const kanallar = [...guild.channels.cache.values()]
    .filter((c) => desteklenenTurler.has(c.type))
    .sort((a, b) => a.rawPosition - b.rawPosition)
    .map((c) => ({
      oldId: c.id,
      name: c.name,
      type: c.type,
      parentId: c.parentId || null,
      parentName: c.parent?.name || null,
      position: c.position,
      topic: 'topic' in c ? c.topic : null,
      nsfw: 'nsfw' in c ? Boolean(c.nsfw) : false,
      rateLimitPerUser: 'rateLimitPerUser' in c ? c.rateLimitPerUser || 0 : 0,
      userLimit: 'userLimit' in c ? c.userLimit || 0 : 0,
      bitrate: 'bitrate' in c ? c.bitrate || 64000 : null,
      overwrites: [...c.permissionOverwrites.cache.values()]
        .filter((ow) => ow.type === 0)
        .map((ow) => ({
          roleId: ow.id,
          roleName: guild.roles.cache.get(ow.id)?.name || null,
          allow: ow.allow.bitfield.toString(),
          deny: ow.deny.bitfield.toString(),
        })),
    }));

  const yedek = {
    createdAt: Date.now(),
    guildName: guild.name,
    everyonePermissions: guild.roles.everyone.permissions.bitfield.toString(),
    roller,
    kategoriler,
    kanallar,
  };

  replaceConfig(guild.id, 'guard_backup', yedek);
  return yedek;
}

// Eksik veya silinmiş rolleri, kategorileri ve kanalları yedekten geri kurar ve hiyerarşiyi hizalar
async function yedektenGeriYukle(guild) {
  const yedek = getConfig(guild.id, 'guard_backup', null);
  if (!yedek || !Array.isArray(yedek.roller)) {
    throw new Error('Bu sunucu için kayıtlı bir yedek bulunamadı. Önce yedek almalısın.');
  }

  await guild.roles.fetch().catch(() => {});
  await guild.channels.fetch().catch(() => {});

  const rolHaritasi = new Map();
  rolHaritasi.set(guild.id, guild.id);

  if (yedek.everyonePermissions) {
    await guild.roles.everyone
      .setPermissions(
        BigInt(yedek.everyonePermissions),
        'Weston Guard: Yedekten @everyone izinleri geri yüklendi',
      )
      .catch(() => {});
  }

  let kurulanRol = 0;
  let kurulanKategori = 0;
  let kurulanKanal = 0;

  const yedekRollerUsttenAlta = [...yedek.roller].sort(
    (a, b) => (b.position || 0) - (a.position || 0),
  );
  const hizalanacakRoller = [];

  for (const rVeri of yedekRollerUsttenAlta) {
    const mevcut =
      guild.roles.cache.get(rVeri.oldId) ||
      guild.roles.cache.find((r) => !r.managed && r.name === rVeri.name);

    if (mevcut) {
      rolHaritasi.set(rVeri.oldId, mevcut.id);
      hizalanacakRoller.push({ role: mevcut, eskiPos: rVeri.position || 0 });
    } else {
      const yeniRol = await guild.roles
        .create({
          name: rVeri.name,
          colors: { primaryColor: rVeri.color || 0 },
          hoist: Boolean(rVeri.hoist),
          permissions: BigInt(rVeri.permissions || '0'),
          mentionable: Boolean(rVeri.mentionable),
          reason: 'Weston Guard: Yedekten otomatik rol kurtarma',
        })
        .catch(() => null);

      if (yeniRol) {
        rolHaritasi.set(rVeri.oldId, yeniRol.id);
        hizalanacakRoller.push({ role: yeniRol, eskiPos: rVeri.position || 0 });
        kurulanRol++;
      }
    }
  }

  const botEnYuksekPos = guild.members.me?.roles.highest.position || 0;
  const duzenlenebilirRoller = hizalanacakRoller
    .filter((item) => !item.role.managed && item.role.position < botEnYuksekPos)
    .sort((a, b) => a.eskiPos - b.eskiPos);

  if (duzenlenebilirRoller.length > 0) {
    const maksHedefPos = Math.max(1, botEnYuksekPos - 1);
    const pozisyonListesi = duzenlenebilirRoller.map((item, idx) => ({
      role: item.role.id,
      position: Math.min(idx + 1, maksHedefPos),
    }));
    await guild.roles.setPositions(pozisyonListesi).catch(() => {});
  }

  const overwritesCoz = (liste = []) => {
    const sonuc = [];
    for (const ow of liste) {
      if (ow.roleId === guild.id) {
        sonuc.push({
          id: guild.id,
          type: 0,
          allow: BigInt(ow.allow || '0'),
          deny: BigInt(ow.deny || '0'),
        });
        continue;
      }

      let hedefRolId = rolHaritasi.get(ow.roleId);
      if (!hedefRolId && ow.roleName) {
        hedefRolId = guild.roles.cache.find((r) => r.name === ow.roleName)?.id;
      }
      if (!hedefRolId) continue;

      sonuc.push({
        id: hedefRolId,
        type: 0,
        allow: BigInt(ow.allow || '0'),
        deny: BigInt(ow.deny || '0'),
      });
    }
    return sonuc;
  };

  const kategoriHaritasi = new Map();
  for (const kVeri of yedek.kategoriler || []) {
    const mevcutKat =
      guild.channels.cache.get(kVeri.oldId) ||
      guild.channels.cache.find(
        (c) => c.type === ChannelType.GuildCategory && c.name === kVeri.name,
      );

    if (mevcutKat) {
      kategoriHaritasi.set(kVeri.oldId, mevcutKat.id);
    } else {
      const yeniKat = await guild.channels
        .create({
          name: kVeri.name,
          type: ChannelType.GuildCategory,
          position: kVeri.position,
          permissionOverwrites: overwritesCoz(kVeri.overwrites),
          reason: 'Weston Guard: Yedekten otomatik kategori kurtarma',
        })
        .catch(() => null);

      if (yeniKat) {
        kategoriHaritasi.set(kVeri.oldId, yeniKat.id);
        kurulanKategori++;
      }
    }
  }

  for (const chVeri of yedek.kanallar || []) {
    const parentId =
      (chVeri.parentId && kategoriHaritasi.get(chVeri.parentId)) ||
      (chVeri.parentName &&
        guild.channels.cache.find(
          (c) => c.type === ChannelType.GuildCategory && c.name === chVeri.parentName,
        )?.id) ||
      null;

    const mevcutKanal =
      guild.channels.cache.get(chVeri.oldId) ||
      guild.channels.cache.find(
        (c) =>
          c.type === chVeri.type &&
          c.name === chVeri.name &&
          (c.parentId || null) === parentId,
      );

    if (mevcutKanal) continue;

    let kanalTipi = chVeri.type;
    if (
      !guild.features.includes('COMMUNITY') &&
      (kanalTipi === ChannelType.GuildAnnouncement || kanalTipi === ChannelType.GuildForum)
    ) {
      kanalTipi = ChannelType.GuildText;
    }

    const ayarlar = {
      name: chVeri.name,
      type: kanalTipi,
      parent: parentId,
      position: chVeri.position,
      permissionOverwrites: overwritesCoz(chVeri.overwrites),
      reason: 'Weston Guard: Yedekten otomatik kanal kurtarma',
    };

    if (chVeri.topic) ayarlar.topic = chVeri.topic;
    if (chVeri.nsfw) ayarlar.nsfw = true;
    if (chVeri.rateLimitPerUser) ayarlar.rateLimitPerUser = chVeri.rateLimitPerUser;
    if (kanalTipi === ChannelType.GuildVoice || kanalTipi === ChannelType.GuildStageVoice) {
      if (chVeri.userLimit) ayarlar.userLimit = chVeri.userLimit;
      if (chVeri.bitrate) {
        ayarlar.bitrate = Math.min(chVeri.bitrate, guild.maximumBitrate || 96000);
      }
    }

    const olusan = await guild.channels.create(ayarlar).catch(() => null);
    if (olusan) kurulanKanal++;
  }

  return { kurulanRol, kurulanKategori, kurulanKanal };
}

// Acil Durum Sunucu Kilitleme (Lockdown) / Açma
async function sunucuLockdownUygula(guild, kilitle = true) {
  const everyone = guild.roles.everyone;
  const mevcutPerms = everyone.permissions;

  if (kilitle) {
    const yeniPerms = mevcutPerms.remove([
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.SendMessagesInThreads,
      PermissionFlagsBits.CreatePublicThreads,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.AddReactions,
    ]);
    await everyone
      .setPermissions(yeniPerms, 'Weston Guard: Acil Durum Lockdown Aktif Edildi')
      .catch(() => {});

    if (guild.verificationLevel < GuildVerificationLevel.High) {
      await guild
        .setVerificationLevel(GuildVerificationLevel.High, 'Weston Guard: Lockdown doğrulaması')
        .catch(() => {});
    }
  } else {
    const yeniPerms = mevcutPerms.add([
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.SendMessagesInThreads,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.AddReactions,
    ]);
    await everyone
      .setPermissions(yeniPerms, 'Weston Guard: Lockdown Kaldırıldı')
      .catch(() => {});

    if (guild.verificationLevel === GuildVerificationLevel.High) {
      await guild
        .setVerificationLevel(GuildVerificationLevel.Low, 'Weston Guard: Lockdown kaldırıldı')
        .catch(() => {});
    }
  }
}

function anahtarSatiriOlustur({
  ikon,
  ad,
  detay,
  aktif,
  customId,
  devreDisi = false,
  aktifLabel = 'Kapat',
  kapaliLabel = 'Aktif Et',
  aktifEmoji = E.kapali,
  kapaliEmoji = E.acik,
  aktifStil = ButtonStyle.Secondary,
  kapaliStil = ButtonStyle.Secondary,
}) {
  const nokta = aktif ? E.greendot : E.reddot;
  const durum = aktif ? `Aktif` : `Kapalı`;
  const ek = detay ? ` • ${detay}` : '';

  return {
    metin: `${ikon} **${ad}**\n${nokta} ${durum}${ek}`,
    buton: {
      customId,
      label: aktif ? aktifLabel : kapaliLabel,
      emoji: aktif ? aktifEmoji : kapaliEmoji,
      style: aktif ? aktifStil : kapaliStil,
      disabled: devreDisi,
    },
  };
}

function panelGorunumuOlustur(guild, userId, ayar, client, devreDisi = false) {
  const yedek = getConfig(guild.id, 'guard_backup', null);
  const yedekBilgi = yedek?.createdAt
    ? `<t:${Math.floor(yedek.createdAt / 1000)}:R> (\`${yedek.roller?.length || 0}\` rol, \`${yedek.kanallar?.length || 0}\` kanal)`
    : '`Henüz yedek alınmadı`';

  const guvenliUyelerMetin =
    ayar.whitelistUsers.length > 0
      ? ayar.whitelistUsers.map((id) => `<@${id}>`).join(', ')
      : '`Sadece Sunucu Sahibi`';

  const guvenliRollerMetin =
    ayar.whitelistRoles.length > 0
      ? ayar.whitelistRoles.map((id) => `<@&${id}>`).join(', ')
      : '`Yok`';

  const korumaSatirlari = [
    anahtarSatiriOlustur({
      ikon: E.guard,
      ad: 'Genel Guard Kalkanı',
      detay: ayar.enabled ? '`Oto-Yedek: 6s`' : '`Pasif`',
      aktif: Boolean(ayar.enabled),
      customId: 'koruma:genel',
      devreDisi,
      aktifLabel: 'Kapat',
      kapaliLabel: 'Aktif Et',
      aktifEmoji: E.kapali,
      kapaliEmoji: E.acik,
      aktifStil: ButtonStyle.Danger,
      kapaliStil: ButtonStyle.Success,
    }),
    anahtarSatiriOlustur({
      ikon: E.staff,
      ad: 'Anti-Nuke Koruması',
      detay: `Kanal: \`${ayar.channelLimit}\` • Rol: \`${ayar.roleLimit}\` • Ban/Kick: \`${ayar.banKickLimit}\``,
      aktif: Boolean(ayar.antiNuke),
      customId: 'koruma:antinuke',
      devreDisi,
    }),
    anahtarSatiriOlustur({
      ikon: E.uyari,
      ad: 'Anti-Raid Koruması',
      detay: `\`${ayar.raidWindowSeconds}sn / ${ayar.raidJoinCount}+ üye\``,
      aktif: Boolean(ayar.antiRaid),
      customId: 'koruma:antiraid',
      devreDisi,
    }),
    anahtarSatiriOlustur({
      ikon: ayar.punishment === 'ban' ? E.ban2 : E.delete,
      ad: 'Saldırgan Ceza Modu',
      detay: ayar.punishment === 'ban' ? '`Kalıcı Ban`' : '`Tüm Rolleri Al`',
      aktif: ayar.punishment === 'ban',
      customId: 'koruma:ceza_tip',
      devreDisi,
      aktifLabel: 'Ceza: Rolleri Al',
      kapaliLabel: 'Ceza: Ban',
      aktifEmoji: E.delete,
      kapaliEmoji: E.ban2,
      aktifStil: ButtonStyle.Secondary,
      kapaliStil: ButtonStyle.Danger,
    }),
    anahtarSatiriOlustur({
      ikon: ayar.lockdownActive ? E.lock : E.unlock,
      ad: 'Acil Durum Lockdown',
      detay: ayar.lockdownActive ? '`SUNUCU KİLİTLİ`' : '`Normal`',
      aktif: Boolean(ayar.lockdownActive),
      customId: 'koruma:lockdown',
      devreDisi,
      aktifLabel: 'Kilidi Aç',
      kapaliLabel: 'Kilitle',
      aktifEmoji: E.unlock,
      kapaliEmoji: E.lock,
      aktifStil: ButtonStyle.Success,
      kapaliStil: ButtonStyle.Danger,
    }),
  ];

  const aksiyonSatirlari = [
    {
      metin: `${E.indir} **Sunucu Yedeği Al**\n${E.liste} Son Yedek: ${yedekBilgi}`,
      buton: {
        customId: 'koruma:yedek_al',
        label: 'Yedek Al',
        emoji: E.indir,
        style: ButtonStyle.Success,
        disabled: devreDisi,
      },
    },
    {
      metin: `${E.yenile} **Yedekten Eksikleri Kurtar**\n${E.info} Silinen rol, kategori ve kanalları geri kurar`,
      buton: {
        customId: 'koruma:yedek_yukle',
        label: 'Kurtar',
        emoji: E.yenile,
        style: ButtonStyle.Primary,
        disabled: devreDisi || !yedek?.createdAt,
      },
    },
    {
      metin: `${E.settings} **Koruma Limitleri**\n${E.zaman} Kanal: \`${ayar.channelLimit}\` • Rol: \`${ayar.roleLimit}\` • Ban/Kick: \`${ayar.banKickLimit}\` • Raid: \`${ayar.raidJoinCount}/${ayar.raidWindowSeconds}sn\``,
      buton: {
        customId: 'koruma:limit_modal',
        label: 'Düzenle',
        emoji: E.settings,
        style: ButtonStyle.Secondary,
        disabled: devreDisi,
      },
    },
    `• ${E.key} **Güvenli Üyeler:** ${guvenliUyelerMetin}`,
    `• ${E.perm} **Güvenli Roller:** ${guvenliRollerMetin}`,
  ];

  const userSelect = new UserSelectMenuBuilder()
    .setCustomId('koruma:wl_user')
    .setPlaceholder('Güvenli Listeye (Whitelist) Üye Ekle / Çıkar...')
    .setMinValues(0)
    .setMaxValues(10)
    .setDisabled(devreDisi);

  const roleSelect = new RoleSelectMenuBuilder()
    .setCustomId('koruma:wl_role')
    .setPlaceholder('Güvenli Listeye (Whitelist) Rol Ekle / Çıkar...')
    .setMinValues(0)
    .setMaxValues(5)
    .setDisabled(devreDisi);

  const kart = ui.kart({
    baslik: `${E.guard} ${guild.name} • Guard & Koruma Merkezi`,
    giris:
      `${E.developer} **Yönetici:** <@${userId}> • Sunucu sahibi (<@${guild.ownerId}>) ve whitelist muaftır.\n` +
      (!ayar.enabled
        ? `${E.uyari} **Durum:** Kalkan şu anda **kapalı**; aktif etmek için sağdaki **Aktif Et** butonuna bas.`
        : `${E.onay} **Durum:** Kalkan **aktif** ve sunucuyu izliyor.`),
    client,
    renk: ayar.lockdownActive
      ? ui.BRAND.cezali
      : ayar.enabled
        ? ui.BRAND.ok
        : ui.BRAND.err,
    bolumler: [
      {
        baslik: `${E.liste} Kalkan & Filtre Anahtarları`,
        cizgi: true,
        maddeler: korumaSatirlari,
      },
      {
        baslik: `${E.indir} Yedekleme, Kurtarma & Whitelist`,
        cizgi: true,
        maddeler: aksiyonSatirlari,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(userSelect),
      new ActionRowBuilder().addComponents(roleSelect),
    ],
  });

  return {
    components: [kart],
  };
}

async function korumaEtkilesimIsle(etkilesim) {
  if (!etkilesim.inGuild()) return false;
  const id = etkilesim.customId || '';
  if (!id.startsWith('koruma:')) return false;

  const ayar = korumaAyarGetir(etkilesim.guildId);
  const yetkiliMi =
    etkilesim.user.id === etkilesim.guild.ownerId ||
    ayar.whitelistUsers.includes(etkilesim.user.id);

  if (!yetkiliMi) {
    await etkilesim.reply(
      ui.kartErr(
        MODUL,
        'Guard ayarlarını yalnızca **Sunucu Sahibi** veya **Whitelist** üyeleri değiştirebilir.',
        true,
      ),
    );
    return true;
  }

  const parcalar = id.split(':');
  const aksiyon = parcalar[1];

  if (aksiyon === 'genel') {
    ayar.enabled = !ayar.enabled;
    setConfig(etkilesim.guildId, 'guard', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'antinuke') {
    ayar.antiNuke = !ayar.antiNuke;
    setConfig(etkilesim.guildId, 'guard', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'antiraid') {
    ayar.antiRaid = !ayar.antiRaid;
    setConfig(etkilesim.guildId, 'guard', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'ceza_tip') {
    ayar.punishment = ayar.punishment === 'ban' ? 'strip' : 'ban';
    setConfig(etkilesim.guildId, 'guard', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'lockdown') {
    ayar.lockdownActive = !ayar.lockdownActive;
    await sunucuLockdownUygula(etkilesim.guild, ayar.lockdownActive);
    setConfig(etkilesim.guildId, 'guard', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'wl_user') {
    ayar.whitelistUsers = etkilesim.values || [];
    setConfig(etkilesim.guildId, 'guard', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'wl_role') {
    ayar.whitelistRoles = etkilesim.values || [];
    setConfig(etkilesim.guildId, 'guard', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'yedek_al') {
    await etkilesim.deferUpdate();
    const yedek = await sunucuYedegiAl(etkilesim.guild);
    await etkilesim.editReply({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    await etkilesim.followUp(
      ui.kartOk(
        MODUL,
        `Sunucu yedeği başarıyla alındı (**${yedek.roller.length}** rol, **${yedek.kategoriler.length}** kategori, **${yedek.kanallar.length}** kanal).`,
        true,
      ),
    );
    return true;
  }

  if (aksiyon === 'yedek_yukle') {
    await etkilesim.deferUpdate();
    try {
      const sonuc = await yedektenGeriYukle(etkilesim.guild);
      await etkilesim.editReply({
        ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
        flags: [GIZLI, V2],
      });
      await etkilesim.followUp(
        ui.kartOk(
          MODUL,
          `Yedekten kurtarma tamamlandı: **${sonuc.kurulanRol}** rol (hiyerarşi hizalandı), **${sonuc.kurulanKategori}** kategori, **${sonuc.kurulanKanal}** kanal geri kuruldu.`,
          true,
        ),
      );
    } catch (err) {
      await etkilesim.followUp(ui.kartErr(MODUL, err.message, true));
    }
    return true;
  }

  if (aksiyon === 'limit_modal') {
    const kaynakMesajId = etkilesim.message?.id || '0';
    const modal = new ModalBuilder()
      .setCustomId(`koruma:modal:${kaynakMesajId}`)
      .setTitle('Guard Anti-Nuke & Anti-Raid Limitleri');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('channelLimit')
          .setLabel('10sn Kanal Silme/Açma Limiti (1-10)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(2)
          .setValue(String(ayar.channelLimit)),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('roleLimit')
          .setLabel('10sn Rol Silme/Açma/Yetki Limiti (1-10)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(2)
          .setValue(String(ayar.roleLimit)),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('banKickLimit')
          .setLabel('10sn Sağ Tık Ban/Kick Limiti (1-15)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(2)
          .setValue(String(ayar.banKickLimit)),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('raidAyar')
          .setLabel('Anti-Raid: Üye Sayısı | Saniye (örn: 8 | 15)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(15)
          .setValue(`${ayar.raidJoinCount} | ${ayar.raidWindowSeconds}`),
      ),
    );

    await etkilesim.showModal(modal);
    return true;
  }

  if (aksiyon === 'modal') {
    const kaynakMesajId = parcalar[2];
    const chLim = Number.parseInt(etkilesim.fields.getTextInputValue('channelLimit').trim(), 10);
    const rlLim = Number.parseInt(etkilesim.fields.getTextInputValue('roleLimit').trim(), 10);
    const bkLim = Number.parseInt(etkilesim.fields.getTextInputValue('banKickLimit').trim(), 10);
    const [raidUyeHam, raidSnHam] = etkilesim.fields
      .getTextInputValue('raidAyar')
      .split('|')
      .map((s) => s.trim());

    ayar.channelLimit = Number.isFinite(chLim) ? Math.min(10, Math.max(1, chLim)) : 2;
    ayar.roleLimit = Number.isFinite(rlLim) ? Math.min(10, Math.max(1, rlLim)) : 2;
    ayar.banKickLimit = Number.isFinite(bkLim) ? Math.min(15, Math.max(1, bkLim)) : 3;
    ayar.raidJoinCount = Math.min(50, Math.max(3, Number.parseInt(raidUyeHam, 10) || 8));
    ayar.raidWindowSeconds = Math.min(60, Math.max(5, Number.parseInt(raidSnHam, 10) || 15));

    setConfig(etkilesim.guildId, 'guard', ayar);

    const guncel = {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    };

    if (etkilesim.message) {
      await etkilesim.update(guncel);
    } else {
      if (kaynakMesajId && kaynakMesajId !== '0' && etkilesim.channel) {
        await etkilesim.channel.messages.edit(kaynakMesajId, guncel).catch(() => {});
      }
      await etkilesim.reply(ui.kartOk(MODUL, 'Guard limitleri güncellendi.', true));
    }
    return true;
  }

  return false;
}

module.exports = {
  category: 'guvenlik',
  etkilesimOneki: 'koruma:',
  etkilesimIsle: korumaEtkilesimIsle,
  korumaAyarGetir,
  guvenliMi,
  sunucuYedegiAl,
  yedektenGeriYukle,
  sunucuLockdownUygula,
  korumaEtkilesimIsle,
  VARSAYILAN_KORUMA,
  data: new SlashCommandBuilder()
    .setName('koruma')
    .setDescription('Anti-Nuke, Anti-Raid, Lockdown ve Sunucu Yedekleme/Kurtarma panelini açar')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),

  async execute(etkilesim) {
    const ayar = korumaAyarGetir(etkilesim.guildId);
    const yetkiliMi =
      etkilesim.user.id === etkilesim.guild.ownerId ||
      ayar.whitelistUsers.includes(etkilesim.user.id);

    if (!yetkiliMi) {
      return etkilesim.reply(
        ui.kartErr(
          MODUL,
          'Bu paneli yalnızca **Sunucu Sahibi** veya **Whitelist** üyeleri açabilir.',
          true,
        ),
      );
    }

    return etkilesim.reply({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
  },
};
