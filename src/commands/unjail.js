const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { unjailMember } = require('../modules/jailManager');
const ui = require('../ui');

const MODUL = 'Moderasyon';
const GIZLI = MessageFlags.Ephemeral;

module.exports = {
  category: 'moderasyon',
  data: new SlashCommandBuilder()
    .setName('unjail')
    .setDescription('Kullanıcıyı karantinadan çıkarır ve önceki rollerini geri verir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Karantinası kaldırılacak kullanıcı').setRequired(true),
    )
    .addStringOption((o) =>
      o.setName('sebep').setDescription('Karantina kaldırma sebebi').setRequired(false),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Üyelere Zaman Aşımı Uygula** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    const hedefUser = etkilesim.options.getUser('kullanici');
    const sebep = etkilesim.options.getString('sebep')?.trim() || 'Yetkili tarafından kaldırıldı';

    await etkilesim.deferReply({ flags: GIZLI });

    try {
      await unjailMember({
        guild: etkilesim.guild,
        targetId: hedefUser.id,
        moderatorUser: etkilesim.user,
        reason: sebep,
      });

      await etkilesim.editReply({
        embeds: [ui.ok(MODUL, `<@${hedefUser.id}> karantinadan çıkarıldı ve eski rolleri geri verildi.`)],
      });
    } catch (err) {
      if (err.message === 'NOT_JAILED') {
        return etkilesim.editReply({
          embeds: [ui.err(MODUL, 'Bu kullanıcı şu anda karantinada değil.')],
        });
      }
      console.error('[unjail] hata:', err);
      await etkilesim.editReply({
        embeds: [ui.err(MODUL, `İşlem sırasında hata oluştu: \`${err.message}\``)],
      });
    }
  },
};