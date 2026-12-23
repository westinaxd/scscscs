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
const { jailMember, sureCozumle } = require('../modules/jailManager');
const ui = require('../ui');

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────';

const HAZIR_SEBEPLER = [
  { label: 'Troll / Huzur Bozma', value: 'Sunucu huzurunu bozma ve kural ihlali', emoji: E.uyari },
  { label: 'Küfür / Hakaret', value: 'Sohbet veya ses kanallarında küfür ve hakaret', emoji: E.mute },
  { label: 'Spam / Flood', value: 'Sohbet düzenini bozan spam ve flood', emoji: E.info },
  { label: 'Yetkili İkazına Uymama', value: 'Yetkili uyarılarını dikkate almama', emoji: E.red },
  { label: 'Şüpheli / İnceleme', value: 'Hesap veya davranış incelemesi nedeniyle karantina', emoji: E.search },
];

const HAZIR_SURELER = [
  { label: '15 Dakika', ms: 900_000, value: '15dk' },
  { label: '1 Saat', ms: 3_600_000, value: '1s' },
  { label: '6 Saat', ms: 21_600_000, value: '6s' },
  { label: '12 Saat', ms: 43_200_000, value: '12s' },
  { label: '24 Saat (1 Gün)', ms: 86_400_000, value: '1g' },
  { label: '3 Gün', ms: 259_200_000, value: '3g' },
  { label: '7 Gün (1 Hafta)', ms: 604_800_000, value: '7g' },
  { label: 'Kalıcı (Süresiz)', ms: null, value: 'kalici' },
];

function panelOlustur(hedefUser, durum, devreDisi = false) {
  const bitisMetni = durum.sureMs
    ? `<t:${Math.floor((Date.now() + durum.sureMs) / 1000)}:F> (<t:${Math.floor((Date.now() + durum.sureMs) / 1000)}:R>)`
    : '`Süresiz / Kalıcı`';

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.warn)
    .setAuthor({
      name: `Karantina (Jail) Kontrol Paneli • ${hedefUser.tag}`,
      iconURL: hedefUser.displayAvatarURL(),
    })
    .setThumbnail(hedefUser.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `${E.westonOnay} **Hedef Kullanıcı:** <@${hedefUser.id}> (\`${hedefUser.id}\`)`,
        `${E.info} Üyenin tüm rolleri yedeklenip alınacak, yalnızca **@Cezalı** rolü verilecektir.`,
        AYRAC,
      ].join('\n'),
    )
    .addFields(
      {
        name: `${E.zaman} Karantina Süresi`,
        value: `│ **${durum.sureEtiket}**\n│ ${bitisMetni}`,
        inline: true,
      },
      {
        name: `${E.liste} Karantina Sebebi`,
        value: `│ \`${durum.sebep}\``,
        inline: false,
      },
    )
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: hedefUser.displayAvatarURL(),
    });

  const sebepMenu = new StringSelectMenuBuilder()
    .setCustomId('jail:sebep_menu')
    .setPlaceholder('Hazır karantina sebeplerinden seç...')
    .setDisabled(devreDisi)
    .addOptions(
      HAZIR_SEBEPLER.map((s) => ({
        label: s.label,
        description: s.value.slice(0, 100),
        value: s.value,
        emoji: s.emoji,
        default: durum.sebep === s.value,
      })),
    );

  const sureMenu = new StringSelectMenuBuilder()
    .setCustomId('jail:sure_menu')
    .setPlaceholder('Karantina süresini seç...')
    .setDisabled(devreDisi)
    .addOptions(
      HAZIR_SURELER.map((s) => ({
        label: s.label,
        description: s.ms ? `${s.label} boyunca karantinada kalır` : 'Yetkili açana kadar karantinada kalır',
        value: s.value,
        emoji: s.ms ? E.zaman : E.uyari,
        default: durum.sureEtiket === s.label,
      })),
    );

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('jail:ozel_modal')
      .setLabel('Özel Sebep / Süre Yaz')
      .setEmoji(E.settings)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('jail:onayla')
      .setLabel('Jaile At')
      .setEmoji(E.onay)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('jail:iptal')
      .setLabel('İptal')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(sebepMenu),
      new ActionRowBuilder().addComponents(sureMenu),
      butonSatiri,
    ],
  };
}

module.exports = {
  category: 'moderasyon',
  data: new SlashCommandBuilder()
    .setName('jail')
    .setDescription('Kullanıcıyı karantinaya alır ve sadece cezalı kanalını görmesini sağlar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Karantinaya alınacak kullanıcıyı etiketle').setRequired(true),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Üyelere Zaman Aşımı Uygula** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    const hedefUser = etkilesim.options.getUser('kullanici');
    if (hedefUser.id === etkilesim.user.id) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Kendini karantinaya alamazsın.')], flags: GIZLI });
    }
    if (hedefUser.id === etkilesim.client.user.id) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Beni karantinaya alamazsın.')], flags: GIZLI });
    }

    await etkilesim.deferReply({ flags: GIZLI });

    const hedefMember = await etkilesim.guild.members.fetch(hedefUser.id).catch(() => null);
    if (!hedefMember) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Bu kullanıcı sunucuda bulunamadı.')],
      });
    }

    if (
      etkilesim.guild.ownerId !== etkilesim.user.id &&
      hedefMember.roles.highest.position >= etkilesim.member.roles.highest.position
    ) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Kendi rolünden yüksek veya eşit yetkideki bir üyeyi karantinaya alamazsın.')],
      });
    }

    const durum = {
      sebep: 'Sebep belirtilmedi',
      sureMs: null,
      sureEtiket: 'Kalıcı (Süresiz)',
    };

    const mesaj = await etkilesim.editReply(panelOlustur(hedefUser, durum));

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('jail:') && i.user.id === etkilesim.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'jail:sebep_menu') {
          durum.sebep = i.values[0];
          return await i.update(panelOlustur(hedefUser, durum));
        }

        if (i.customId === 'jail:sure_menu') {
          const secilenSure = HAZIR_SURELER.find((s) => s.value === i.values[0]);
          durum.sureMs = secilenSure?.ms ?? null;
          durum.sureEtiket = secilenSure?.label ?? 'Kalıcı (Süresiz)';
          return await i.update(panelOlustur(hedefUser, durum));
        }

        if (i.customId === 'jail:ozel_modal') {
          const modalId = `jail:modal_kaydet:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Özel Karantina Sebebi & Süresi')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sebep')
                  .setLabel('Karantina Sebebi')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(durum.sebep === 'Sebep belirtilmedi' ? '' : durum.sebep)
                  .setPlaceholder('Örn: Sohbet düzenini bozmak')
                  .setMaxLength(400)
                  .setRequired(false),
              ),
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sure')
                  .setLabel('Süre (Örn: 15dk, 6s, 3g, 2hf, kalici)')
                  .setStyle(TextInputStyle.Short)
                  .setPlaceholder('Boş bırakılırsa mevcut süre korunur')
                  .setMaxLength(20)
                  .setRequired(false),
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

          const yeniSebep = modalYaniti.fields.getTextInputValue('sebep').trim();
          const yeniSureGirisi = modalYaniti.fields.getTextInputValue('sure').trim();

          if (yeniSebep) durum.sebep = yeniSebep;

          if (yeniSureGirisi) {
            const cozum = sureCozumle(yeniSureGirisi);
            if (cozum === false) {
              await modalYaniti.deferUpdate();
              await etkilesim.followUp({
                embeds: [ui.err(MODUL, 'Geçersiz süre formatı. Örnekler: `15dk`, `30dk`, `6s`, `3g`, `2hf`, `1ay`, `kalici`')],
                flags: GIZLI,
              });
              return;
            }
            durum.sureMs = cozum.ms;
            durum.sureEtiket = cozum.etiket;
          }

          return await modalYaniti.update(panelOlustur(hedefUser, durum));
        }

        if (i.customId === 'jail:iptal') {
          toplayici.stop('iptal');
          return await i.update({
            embeds: [ui.info(MODUL, `<@${hedefUser.id}> için karantina işlemi iptal edildi.`)],
            components: [],
          });
        }

        if (i.customId === 'jail:onayla') {
          await i.deferUpdate();
          toplayici.stop('tamamlandi');

          try {
            await jailMember({
              guild: etkilesim.guild,
              targetMember: hedefMember,
              moderatorUser: etkilesim.user,
              reason: durum.sebep,
              sureMs: durum.sureMs,
              sureEtiket: durum.sureEtiket,
              kanalId: etkilesim.channelId,
            });

            await etkilesim.editReply({
              embeds: [ui.ok(MODUL, `<@${hedefUser.id}> karantinaya alındı.`)],
              components: [],
            });
          } catch (err) {
            let mesajMetni = `Karantina uygulanamadı: \`${err.message}\``;
            if (err.message === 'JAIL_NOT_CONFIGURED' || err.message === 'JAIL_ROLE_MISSING') {
              mesajMetni = 'Jail sistemi henüz kurulmamış veya rol silinmiş. Önce `/jailkur` komutunu çalıştır.';
            } else if (err.message === 'JAIL_ROLE_HIERARCHY') {
              mesajMetni = '**@Cezalı** rolü botun rolünün üstünde! Sunucu ayarlarından botun rolünü yukarı taşı.';
            }

            await etkilesim.editReply({
              embeds: [ui.err(MODUL, mesajMetni)],
              components: [],
            });
          }
        }
      } catch (hata) {
        console.error('[jail] etkileşim hatası:', hata);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim.editReply(panelOlustur(hedefUser, durum, true)).catch(() => {});
      }
    });
  },
};