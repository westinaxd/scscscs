// src/commands/qr.js
const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'QR Kod';

module.exports = {
  category: 'kullanici',
  data: new SlashCommandBuilder()
    .setName('qr')
    .setDescription('Girilen metin veya link için anlık QR kod oluşturur')
    .setDMPermission(false)
    .addStringOption((opt) =>
      opt
        .setName('içerik')
        .setDescription('QR koda dönüştürülecek link veya metin')
        .setRequired(true)
        .setMaxLength(500),
    ),

  async execute(etkilesim) {
    const icerik = etkilesim.options.getString('içerik').trim();
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=512x512&margin=16&data=${encodeURIComponent(
      icerik,
    )}`;

    const embed = new EmbedBuilder()
      .setColor(0x2b2d31)
      .setTitle(`${E.info} QR Kod Oluşturuldu`)
      .setDescription(`**İçerik:**\n\`\`\`${icerik.slice(0, 450)}\`\`\``)
      .setImage(qrUrl)
      .setFooter({
        text: `${ui.BRAND.footer} • ${MODUL}`,
      })
      .setTimestamp();

    const butonSatiri = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel('Görseli Aç / İndir')
        .setEmoji(E.link)
        .setStyle(ButtonStyle.Link)
        .setURL(qrUrl),
    );

    return etkilesim.reply({
      embeds: [embed],
      components: [butonSatiri],
    });
  },
};
