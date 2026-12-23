// src/commands/tempvoice.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');
const tempvoice = require('../modules/tempvoice');
const ui = require('../ui');

const MODUL = 'TempVoice';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

module.exports = {
  category: 'ses',
  data: new SlashCommandBuilder()
    .setName('tempvoice')
    .setDescription('Weston Özel Ses Kanalı (TempVoice) Sistemi')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((s) =>
      s
        .setName('kurulum')
        .setDescription('Tüm geçici ses kanalı ayarlarını açılır menülerle yönetebileceğin kontrol panelini açar'),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu paneli açmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
      );
    }

    const gorunum = tempvoice.kurulumGorunumuOlustur(etkilesim.guild);
    return etkilesim.reply({ ...gorunum, flags: [GIZLI, V2] });
  },
};