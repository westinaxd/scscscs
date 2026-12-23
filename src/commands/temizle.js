const {
  SlashCommandBuilder, PermissionFlagsBits, MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const MOD = 'Moderasyon';
const MAX_AGE = 14 * 24 * 60 * 60 * 1000;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('temizle')
    .setDescription('Kanaldan belirtilen miktarda mesajı siler')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setDMPermission(false)
    .addIntegerOption(o => o.setName('miktar').setDescription('Silinecek mesaj sayısı (1-100)')
      .setMinValue(1).setMaxValue(100).setRequired(true))
    .addUserOption(o => o.setName('kullanici').setDescription('Sadece bu kullanıcının mesajlarını sil'))
    .addBooleanOption(o => o.setName('botlar').setDescription('Sadece bot mesajlarını sil')),

  async execute(interaction) {
    const E = MessageFlags.Ephemeral;
    const channel = interaction.channel;

    // Kodda ikinci güvenlik kontrolü
    if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageMessages)) {
      return interaction.reply({ embeds: [ui.err(MOD, 'Bu komut için **Mesajları Yönet** yetkisine sahip olmalısın.')], flags: E });
    }

    const botPerms = channel.permissionsFor(interaction.guild.members.me);
    if (!botPerms?.has([PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) {
      return interaction.reply({
        embeds: [ui.err(MOD, 'Bu kanalda benim **Mesajları Yönet** ve **Mesaj Geçmişini Oku** yetkilerim yok.')],
        flags: E,
      });
    }

    const amount = interaction.options.getInteger('miktar');
    const user = interaction.options.getUser('kullanici');
    const botsOnly = interaction.options.getBoolean('botlar');

    await interaction.deferReply({ flags: E });

    try {
      let targets;

      if (user || botsOnly) {
        // Filtre varsa son 100 mesajı çekip filtreleyerek istenen kadarını al
        const fetched = await channel.messages.fetch({ limit: 100 });
        targets = fetched
          .filter(m => (user ? m.author.id === user.id : true) && (botsOnly ? m.author.bot : true))
          .first(amount);
      } else {
        targets = await channel.messages.fetch({ limit: amount });
      }

      const list = [...(targets.values?.() ?? targets)];
      const fresh = list.filter(m => Date.now() - m.createdTimestamp < MAX_AGE);
      const tooOld = list.length - fresh.length;

      if (!fresh.length) {
        return interaction.editReply({
          embeds: [ui.err(MOD, list.length
            ? 'Silinecek mesajların hepsi **14 günden eski**, Discord bunları toplu silmeye izin vermiyor.'
            : 'Silinecek uygun mesaj bulunamadı.')],
        });
      }

      const deleted = await channel.bulkDelete(fresh, true);

      let text = `**${deleted.size}** mesaj silindi.`;
      if (user) text += `\nFiltre: <@${user.id}>`;
      if (botsOnly) text += `\nFiltre: sadece botlar`;
      if (tooOld) text += `\n⚠️ **${tooOld}** mesaj 14 günden eski olduğu için silinemedi.`;

      await interaction.editReply({ embeds: [ui.ok(MOD, text)] });

      // Not: sonuç zaten sadece komutu kullanana görünür (ephemeral), kanal kirlenmez
    } catch (err) {
      console.error('[Temizle]', err);
      await interaction.editReply({
        embeds: [ui.err(MOD, `Mesajlar silinemedi: \`${err.message}\``)],
      });
    }
  },
};