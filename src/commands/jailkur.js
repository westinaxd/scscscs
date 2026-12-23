const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { setupJailSystem } = require('../modules/jailManager');
const ui = require('../ui');

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;

module.exports = {
  category: 'moderasyon',
  data: new SlashCommandBuilder()
    .setName('jailkur')
    .setDescription('Cezalı rolünü ve özel cezalı kanalını oluşturup diğer tüm kanalları gizler')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),

  async execute(etkilesim) {
    if (!etkilesim.member.permissions.has(PermissionFlagsBits.Administrator)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Yönetici** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    await etkilesim.deferReply({ flags: GIZLI });

    try {
      const { jailRole, jailChannel, kapatilanKanal } = await setupJailSystem(etkilesim.guild);

      const embed = ui
        .embed(
          MODUL,
          `${E.westonOnay} Jail Sistemi Başarıyla Kuruldu`,
          [
            `│ ${E.settings} **Cezalı Rolü:** ${jailRole} (\`${jailRole.id}\`)`,
            `│ ${E.kanal} **Özel Kanal:** ${jailChannel} (\`${jailChannel.id}\`)`,
            `│ ${E.onay} **Kilitlenen Kanal Sayısı:** \`${kapatilanKanal}\` kanal`,
            ``,
            `${E.uyari} **Önemli:** ${jailRole} rolünün rol sıralamasında botun kendi rolünün **altında** olduğundan emin ol.`,
          ].join('\n'),
          ui.BRAND.ok,
        )
        .setFooter({
          text: `© 2026 developed by westina • ${MODUL}`,
          iconURL: etkilesim.client.user.displayAvatarURL(),
        });

      await etkilesim.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('[jailkur] hata:', error);
      await etkilesim.editReply({
        embeds: [
          ui.err(
            MODUL,
            'Kurulum sırasında hata oluştu. Botun rolünün üst sıralarda olduğundan ve **Rolleri/Kanalları Yönet** yetkisine sahip olduğundan emin ol.',
          ),
        ],
      });
    }
  },
};