// src/commands/kullanıcıbilgi.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  UserFlags,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Kullanıcı Bilgi';
const V2 = ui.V2_FLAG;
const GIZLI = MessageFlags.Ephemeral;

const DURUM_METIN = {
  online: 'Çevrimiçi',
  idle: 'Boşta',
  dnd: 'Rahatsız Etmeyin',
  offline: 'Çevrimdışı / Görünmez',
};

const ROZET_HARITASI = [
  [UserFlags.Staff, 'Discord Personeli'],
  [UserFlags.Partner, 'Partner Sunucu Sahibi'],
  [UserFlags.Hypesquad, 'HypeSquad Etkinlikleri'],
  [UserFlags.BugHunterLevel1, 'Bug Avcısı (Seviye 1)'],
  [UserFlags.HypeSquadOnlineHouse1, 'HypeSquad Bravery'],
  [UserFlags.HypesquadOnlineHouse2, 'HypeSquad Brilliance'],
  [UserFlags.HypesquadOnlineHouse3, 'HypeSquad Balance'],
  [UserFlags.PremiumEarlySupporter, 'Erken Destekçi'],
  [UserFlags.BugHunterLevel2, 'Bug Avcısı (Seviye 2)'],
  [UserFlags.VerifiedDeveloper, 'Doğrulanmış Erken Bot Geliştiricisi'],
  [UserFlags.CertifiedModerator, 'Moderasyon Programı Mezunu'],
  [UserFlags.ActiveDeveloper, 'Aktif Geliştirici'],
].filter(([bit]) => bit !== undefined && bit !== null);

const aktifOturumlar = new Map();

function kullaniciRozetleriniAl(user) {
  const flags = user.flags || user.publicFlags;
  if (!flags || typeof flags.has !== 'function') return [];
  return ROZET_HARITASI
    .filter(([bit]) => {
      try {
        return flags.has(bit);
      } catch {
        return false;
      }
    })
    .map(([, etiket]) => etiket);
}

function kritikIzinleriAl(member) {
  if (!member?.permissions) return [];
  const p = member.permissions;
  if (p.has(PermissionFlagsBits.Administrator)) return ['Yönetici (Administrator)'];

  const list = [];
  if (p.has(PermissionFlagsBits.ManageGuild)) list.push('Sunucuyu Yönet');
  if (p.has(PermissionFlagsBits.ManageRoles)) list.push('Rolleri Yönet');
  if (p.has(PermissionFlagsBits.ManageChannels)) list.push('Kanalları Yönet');
  if (p.has(PermissionFlagsBits.BanMembers)) list.push('Üye Yasakla');
  if (p.has(PermissionFlagsBits.KickMembers)) list.push('Üye At');
  if (p.has(PermissionFlagsBits.ModerateMembers)) list.push('Üyelere Zaman Aşımı Uygula');
  if (p.has(PermissionFlagsBits.ManageMessages)) list.push('Mesajları Yönet');
  if (p.has(PermissionFlagsBits.MentionEveryone)) list.push('@everyone Bahset');
  return list;
}

function veriPaketiniHazirla(guild, user, member) {
  const globalAvatarPng = user.displayAvatarURL({ size: 1024, extension: 'png' });
  const globalAvatarGif = user.avatar?.startsWith('a_')
    ? user.displayAvatarURL({ size: 1024, extension: 'gif' })
    : null;

  const guildAvatarPng = member?.avatar
    ? member.displayAvatarURL({ size: 1024, extension: 'png' })
    : null;
  const guildAvatarGif = member?.avatar?.startsWith('a_')
    ? member.displayAvatarURL({ size: 1024, extension: 'gif' })
    : null;

  const activeAvatarUrl = guildAvatarGif || guildAvatarPng || globalAvatarGif || globalAvatarPng;
  const bannerPng = user.bannerURL({ size: 1024, extension: 'png' });
  const bannerGif = user.banner?.startsWith('a_')
    ? user.bannerURL({ size: 1024, extension: 'gif' })
    : null;
  const activeBannerUrl = bannerGif || bannerPng;

  const createdUnix = Math.floor(user.createdTimestamp / 1000);
  const joinedUnix = member?.joinedTimestamp ? Math.floor(member.joinedTimestamp / 1000) : null;
  const boostUnix = member?.premiumSinceTimestamp
    ? Math.floor(member.premiumSinceTimestamp / 1000)
    : null;

  const rozetler = kullaniciRozetleriniAl(user);
  const kritikIzinler = kritikIzinleriAl(member);

  const roles = member
    ? member.roles.cache
        .filter((r) => r.id !== guild.id)
        .sort((a, b) => b.position - a.position)
        .map((r) => `<@&${r.id}>`)
    : [];

  const rolesText = roles.length
    ? roles.slice(0, 22).join(', ') + (roles.length > 22 ? ` *+${roles.length - 22} rol daha*` : '')
    : '`Yok`';

  const highestRole =
    member?.roles?.highest && member.roles.highest.id !== guild.id
      ? member.roles.highest
      : null;

  const displayHex =
    member?.displayHexColor && member.displayHexColor !== '#000000'
      ? member.displayHexColor.toUpperCase()
      : 'Varsayılan';

  const timeoutUnix = member?.communicationDisabledUntilTimestamp
    ? Math.floor(member.communicationDisabledUntilTimestamp / 1000)
    : null;

  const presenceStatus = member?.presence?.status
    ? DURUM_METIN[member.presence.status] || member.presence.status
    : 'Bilinmiyor / Kapalı';

  const customActivity = member?.presence?.activities?.find((a) => a.type === 4);
  const otherActivity = member?.presence?.activities?.find((a) => a.type !== 4);

  let voiceText = '`Bağlı değil`';
  if (member?.voice?.channelId) {
    const voiceFlags = [];
    if (member.voice.serverMute) voiceFlags.push('Sunucu Susturmalı');
    if (member.voice.serverDeaf) voiceFlags.push('Sunucu Sağırlaştırılmış');
    if (member.voice.selfMute) voiceFlags.push('Mikrofon Kapalı');
    if (member.voice.selfDeaf) voiceFlags.push('Kulaklık Kapalı');
    if (member.voice.streaming) voiceFlags.push('Yayın Açık');
    voiceText = `<#${member.voice.channelId}>${voiceFlags.length ? ` (${voiceFlags.join(' • ')})` : ''}`;
  }

  const gorselSatirlari = [
    `• ${E.link} **Genel Avatar (PNG):** [Aç](${globalAvatarPng})${globalAvatarGif ? ` • [GIF](${globalAvatarGif})` : ''}`,
    guildAvatarPng
      ? `• ${E.member} **Sunucu Özel Avatarı:** [Aç](${guildAvatarGif || guildAvatarPng})`
      : `• ${E.member} **Sunucu Özel Avatarı:** \`Yok\``,
    activeBannerUrl
      ? `• ${E.info} **Profil Bannerı (${bannerGif ? 'GIF' : 'PNG'}):** [Aç](${activeBannerUrl})`
      : `• ${E.info} **Profil Bannerı:** \`Yok\``,
  ];

  const durumSatirlari = [
    `• ${E.info} **Çevrimiçi Durumu:** \`${presenceStatus}\``,
    customActivity ? `• ${E.liste} **Özel Durum:** ${customActivity.state || 'Aktif'}` : null,
    otherActivity ? `• ${E.bot} **Aktivite:** \`${otherActivity.name}\`` : null,
    timeoutUnix && member.communicationDisabledUntilTimestamp > Date.now()
      ? `• ${E.mute} **Zaman Aşımı:** <t:${timeoutUnix}:R> biter`
      : `• ${E.mute} **Zaman Aşımı:** \`Aktif değil\``,
    `• ${E.ses} **Ses Kanalı:** ${voiceText}`,
  ].filter(Boolean);

  return {
    globalAvatarPng,
    globalAvatarGif,
    guildAvatarPng,
    guildAvatarGif,
    activeAvatarUrl,
    activeBannerUrl,
    createdUnix,
    joinedUnix,
    boostUnix,
    rozetler,
    kritikIzinler,
    roles,
    rolesText,
    highestRole,
    displayHex,
    gorselSatirlari,
    durumSatirlari,
  };
}

function gorunumOlustur(interaction, user, member, paket, sayfa = 'genel', devreDisi = false) {
  const bolumler = [];

  if (sayfa === 'genel') {
    bolumler.push(
      {
        baslik: `${E.member} Kimlik & Profil`,
        cizgi: true,
        maddeler: [
          `• **Görünen Ad:** \`${user.globalName || user.username}\` • **Renk Kodu:** \`${paket.displayHex}\``,
          `• **Sunucu Takma Adı:** ${member?.nickname ? `\`${member.nickname}\`` : '`Yok`'} • **Hesap Türü:** ${user.bot ? '`Bot Hesabı`' : '`Standart Kullanıcı`'}`,
        ],
      },
      {
        baslik: `${E.tarih} Zaman Çizelgesi`,
        cizgi: true,
        maddeler: [
          `• **Hesap Kuruluş:** <t:${paket.createdUnix}:D> (<t:${paket.createdUnix}:R>)`,
          paket.joinedUnix
            ? `• **Sunucuya Katılım:** <t:${paket.joinedUnix}:D> (<t:${paket.joinedUnix}:R>)`
            : '• **Sunucuya Katılım:** `Sunucuda bulunmuyor`',
          paket.boostUnix
            ? `• **Sunucu Boost:** <t:${paket.boostUnix}:D> (<t:${paket.boostUnix}:R>)`
            : '• **Sunucu Boost:** `Boost yapmıyor`',
        ],
      },
      {
        baslik: `${E.info} Durum, Ses & Moderasyon`,
        cizgi: true,
        maddeler: paket.durumSatirlari,
      },
    );
  } else if (sayfa === 'roller') {
    bolumler.push(
      {
        baslik: `${E.ses} Rol Bilgileri (${paket.roles.length})`,
        cizgi: true,
        maddeler: [
          `• **En Yüksek Rol:** ${paket.highestRole ? `<@&${paket.highestRole.id}>` : '`Yok`'}`,
          `• **Roller:** ${paket.rolesText}`,
        ],
      },
      {
        baslik: `${E.uyari} Kritik Yetkiler`,
        cizgi: true,
        maddeler: [
          `• ${
            paket.kritikIzinler.length
              ? paket.kritikIzinler.map((i) => `\`${i}\``).join(' • ')
              : '`Standart üye izinleri`'
          }`,
        ],
      },
    );
  } else if (sayfa === 'baglantilar') {
    bolumler.push(
      {
        baslik: `${E.list} Hesap Rozetleri (${paket.rozetler.length})`,
        cizgi: true,
        maddeler: [
          `• ${
            paket.rozetler.length
              ? paket.rozetler.map((r) => `\`${r}\``).join(' • ')
              : '`Kayıtlı rozet yok`'
          }`,
        ],
      },
      {
        baslik: `${E.link} Görsel Bağlantıları`,
        cizgi: true,
        maddeler: paket.gorselSatirlari,
      },
    );
  } else if (sayfa === 'gorseller') {
    bolumler.push({
      baslik: `${E.link} Avatar & Banner Bağlantıları`,
      cizgi: true,
      maddeler: [
        ...paket.gorselSatirlari,
        paket.activeAvatarUrl ? `• ${E.member} **Aktif Avatar Önizleme:** [Bağlantıyı Aç](${paket.activeAvatarUrl})` : null,
        paket.activeBannerUrl ? `• ${E.info} **Aktif Banner Önizleme:** [Bağlantıyı Aç](${paket.activeBannerUrl})` : null,
      ].filter(Boolean),
    });
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`kbilgi:menu:${interaction.id}`)
    .setPlaceholder('Görüntülemek istediğin bilgi bölümünü seç...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Genel & Profil Bilgileri',
        description: 'Kimlik, tarihler, durum, ses kanalı ve zaman aşımı',
        value: 'genel',
        emoji: E.member,
        default: sayfa === 'genel',
      },
      {
        label: 'Roller & Kritik Yetkiler',
        description: 'En yüksek rol, tüm roller ve önemli sunucu izinleri',
        value: 'roller',
        emoji: E.list,
        default: sayfa === 'roller',
      },
      {
        label: 'Rozetler & Bağlantılar',
        description: 'Profil rozetleri ile avatar/banner linkleri',
        value: 'baglantilar',
        emoji: E.link,
        default: sayfa === 'baglantilar',
      },
      {
        label: 'Avatar & Banner Görseli',
        description: 'Büyük boy avatar ve varsa profil banner görüntüsü',
        value: 'gorseller',
        emoji: E.info,
        default: sayfa === 'gorseller',
      },
    ]);

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`kbilgi:btn:genel:${interaction.id}`)
      .setLabel('Genel')
      .setEmoji(E.member)
      .setStyle(sayfa === 'genel' ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(devreDisi || sayfa === 'genel'),
    new ButtonBuilder()
      .setCustomId(`kbilgi:btn:roller:${interaction.id}`)
      .setLabel('Roller')
      .setEmoji(E.list)
      .setStyle(sayfa === 'roller' ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(devreDisi || sayfa === 'roller'),
    new ButtonBuilder()
      .setCustomId(`kbilgi:btn:baglantilar:${interaction.id}`)
      .setLabel('Bağlantılar')
      .setEmoji(E.link)
      .setStyle(sayfa === 'baglantilar' ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(devreDisi || sayfa === 'baglantilar'),
    new ButtonBuilder()
      .setCustomId(`kbilgi:btn:gorseller:${interaction.id}`)
      .setLabel('Görseller')
      .setEmoji(E.info)
      .setStyle(sayfa === 'gorseller' ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(devreDisi || sayfa === 'gorseller'),
  );

  const kart = ui.kart({
    baslik: `${user.bot ? E.bot : E.member} ${user.globalName || user.username} • Kullanıcı Bilgi Merkezi`,
    giris: `${user} (\`@${user.username}\`) • **ID:** \`${user.id}\``,
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • İsteyen: ${interaction.user.tag}`,
    bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), butonSatiri],
  });

  return {
    components: [kart],
    flags: V2,
  };
}

async function kbilgiEtkilesimIsle(etkilesim) {
  const id = etkilesim.customId || '';
  if (!id.startsWith('kbilgi:')) return false;

  const parcalar = id.split(':');
  const etkilesimKaynagiId = parcalar[parcalar.length - 1];
  const oturum = aktifOturumlar.get(etkilesimKaynagiId);

  if (!oturum) return false;

  if (etkilesim.user.id !== oturum.isteyenId) {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim.reply({
        ...ui.kartWarn(MODUL, 'Bu bilgi panelini yalnızca komutu kullanan kişi yönetebilir.', true),
        flags: [GIZLI, V2],
      }).catch(() => {});
    }
    return true;
  }

  let yeniSayfa = oturum.aktifSayfa;
  if (etkilesim.isStringSelectMenu()) {
    yeniSayfa = etkilesim.values[0];
  } else if (etkilesim.isButton() && parcalar[2]) {
    yeniSayfa = parcalar[2];
  }

  oturum.aktifSayfa = yeniSayfa;
  aktifOturumlar.set(etkilesimKaynagiId, oturum);

  if (!etkilesim.replied && !etkilesim.deferred) {
    await etkilesim
      .update(
        gorunumOlustur(
          oturum.interaction,
          oturum.user,
          oturum.member,
          oturum.paket,
          oturum.aktifSayfa,
          false,
        ),
      )
      .catch((err) => {
        if (err?.code !== 10062 && err?.code !== 40060) throw err;
      });
  }

  return true;
}

module.exports = {
  category: 'kullanici',
  etkilesimOneki: 'kbilgi:',
  etkilesimIsle: kbilgiEtkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('kullanıcıbilgi')
    .setDescription('Seçilen kullanıcının veya senin detaylı profil ve sunucu bilgilerini menüyle gösterir.')
    .addUserOption((option) =>
      option
        .setName('kullanici')
        .setDescription('Bilgileri görüntülenecek kullanıcı (boş bırakılırsa kendin)')
        .setRequired(false),
    ),

  async execute(interaction) {
    const guild = interaction.guild;
    if (!guild) {
      return interaction.reply({
        ...ui.kartWarn(MODUL, 'Bu komut yalnızca sunucu içinde kullanılabilir.', true),
        flags: [GIZLI, V2],
      });
    }

    await interaction.deferReply();

    const targetUserOption = interaction.options.getUser('kullanici') || interaction.user;

    let user;
    try {
      user = await interaction.client.users.fetch(targetUserOption.id, { force: true });
    } catch {
      user = targetUserOption;
    }

    let member = null;
    try {
      member = await guild.members.fetch({ user: user.id, force: true });
    } catch {
      member = guild.members.cache.get(user.id) || null;
    }

    const paket = veriPaketiniHazirla(guild, user, member);
    const aktifSayfa = 'genel';

    aktifOturumlar.set(interaction.id, {
      interaction,
      user,
      member,
      paket,
      aktifSayfa,
      isteyenId: interaction.user.id,
    });

    setTimeout(() => {
      aktifOturumlar.delete(interaction.id);
    }, 180_000);

    const mesaj = await interaction.editReply(
      gorunumOlustur(interaction, user, member, paket, aktifSayfa, false),
    );

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) =>
        (i.customId === `kbilgi:menu:${interaction.id}` ||
          (i.customId.startsWith('kbilgi:btn:') && i.customId.endsWith(`:${interaction.id}`))) &&
        i.user.id === interaction.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.replied || i.deferred) return;

        if (i.isStringSelectMenu()) {
          aktifOturumlar.get(interaction.id) && (aktifOturumlar.get(interaction.id).aktifSayfa = i.values[0]);
        } else if (i.isButton()) {
          const parcalar = i.customId.split(':');
          if (parcalar[2] && aktifOturumlar.get(interaction.id)) {
            aktifOturumlar.get(interaction.id).aktifSayfa = parcalar[2];
          }
        }

        const guncelSayfa = aktifOturumlar.get(interaction.id)?.aktifSayfa || 'genel';
        await i
          .update(gorunumOlustur(interaction, user, member, paket, guncelSayfa, false))
          .catch((err) => {
            if (err?.code !== 10062 && err?.code !== 40060) throw err;
          });
      } catch (err) {
        console.error('[kullanicibilgi] etkileşim hatası:', err);
      }
    });

    toplayici.on('end', () => {
      const sonSayfa = aktifOturumlar.get(interaction.id)?.aktifSayfa || 'genel';
      aktifOturumlar.delete(interaction.id);
      interaction
        .editReply(gorunumOlustur(interaction, user, member, paket, sonSayfa, true))
        .catch(() => {});
    });
  },
};