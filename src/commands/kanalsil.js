// src/commands/kanalsil.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const { modLogGonder } = require('./modlog');
const ui = require('../ui');

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────';

function idListesiAyikla(hamMetin) {
  if (!hamMetin) return [];
  const eslesmeler = hamMetin.match(/\b\d{17,20}\b/g) || [];
  return [...new Set(eslesmeler)];
}

async function hedefleriCozumle(sunucu, kanalIdListesi) {
  const secilenKanallar = new Map();
  const gecersizIdler = [];

  for (const id of kanalIdListesi) {
    const kanal =
      sunucu.channels.cache.get(id) ||
      (await sunucu.channels.fetch(id).catch(() => null));

    if (!kanal) {
      gecersizIdler.push(id);
      continue;
    }

    if (kanal.type === ChannelType.GuildCategory) {
      // Kategori seçildiyse içindeki alt kanalları ve kategoriyi ekle
      for (const [, altKanal] of sunucu.channels.cache) {
        if (altKanal.parentId === kanal.id) {
          secilenKanallar.set(altKanal.id, altKanal);
        }
      }
      secilenKanallar.set(kanal.id, kanal);
    } else {
      secilenKanallar.set(kanal.id, kanal);
    }
  }

  // Önce alt kanalları, en son kategorileri silmek daha sağlıklıdır
  const sirali = [...secilenKanallar.values()].sort((a, b) => {
    if (a.type === ChannelType.GuildCategory && b.type !== ChannelType.GuildCategory) return 1;
    if (a.type !== ChannelType.GuildCategory && b.type === ChannelType.GuildCategory) return -1;
    return 0;
  });

  return { kanallar: sirali, gecersizIdler };
}

function panelOlustur(etkilesim, kanallar, gecersizIdler = [], devreDisi = false) {
  const listeOnizleme =
    kanallar.length > 0
      ? kanallar
          .slice(0, 15)
          .map((k, idx) => {
            const turEtiket =
              k.type === ChannelType.GuildCategory
                ? 'Kategori'
                : k.type === ChannelType.GuildVoice || k.type === ChannelType.GuildStageVoice
                  ? 'Ses'
                  : 'Metin';
            return `│ \`${idx + 1}.\` **#${k.name}** (\`${turEtiket}\` • \`${k.id}\`)`;
          })
          .join('\n')
      : `│ *Henüz kanal seçilmedi veya ID girilmedi.*`;

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.color)
    .setAuthor({
      name: `${etkilesim.guild.name} • Toplu Kanal Silme Paneli`,
      iconURL: etkilesim.guild.iconURL() || undefined,
    })
    .setDescription(
      [
        `${E.uyari} **Dikkat:** Silinen kanallar geri alınamaz. Aşağıdaki menüden birden fazla kanal seçebilir veya ID listesiyle gelenleri tek seferde silebilirsin.`,
        AYRAC,
        listeOnizleme,
        kanallar.length > 15 ? `│ *...ve ${kanallar.length - 15} kanal daha*` : null,
        gecersizIdler.length > 0
          ? `${E.red} **Bulunamayan ID'ler:** \`${gecersizIdler.join(', ')}\``
          : null,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .addFields(
      {
        name: `${E.trash} Silinecek Kanal Sayısı`,
        value: `│ **${kanallar.length} Kanal**`,
        inline: true,
      },
      {
        name: `${E.westonOnay} Yetkili`,
        value: `│ <@${etkilesim.user.id}>`,
        inline: true,
      },
    )
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: etkilesim.client.user.displayAvatarURL(),
    });

  const kanalMenusu = new ChannelSelectMenuBuilder()
    .setCustomId('kanalsil:menu_sec')
    .setPlaceholder('Silinecek kanalları menüden seç (Birden fazla seçebilirsin)...')
    .setMinValues(1)
    .setMaxValues(25)
    .setDisabled(devreDisi)
    .addChannelTypes(
      ChannelType.GuildText,
      ChannelType.GuildVoice,
      ChannelType.GuildCategory,
      ChannelType.GuildAnnouncement,
      ChannelType.GuildForum,
      ChannelType.GuildStageVoice,
    );

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('kanalsil:onayla')
      .setLabel(kanallar.length > 0 ? `Hepsini Sil (${kanallar.length})` : 'Hepsini Sil')
      .setEmoji(E.onay)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi || kanallar.length === 0),
    new ButtonBuilder()
      .setCustomId('kanalsil:iptal')
      .setLabel('İptal')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(kanalMenusu),
      butonSatiri,
    ],
  };
}

module.exports = {
  category: 'moderasyon',
  data: new SlashCommandBuilder()
    .setName('kanalsil')
    .setDescription('ID listesiyle veya menüden seçerek birden fazla kanalı aynı anda siler')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .setDMPermission(false)
    .addStringOption((o) =>
      o
        .setName('idler')
        .setDescription('Silinecek kanal ID\'leri (Boşluk veya virgülle ayırarak birden fazla yazabilirsin)')
        .setRequired(false),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Kanalları Yönet** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    if (!etkilesim.guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Kanalları silebilmem için **Kanalları Yönet** yetkisine sahip olmam gerekiyor.')],
        flags: GIZLI,
      });
    }

    const hamIdler = etkilesim.options.getString('idler')?.trim() || '';
    const ayiklananIdler = idListesiAyikla(hamIdler);

    if (hamIdler && ayiklananIdler.length === 0) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Geçerli bir kanal ID\'si bulunamadı. 17-20 haneli kanal ID\'lerini boşluk veya virgülle ayırarak yazabilirsin.')],
        flags: GIZLI,
      });
    }

    let { kanallar: hedefKanallar, gecersizIdler } = await hedefleriCozumle(
      etkilesim.guild,
      ayiklananIdler,
    );

    if (ayiklananIdler.length > 0 && hedefKanallar.length === 0) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Girilen ID\'lere ait silinebilir kanal bu sunucuda bulunamadı.')],
        flags: GIZLI,
      });
    }

    await etkilesim.reply({
      ...panelOlustur(etkilesim, hedefKanallar, gecersizIdler),
      flags: GIZLI,
    });

    const mesaj = await etkilesim.fetchReply();

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('kanalsil:') && i.user.id === etkilesim.user.id,
      time: 120_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'kanalsil:menu_sec') {
          const cozulen = await hedefleriCozumle(etkilesim.guild, i.values);
          hedefKanallar = cozulen.kanallar;
          gecersizIdler = cozulen.gecersizIdler;
          return await i.update(panelOlustur(etkilesim, hedefKanallar, gecersizIdler));
        }

        if (i.customId === 'kanalsil:iptal') {
          toplayici.stop('iptal');
          return await i.update({
            embeds: [ui.info(MODUL, 'Toplu kanal silme işlemi iptal edildi.')],
            components: [],
          });
        }

        if (i.customId === 'kanalsil:onayla') {
          await i.deferUpdate();
          toplayici.stop('tamamlandi');

          const silinenler = [];
          const hataliSilinenler = [];

          for (const kanal of hedefKanallar) {
            const bilgi = `#${kanal.name} (\`${kanal.id}\`)`;
            try {
              await kanal.delete(`Weston [${etkilesim.user.tag}]: /kanalsil toplu silme`);
              silinenler.push(bilgi);
            } catch (err) {
              hataliSilinenler.push(`${bilgi} — *${err.message}*`);
            }
          }

          if (silinenler.length > 0) {
            const logEmbed = ui
              .embed(
                MODUL,
                `${E.trash} Toplu Kanal Silme İşlemi`,
                [
                  `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
                  `│ ${E.kanal} **İşlem Kanalı:** <#${etkilesim.channelId}>`,
                  `│ ${E.onay} **Silinen (${silinenler.length}):** ${silinenler.slice(0, 20).join(', ')}`,
                  hataliSilinenler.length > 0
                    ? `│ ${E.red} **Silinemeyen (${hataliSilinenler.length}):** ${hataliSilinenler.slice(0, 10).join(' | ')}`
                    : null,
                ]
                  .filter(Boolean)
                  .join('\n'),
                ui.BRAND.warn,
              )
              .setFooter({
                text: `© 2026 developed by westina • ${MODUL}`,
                iconURL: etkilesim.client.user.displayAvatarURL(),
              });

            await modLogGonder(etkilesim.guild, logEmbed);
          }

          const ozetSatirlari = [];
          if (silinenler.length > 0) {
            ozetSatirlari.push(`**${silinenler.length}** kanal başarıyla silindi.`);
          }
          if (hataliSilinenler.length > 0) {
            ozetSatirlari.push(
              `${E.uyari} **${hataliSilinenler.length}** kanal silinemedi:\n${hataliSilinenler.slice(0, 8).map((x) => `• ${x}`).join('\n')}`,
            );
          }

          await etkilesim.editReply({
            embeds: [
              silinenler.length > 0
                ? ui.ok(MODUL, ozetSatirlari.join('\n'))
                : ui.err(MODUL, ozetSatirlari.join('\n') || 'Hiçbir kanal silinemedi.'),
            ],
            components: [],
          });
        }
      } catch (hata) {
        console.error('[kanalsil] etkileşim hatası:', hata);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim
          .editReply(panelOlustur(etkilesim, hedefKanallar, gecersizIdler, true))
          .catch(() => {});
      }
    });
  },
};