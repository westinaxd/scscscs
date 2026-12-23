// src/commands/automod.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ButtonStyle,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../database');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'AutoMod';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

const VARSAYILAN_AUTOMOD = {
  enabled: false,
  inviteBlock: true,
  allLinksBlock: false,
  profanityBlock: true,
  spamBlock: true,
  capsBlock: false,
  mentionBlock: true,
  mentionLimit: 5,
  capsRatio: 70,
  warnTimeoutMinutes: 0,
  escalateAfterWarns: 3,
  exemptRoleIds: [],
  exemptChannelIds: [],
  extraBadWords: [],
  allowedDomains: [],
};

function automodAyarGetir(guildId) {
  const kayitli = getConfig(guildId, 'automod', {});
  const merged = {
    ...VARSAYILAN_AUTOMOD,
    ...(kayitli && typeof kayitli === 'object' ? kayitli : {}),
  };

  merged.enabled = Boolean(merged.enabled);
  merged.exemptRoleIds = Array.isArray(merged.exemptRoleIds) ? merged.exemptRoleIds.slice(0, 10) : [];
  merged.exemptChannelIds = Array.isArray(merged.exemptChannelIds) ? merged.exemptChannelIds.slice(0, 10) : [];
  merged.extraBadWords = Array.isArray(merged.extraBadWords) ? merged.extraBadWords.slice(0, 100) : [];
  merged.allowedDomains = Array.isArray(merged.allowedDomains) ? merged.allowedDomains.slice(0, 50) : [];

  const dk = Number(merged.warnTimeoutMinutes);
  merged.warnTimeoutMinutes = Number.isFinite(dk) && dk >= 0 && dk <= 1440 ? dk : 0;

  const esik = Number(merged.escalateAfterWarns);
  merged.escalateAfterWarns = Number.isFinite(esik) && esik >= 0 && esik <= 20 ? esik : 3;

  const mLimit = Number(merged.mentionLimit);
  merged.mentionLimit = Number.isFinite(mLimit) && mLimit >= 2 && mLimit <= 25 ? mLimit : 5;

  const cRatio = Number(merged.capsRatio);
  merged.capsRatio = Number.isFinite(cRatio) && cRatio >= 50 && cRatio <= 100 ? cRatio : 70;

  return merged;
}

function durumSatiriOlustur({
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
}) {
  const durumRozeti = aktif ? `Aktif` : `Kapalı`;
  const nokta = aktif ? E.greendot : E.reddot;
  const detaySatiri = detay ? ` • ${detay}` : '';

  return {
    metin: `${ikon} **${ad}**\n${nokta} ${durumRozeti}${detaySatiri}`,
    buton: {
      customId,
      label: aktif ? aktifLabel : kapaliLabel,
      emoji: aktif ? aktifEmoji : kapaliEmoji,
      style: aktif ? ButtonStyle.Secondary : ButtonStyle.Secondary,
      disabled: devreDisi,
    },
  };
}

function panelGorunumuOlustur(guild, userId, ayar, devreDisi = false) {
  const muafRoller =
    ayar.exemptRoleIds.length > 0
      ? ayar.exemptRoleIds.map((id) => `<@&${id}>`).join(', ')
      : '`Yok`';
  const muafKanallar =
    ayar.exemptChannelIds.length > 0
      ? ayar.exemptChannelIds.map((id) => `<#${id}>`).join(', ')
      : '`Yok`';

  const filtreSatirlari = [
    durumSatiriOlustur({
      ikon: E.settings,
      ad: 'Genel AutoMod Sistemi',
      detay: ayar.enabled ? '`Koruma Devrede`' : '`Tüm Filtreler Durduruldu`',
      aktif: Boolean(ayar.enabled),
      customId: 'automod:genel',
      devreDisi,
      aktifLabel: 'Kapat',
      kapaliLabel: 'Aktif Et',
      aktifEmoji: E.kapali,
      kapaliEmoji: E.acik,
    }),
    durumSatiriOlustur({
      ikon: E.uyari,
      ad: 'Küfür & Argo Koruması',
      detay: `Ek Kelime: \`${ayar.extraBadWords.length}\``,
      aktif: Boolean(ayar.profanityBlock),
      customId: 'automod:kufur',
      devreDisi,
    }),
    durumSatiriOlustur({
      ikon: E.link,
      ad: 'Discord Davet Koruması',
      detay: 'Yabancı sunucu davetleri',
      aktif: Boolean(ayar.inviteBlock),
      customId: 'automod:davet',
      devreDisi,
    }),
    durumSatiriOlustur({
      ikon: E.linkk,
      ad: 'Dış Bağlantı (Link) Koruması',
      detay: `İzinli Ek Domain: \`${ayar.allowedDomains.length}\``,
      aktif: Boolean(ayar.allLinksBlock),
      customId: 'automod:dislink',
      devreDisi,
    }),
    durumSatiriOlustur({
      ikon: E.spam,
      ad: 'Spam & Flood Koruması',
      detay: '`6 sn` içinde `5+` mesaj',
      aktif: Boolean(ayar.spamBlock),
      customId: 'automod:spam',
      devreDisi,
    }),
    durumSatiriOlustur({
      ikon: E.info,
      ad: 'Aşırı Büyük Harf (CAPS)',
      detay: `Eşik: \`%${ayar.capsRatio}\``,
      aktif: Boolean(ayar.capsBlock),
      customId: 'automod:caps',
      devreDisi,
    }),
    durumSatiriOlustur({
      ikon: E.etiket,
      ad: 'Toplu Etiket Koruması',
      detay: `Maks: \`${ayar.mentionLimit}\` etiket`,
      aktif: Boolean(ayar.mentionBlock),
      customId: 'automod:etiket',
      devreDisi,
    }),
  ];

  const kuralVeCezaBolumu = {
    baslik: `${E.mute} Ceza, Kurallar ve Muafiyetler`,
    cizgi: true,
    maddeler: [
      {
        metin:
          `${E.rule} **Ceza & Kelime Kuralları**\n` +
          `• Direkt Timeout: \`${ayar.warnTimeoutMinutes > 0 ? `${ayar.warnTimeoutMinutes} dk` : 'Kapalı'}\` • Eşik: \`${ayar.escalateAfterWarns > 0 ? `${ayar.escalateAfterWarns} ihlalde 10 dk` : 'Kapalı'}\`\n` +
          `• Ek Kelime: \`${ayar.extraBadWords.length}\` • İzinli Domain: \`${ayar.allowedDomains.length}\``,
        buton: {
          customId: 'automod:detay_modal',
          label: 'Düzenle',
          emoji: E.settings,
          style: ButtonStyle.Primary,
          disabled: devreDisi,
        },
      },
      `• ${E.perm} **Muaf Roller:** ${muafRoller}`,
      `• ${E.muafkanal} **Muaf Kanallar:** ${muafKanallar}`,
    ],
  };

  const rolMenu = new RoleSelectMenuBuilder()
    .setCustomId('automod:muaf_rol')
    .setPlaceholder('Muaf tutulacak rolleri seç (En fazla 5)...')
    .setMinValues(0)
    .setMaxValues(5)
    .setDisabled(devreDisi);

  const kanalMenu = new ChannelSelectMenuBuilder()
    .setCustomId('automod:muaf_kanal')
    .setPlaceholder('Muaf tutulacak kanalları seç (En fazla 5)...')
    .setMinValues(0)
    .setMaxValues(5)
    .setDisabled(devreDisi)
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

  const kart = ui.kart({
    baslik: `${E.settings} ${guild.name} • AutoMod Ayarları`,
    giris:
      `${E.info} Sağdaki butonlarla koruma özelliklerini anında açıp kapatabilirsin.\n` +
      `${E.staff_2} Yetkili: <@${userId}> • \`Yönetici\` ve \`Sunucuyu Yönet\` otomatik muaftır.`,
    gorselUrl: guild.iconURL({ extension: 'png', size: 256 }) || undefined,
    renk: ayar.enabled ? ui.BRAND.ok : ui.BRAND.err,
    bolumler: [
      {
        baslik: `${E.liste} Koruma Filtreleri`,
        cizgi: true,
        maddeler: filtreSatirlari,
      },
      kuralVeCezaBolumu,
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(rolMenu),
      new ActionRowBuilder().addComponents(kanalMenu),
    ],
  });

  return {
    components: [kart],
  };
}

async function automodEtkilesimIsle(etkilesim) {
  if (!etkilesim.inGuild()) return false;
  const id = etkilesim.customId || '';
  if (!id.startsWith('automod:')) return false;

  if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    await etkilesim.reply({
      ...ui.kartErr(MODUL, 'Bu ayarları değiştirmek için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
      flags: [GIZLI, V2],
    });
    return true;
  }

  const parcalar = id.split(':');
  const aksiyon = parcalar[1];
  let ayar = automodAyarGetir(etkilesim.guildId);

  const toggleMap = {
    genel: 'enabled',
    davet: 'inviteBlock',
    dislink: 'allLinksBlock',
    kufur: 'profanityBlock',
    spam: 'spamBlock',
    caps: 'capsBlock',
    etiket: 'mentionBlock',
  };

  if (aksiyon in toggleMap) {
    const anahtar = toggleMap[aksiyon];
    ayar[anahtar] = !ayar[anahtar];
    setConfig(etkilesim.guildId, 'automod', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'muaf_rol') {
    ayar.exemptRoleIds = etkilesim.values || [];
    setConfig(etkilesim.guildId, 'automod', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'muaf_kanal') {
    ayar.exemptChannelIds = etkilesim.values || [];
    setConfig(etkilesim.guildId, 'automod', ayar);
    await etkilesim.update({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'detay_modal') {
    const kaynakMesajId = etkilesim.message?.id || '0';
    const modal = new ModalBuilder()
      .setCustomId(`automod:modal:${kaynakMesajId}`)
      .setTitle('AutoMod Kurallar ve Kelimeler');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('timeoutMinutes')
          .setLabel('Direkt Timeout (dk, 0=Kapalı) | Eşik (0-20)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(20)
          .setValue(`${ayar.warnTimeoutMinutes} | ${ayar.escalateAfterWarns}`),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('capsMention')
          .setLabel('CAPS % (50-100) | Maks Etiket (2-25)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(20)
          .setValue(`${ayar.capsRatio} | ${ayar.mentionLimit}`),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('extraBadWords')
          .setLabel('Ek Yasaklı Kelimeler (Virgülle ayır)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(false)
          .setMaxLength(500)
          .setValue(ayar.extraBadWords.join(', ').slice(0, 500)),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('allowedDomains')
          .setLabel('İzinli Ek Alan Adları (Virgülle ayır)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(300)
          .setValue(ayar.allowedDomains.join(', ').slice(0, 300)),
      ),
    );

    await etkilesim.showModal(modal);
    return true;
  }

  if (aksiyon === 'modal') {
    const kaynakMesajId = parcalar[2];
    const [timeoutHam, esikHam] = etkilesim.fields
      .getTextInputValue('timeoutMinutes')
      .split('|')
      .map((s) => s.trim());
    const [capsHam, etiketHam] = etkilesim.fields
      .getTextInputValue('capsMention')
      .split('|')
      .map((s) => s.trim());

    const dk = Number.parseInt(timeoutHam, 10);
    const esik = Number.parseInt(esikHam, 10);
    const oran = Number.parseInt(capsHam, 10);
    const etiket = Number.parseInt(etiketHam, 10);

    ayar.warnTimeoutMinutes = Number.isFinite(dk) && dk >= 0 && dk <= 1440 ? dk : 0;
    ayar.escalateAfterWarns = Number.isFinite(esik) && esik >= 0 && esik <= 20 ? esik : 3;
    ayar.capsRatio = Number.isFinite(oran) && oran >= 50 && oran <= 100 ? oran : 70;
    ayar.mentionLimit = Number.isFinite(etiket) && etiket >= 2 && etiket <= 25 ? etiket : 5;

    ayar.extraBadWords = (etkilesim.fields.getTextInputValue('extraBadWords') || '')
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 100);

    ayar.allowedDomains = (etkilesim.fields.getTextInputValue('allowedDomains') || '')
      .split(',')
      .map((d) =>
        d
          .trim()
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .replace(/^www\./, '')
          .split('/')[0],
      )
      .filter(Boolean)
      .slice(0, 50);

    setConfig(etkilesim.guildId, 'automod', ayar);

    const guncelGorunum = {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar),
      flags: [GIZLI, V2],
    };

    if (etkilesim.message) {
      await etkilesim.update(guncelGorunum);
    } else {
      if (kaynakMesajId && kaynakMesajId !== '0' && etkilesim.channel) {
        await etkilesim.channel.messages.edit(kaynakMesajId, guncelGorunum).catch(() => {});
      }
      await etkilesim.reply({
        ...ui.kartOk(
          MODUL,
          `AutoMod kuralları güncellendi (**${ayar.extraBadWords.length}** kelime, **${ayar.allowedDomains.length}** izinli domain).`,
        ),
        flags: [GIZLI, V2],
      });
    }
    return true;
  }

  return false;
}

module.exports = {
  category: 'moderasyon',
  automodAyarGetir,
  automodEtkilesimIsle,
  panelGorunumuOlustur,
  VARSAYILAN_AUTOMOD,
  data: new SlashCommandBuilder()
    .setName('automod')
    .setDescription('Gelişmiş reklam/davet, küfür, spam, CAPS ve etiket koruması panelini açar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
      return etkilesim.reply({
        ...ui.kartErr(MODUL, 'Bu komutu kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
        flags: [GIZLI, V2],
      });
    }

    const ayar = automodAyarGetir(etkilesim.guildId);
    return etkilesim.reply({
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar),
      flags: [GIZLI, V2],
    });
  },
};
