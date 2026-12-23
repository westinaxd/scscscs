// src/commands/uyeyonetim.js
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getSettings } = require('../modules/memberManagement/settingsService');
const { hasManagerPermission } = require('../modules/memberManagement/visibilityService');
const ui = require('../ui');

const MODUL = 'Üye Yönetimi';
const E = ui.EMOJIS || {};
const GIZLI = MessageFlags.Ephemeral;

function durum(deger) {
  return deger ? '🟢 Açık' : '🔴 Kapalı';
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('uyeyonetim')
    .setDescription('Üye yönetimi ve istatistik kontrol panelini açar.')
    .setDMPermission(false),

  async execute(interaction) {
    if (!interaction.guild) return;

    if (!hasManagerPermission(interaction)) {
      return interaction.reply({
        content: 'Bu paneli kullanmak için Sunucuyu Yönet veya Yönetici yetkisine sahip olmalısın.',
        flags: GIZLI,
      });
    }

    await interaction.deferReply({ flags: GIZLI });

    try {
      const guild = interaction.guild;
      const ayarlar = getSettings(guild.id);

      const uyeler = await guild.members.fetch();

      const botSayisi = uyeler.filter((member) => member.user.bot).size;
      const uyeSayisi = uyeler.size - botSayisi;

      const embed = ui
        .embed(
          MODUL,
          `${E.member || '👤'} Üye Yönetim Merkezi`,
          `**${guild.name}** sunucusunun üye yönetimi ve takip merkezi.`,
        )
        .setThumbnail(guild.iconURL({ size: 256 }))
        .addFields(
          {
            name: `${E.info || 'ℹ️'} Sunucu Özeti`,
            value: [
              `│ Toplam Üye: \`${guild.memberCount}\``,
              `│ Bot: \`${botSayisi}\``,
              `│ İnsan Üye: \`${uyeSayisi}\``,
              `│ Kanal: \`${guild.channels.cache.size}\``,
              `│ Rol: \`${guild.roles.cache.size}\``,
            ].join('\n'),
            inline: false,
          },
          {
            name: `${E.ses || '🔊'} Takip Sistemleri`,
            value: [
              `│ Genel Sistem: ${durum(ayarlar?.enabled)}`,
              `│ Mesaj Takibi: ${durum(ayarlar?.messageTracking?.enabled)}`,
              `│ Ses Takibi: ${durum(ayarlar?.voiceTracking?.enabled)}`,
              `│ Raporlama: ${durum(ayarlar?.reports?.enabled)}`,
            ].join('\n'),
            inline: false,
          },
          {
            name: `${E.info || 'ℹ️'} Yönetim Komutları`,
            value: [
              '`/stats` — Üye ses ve mesaj istatistikleri',
              '`/istatistikayar` — Takip sistemi ayarları',
            ].join('\n'),
            inline: false,
          },
        )
        .setFooter({
          text: 'Weston • Üye Yönetim Sistemi',
        });

      return interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('[Üye Yönetimi]', error);

      return interaction.editReply({
        content: 'Üye yönetim paneli hazırlanırken bir hata oluştu.',
        embeds: [],
      });
    }
  },
};