const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const { modLogGonder } = require('./modlog');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Duyuru';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

function gecerliGorselUrlMi(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function duyuruEmbedOlustur(guild, { baslik, mesaj, gorselUrl }) {
  const embed = new EmbedBuilder()
    .setColor(ui.BRAND.color)
    .setTitle(baslik)
    .setDescription(mesaj)
    .setAuthor({
      name: guild.name,
      iconURL: guild.iconURL({ size: 256 }) || undefined,
    })
    .setFooter({ text: `${ui.BRAND.footer} • ${MODUL}` })
    .setTimestamp();

  if (gecerliGorselUrlMi(gorselUrl)) {
    embed.setImage(gorselUrl.trim());
  }

  return embed;
}

function etiketBilgisiCozumle(etiketSecimi, seciliRol) {
  if (etiketSecimi === 'everyone') {
    return {
      etiketMetni: '@everyone',
      logEtiketi: '@everyone',
      allowedMentions: { parse: ['everyone'] },
    };
  }

  if (etiketSecimi === 'here') {
    return {
      etiketMetni: '@here',
      logEtiketi: '@here',
      allowedMentions: { parse: ['everyone'] },
    };
  }

  if (etiketSecimi === 'rol' && seciliRol) {
    return {
      etiketMetni: `<@&${seciliRol.id}>`,
      logEtiketi: `<@&${seciliRol.id}>`,
      allowedMentions: { roles: [seciliRol.id] },
    };
  }

  if (seciliRol) {
    return {
      etiketMetni: `<@&${seciliRol.id}>`,
      logEtiketi: `<@&${seciliRol.id}>`,
      allowedMentions: { roles: [seciliRol.id] },
    };
  }

  return {
    etiketMetni: '',
    logEtiketi: '`Yok`',
    allowedMentions: { parse: [] },
  };
}

module.exports = {
  category: 'yonetim',
  data: new SlashCommandBuilder()
    .setName('duyuru')
    .setDescription('Seçilen kanala Embed veya Düz Mesaj olarak duyuru gönderir')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addChannelOption((opt) =>
      opt
        .setName('kanal')
        .setDescription('Duyurunun gönderileceği kanal')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName('tur')
        .setDescription('Mesaj türünü seç')
        .setRequired(true)
        .addChoices(
          { name: 'Embed', value: 'embed' },
          { name: 'Düz Mesaj', value: 'duz' },
        ),
    )
    .addStringOption((opt) =>
      opt
        .setName('etiket')
        .setDescription('İsteğe bağlı etiket türü (Varsayılan: Yok)')
        .setRequired(false)
        .addChoices(
          { name: 'Yok', value: 'yok' },
          { name: '@everyone', value: 'everyone' },
          { name: '@here', value: 'here' },
          { name: 'Belirli Rol', value: 'rol' },
        ),
    )
    .addRoleOption((opt) =>
      opt
        .setName('rol')
        .setDescription('Etiketlenecek rol (etiket=Belirli Rol seçildiğinde kullanılır)')
        .setRequired(false),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.Administrator)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu yalnızca **Yönetici** yetkisine sahip kişiler kullanabilir.'),
      );
    }

    const hedefKanal = etkilesim.options.getChannel('kanal', true);
    const mesajTuru = etkilesim.options.getString('tur', true); // 'embed' | 'duz'
    const etiketSecimi = etkilesim.options.getString('etiket') || 'yok';
    const seciliRol = etkilesim.options.getRole('rol');

    if (etiketSecimi === 'rol' && !seciliRol) {
      return etkilesim.reply(
        ui.kartErr(MODUL, '`Belirli Rol` seçeneğini kullandığında `rol` alanından bir rol seçmelisin.'),
      );
    }

    const embedMi = mesajTuru === 'embed';
    const etiket = etiketBilgisiCozumle(etiketSecimi, seciliRol);

    const modalId = `duyuru_modal:${etkilesim.id}`;
    const modal = new ModalBuilder()
      .setCustomId(modalId)
      .setTitle(embedMi ? 'Embed Duyuru Oluştur' : 'Düz Mesaj Duyurusu Oluştur');

    if (embedMi) {
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('baslik')
            .setLabel('Embed Başlığı')
            .setPlaceholder('Örn: Sunucu Duyurusu')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(256),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('mesaj')
            .setLabel('Duyuru Metni')
            .setPlaceholder('Kanala gönderilecek duyuru metnini yaz...')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(2000),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('gorsel')
            .setLabel('Görsel URL (İsteğe Bağlı)')
            .setPlaceholder('https://... (Boş bırakılırsa görsel eklenmez)')
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setMaxLength(500),
        ),
      );
    } else {
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('mesaj')
            .setLabel('Düz Mesaj Metni')
            .setPlaceholder('Kanala düz metin olarak gönderilecek mesajı yaz...')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(2000),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('gorsel')
            .setLabel('Ek Görsel URL (İsteğe Bağlı)')
            .setPlaceholder('https://... (Girilirse mesajın altına eklenir)')
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setMaxLength(500),
        ),
      );
    }

    await etkilesim.showModal(modal);

    const modalYanit = await etkilesim
      .awaitModalSubmit({
        filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
        time: 120_000,
      })
      .catch(() => null);

    if (!modalYanit) return;

    const baslik = embedMi ? modalYanit.fields.getTextInputValue('baslik').trim() : null;
    const duyuruMetni = modalYanit.fields.getTextInputValue('mesaj').trim();
    const gorselUrl = modalYanit.fields.getTextInputValue('gorsel')?.trim() || '';

    if (gorselUrl && !gecerliGorselUrlMi(gorselUrl)) {
      return modalYanit.reply(
        ui.kartErr(MODUL, 'Görsel bağlantısı geçerli bir `http://` veya `https://` adresi olmalıdır.'),
      );
    }

    let gonderilenMesaj;

    if (embedMi) {
      const embed = duyuruEmbedOlustur(etkilesim.guild, {
        baslik,
        mesaj: duyuruMetni,
        gorselUrl,
      });
      const payload = {
        embeds: [embed],
        allowedMentions: etiket.allowedMentions,
      };
      if (etiket.etiketMetni) {
        payload.content = etiket.etiketMetni;
      }
      gonderilenMesaj = await hedefKanal.send(payload);
    } else {
      const birlesikMetin = etiket.etiketMetni
        ? `${etiket.etiketMetni}\n\n${duyuruMetni}`
        : duyuruMetni;
      const payload = {
        content: birlesikMetin,
        allowedMentions: etiket.allowedMentions,
      };
      if (gecerliGorselUrlMi(gorselUrl)) {
        payload.files = [gorselUrl];
      }
      gonderilenMesaj = await hedefKanal.send(payload);
    }

    const simdi = Date.now();
    const tarihTr = new Date(simdi).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });

    console.log(
      `[duyuru] Sunucu: ${etkilesim.guild.name} (${etkilesim.guildId}) | Yetkili: ${etkilesim.user.tag} (${etkilesim.user.id}) | Kanal: #${hedefKanal.name} (${hedefKanal.id}) | MesajID: ${gonderilenMesaj.id} | Tür: ${embedMi ? 'Embed' : 'Düz Mesaj'} | Etiket: ${etiket.logEtiketi} | Zaman: ${tarihTr}`,
    );

    const logEmbed = ui
      .embed(
        MODUL,
        `${E.send} Kanal Duyurusu Gönderildi`,
        [
          `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
          `│ ${E.kanal} **Kanal:** <#${hedefKanal.id}> (\`${hedefKanal.id}\`)`,
          `│ ${E.liste} **Mesaj ID:** \`${gonderilenMesaj.id}\``,
          `│ ${E.liste} **Tür:** \`${embedMi ? 'Embed' : 'Düz Mesaj'}\``,
          `│ ${E.etiket || E.liste} **Etiket:** ${etiket.logEtiketi}`,
          `│ ${E.tarih} **Zaman:** <t:${Math.floor(simdi / 1000)}:F>`,
        ].join('\n'),
        ui.BRAND.color,
      )
      .setFooter({ text: `${ui.BRAND.footer} • ${MODUL}` });

    await modLogGonder(etkilesim.guild, logEmbed).catch(() => {});

    const duzenleBtnId = `duyuru_btn_duzenle:${etkilesim.id}`;
    const silBtnId = `duyuru_btn_sil:${etkilesim.id}`;

    const islemSatiriOlustur = (devreDisi = false) =>
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(duzenleBtnId)
          .setLabel('Düzenle')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(devreDisi),
        new ButtonBuilder()
          .setCustomId(silBtnId)
          .setLabel('Sil')
          .setStyle(ButtonStyle.Danger)
          .setDisabled(devreDisi),
      );

    const durumMetniOlustur = (ekNot = '') =>
      [
        `Duyuru <#${hedefKanal.id}> kanalına **${embedMi ? 'Embed' : 'Düz Mesaj'}** olarak gönderildi.`,
        `• **Mesaj ID:** \`${gonderilenMesaj.id}\``,
        `• **Etiket:** ${etiket.logEtiketi}`,
        ekNot,
      ]
        .filter(Boolean)
        .join('\n');

    const yanit = await modalYanit.reply({
      components: [
        ui.kart({
          baslik: `${E.onay} Duyuru Gönderildi`,
          giris: durumMetniOlustur(),
          altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
          bilesenSatirlari: [islemSatiriOlustur(false)],
        }),
      ],
      flags: [GIZLI, V2],
      withResponse: true,
    });

    const yanitMesaji = yanit.resource?.message || (await modalYanit.fetchReply());
    const toplayici = yanitMesaji.createMessageComponentCollector({
      filter: (i) => i.user.id === etkilesim.user.id && [duzenleBtnId, silBtnId].includes(i.customId),
      time: 15 * 60 * 1000,
    });

    toplayici.on('collect', async (btnEtkilesim) => {
      if (!btnEtkilesim.member?.permissions?.has(PermissionFlagsBits.Administrator)) {
        return btnEtkilesim.reply(
          ui.kartErr(MODUL, 'Bu işlemi yalnızca **Yönetici** yetkisine sahip kişiler yapabilir.'),
        );
      }

      const guncelMesaj = await hedefKanal.messages.fetch(gonderilenMesaj.id).catch(() => null);
      if (!guncelMesaj) {
        toplayici.stop('bulunamadi');
        return btnEtkilesim.update({
          components: [
            ui.kart({
              baslik: `${E.uyari} Mesaj Bulunamadı`,
              giris: durumMetniOlustur('• **Durum:** `Kanaldaki mesaj bulunamadı veya daha önce silinmiş`'),
              altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
              bilesenSatirlari: [islemSatiriOlustur(true)],
            }),
          ],
          flags: [GIZLI, V2],
        });
      }

      if (btnEtkilesim.customId === silBtnId) {
        await guncelMesaj.delete().catch(() => null);
        toplayici.stop('silindi');

        const silZaman = Date.now();
        const silTarihTr = new Date(silZaman).toLocaleString('tr-TR', {
          timeZone: 'Europe/Istanbul',
        });

        console.log(
          `[duyuru:buton-sil] Sunucu: ${etkilesim.guild.name} (${etkilesim.guildId}) | Yetkili: ${btnEtkilesim.user.tag} (${btnEtkilesim.user.id}) | Kanal: #${hedefKanal.name} (${hedefKanal.id}) | MesajID: ${gonderilenMesaj.id} | Zaman: ${silTarihTr}`,
        );

        const silLogEmbed = ui
          .embed(
            MODUL,
            `${E.red} Duyuru Mesajı Silindi`,
            [
              `│ ${E.westonOnay} **Yetkili:** <@${btnEtkilesim.user.id}> (\`${btnEtkilesim.user.tag}\`)`,
              `│ ${E.kanal} **Kanal:** <#${hedefKanal.id}> (\`${hedefKanal.id}\`)`,
              `│ ${E.liste} **Mesaj ID:** \`${gonderilenMesaj.id}\``,
              `│ ${E.tarih} **Zaman:** <t:${Math.floor(silZaman / 1000)}:F>`,
            ].join('\n'),
            ui.BRAND.warn || ui.BRAND.color,
          )
          .setFooter({ text: `${ui.BRAND.footer} • ${MODUL}` });

        await modLogGonder(etkilesim.guild, silLogEmbed).catch(() => {});

        return btnEtkilesim.update({
          components: [
            ui.kart({
              baslik: `${E.red} Duyuru Silindi`,
              giris: durumMetniOlustur('• **Durum:** `Kanaldaki mesaj silindi`'),
              altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
              bilesenSatirlari: [islemSatiriOlustur(true)],
            }),
          ],
          flags: [GIZLI, V2],
        });
      }

      // btnEtkilesim.customId === duzenleBtnId
      const mevcutEmbed = guncelMesaj.embeds?.[0] || null;
      const duzenleModalId = `duyuru_btn_duzenle_modal:${btnEtkilesim.id}`;
      const duzenleModal = new ModalBuilder()
        .setCustomId(duzenleModalId)
        .setTitle(mevcutEmbed ? 'Embed Duyuruyu Düzenle' : 'Düz Mesaj Duyuruyu Düzenle');

      if (mevcutEmbed) {
        duzenleModal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('baslik')
              .setLabel('Yeni Embed Başlığı')
              .setValue((mevcutEmbed.title || '').slice(0, 256))
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setMaxLength(256),
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('mesaj')
              .setLabel('Yeni Duyuru Metni')
              .setValue((mevcutEmbed.description || '').slice(0, 2000))
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(2000),
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('gorsel')
              .setLabel('Yeni Görsel URL (Boş = Kaldır)')
              .setValue((mevcutEmbed.image?.url || '').slice(0, 500))
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
              .setMaxLength(500),
          ),
        );
      } else {
        const hamIcerik = guncelMesaj.content || '';
        const temizIcerik =
          etiket.etiketMetni && hamIcerik.startsWith(`${etiket.etiketMetni}\n\n`)
            ? hamIcerik.slice(`${etiket.etiketMetni}\n\n`.length)
            : hamIcerik;

        duzenleModal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('mesaj')
              .setLabel('Yeni Mesaj Metni')
              .setValue(temizIcerik.slice(0, 2000))
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(2000),
          ),
        );
      }

      await btnEtkilesim.showModal(duzenleModal);

      const duzenleYanit = await btnEtkilesim
        .awaitModalSubmit({
          filter: (m) => m.customId === duzenleModalId && m.user.id === btnEtkilesim.user.id,
          time: 120_000,
        })
        .catch(() => null);

      if (!duzenleYanit) return;

      const yeniMetin = duzenleYanit.fields.getTextInputValue('mesaj').trim();

      if (mevcutEmbed) {
        const yeniBaslik = duzenleYanit.fields.getTextInputValue('baslik').trim();
        const yeniGorsel = duzenleYanit.fields.getTextInputValue('gorsel')?.trim() || '';

        if (yeniGorsel && !gecerliGorselUrlMi(yeniGorsel)) {
          return duzenleYanit.reply(
            ui.kartErr(MODUL, 'Görsel bağlantısı geçerli bir `http://` veya `https://` adresi olmalıdır.'),
          );
        }

        const guncelEmbed = EmbedBuilder.from(mevcutEmbed)
          .setTitle(yeniBaslik)
          .setDescription(yeniMetin)
          .setImage(gecerliGorselUrlMi(yeniGorsel) ? yeniGorsel : null);

        await guncelMesaj.edit({ embeds: [guncelEmbed] });
      } else {
        const yeniIcerik = etiket.etiketMetni ? `${etiket.etiketMetni}\n\n${yeniMetin}` : yeniMetin;
        await guncelMesaj.edit({
          content: yeniIcerik,
          allowedMentions: etiket.allowedMentions,
        });
      }

      const duzenleZaman = Date.now();
      const duzenleTarihTr = new Date(duzenleZaman).toLocaleString('tr-TR', {
        timeZone: 'Europe/Istanbul',
      });

      console.log(
        `[duyuru:buton-duzenle] Sunucu: ${etkilesim.guild.name} (${etkilesim.guildId}) | Yetkili: ${btnEtkilesim.user.tag} (${btnEtkilesim.user.id}) | Kanal: #${hedefKanal.name} (${hedefKanal.id}) | MesajID: ${gonderilenMesaj.id} | Zaman: ${duzenleTarihTr}`,
      );

      const duzenleLogEmbed = ui
        .embed(
          MODUL,
          `${E.liste} Duyuru Mesajı Düzenlendi`,
          [
            `│ ${E.westonOnay} **Yetkili:** <@${btnEtkilesim.user.id}> (\`${btnEtkilesim.user.tag}\`)`,
            `│ ${E.kanal} **Kanal:** <#${hedefKanal.id}> (\`${hedefKanal.id}\`)`,
            `│ ${E.liste} **Mesaj ID:** \`${gonderilenMesaj.id}\``,
            `│ ${E.tarih} **Zaman:** <t:${Math.floor(duzenleZaman / 1000)}:F>`,
          ].join('\n'),
          ui.BRAND.color,
        )
        .setFooter({ text: `${ui.BRAND.footer} • ${MODUL}` });

      await modLogGonder(etkilesim.guild, duzenleLogEmbed).catch(() => {});

      await duzenleYanit.update({
        components: [
          ui.kart({
            baslik: `${E.onay} Duyuru Güncellendi`,
            giris: durumMetniOlustur('• **Durum:** `Mesaj içeriği güncellendi`'),
            altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
            bilesenSatirlari: [islemSatiriOlustur(false)],
          }),
        ],
        flags: [GIZLI, V2],
      });
    });
  },
};