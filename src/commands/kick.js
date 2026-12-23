const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { modLogGonder } = require('./modlog');
const { sicilEkle } = require('../modules/jailManager');
const ui = require('../ui');

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────';

const HAZIR_KICK_SEBEPLERI = [
  { label: 'Sohbet Düzenini Bozma / Spam', value: 'Sohbet düzenini bozma, flood veya spam', emoji: E.uyari },
  { label: 'Küfür / Hakaret / Saygısızlık', value: 'Sunucu üyelerine veya yetkililere hakaret ve saygısızlık', emoji: E.mute },
  { label: 'Ses Kanallarında Rahatsızlık', value: 'Ses kanallarında huzur bozma ve rahatsızlık verme', emoji: E.ses },
  { label: 'Yetkili Uyarılarına Uymama', value: 'Yetkili ikazlarına rağmen kural ihlaline devam etme', emoji: E.red },
  { label: 'Troll / Huzur Bozma', value: 'Sunucu huzurunu bozan troll davranışlar', emoji: E.kick },
];

function panelOlustur(hedefUye, durum, devreDisi = false) {
  const katilimUnix = hedefUye.joinedTimestamp
    ? Math.floor(hedefUye.joinedTimestamp / 1000)
    : null;

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.warn)
    .setAuthor({
      name: `Sunucudan Atma (Kick) Paneli • ${hedefUye.user.tag}`,
      iconURL: hedefUye.displayAvatarURL(),
    })
    .setThumbnail(hedefUye.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `${E.westonOnay} **Hedef Üye:** <@${hedefUye.id}> (\`${hedefUye.id}\`)`,
        katilimUnix ? `${E.tarih} **Sunucuya Katılım:** <t:${katilimUnix}:D> (<t:${katilimUnix}:R>)` : null,
        `${E.info} Aşağıdaki menüden sebep seçebilir veya özel sebep yazarak işlemi onaylayabilirsin.`,
        AYRAC,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .addFields({
      name: `${E.liste} Atılma Sebebi`,
      value: `│ \`${durum.sebep}\``,
      inline: false,
    })
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: hedefUye.displayAvatarURL(),
    });

  const sebepMenu = new StringSelectMenuBuilder()
    .setCustomId('kick:sebep_menu')
    .setPlaceholder('Hazır atılma sebeplerinden seç...')
    .setDisabled(devreDisi)
    .addOptions(
      HAZIR_KICK_SEBEPLERI.map((s) => ({
        label: s.label,
        description: s.value.slice(0, 100),
        value: s.value,
        emoji: s.emoji,
        default: durum.sebep === s.value,
      })),
    );

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('kick:ozel_sebep')
      .setLabel('Özel Sebep Yaz')
      .setEmoji(E.settings)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('kick:onayla')
      .setLabel('Sunucudan At')
      .setEmoji(E.kick)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('kick:iptal')
      .setLabel('İptal')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(sebepMenu), butonSatiri],
  };
}

module.exports = {
  category: 'moderasyon',
  data: new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Kullanıcıyı etiket veya ID ile sunucudan atar')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Sunucudan atılacak kullanıcıyı etiketle'),
    )
    .addStringOption((o) =>
      o.setName('id').setDescription('Sunucudan atılacak kullanıcının Discord ID\'si'),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member.permissions.has(PermissionFlagsBits.KickMembers)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Üyeleri At** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    const secilenUser = etkilesim.options.getUser('kullanici');
    const girilenId = etkilesim.options.getString('id')?.trim();
    const hedefId = secilenUser?.id || girilenId;

    if (!hedefId || !/^\d{17,20}$/.test(hedefId)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Geçerli bir kullanıcı etiketlemeli veya 17-20 haneli bir Discord ID\'si girmelisin.')],
        flags: GIZLI,
      });
    }

    if (hedefId === etkilesim.user.id) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Kendini sunucudan atamazsın.')], flags: GIZLI });
    }
    if (hedefId === etkilesim.client.user.id) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Beni sunucudan atamazsın.')], flags: GIZLI });
    }

    await etkilesim.deferReply({ flags: GIZLI });

    const hedefUye = await etkilesim.guild.members.fetch(hedefId).catch(() => null);
    if (!hedefUye) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Bu kullanıcı şu an sunucuda bulunmuyor.')],
      });
    }

    if (!hedefUye.kickable) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Bu kullanıcının rolü benden yüksek veya eşit olduğu için sunucudan atamıyorum.')],
      });
    }

    if (
      etkilesim.guild.ownerId !== etkilesim.user.id &&
      hedefUye.roles.highest.position >= etkilesim.member.roles.highest.position
    ) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Kendi rolünden yüksek veya eşit yetkideki bir üyeyi sunucudan atamazsın.')],
      });
    }

    const durum = {
      sebep: 'Sebep belirtilmedi',
    };

    const mesaj = await etkilesim.editReply(panelOlustur(hedefUye, durum));

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('kick:') && i.user.id === etkilesim.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'kick:sebep_menu') {
          durum.sebep = i.values[0];
          return await i.update(panelOlustur(hedefUye, durum));
        }

        if (i.customId === 'kick:ozel_sebep') {
          const modalId = `kick:modal:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Özel Atılma Sebebi')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sebep')
                  .setLabel('Sunucudan Atılma Sebebi')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(durum.sebep === 'Sebep belirtilmedi' ? '' : durum.sebep)
                  .setPlaceholder('Örn: Sohbet düzenini bozmak ve kurallara uymamak')
                  .setMaxLength(400)
                  .setRequired(true),
              ),
            );

          await i.showModal(modal);
          const modalYaniti = await i
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
              time: 90_000,
            })
            .catch(() => null);

          if (!modalYaniti) return;
          durum.sebep = modalYaniti.fields.getTextInputValue('sebep').trim() || 'Sebep belirtilmedi';
          return await modalYaniti.update(panelOlustur(hedefUye, durum));
        }

        if (i.customId === 'kick:iptal') {
          toplayici.stop('iptal');
          return await i.update({
            embeds: [ui.info(MODUL, `<@${hedefUye.id}> için sunucudan atma işlemi iptal edildi.`)],
            components: [],
          });
        }

        if (i.customId === 'kick:onayla') {
          await i.deferUpdate();
          toplayici.stop('tamamlandi');

          const hedefTag = hedefUye.user.tag;
          const hedefAvatar = hedefUye.displayAvatarURL();

          const dmEmbed = ui
            .embed(
              MODUL,
              `${E.kick} ${etkilesim.guild.name} Sunucusundan Atıldın`,
              [
                `│ ${E.westonOnay} **Yetkili:** ${etkilesim.user.tag}`,
                `│ ${E.liste} **Sebep:** \`${durum.sebep}\``,
              ].join('\n'),
              ui.BRAND.warn,
            )
            .setFooter({ text: `© 2026 developed by westina • ${MODUL}` });

          await hedefUye.send({ embeds: [dmEmbed] }).catch(() => {});

          try {
            await hedefUye.kick(`[${etkilesim.user.tag}] ${durum.sebep}`.slice(0, 512));
          } catch (err) {
            console.error('[kick] atma hatası:', err);
            return await etkilesim.editReply({
              embeds: [ui.err(MODUL, `Kullanıcı sunucudan atılamadı: \`${err.message}\``)],
              components: [],
            });
          }

          sicilEkle(etkilesim.guildId, hedefId, etkilesim.user.id, 'KICK', durum.sebep);

          const logEmbed = ui
            .embed(
              MODUL,
              `${E.kick} Kullanıcı Sunucudan Atıldı (Kick)`,
              [
                `│ ${E.member} **Atılan Üye:** <@${hedefId}> (\`${hedefTag}\` • \`${hedefId}\`)`,
                `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
                `│ ${E.kanal} **İşlem Kanalı:** <#${etkilesim.channelId}>`,
                `│ ${E.liste} **Sebep:** \`${durum.sebep}\``,
              ].join('\n'),
              ui.BRAND.cezali,
            )
            .setThumbnail(hedefAvatar)
            .setFooter({
              text: `© 2026 developed by westina • ${MODUL}`,
              iconURL: etkilesim.client.user.displayAvatarURL(),
            });

          await modLogGonder(etkilesim.guild, logEmbed, 'cezaLog');

          await etkilesim.editReply({
            embeds: [ui.ok(MODUL, `<@${hedefId}> sunucudan atıldı.`)],
            components: [],
          });
        }
      } catch (hata) {
        console.error('[kick] etkileşim hatası:', hata);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim.editReply(panelOlustur(hedefUye, durum, true)).catch(() => {});
      }
    });
  },
};
