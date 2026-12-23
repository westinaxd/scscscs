
const { PermissionFlagsBits } = require('discord.js');
const { getSettings } = require('./settingsService');

function hasManagerPermission(interaction) {
  const permissions = interaction.memberPermissions;

  return Boolean(
    permissions?.has(PermissionFlagsBits.Administrator) ||
    permissions?.has(PermissionFlagsBits.ManageGuild)
  );
}

function hasAllowedRole(interaction, allowedRoles) {
  const memberRoles = interaction.member?.roles?.cache;

  if (!memberRoles) return false;

  return allowedRoles.some(roleId => memberRoles.has(roleId));
}

async function checkVisibility(interaction) {
  if (!interaction.guild) return false;

  const settings = getSettings(interaction.guild.id);
  const visibility = settings.visibility || {};
  const mode = visibility.mode || 'managers';

  // Yönetici ve sunucu yönetme yetkisi olanlar her zaman erişebilir.
  if (hasManagerPermission(interaction)) return true;

  if (mode === 'everyone') return true;

  if (mode === 'selected_roles') {
    const allowedRoles = visibility.allowedRoles || [];

    if (hasAllowedRole(interaction, allowedRoles)) {
      return true;
    }
  }

  await interaction.reply({
    content: 'Bu istatistik komutunu görüntüleme yetkin bulunmuyor.',
    ephemeral: true,
  }).catch(() => {});

  return false;
}

module.exports = {
  checkVisibility,
  hasManagerPermission,
  hasAllowedRole,
};
