// src/commands/durumkanal.js
const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const {
  statusKanaliniAyarla,
  statusKanaliniGetir,
  botAktifOlduBildir,
} = require('../modules/statusManager');
const ui = require('../ui');

module.exports = {
  category: 'sahip',
  data: new SlashCommandBuilder()
    .setName('durumkanal')
    .setDescription('Bot aktif/restart durum mesajlarının gönderileceği kanalı ayarlar')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption((o) =>
      o
        .setName('kanal')
        .setDescription('Durum kartlarının atılacağı metin kanalı')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false),
    )
    .addStringOption((o) =>
      o
        .setName('kanal_id')
        .setDescription('İstersen doğrudan kanal ID girebilirsin')
        .setRequired(false),
    )
    .addBooleanOption((o) =>
      o
        .setName('test_gonder')
        .setDescription('Ayarlandıktan sonra kanala örnek aktif kartı gönder')
        .setRequired(false),
    ),

  async execute(etkilesim) {
    const secilenKanal = etkilesim.options.getChannel('kanal');
    const girilenId = etkilesim.options.getString('kanal_id')?.trim();
    const testGonder = etkilesim.options.getBoolean('test_gonder') ?? false;

    const hedefId = secilenKanal?.id || girilenId || statusKanaliniGetir();

    if (!hedefId || !/^\d{17,20}$/.test(hedefId)) {
      return etkilesim.reply(
        ui.kartErr('Durum Kanalı', 'Geçerli bir kanal seçmeli veya 17-20 haneli bir **kanal ID** girmelisin.', true),
      );
    }

    statusKanaliniAyarla(hedefId);

    if (testGonder) {
      await botAktifOlduBildir(etkilesim.client, hedefId);
    }

    return etkilesim.reply(
      ui.kartOk(
        'Durum Kanalı',
        `Durum log kanalı <#${hedefId}> (\`${hedefId}\`) olarak ayarlandı.${testGonder ? ' Örnek aktif kart gönderildi.' : ''}`,
        true,
      ),
    );
  },
};
