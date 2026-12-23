const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const {
  VARSAYILAN_AYARLAR,
  davetAyarlariniGetir,
  davetAyarlariniKaydet,
} = require('../modules/inviteTracker');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Davet';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

function ayarPanelKartOlustur(guild, panelId, devreDisi = false) {
  const ayarlar = davetAyarlariniGetir(guild.id);

  const girisKanalSecici = new ChannelSelectMenuBuilder()
    .setCustomId(`davet_ayar:giris_kanal:${panelId}`)
    .setPlaceholder(
      ayarlar.girisKanalId
        ? 'Giriş davet kanalını değiştir...'
        : 'Giriş davet mesaj kanalını seç...',
    )
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setDisabled(devreDisi);

  const cikisKanalSecici = new ChannelSelectMenuBuilder()
    .setCustomId(`davet_ayar:cikis_kanal:${panelId}`)
    .setPlaceholder(
      ayarlar.cikisKanalId
        ? 'Çıkış davet kanalını değiştir...'
        : 'Çıkış davet mesaj kanalını seç...',
    )
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setDisabled(devreDisi);

  const turSecici = new StringSelectMenuBuilder()
    .setCustomId(`davet_ayar:mesaj_turu:${panelId}`)
    .setPlaceholder('Giriş & Çıkış mesaj türünü seç (Embed / Düz Mesaj)...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Giriş: Embed • Çıkış: Embed',
        description: 'Hem giriş hem çıkış mesajlarını Embed kart olarak gönderir',
        value: 'embed:embed',
        emoji: E.onay,
        default: ayarlar.girisMesajTuru === 'embed' && ayarlar.cikisMesajTuru === 'embed',
      },
      {
        label: 'Giriş: Düz Mesaj • Çıkış: Düz Mesaj',
        description: 'Hem giriş hem çıkış mesajlarını normal düz metin olarak gönderir',
        value: 'duz:duz',
        emoji: E.send,
        default: ayarlar.girisMesajTuru === 'duz' && ayarlar.cikisMesajTuru === 'duz',
      },
      {
        label: 'Giriş: Embed • Çıkış: Düz Mesaj',
        description: 'Giriş mesajını Embed, çıkış mesajını Düz Mesaj gönderir',
        value: 'embed:duz',
        emoji: E.settings,
        default: ayarlar.girisMesajTuru === 'embed' && ayarlar.cikisMesajTuru === 'duz',
      },
      {
        label: 'Giriş: Düz Mesaj • Çıkış: Embed',
        description: 'Giriş mesajını Düz Mesaj, çıkış mesajını Embed gönderir',
        value: 'duz:embed',
        emoji: E.settings,
        default: ayarlar.girisMesajTuru === 'duz' && ayarlar.cikisMesajTuru === 'embed',
      },
    ]);

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`davet_ayar:giris_metin:${panelId}`)
      .setLabel('Giriş Mesajı Yaz')
      .setEmoji(E.giris)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`davet_ayar:cikis_metin:${panelId}`)
      .setLabel('Çıkış Mesajı Yaz')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`davet_ayar:sifirla:${panelId}`)
      .setLabel('Varsayılana Dön')
      .setEmoji(E.yenile)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  const kart = ui.kart({
    baslik: `${E.settings} ${guild.name} • Davet Giriş / Çıkış Ayarları`,
    giris: 'Giriş ve çıkış kanallarını, mesaj türünü (**Embed** veya **Düz Mesaj**) ve özel metinleri buradan ayarla.',
    bolumler: [
      {
        baslik: `${E.kanal} Aktif Kanal ve Format Ayarları:`,
        cizgi: true,
        maddeler: [
          `• ${E.giris} **Giriş Kanalı:** ${ayarlar.girisKanalId ? `<#${ayarlar.girisKanalId}>` : '`Ayarlanmadı`'} • **Tür:** \`${ayarlar.girisMesajTuru === 'duz' ? 'Düz Mesaj' : 'Embed'}\``,
          `• ${E.cikis} **Çıkış Kanalı:** ${ayarlar.cikisKanalId ? `<#${ayarlar.cikisKanalId}>` : '`Ayarlanmadı`'} • **Tür:** \`${ayarlar.cikisMesajTuru === 'duz' ? 'Düz Mesaj' : 'Embed'}\``,
        ],
      },
      {
        baslik: `${E.liste} Mevcut Metinler:`,
        cizgi: true,
        maddeler: [
          `• **Giriş:** \`${ayarlar.girisMesaji.slice(0, 140)}\``,
          `• **Çıkış:** \`${ayarlar.cikisMesaji.slice(0, 140)}\``,
        ],
      },
      {
        baslik: `${E.info} Kullanılabilir Değişkenler:`,
        cizgi: false,
        maddeler: [
          '`{user}` `{user.tag}` `{user.id}` `{inviter}` `{inviter.tag}` `{invites}` `{total}` `{leaves}` `{fake}` `{code}` `{guild}` `{memberCount}`',
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(girisKanalSecici),
      new ActionRowBuilder().addComponents(cikisKanalSecici),
      new ActionRowBuilder().addComponents(turSecici),
      butonSatiri,
    ],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

module.exports = {
  category: 'topluluk',
  data: new SlashCommandBuilder()
    .setName('davetayar')
    .setDescription('Davet giriş/çıkış kanallarını, mesaj türünü (Embed/Düz) ve metinlerini ayarlar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
      );
    }

    const panelId = etkilesim.id;
    const yanit = await etkilesim.reply({
      ...ayarPanelKartOlustur(etkilesim.guild, panelId),
      withResponse: true,
    });

    const panelObj = yanit.resource?.message || (await etkilesim.fetchReply());
    const toplayici = panelObj.createMessageComponentCollector({
      filter: (x) => x.user.id === etkilesim.user.id && x.customId.endsWith(`:${panelId}`),
      time: 240_000,
    });

    toplayici.on('collect', async (x) => {
      try {
        if (x.isChannelSelectMenu() && x.customId === `davet_ayar:giris_kanal:${panelId}`) {
          const secilen = x.channels.first();
          davetAyarlariniKaydet(etkilesim.guildId, { girisKanalId: secilen?.id || null });
          return await x.update(ayarPanelKartOlustur(etkilesim.guild, panelId));
        }

        if (x.isChannelSelectMenu() && x.customId === `davet_ayar:cikis_kanal:${panelId}`) {
          const secilen = x.channels.first();
          davetAyarlariniKaydet(etkilesim.guildId, { cikisKanalId: secilen?.id || null });
          return await x.update(ayarPanelKartOlustur(etkilesim.guild, panelId));
        }

        if (x.isStringSelectMenu() && x.customId === `davet_ayar:mesaj_turu:${panelId}`) {
          const [girisTur, cikisTur] = x.values[0].split(':');
          davetAyarlariniKaydet(etkilesim.guildId, {
            girisMesajTuru: girisTur,
            cikisMesajTuru: cikisTur,
          });
          return await x.update(ayarPanelKartOlustur(etkilesim.guild, panelId));
        }

        if (x.isButton() && x.customId === `davet_ayar:giris_metin:${panelId}`) {
          const mevcut = davetAyarlariniGetir(etkilesim.guildId);
          const modalId = `davet_modal:giris:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Giriş Davet Mesajı');

          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('metin')
                .setLabel('Giriş Mesajı Metni')
                .setStyle(TextInputStyle.Paragraph)
                .setValue(mevcut.girisMesaji)
                .setMaxLength(1000)
                .setRequired(true),
            ),
          );

          await x.showModal(modal);
          const modalYanit = await x
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === x.user.id,
              time: 120_000,
            })
            .catch(() => null);

          if (!modalYanit) return;
          davetAyarlariniKaydet(etkilesim.guildId, {
            girisMesaji: modalYanit.fields.getTextInputValue('metin').trim(),
          });
          return await modalYanit.update(ayarPanelKartOlustur(etkilesim.guild, panelId));
        }

        if (x.isButton() && x.customId === `davet_ayar:cikis_metin:${panelId}`) {
          const mevcut = davetAyarlariniGetir(etkilesim.guildId);
          const modalId = `davet_modal:cikis:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Çıkış Davet Mesajı');

          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('metin')
                .setLabel('Çıkış Mesajı Metni')
                .setStyle(TextInputStyle.Paragraph)
                .setValue(mevcut.cikisMesaji)
                .setMaxLength(1000)
                .setRequired(true),
            ),
          );

          await x.showModal(modal);
          const modalYanit = await x
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === x.user.id,
              time: 120_000,
            })
            .catch(() => null);

          if (!modalYanit) return;
          davetAyarlariniKaydet(etkilesim.guildId, {
            cikisMesaji: modalYanit.fields.getTextInputValue('metin').trim(),
          });
          return await modalYanit.update(ayarPanelKartOlustur(etkilesim.guild, panelId));
        }

        if (x.isButton() && x.customId === `davet_ayar:sifirla:${panelId}`) {
          davetAyarlariniKaydet(etkilesim.guildId, VARSAYILAN_AYARLAR);
          return await x.update(ayarPanelKartOlustur(etkilesim.guild, panelId));
        }
      } catch (err) {
        console.error('[davetayar:collect] hata:', err);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim.editReply(ayarPanelKartOlustur(etkilesim.guild, panelId, true)).catch(() => {});
      }
    });
  },
};