
const {
  SlashCommandBuilder,
} = require('discord.js');

const {
  hasManagerPermission,
} = require('../modules/memberManagement/visibilityService');

const {
  testRaporGonder,
} = require('../modules/memberManagement/reportService');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('istatistiktest')
    .setDescription('İstatistik raporlarını test amaçlı gönderir.')
    .setDMPermission(false)
    .addStringOption(option =>
      option
        .setName('tur')
        .setDescription('Test etmek istediğin rapor türü')
        .setRequired(true)
        .addChoices(
          { name: 'Günlük Rapor', value: 'daily' },
          { name: 'Haftalık Rapor', value: 'weekly' },
          { name: 'Aylık Rapor', value: 'monthly' }
        )
    ),

  async execute(interaction) {
    if (!interaction.guild) return;

    if (!hasManagerPermission(interaction)) {
      return interaction.reply({
        content: 'Bu komutu kullanmak için Sunucuyu Yönet veya Yönetici yetkisine sahip olmalısın.',
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const type = interaction.options.getString('tur');

      const period = await testRaporGonder(
        interaction.client,
        interaction.guild,
        type
      );

      const titles = {
        daily: 'Günlük',
        weekly: 'Haftalık',
        monthly: 'Aylık',
      };

      return interaction.editReply({
        content:
          `✅ **${titles[type]} rapor testi başarılı!**\n` +
          `Rapor kanalına gönderildi.\n` +
          `Dönem: **${period.startDate} – ${period.endDate}**`,
      });
    } catch (error) {
      console.error('[İSTATİSTİK TEST]', error);

      return interaction.editReply({
        content: `❌ Rapor testi başarısız: ${error.message}`,
      });
    }
  },
};
