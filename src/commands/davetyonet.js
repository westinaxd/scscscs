const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const {
  bonusDavetAyarla,
  kullaniciDavetleriniSifirla,
  kullaniciDavetIstatistigi,
} = require('../modules/inviteTracker');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Davet';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

function ozetKartOlustur(hedefKullanici, istatistik, panelId, devreDisi = false) {
  const bonusEtiket = istatistik.bonus > 0 ? `+${istatistik.bonus}` : `${istatistik.bonus}`;

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`davetyonet:bonus_ekle:${hedefKullanici.id}:${panelId}`)
      .setLabel('Bonus Ekle')
      .setEmoji(E.arti)
      .setStyle(ButtonStyle.Success)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`davetyonet:bonus_cikar:${hedefKullanici.id}:${panelId}`)
      .setLabel('Bonus Çıkar')
      .setEmoji(E.eksi)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`davetyonet:sifirla:${hedefKullanici.id}:${panelId}`)
      .setLabel('Davetleri Sıfırla')
      .setEmoji(E.trash)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi),
  );

  return ui.kart({
    baslik: `${E.settings} Davet Yönetimi • ${hedefKullanici.username}`,
    giris: `<@${hedefKullanici.id}> kullanıcısının davet bakiyesini düzenle veya sıfırla.`,
    gorselUrl: hedefKullanici.displayAvatarURL({ size: 256 }),
    bolumler: [
      {
        baslik: `${E.liste} Güncel Davet Durumu:`,
        cizgi: true,
        maddeler: [
          `• ${E.westonOnay} **Net Davet:** \`${istatistik.net}\``,
          `• ${E.onay} **Geçerli:** \`${istatistik.gecerli}\` • ${E.cikis} **Ayrılan:** \`${istatistik.ayrilan}\` • ${E.uyari} **Sahte:** \`${istatistik.sahte}\``,
          `• ${E.arti} **Bonus / Düzeltme:** \`${bonusEtiket}\``,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [butonSatiri],
  });
}

module.exports = {
  category: 'topluluk',
  data: new SlashCommandBuilder()
    .setName('davetyönet')
    .setDescription('Kullanıcının davetlerine bonus ekler/çıkarır veya davetlerini sıfırlar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addUserOption((opt) =>
      opt.setName('kullanici').setDescription('İşlem yapılacak üye').setRequired(true),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
      );
    }

    const hedefKullanici = etkilesim.options.getUser('kullanici', true);
    const panelId = etkilesim.id;
    let guncel = kullaniciDavetIstatistigi(etkilesim.guildId, hedefKullanici.id, 'all');

    const yanit = await etkilesim.reply({
      components: [ozetKartOlustur(hedefKullanici, guncel, panelId)],
      flags: [GIZLI, V2],
      withResponse: true,
    });

    const mesaj = yanit.resource?.message || (await etkilesim.fetchReply());
    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.user.id === etkilesim.user.id && i.customId.endsWith(`:${panelId}`),
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        const [, islem] = i.customId.split(':');

        if (islem === 'bonus_ekle' || islem === 'bonus_cikar') {
          const eklemeMi = islem === 'bonus_ekle';
          const modalId = `davetyonet_modal:${islem}:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle(eklemeMi ? 'Bonus Davet Ekle' : 'Bonus Davet Çıkar');

          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('miktar')
                .setLabel(eklemeMi ? 'Eklenecek Davet Sayısı' : 'Çıkarılacak Davet Sayısı')
                .setPlaceholder('Örn: 5')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(6),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('sebep')
                .setLabel('Sebep (İsteğe Bağlı)')
                .setPlaceholder('Örn: Etkinlik ödülü')
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setMaxLength(150),
            ),
          );

          await i.showModal(modal);
          const modalYanit = await i
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === i.user.id,
              time: 120_000,
            })
            .catch(() => null);

          if (!modalYanit) return;

          const hamMiktar = Number.parseInt(modalYanit.fields.getTextInputValue('miktar').trim(), 10);
          const sebep = modalYanit.fields.getTextInputValue('sebep')?.trim() || null;

          if (!Number.isFinite(hamMiktar) || hamMiktar <= 0) {
            return await modalYanit.reply(
              ui.kartErr(MODUL, 'Lütfen `0`dan büyük geçerli bir sayı gir.'),
            );
          }

          const delta = eklemeMi ? hamMiktar : -hamMiktar;
          guncel = bonusDavetAyarla(
            etkilesim.guildId,
            hedefKullanici.id,
            etkilesim.user.id,
            delta,
            sebep,
          );

          return await modalYanit.update({
            components: [ozetKartOlustur(hedefKullanici, guncel, panelId)],
            flags: [GIZLI, V2],
          });
        }

        if (islem === 'sifirla') {
          const modalId = `davetyonet_modal:sifirla:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Davetleri Sıfırla');

          modal.addComponents(
            new TextInputBuilder()
              .setCustomId('sebep')
              .setLabel('Sıfırlama Sebebi (İsteğe Bağlı)')
              .setPlaceholder('Örn: Sezon sıfırlaması')
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
              .setMaxLength(150),
          );

          await i.showModal(modal);
          const modalYanit = await i
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === i.user.id,
              time: 120_000,
            })
            .catch(() => null);

          if (!modalYanit) return;

          const sebep = modalYanit.fields.getTextInputValue('sebep')?.trim() || null;
          guncel = kullaniciDavetleriniSifirla(
            etkilesim.guildId,
            hedefKullanici.id,
            etkilesim.user.id,
            sebep,
          );

          return await modalYanit.update({
            components: [ozetKartOlustur(hedefKullanici, guncel, panelId)],
            flags: [GIZLI, V2],
          });
        }
      } catch (err) {
        console.error('[davetyonet:collect] hata:', err);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim
          .editReply({
            components: [ozetKartOlustur(hedefKullanici, guncel, panelId, true)],
            flags: [GIZLI, V2],
          })
          .catch(() => {});
      }
    });
  },
};