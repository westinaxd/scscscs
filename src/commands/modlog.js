// src/commands/modlog.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../database');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'ModLog';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

const KATEGORILER = {
  cezaLog: {
    etiket: 'Ceza Logları',
    aciklama: 'Ban, Unban, Kick, Jail, Mute, Uyarı ve Zaman Aşımı kayıtları',
    emoji: E.bans,
  },
  uyeRolLog: {
    etiket: 'Üye & Rol Logları',
    aciklama: 'Rol oluşturma/silme/düzenleme, rol verme/alma, nick ve giriş/çıkış',
    emoji: E.roleupdate,
  },
  kanalLog: {
    etiket: 'Kanal Logları',
    aciklama: 'Metin/ses kanalı ve kategori oluşturma, silme ve düzenleme',
    emoji: E.kanal,
  },
  mesajLog: {
    etiket: 'Mesaj Logları',
    aciklama: 'Mesaj silme, düzenleme ve toplu silme kayıtları',
    emoji: E.messagedelete,
  },
  sesLog: {
    etiket: 'Ses Logları',
    aciklama: 'Ses giriş, çıkış, kanal taşıma ve susturma/sağırlaştırma',
    emoji: E.ses,
  },
  sunucuLog: {
    etiket: 'Sunucu & Genel Loglar',
    aciklama: 'Sunucu ayarları, emoji/sticker ve diğer sistem kayıtları',
    emoji: E.server,
  },
};

const VARSAYILAN_MODLOG = {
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

function modLogAyarGetir(guildId) {
  const kayitli = getConfig(guildId, 'modlog', {});
  const eskiKanal = kayitli?.channelId || null;

  return {
    enabled: Boolean(kayitli?.enabled ?? false),
    channelId: eskiKanal,
    kanallar: {
      cezaLog: kayitli?.kanallar?.cezaLog ?? eskiKanal,
      uyeRolLog: kayitli?.kanallar?.uyeRolLog ?? eskiKanal,
      kanalLog: kayitli?.kanallar?.kanalLog ?? eskiKanal,
      mesajLog: kayitli?.kanallar?.mesajLog ?? eskiKanal,
      sesLog: kayitli?.kanallar?.sesLog ?? eskiKanal,
      sunucuLog: kayitli?.kanallar?.sunucuLog ?? eskiKanal,
    },
    durumlar: {
      cezaLog: Boolean(kayitli?.durumlar?.cezaLog ?? false),
      uyeRolLog: Boolean(kayitli?.durumlar?.uyeRolLog ?? (kayitli?.uyeRolLog ?? false)),
      kanalLog: Boolean(kayitli?.durumlar?.kanalLog ?? (kayitli?.kanalLog ?? false)),
      mesajLog: Boolean(kayitli?.durumlar?.mesajLog ?? (kayitli?.mesajLog ?? false)),
      sesLog: Boolean(kayitli?.durumlar?.sesLog ?? (kayitli?.sesLog ?? false)),
      sunucuLog: Boolean(kayitli?.durumlar?.sunucuLog ?? (kayitli?.sunucuLog ?? false)),
    },
  };
}

async function modLogGonder(guild, payload, kategori = 'sunucuLog') {
  if (!guild) return false;
  const ayar = modLogAyarGetir(guild.id);
  if (!ayar.enabled) return false;

  const hedefKat = KATEGORILER[kategori] ? kategori : 'sunucuLog';
  if (ayar.durumlar[hedefKat] === false) return false;

  const hedefKanalId = ayar.kanallar[hedefKat] || ayar.channelId;
  if (!hedefKanalId) return false;

  const kanal =
    guild.channels.cache.get(hedefKanalId) ||
    (await guild.channels.fetch(hedefKanalId).catch(() => null));

  if (!kanal || !kanal.isTextBased()) return false;

  const gonderi =
    typeof payload === 'string'
      ? { content: payload }
      : payload?.data
        ? { embeds: [payload] }
        : payload;

  return Boolean(await kanal.send(gonderi).catch(() => null));
}

function panelOlustur(etkilesim, ayar, seciliKat = 'cezaLog', devreDisi = false) {
  const katBilgi = KATEGORILER[seciliKat] || KATEGORILER.cezaLog;
  const seciliKanalId = ayar.kanallar[seciliKat];
  const seciliDurum = Boolean(ayar.durumlar[seciliKat]);
  const genelAktif = Boolean(ayar.enabled);

  const genelSatir = {
    metin:
      `${E.settings} **Genel ModLog Sistemi**\n` +
      `${genelAktif ? E.greendot : E.reddot} ${genelAktif ? `${E.onay} Aktif` : `${E.red} Duraklatıldı`}`,
    buton: {
      customId: `modlog:genel_durum:${etkilesim.id}`,
      label: genelAktif ? 'Durdur' : 'Aktif Et',
      emoji: genelAktif ? E.kapali : E.acik,
      style: genelAktif ? ButtonStyle.Secondary : ButtonStyle.Success,
      disabled: devreDisi,
    },
  };

  const kategoriSatirlari = Object.entries(KATEGORILER).map(([key, bilgi]) => {
    const kId = ayar.kanallar[key];
    const aktif = Boolean(ayar.durumlar[key]);
    const seciliMi = key === seciliKat;
    const isaret = seciliMi ? `${E.onay} ` : '';
    const kanalYazi = kId ? `<#${kId}>` : '`Ayarlanmadı`';
    const nokta = aktif ? E.greendot : E.reddot;
    const durumEtiket = aktif ? 'Açık' : 'Kapalı';

    return {
      metin:
        `${isaret}${bilgi.emoji} **${bilgi.etiket}**${seciliMi ? ' *(Seçili)*' : ''}\n` +
        `${nokta} \`${durumEtiket}\` • Kanal: ${kanalYazi}`,
      buton: {
        customId: `modlog:satir_durum:${key}:${etkilesim.id}`,
        label: aktif ? 'Kapat' : 'Aktif Et',
        emoji: aktif ? E.kapali : E.acik,
        style: aktif ? ButtonStyle.Secondary : ButtonStyle.Success,
        disabled: devreDisi,
      },
    };
  });

  const kategoriMenu = new StringSelectMenuBuilder()
    .setCustomId(`modlog:kat_sec:${etkilesim.id}`)
    .setPlaceholder('Kanal / test / kaldırma için kategori seç...')
    .setDisabled(devreDisi)
    .addOptions(
      Object.entries(KATEGORILER).map(([key, bilgi]) => ({
        label: bilgi.etiket,
        description: bilgi.aciklama,
        value: key,
        emoji: bilgi.emoji,
        default: key === seciliKat,
      })),
    );

  const kanalMenu = new ChannelSelectMenuBuilder()
    .setCustomId(`modlog:kanal_sec:${etkilesim.id}`)
    .setPlaceholder(`${katBilgi.etiket} için log kanalı seç...`)
    .setDisabled(devreDisi)
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

  const kontrolButonlari = new ActionRowBuilder().addComponents(
    ui.butonOlustur({
      customId: `modlog:kat_kanal_sil:${etkilesim.id}`,
      label: 'Kanalı Kaldır',
      emoji: E.trash,
      style: ButtonStyle.Danger,
      disabled: devreDisi || !seciliKanalId,
    }),
    ui.butonOlustur({
      customId: `modlog:test:${etkilesim.id}`,
      label: 'Test Gönder',
      emoji: E.send,
      style: ButtonStyle.Primary,
      disabled: devreDisi || !seciliKanalId,
    }),
    ui.butonOlustur({
      customId: `modlog:ayarlar_don:${etkilesim.id}`,
      label: "Ayarlar'a Dön",
      emoji: E.settings,
      style: ButtonStyle.Secondary,
      disabled: devreDisi,
    }),
  );

  const kart = ui.kart({
    baslik: `${E.settings} ${etkilesim.guild.name} • ModLog Yapılandırması`,
    giris:
      `${E.developer} **Yetkili:** <@${etkilesim.user.id}>\n` +
      `${E.info} Sağdaki butonlarla kategorileri anında açıp kapatabilir, menüden seçili kategoriye kanal atayabilirsin.`,
    gorselUrl: etkilesim.guild.iconURL({ extension: 'png', size: 256 }) || undefined,
    client: etkilesim.client,
    renk: genelAktif ? ui.BRAND.ok : ui.BRAND.err,
    bolumler: [
      {
        baslik: `${E.liste} Sistem ve Kategori Anahtarları`,
        cizgi: true,
        maddeler: [genelSatir, ...kategoriSatirlari],
      },
      {
        baslik: `${katBilgi.emoji} Seçili Kategori: ${katBilgi.etiket}`,
        cizgi: true,
        maddeler: [
          `• ${E.info} **Kapsam:** \`${katBilgi.aciklama}\``,
          `• ${E.kanal} **Hedef Kanal:** ${seciliKanalId ? `<#${seciliKanalId}> (\`${seciliKanalId}\`)` : '`Henüz kanal seçilmedi`'}`,
          `• ${E.settings} **Kategori Durumu:** ${seciliDurum ? `${E.onay} \`Açık\`` : `${E.red} \`Kapalı\``}`,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(kategoriMenu),
      new ActionRowBuilder().addComponents(kanalMenu),
      kontrolButonlari,
    ],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

async function panelGoster(etkilesim, mod = 'reply') {
  if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    const err = ui.kartErr(
      MODUL,
      'Bu komutu kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
      true,
    );
    return mod === 'update' ? etkilesim.update(err) : etkilesim.reply(err);
  }

  let ayar = modLogAyarGetir(etkilesim.guildId);
  let seciliKat = 'cezaLog';
  const payload = panelOlustur(etkilesim, ayar, seciliKat);

  const mesaj =
    mod === 'update'
      ? await etkilesim.update({ ...payload, fetchReply: true }).catch(async () => {
          const r = await etkilesim.reply({ ...payload, withResponse: true });
          return r.resource?.message || (await etkilesim.fetchReply());
        })
      : await (async () => {
          const r = await etkilesim.reply({ ...payload, withResponse: true });
          return r.resource?.message || (await etkilesim.fetchReply());
        })();

  const toplayici = mesaj.createMessageComponentCollector({
    filter: (i) => i.user.id === etkilesim.user.id && i.customId.endsWith(`:${etkilesim.id}`),
    time: 180_000,
  });

  toplayici.on('collect', async (i) => {
    try {
      if (i.isButton() && i.customId === `modlog:ayarlar_don:${etkilesim.id}`) {
        toplayici.stop('ayarlar_don');
        const { ayarlarPanelGoster } = require('./ayarlar');
        return await ayarlarPanelGoster(i, 'update');
      }

      ayar = modLogAyarGetir(etkilesim.guildId);

      if (i.isStringSelectMenu() && i.customId === `modlog:kat_sec:${etkilesim.id}`) {
        seciliKat = i.values[0] || 'cezaLog';
        return await i.update(panelOlustur(etkilesim, ayar, seciliKat));
      }

      if (i.isChannelSelectMenu() && i.customId === `modlog:kanal_sec:${etkilesim.id}`) {
        const secilenKanalId = i.values[0];
        const hedefKanal = etkilesim.guild.channels.cache.get(secilenKanalId);
        const botUye = etkilesim.guild.members.me;

        if (
          !hedefKanal ||
          !botUye ||
          !hedefKanal.permissionsFor(botUye)?.has([
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.EmbedLinks,
          ])
        ) {
          return await i.reply(
            ui.kartErr(
              MODUL,
              `<#${secilenKanalId}> kanalına log atabilmem için **Kanalı Görüntüle**, **Mesaj Gönder** ve **Bağlantı Yerleştir** izinlerim açık olmalıdır.`,
              true,
            ),
          );
        }

        ayar.kanallar[seciliKat] = secilenKanalId;
        ayar.durumlar[seciliKat] = true;
        ayar.enabled = true;
        if (seciliKat === 'sunucuLog') ayar.channelId = secilenKanalId;

        setConfig(etkilesim.guildId, 'modlog', ayar);
        return await i.update(panelOlustur(etkilesim, ayar, seciliKat));
      }

      if (i.isButton()) {
        if (i.customId.startsWith('modlog:satir_durum:')) {
          const parcalar = i.customId.split(':');
          const hedefKat = parcalar[2];
          if (hedefKat && KATEGORILER[hedefKat]) {
            seciliKat = hedefKat;
            ayar.durumlar[hedefKat] = !ayar.durumlar[hedefKat];
            setConfig(etkilesim.guildId, 'modlog', ayar);
            return await i.update(panelOlustur(etkilesim, ayar, seciliKat));
          }
        }

        if (i.customId === `modlog:kat_kanal_sil:${etkilesim.id}`) {
          ayar.kanallar[seciliKat] = null;
          if (seciliKat === 'sunucuLog') ayar.channelId = null;
          setConfig(etkilesim.guildId, 'modlog', ayar);
          return await i.update(panelOlustur(etkilesim, ayar, seciliKat));
        }

        if (i.customId === `modlog:genel_durum:${etkilesim.id}`) {
          ayar.enabled = !ayar.enabled;
          setConfig(etkilesim.guildId, 'modlog', ayar);
          return await i.update(panelOlustur(etkilesim, ayar, seciliKat));
        }

        if (i.customId === `modlog:test:${etkilesim.id}`) {
          const katBilgi = KATEGORILER[seciliKat];
          const testKart = ui.kart({
            baslik: `${E.onay} ${katBilgi.etiket} Bağlantı Testi`,
            giris:
              `${E.kanal} **Kanal:** <#${ayar.kanallar[seciliKat]}>\n` +
              `${E.liste} **Kategori:** \`${katBilgi.etiket}\` • ${E.developer} **Yetkili:** <@${etkilesim.user.id}>`,
            client: i.client,
            renk: ui.BRAND.ok,
            bolumler: [
              {
                baslik: `${E.info} Test Detayı`,
                cizgi: true,
                maddeler: [
                  `• Bu kategoriye ait kayıtlar sorunsuz şekilde bu kanala iletiliyor.`,
                ],
              },
            ],
            altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
          });

          const gonderildi = await modLogGonder(
            etkilesim.guild,
            { components: [testKart], flags: V2 },
            seciliKat,
          );
          return await i.reply(
            gonderildi
              ? ui.kartOk(MODUL, `Test logu <#${ayar.kanallar[seciliKat]}> kanalına gönderildi.`, true)
              : ui.kartErr(
                  MODUL,
                  `<#${ayar.kanallar[seciliKat]}> kanalına mesaj gönderilemedi. İzinleri kontrol et.`,
                  true,
                ),
          );
        }
      }
    } catch (err) {
      console.error('[modlog] etkileşim hatası:', err);
    }
  });

  toplayici.on('end', (_, sebep) => {
    if (sebep === 'time') {
      etkilesim.editReply(panelOlustur(etkilesim, ayar, seciliKat, true)).catch(() => {});
    }
  });
}

module.exports = {
  category: 'moderasyon',
  modLogAyarGetir,
  modLogGonder,
  panelGoster,
  VARSAYILAN_MODLOG,
  data: new SlashCommandBuilder()
    .setName('modlog')
    .setDescription('Ceza, Üye/Rol, Kanal, Mesaj, Ses ve Sunucu logları için ayrı kanallar ayarlar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(etkilesim) {
    return panelGoster(etkilesim, 'reply');
  },
};
