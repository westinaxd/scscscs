// src/commands/sunucubilgi.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonStyle,
  GuildVerificationLevel,
  GuildExplicitContentFilter,
  GuildMFALevel,
  GuildPremiumTier,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Sunucu Bilgi';
const V2 = ui.V2_FLAG;
const GIZLI = MessageFlags.Ephemeral;

const DOGRULAMA_METIN = {
  [GuildVerificationLevel.None]: 'Yok (Sınırsız)',
  [GuildVerificationLevel.Low]: 'Düşük (E-posta doğrulanmış)',
  [GuildVerificationLevel.Medium]: 'Orta (5 dk+ Discord hesabı)',
  [GuildVerificationLevel.High]: 'Yüksek (10 dk+ sunucu üyeliği)',
  [GuildVerificationLevel.VeryHigh]: 'Çok Yüksek (Telefon doğrulanmış)',
};

const FILTRE_METIN = {
  [GuildExplicitContentFilter.Disabled]: 'Kapalı',
  [GuildExplicitContentFilter.MembersWithoutRoles]: 'Rolsüz üyeler taranır',
  [GuildExplicitContentFilter.AllMembers]: 'Tüm üyeler taranır',
};

const MFA_METIN = {
  [GuildMFALevel.None]: 'Kapalı',
  [GuildMFALevel.Elevated]: 'Açık (2FA Zorunlu)',
};

const BOOST_SEVIYE_METIN = {
  [GuildPremiumTier.None]: 'Seviye 0',
  [GuildPremiumTier.Tier1]: 'Seviye 1',
  [GuildPremiumTier.Tier2]: 'Seviye 2',
  [GuildPremiumTier.Tier3]: 'Seviye 3',
};

const FEATURE_ETIKET = {
  ANIMATED_BANNER: 'Hareketli Banner',
  ANIMATED_ICON: 'Hareketli İkon',
  BANNER: 'Sunucu Bannerı',
  COMMUNITY: 'Topluluk Sunucusu',
  DISCOVERABLE: 'Keşfet Açık',
  FEATURABLE: 'Öne Çıkarılabilir',
  INVITE_SPLASH: 'Davet Arka Planı',
  MEMBER_VERIFICATION_GATE_ENABLED: 'Üyelik Kural Onayı',
  PREVIEW_ENABLED: 'Önizleme Açık',
  VANITY_URL: 'Özel Davet URL',
  VERIFIED: 'Doğrulanmış Sunucu',
  PARTNERED: 'Partner Sunucu',
  ROLE_ICONS: 'Rol İkonları',
  TICKETED_EVENTS_ENABLED: 'Biletli Etkinlikler',
  RELAY_ENABLED: 'Aktarım (Relay)',
};

const aktifOturumlar = new Map();

async function sunucuPaketiniHazirla(guild) {
  try {
    await guild.fetch();
    if (guild.memberCount <= 2500) {
      await guild.members.fetch().catch(() => null);
    }
  } catch {
    // Cache verisi ile devam edilir
  }

  const members = guild.members.cache;
  const botCount = members.size ? members.filter((m) => m.user.bot).size : 0;
  const humanCount = members.size
    ? Math.max(0, guild.memberCount - botCount)
    : guild.memberCount;
  const onlineCount = members.size
    ? members.filter((m) => !m.user.bot && m.presence && m.presence.status !== 'offline').size
    : 0;

  const channels = guild.channels.cache;
  const textChannels = channels.filter(
    (c) => c.isTextBased() && !c.isThread() && !c.isVoiceBased(),
  ).size;
  const voiceChannels = channels.filter((c) => c.isVoiceBased()).size;
  const categoryChannels = channels.filter((c) => c.type === 4).size;
  const threadChannels = channels.filter((c) => c.isThread()).size;

  const roleCount = Math.max(0, guild.roles.cache.size - 1);
  const emojiCount = guild.emojis.cache.size;
  const stickerCount = guild.stickers.cache.size;

  const iconUrl = guild.iconURL({ size: 4096, extension: 'png' });
  const iconGifUrl = guild.icon?.startsWith('a_')
    ? guild.iconURL({ size: 4096, extension: 'gif' })
    : null;

  const bannerUrl = guild.bannerURL({ size: 4096, extension: 'png' });
  const bannerGifUrl = guild.banner?.startsWith('a_')
    ? guild.bannerURL({ size: 4096, extension: 'gif' })
    : null;

  const splashUrl =
    guild.splashURL({ size: 4096, extension: 'png' }) ||
    guild.discoverySplashURL({ size: 4096, extension: 'png' });

  const gorselSatirlari = [];
  if (iconUrl) {
    gorselSatirlari.push(
      `• ${E.linkk} **Logo (4K PNG):** [Aç](${iconUrl})${iconGifUrl ? ` • [GIF](${iconGifUrl})` : ''}`,
    );
  } else {
    gorselSatirlari.push(`• ${E.linkk} **Logo:** \`Yok\``);
  }

  if (bannerUrl) {
    gorselSatirlari.push(
      `• ${E.photo} **Banner (4K PNG):** [Aç](${bannerUrl})${bannerGifUrl ? ` • [GIF](${bannerGifUrl})` : ''}`,
    );
  } else {
    gorselSatirlari.push(`• ${E.photo} **Banner:** \`Yok\``);
  }

  if (splashUrl) {
    gorselSatirlari.push(`• ${E.discover} **Davet / Keşfet Görseli:** [Aç](${splashUrl})`);
  } else {
    gorselSatirlari.push(`• ${E.discover} **Davet / Keşfet Görseli:** \`Yok\``);
  }

  const features = (guild.features || []).map((f) => FEATURE_ETIKET[f]).filter(Boolean);
  const createdUnix = Math.floor(guild.createdTimestamp / 1000);

  return {
    botCount,
    humanCount,
    onlineCount,
    hasMembersCache: Boolean(members.size),
    textChannels,
    voiceChannels,
    categoryChannels,
    threadChannels,
    roleCount,
    emojiCount,
    stickerCount,
    iconUrl,
    iconGifUrl,
    bannerUrl,
    bannerGifUrl,
    splashUrl,
    gorselSatirlari,
    features,
    createdUnix,
  };
}

function gorunumOlustur(interaction, guild, paket, sayfa = 'genel', devreDisi = false) {
  const bolumler = [];

  if (sayfa === 'genel') {
    bolumler.push(
      {
        baslik: `${E.server} Genel Bilgiler`,
        cizgi: true,
        maddeler: [
          `• ${E.etiket} **Sunucu Adı:** \`${guild.name}\` • ${E.kod} **ID:** \`${guild.id}\``,
          `• ${E.mabetoldtac} **Taç Sahibi:** <@${guild.ownerId}> (\`${guild.ownerId}\`)`,
          `• ${E.tarih} **Kuruluş:** <t:${paket.createdUnix}:D> (<t:${paket.createdUnix}:R>)`,
          guild.vanityURLCode
            ? `• ${E.linkk} **Özel URL:** \`discord.gg/${guild.vanityURLCode}\` (\`${guild.vanityURLUses ?? 0}\` kullanım)`
            : `• ${E.linkk} **Özel URL:** \`Yok\``,
        ],
      },
      {
        baslik: `${E.member} Üye & Boost`,
        cizgi: true,
        maddeler: [
          `• **Toplam Üye:** \`${guild.memberCount}\` • **Üye / Bot:** \`${paket.humanCount}\` üye • \`${paket.botCount}\` bot`,
          paket.hasMembersCache
            ? `• ${E.greendot} **Aktif Durum (Cache):** \`${paket.onlineCount}\` çevrimiçi`
            : `• ${E.sleepptime} **Aktif Durum:** \`Presence verisi kapalı\``,
          `• ${E.boost} **Boost:** \`${BOOST_SEVIYE_METIN[guild.premiumTier] ?? 'Bilinmiyor'}\` (\`${guild.premiumSubscriptionCount ?? 0}\` boost)`,
        ],
      },
      {
        baslik: `${E.kanal} Kanallar & Varlıklar`,
        cizgi: true,
        maddeler: [
          `• **Metin / Ses:** \`${paket.textChannels}\` / \`${paket.voiceChannels}\` • **Kategori / Konu:** \`${paket.categoryChannels}\` / \`${paket.threadChannels}\``,
          `• ${E.roleadd} **Roller:** \`${paket.roleCount}\` • **Emoji / Çıkartma:** \`${paket.emojiCount}\` / \`${paket.stickerCount}\``,
        ],
      },
    );
  } else if (sayfa === 'guvenlik') {
    bolumler.push(
      {
        baslik: `${E.guard} Güvenlik & Sunucu Ayarları`,
        cizgi: true,
        maddeler: [
          `• ${E.perm} **Doğrulama:** \`${DOGRULAMA_METIN[guild.verificationLevel] ?? 'Bilinmiyor'}\``,
          `• ${E.photo} **Medya Filtresi:** \`${FILTRE_METIN[guild.explicitContentFilter] ?? 'Bilinmiyor'}\``,
          `• ${E.key} **Yönetici 2FA:** \`${MFA_METIN[guild.mfaLevel] ?? 'Bilinmiyor'}\``,
          `• ${E.ses} **AFK Kanalı:** ${
            guild.afkChannel
              ? `<#${guild.afkChannel.id}> (\`${guild.afkTimeout / 60} dk\`)`
              : '`Yok`'
          }`,
        ],
      },
      {
        baslik: `${E.settings} Aktif Sunucu Özellikleri (${paket.features.length})`,
        cizgi: true,
        maddeler: [
          paket.features.length > 0
            ? `• ${paket.features.map((x) => `\`${x}\``).join(' • ')}`
            : '• `Aktif ek sunucu özelliği bulunmuyor`',
        ],
      },
    );
  } else if (sayfa === 'gorseller') {
    bolumler.push(
      {
        baslik: `${E.photo} Görseller & Bağlantılar`,
        cizgi: true,
        maddeler: paket.gorselSatirlari,
      },
      {
        baslik: `${E.settings} Aktif Sunucu Özellikleri (${paket.features.length})`,
        cizgi: true,
        maddeler: [
          paket.features.length > 0
            ? `• ${paket.features.map((x) => `\`${x}\``).join(' • ')}`
            : '• `Aktif ek sunucu özelliği bulunmuyor`',
        ],
      },
    );
  }

  const butonSatiri = new ActionRowBuilder().addComponents(
    ui.butonOlustur({
      customId: `sbilgi:btn:genel:${interaction.id}`,
      label: 'Genel & Üye',
      emoji: E.server,
      style: sayfa === 'genel' ? ButtonStyle.Primary : ButtonStyle.Secondary,
      disabled: devreDisi || sayfa === 'genel',
    }),
    ui.butonOlustur({
      customId: `sbilgi:btn:guvenlik:${interaction.id}`,
      label: 'Güvenlik & Özellikler',
      emoji: E.guard,
      style: sayfa === 'guvenlik' ? ButtonStyle.Primary : ButtonStyle.Secondary,
      disabled: devreDisi || sayfa === 'guvenlik',
    }),
    ui.butonOlustur({
      customId: `sbilgi:btn:gorseller:${interaction.id}`,
      label: 'Görseller',
      emoji: E.photo,
      style: sayfa === 'gorseller' ? ButtonStyle.Primary : ButtonStyle.Secondary,
      disabled: devreDisi || sayfa === 'gorseller',
    }),
  );

  const kart = ui.kart({
    baslik: `${E.server} ${guild.name} • Sunucu Bilgi Merkezi`,
    giris: `${E.member} **Toplam Üye:** \`${guild.memberCount}\` • ${E.kanal} **Kanal:** \`${guild.channels.cache.size}\` • ${E.kod} **ID:** \`${guild.id}\``,
    gorselUrl: paket.iconUrl || undefined,
    fotoUrl: sayfa === 'gorseller' ? (paket.bannerUrl || paket.splashUrl || undefined) : undefined,
    client: interaction.client,
    renk: ui.BRAND.color,
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • İsteyen: ${interaction.user.tag}`,
    bilesenSatirlari: [butonSatiri],
  });

  return {
    components: [kart],
    flags: V2,
  };
}

async function sbilgiEtkilesimIsle(etkilesim) {
  if (!etkilesim.isButton?.()) return false;
  const id = etkilesim.customId || '';
  if (!id.startsWith('sbilgi:btn:')) return false;

  const parcalar = id.split(':');
  const hedefSayfa = parcalar[2];
  const etkilesimKaynagiId = parcalar[3];
  const oturum = aktifOturumlar.get(etkilesimKaynagiId);

  if (!oturum) return false;

  if (etkilesim.user.id !== oturum.isteyenId) {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .reply(
          ui.kartWarn(
            MODUL,
            'Bu sunucu bilgi panelini yalnızca komutu kullanan kişi yönetebilir.',
            true,
          ),
        )
        .catch(() => {});
    }
    return true;
  }

  if (hedefSayfa) {
    oturum.aktifSayfa = hedefSayfa;
    aktifOturumlar.set(etkilesimKaynagiId, oturum);
  }

  if (!etkilesim.replied && !etkilesim.deferred) {
    await etkilesim
      .update(
        gorunumOlustur(
          oturum.interaction,
          oturum.guild,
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
  category: 'sunucu',
  etkilesimOneki: 'sbilgi:',
  etkilesimIsle: sbilgiEtkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('sunucubilgi')
    .setDescription('Sunucunun logo, banner, üye, kanal, güvenlik ve teknik bilgilerini gösterir.'),

  async execute(interaction) {
    const guild = interaction.guild;
    if (!guild) {
      return interaction.reply(
        ui.kartWarn(MODUL, 'Bu komut yalnızca sunucu içinde kullanılabilir.', true),
      );
    }

    await interaction.deferReply();

    const paket = await sunucuPaketiniHazirla(guild);
    const aktifSayfa = 'genel';

    aktifOturumlar.set(interaction.id, {
      interaction,
      guild,
      paket,
      aktifSayfa,
      isteyenId: interaction.user.id,
    });

    const zamanlayici = setTimeout(() => {
      aktifOturumlar.delete(interaction.id);
    }, 180_000);
    zamanlayici.unref?.();

    const mesaj = await interaction.editReply(
      gorunumOlustur(interaction, guild, paket, aktifSayfa, false),
    );

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) =>
        i.customId.startsWith('sbilgi:btn:') &&
        i.customId.endsWith(`:${interaction.id}`) &&
        i.user.id === interaction.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.replied || i.deferred) return;
        const parcalar = i.customId.split(':');
        const oturum = aktifOturumlar.get(interaction.id);
        if (parcalar[2] && oturum) {
          oturum.aktifSayfa = parcalar[2];
        }
        const guncelSayfa = oturum?.aktifSayfa || 'genel';
        await i
          .update(gorunumOlustur(interaction, guild, paket, guncelSayfa, false))
          .catch((err) => {
            if (err?.code !== 10062 && err?.code !== 40060) throw err;
          });
      } catch (err) {
        console.error('[sunucubilgi] etkileşim hatası:', err);
      }
    });

    toplayici.on('end', () => {
      const sonSayfa = aktifOturumlar.get(interaction.id)?.aktifSayfa || 'genel';
      aktifOturumlar.delete(interaction.id);
      interaction
        .editReply(gorunumOlustur(interaction, guild, paket, sonSayfa, true))
        .catch(() => {});
    });
  },
};
