// src/commands/ayarlar.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const {
  KATEGORILER,
  kategoriyeGoreSistemleriGetir,
  sistemGetir,
} = require('../modules/settingsRegistry');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const GIZLI = MessageFlags.Ephemeral;
const MODUL = 'Ayarlar';

function sekmeButonSatiriOlustur(interactionId, aktifKategori, devreDisi) {
  return new ActionRowBuilder().addComponents(
    KATEGORILER.map((kat) =>
      ui.butonOlustur({
        customId: `ayarlar:sekme:${kat}:${interactionId}`,
        label: kat,
        style: aktifKategori === kat ? ButtonStyle.Primary : ButtonStyle.Secondary,
        disabled: devreDisi,
      }),
    ),
  );
}

function ayarlarPaneliOlustur(interaction, kategori, seciliId, devreDisi = false) {
  const aktifKategori = KATEGORILER.includes(kategori) ? kategori : 'Tümü';
  const filtrelenmis = kategoriyeGoreSistemleriGetir(aktifKategori);
  const liste = filtrelenmis.length > 0 ? filtrelenmis : kategoriyeGoreSistemleriGetir('Tümü');

  const secili = liste.find((s) => s.id === seciliId) || liste[0] || sistemGetir(seciliId);
  const seciliDurum = secili.durumOku(interaction.guildId);

  const sistemSatirlari = liste.map((sistem) => {
    const durum = sistem.durumOku(interaction.guildId);
    const nokta = durum.aktif ? E.greendot : E.reddot;
    const isaret = sistem.id === secili.id ? ' **[Seçili]**' : '';
    const metin = `• ${nokta} **${sistem.ad}** *(${sistem.kategori} • ${sistem.komut})* • *${durum.ozet}*${isaret}`;

    if (!sistem.toggleDestekli) {
      return metin;
    }

    return {
      metin,
      buton: ui.butonOlustur({
        customId: `ayarlar:toggle:${sistem.id}:${interaction.id}`,
        label: durum.aktif ? 'Kapat' : 'Aç',
        emoji: durum.aktif ? E.kapali : E.acik,
        style: durum.aktif ? ButtonStyle.Danger : ButtonStyle.Success,
        disabled: devreDisi,
      }),
    };
  });

  const sistemSecici = new StringSelectMenuBuilder()
    .setCustomId(`ayarlar:sec:${interaction.id}`)
    .setPlaceholder(`${aktifKategori} kategorisinden sistem seç...`)
    .setDisabled(devreDisi)
    .addOptions(
      liste.map((s) => {
        const d = s.durumOku(interaction.guildId);
        return {
          label: `${s.ad} (${s.kategori})`,
          description: `${d.aktif ? 'Aktif' : 'Kapalı'} • ${d.ozet}`.slice(0, 100),
          value: s.id,
          default: s.id === secili.id,
        };
      }),
    );

  const aksiyonSatiri = new ActionRowBuilder().addComponents(
    ui.butonOlustur({
      customId: `ayarlar:panelac:${secili.id}:${interaction.id}`,
      label: `${secili.ad} Panelini Aç`,
      emoji: E.settings,
      style: ButtonStyle.Primary,
      disabled: devreDisi || !secili.panelDestekli,
    }),
    ui.butonOlustur({
      customId: `ayarlar:yenile:${interaction.id}`,
      label: 'Durumu Yenile',
      emoji: E.yenile,
      style: ButtonStyle.Secondary,
      disabled: devreDisi,
    }),
  );

  const kart = ui.kart({
    client: interaction.client,
    renk: ui.BRAND.color,
    baslik: `${E.settings} ${interaction.guild.name} • Merkezi Ayarlar Paneli`,
    giris: `Sekme: **${aktifKategori}** • Sistemleri buradan açıp kapatabilir, kanal ve detay ayarları için ilgili sistemin kendi panelini açabilirsin.`,
    bolumler: [
      {
        baslik: `${E.liste2} ${aktifKategori} Sistemleri (${liste.length})`,
        cizgi: true,
        maddeler: sistemSatirlari,
      },
      {
        baslik: `${E.info_2} Seçili Sistem: ${secili.ad}`,
        cizgi: true,
        maddeler: [
          `• **Kategori:** \`${secili.kategori}\` • **Komut:** \`${secili.komut}\``,
          `• **Durum:** ${seciliDurum.aktif ? `${E.onay} \`Aktif\`` : `${E.red} \`Kapalı\``} • **Özet:** \`${seciliDurum.ozet}\``,
          `• **Ayarlı Kanal:** ${seciliDurum.kanalId ? `<#${seciliDurum.kanalId}>` : secili.id === 'automod' ? '`ModLog üzerinden`' : '`Ayarlanmadı (Panelden seç)`'}`,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      sekmeButonSatiriOlustur(interaction.id, aktifKategori, devreDisi),
      new ActionRowBuilder().addComponents(sistemSecici),
      aksiyonSatiri,
    ],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

async function ayarlarPanelGoster(interaction, mod = 'reply') {
  if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    const err = ui.kartErr(
      MODUL,
      'Bu paneli açmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
      true,
    );
    return mod === 'update' ? interaction.update(err) : interaction.reply(err);
  }

  let aktifKategori = 'Tümü';
  let seciliId = kategoriyeGoreSistemleriGetir(aktifKategori)[0].id;
  const payload = ayarlarPaneliOlustur(interaction, aktifKategori, seciliId, false);

  const mesaj =
    mod === 'update'
      ? await interaction.update({ ...payload, fetchReply: true }).catch(async () => {
          const r = await interaction.reply({ ...payload, withResponse: true });
          return r.resource?.message || (await interaction.fetchReply());
        })
      : await (async () => {
          const r = await interaction.reply({ ...payload, withResponse: true });
          return r.resource?.message || (await interaction.fetchReply());
        })();

  const toplayici = mesaj.createMessageComponentCollector({
    filter: (i) => i.user.id === interaction.user.id && i.customId.endsWith(`:${interaction.id}`),
    time: 180_000,
  });

  toplayici.on('collect', async (i) => {
    try {
      if (i.isButton() && i.customId.startsWith('ayarlar:sekme:')) {
        const yeniKategori = i.customId.split(':')[2] || 'Tümü';
        aktifKategori = KATEGORILER.includes(yeniKategori) ? yeniKategori : 'Tümü';
        const ilkSistem = kategoriyeGoreSistemleriGetir(aktifKategori)[0];
        if (ilkSistem) seciliId = ilkSistem.id;
        return await i.update(ayarlarPaneliOlustur(interaction, aktifKategori, seciliId, false));
      }

      if (i.isStringSelectMenu() && i.customId === `ayarlar:sec:${interaction.id}`) {
        seciliId = i.values[0] || seciliId;
        return await i.update(ayarlarPaneliOlustur(interaction, aktifKategori, seciliId, false));
      }

      if (i.isButton() && i.customId === `ayarlar:yenile:${interaction.id}`) {
        return await i.update(ayarlarPaneliOlustur(interaction, aktifKategori, seciliId, false));
      }

      if (i.isButton() && i.customId.startsWith('ayarlar:panelac:')) {
        const sistemId = i.customId.split(':')[2];
        const sistem = sistemGetir(sistemId);
        if (!sistem?.panelDestekli || typeof sistem.panelAc !== 'function') {
          return await i.reply(
            ui.kartWarn(MODUL, 'Bu modül için doğrudan panel bağlı değil.', true),
          );
        }
        toplayici.stop('panel_gecis');
        return await sistem.panelAc(i, 'update');
      }

      if (i.isButton() && i.customId.startsWith('ayarlar:toggle:')) {
        const sistemId = i.customId.split(':')[2];
        const sistem = sistemGetir(sistemId);
        if (sistem?.toggleDestekli && typeof sistem.durumYaz === 'function') {
          const mevcut = sistem.durumOku(interaction.guildId);
          sistem.durumYaz(interaction.guildId, !mevcut.aktif);
          seciliId = sistem.id;
        }
        return await i.update(ayarlarPaneliOlustur(interaction, aktifKategori, seciliId, false));
      }
    } catch (err) {
      console.error('[ayarlar] etkileşim hatası:', err);
    }
  });

  toplayici.on('end', (_collected, reason) => {
    if (reason === 'panel_gecis') return;
    interaction
      .editReply(ayarlarPaneliOlustur(interaction, aktifKategori, seciliId, true))
      .catch(() => {});
  });
}

module.exports = {
  category: 'yonetim',
  ayarlarPanelGoster,
  data: new SlashCommandBuilder()
    .setName('ayarlar')
    .setDescription('Tüm sunucu sistemlerini kategori sekmeleriyle tek panelden yönetir.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(interaction) {
    return ayarlarPanelGoster(interaction, 'reply');
  },
};
