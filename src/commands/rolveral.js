const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  PermissionFlagsBits,
} = require('discord.js');

const EMOJI = {
  onay: '<a:w_onay:1577446063667810304>',
  red: '<:w_red:1577446061868322816>',
  info: '<:w_info:1577446038313238689>',
  uyari: '<:w_uyari:1577446028393578650>',
  member: '<:w_member:1577446042721320980>',
  list: '<:w_list:1577446023251632158>',
  settings: '<a:settings:1577451145218097192>',
  arti: '<:w_arti:1577453619429515384>',
  eksi: '<:w_eksi:1577453628275425431>',
};

function uyeyeRolOzeti(member, guildId) {
  const roller = member.roles.cache
    .filter((r) => r.id !== guildId)
    .sort((a, b) => b.position - a.position)
    .map((r) => `<@&${r.id}>`);

  if (!roller.length) return 'Üyenin şu an ek rolü yok.';
  return roller.slice(0, 20).join(', ') + (roller.length > 20 ? ` *+${roller.length - 20} rol daha*` : '');
}

function panelEmbedOlustur({ guild, targetMember, actorUser, seciliRolIds, sonIslemMetni }) {
  const rolListesiMetni = seciliRolIds.length
    ? seciliRolIds.map((id) => `<@&${id}>`).join(', ')
    : 'Henüz rol seçilmedi';

  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setAuthor({
      name: `${guild.name} • Rol Ver / Al Paneli`,
      iconURL: guild.iconURL({ size: 256 }) || undefined,
    })
    .setThumbnail(targetMember.user.displayAvatarURL({ size: 512 }))
    .addFields(
      {
        name: `${EMOJI.member} Hedef Üye`,
        value: `• **Kullanıcı:** ${targetMember} (\`${targetMember.user.username}\`)\n• **ID:** \`${targetMember.id}\``,
        inline: false,
      },
      {
        name: `${EMOJI.list} Üyenin Mevcut Rolleri`,
        value: uyeyeRolOzeti(targetMember, guild.id),
        inline: false,
      },
      {
        name: `${EMOJI.settings} Seçili Roller (${seciliRolIds.length})`,
        value: rolListesiMetni,
        inline: false,
      },
    )
    .setFooter({
      text: `İşlemi yapan: ${actorUser.tag}`,
      iconURL: actorUser.displayAvatarURL({ size: 256 }),
    })
    .setTimestamp();

  if (sonIslemMetni) {
    embed.addFields({
      name: `${EMOJI.info} Son İşlem Özeti`,
      value: sonIslemMetni.slice(0, 1024),
      inline: false,
    });
  }

  return embed;
}

function bilesenleriOlustur({ sessionId, seciliRolIds, disabled = false }) {
  const roleMenu = new RoleSelectMenuBuilder()
    .setCustomId(`rolveral_roller:${sessionId}`)
    .setPlaceholder('Verilecek veya alınacak rolleri seç...')
    .setMinValues(1)
    .setMaxValues(10)
    .setDisabled(disabled);

  const actionMenu = new StringSelectMenuBuilder()
    .setCustomId(`rolveral_islem:${sessionId}`)
    .setPlaceholder(
      seciliRolIds.length
        ? 'Seçili roller için işlem seç (Rol Ver / Rol Al)...'
        : 'Önce yukarıdan rol seç, sonra işlem seç...',
    )
    .setDisabled(disabled || seciliRolIds.length === 0)
    .addOptions([
      {
        label: 'Rol Ver',
        value: 'ver',
        description: 'Seçilen rolleri hedef kullanıcıya ekler',
        emoji: { id: '1577453619429515384', name: 'w_arti' },
      },
      {
        label: 'Rol Al',
        value: 'al',
        description: 'Seçilen rolleri hedef kullanıcıdan kaldırır',
        emoji: { id: '1577453628275425431', name: 'w_eksi' },
      },
    ]);

  return [
    new ActionRowBuilder().addComponents(roleMenu),
    new ActionRowBuilder().addComponents(actionMenu),
  ];
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rolveral')
    .setDescription('Menü üzerinden seçilen kullanıcıya rol verir veya rol alır.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addUserOption((opt) =>
      opt
        .setName('kullanici')
        .setDescription('Rol verilecek veya alınacak üye')
        .setRequired(true),
    ),

  async execute(interaction) {
    const guild = interaction.guild;
    if (!guild) {
      return interaction.reply({
        content: `${EMOJI.uyari} Bu komut yalnızca sunucu içinde kullanılabilir.`,
        ephemeral: true,
      });
    }

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({
        content: `${EMOJI.red} Bu komutu kullanmak için **Rolleri Yönet** yetkisine sahip olmalısın.`,
        ephemeral: true,
      });
    }

    const targetUser = interaction.options.getUser('kullanici', true);
    let targetMember;
    try {
      targetMember = await guild.members.fetch({ user: targetUser.id, force: true });
    } catch {
      return interaction.reply({
        content: `${EMOJI.red} Seçilen kullanıcı sunucuda bulunamadı.`,
        ephemeral: true,
      });
    }

    const sessionId = `${interaction.id}`;
    let seciliRolIds = [];
    let sonIslemMetni = null;

    const embed = panelEmbedOlustur({
      guild,
      targetMember,
      actorUser: interaction.user,
      seciliRolIds,
      sonIslemMetni,
    });

    const components = bilesenleriOlustur({
      sessionId,
      seciliRolIds,
      disabled: false,
    });

    const mesaj = await interaction.reply({
      embeds: [embed],
      components,
      fetchReply: true,
    });

    const collector = mesaj.createMessageComponentCollector({
      time: 5 * 60_000,
    });

    collector.on('collect', async (i) => {
      if (i.user.id !== interaction.user.id) {
        return i.reply({
          content: `${EMOJI.red} Bu menüyü yalnızca komutu başlatan yetkili kullanabilir.`,
          ephemeral: true,
        });
      }

      if (!i.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) {
        return i.reply({
          content: `${EMOJI.red} **Rolleri Yönet** yetkin bulunmuyor.`,
          ephemeral: true,
        });
      }

      await i.deferUpdate();

      try {
        targetMember = await guild.members.fetch({ user: targetUser.id, force: true });
      } catch {
        return;
      }

      if (i.customId === `rolveral_roller:${sessionId}`) {
        seciliRolIds = i.values.filter((id) => id !== guild.id);
      } else if (i.customId === `rolveral_islem:${sessionId}`) {
        const aksiyon = i.values[0];
        const uygulanan = [];
        const atlanan = [];

        for (const roleId of seciliRolIds) {
          const role = guild.roles.cache.get(roleId) || (await guild.roles.fetch(roleId).catch(() => null));
          if (!role || role.id === guild.id) {
            atlanan.push(`• \`${roleId}\` (Rol bulunamadı)`);
            continue;
          }

          if (!role.editable) {
            atlanan.push(`• <@&${role.id}> (Botun rol sırası bu rolün altında)`);
            continue;
          }

          if (aksiyon === 'ver') {
            if (targetMember.roles.cache.has(role.id)) {
              atlanan.push(`• <@&${role.id}> (Üyede zaten mevcut)`);
            } else {
              await targetMember.roles.add(role, `/rolveral ekle - Yetkili: ${interaction.user.tag}`);
              uygulanan.push(`${EMOJI.arti} <@&${role.id}>`);
            }
          } else if (aksiyon === 'al') {
            if (!targetMember.roles.cache.has(role.id)) {
              atlanan.push(`• <@&${role.id}> (Üyede bu rol yok)`);
            } else {
              await targetMember.roles.remove(role, `/rolveral al - Yetkili: ${interaction.user.tag}`);
              uygulanan.push(`${EMOJI.eksi} <@&${role.id}>`);
            }
          }
        }

        try {
          targetMember = await guild.members.fetch({ user: targetUser.id, force: true });
        } catch {}

        const baslik =
          aksiyon === 'ver'
            ? `${EMOJI.arti} **Rol Verme İşlemi Tamamlandı**`
            : `${EMOJI.eksi} **Rol Alma İşlemi Tamamlandı**`;
        const satirlar = [baslik];
        if (uygulanan.length) {
          satirlar.push(`**İşlenenler (${uygulanan.length}):**\n${uygulanan.join('\n')}`);
        }
        if (atlanan.length) {
          satirlar.push(`${EMOJI.uyari} **Atlananlar (${atlanan.length}):**\n${atlanan.join('\n')}`);
        }
        sonIslemMetni = satirlar.join('\n\n');
      }

      const guncelEmbed = panelEmbedOlustur({
        guild,
        targetMember,
        actorUser: interaction.user,
        seciliRolIds,
        sonIslemMetni,
      });

      const guncelBilesenler = bilesenleriOlustur({
        sessionId,
        seciliRolIds,
        disabled: false,
      });

      await i.editReply({
        embeds: [guncelEmbed],
        components: guncelBilesenler,
      });
    });

    collector.on('end', async () => {
      try {
        const pasifBilesenler = bilesenleriOlustur({
          sessionId,
          seciliRolIds,
          disabled: true,
        });
        await mesaj.edit({ components: pasifBilesenler }).catch(() => null);
      } catch {}
    });

    return mesaj;
  },
};