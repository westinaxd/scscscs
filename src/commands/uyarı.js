// src/commands/uyar.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { db } = require('../database');
const { modLogGonder } = require('./modlog');
const { sicilEkle, jailMember } = require('../modules/jailManager');
const ui = require('../ui');

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────';
const OTUZ_GUN_MS = 30 * 24 * 60 * 60 * 1000;

// Uyarı eşikleri (Son 30 gündeki WARN sayısına göre otomatik uygulanır)
const OTOMATIK_CEZA_ESIKLERI = [
  {
    esik: 3,
    tur: 'MUTE',
    etiket: '1 Saat Tam Susturma (Ses + Metin)',
    sureMs: 3_600_000,
    sureEtiket: '1 Saat',
  },
  {
    esik: 5,
    tur: 'JAIL',
    etiket: '24 Saat Karantina (Jail)',
    sureMs: 86_400_000,
    sureEtiket: '24 Saat (1 Gün)',
  },
  {
    esik: 7,
    tur: 'BAN',
    etiket: 'Kalıcı Yasaklama (Ban)',
    sureMs: null,
    sureEtiket: 'Kalıcı (Süresiz)',
  },
];

const HAZIR_UYARI_SEBEPLERI = [
  { label: 'Sohbet Düzenini Bozma / Flood', value: 'Sohbet düzenini bozma, gereksiz etiket veya flood', emoji: E.uyari },
  { label: 'Argo / Hakaret / Kışkırtma', value: 'Sunucu kurallarına aykırı argo, hakaret veya kışkırtıcı dil', emoji: E.mute },
  { label: 'Yanlış Kanal Kullanımı', value: 'Kanalları amacı dışında kullanma', emoji: E.kanal },
  { label: 'Ses Kanallarında Rahatsızlık', value: 'Ses kanallarında diğer üyeleri rahatsız etme', emoji: E.ses },
  { label: 'Yetkili Talimatına Uymama', value: 'Yetkili uyarılarını dikkate almama', emoji: E.red },
];

function aktifUyariSayisiGetir(guildId, userId) {
  const sinir = Date.now() - OTUZ_GUN_MS;
  const row = db
    .prepare("SELECT COUNT(*) AS adet FROM sicil WHERE guild_id = ? AND user_id = ? AND type = 'WARN' AND created_at >= ?")
    .get(guildId, userId, sinir);
  return row?.adet || 0;
}

function siradakiCezaBilgisi(mevcutSayi) {
  const hedefSayi = mevcutSayi + 1;
  const tamEslesen = OTOMATIK_CEZA_ESIKLERI.find((e) => e.esik === hedefSayi);
  if (tamEslesen) {
    return `${E.red} **BU UYARI İLE TETİKLENECEK:** \`${tamEslesen.etiket}\``;
  }

  const sonraki = OTOMATIK_CEZA_ESIKLERI.find((e) => e.esik > hedefSayi);
  if (sonraki) {
    return `${E.info} \`${sonraki.esik}.\` uyarıda otomatik **${sonraki.etiket}** uygulanır.`;
  }

  return `${E.uyari} Maksimum otomatik ceza eşiği aşıldı.`;
}

async function otomatikMuteUygula(sunucu, hedefUye, botUser, sebep, sureMs, sureEtiket) {
  const rolIsimleri = { text: 'Weston Metin Mute', voice: 'Weston Ses Mute' };
  const roller = await sunucu.roles.fetch().catch(() => sunucu.roles.cache);

  for (const tur of ['text', 'voice']) {
    let rol = roller.find((r) => r.name === rolIsimleri[tur]);
    if (!rol) {
      rol = await sunucu.roles.create({
        name: rolIsimleri[tur],
        color: 0x2b2d31,
        permissions: [],
        reason: `Weston: ${rolIsimleri[tur]} otomatik oluşturuldu`,
      });
    }

    for (const kanal of sunucu.channels.cache.values()) {
      try {
        if (
          tur === 'text' &&
          [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildMedia].includes(kanal.type)
        ) {
          if (!kanal.permissionOverwrites.cache.get(rol.id)?.deny.has(PermissionFlagsBits.SendMessages)) {
            await kanal.permissionOverwrites.edit(rol, {
              SendMessages: false,
              SendMessagesInThreads: false,
              CreatePublicThreads: false,
              CreatePrivateThreads: false,
              AddReactions: false,
            });
          }
        } else if (tur === 'voice' && [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(kanal.type)) {
          if (!kanal.permissionOverwrites.cache.get(rol.id)?.deny.has(PermissionFlagsBits.Speak)) {
            await kanal.permissionOverwrites.edit(rol, { Speak: false });
          }
        }
      } catch {
        /* özel kanallar atlanır */
      }
    }

    await hedefUye.roles.add(rol, `Weston Otomatik Ceza: ${sebep}`).catch(() => {});
  }

  if (hedefUye.voice?.channelId) {
    await hedefUye.voice.setMute(true, `Weston Otomatik Ceza: ${sebep}`).catch(() => {});
  }

  const bitisZamani = sureMs ? Date.now() + sureMs : null;
  db.prepare(
    `INSERT INTO temp_mutes (guild_id, user_id, moderator_id, mute_type, reason, expires_at)
     VALUES (?, ?, ?, 'both', ?, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET
       moderator_id = excluded.moderator_id,
       mute_type = 'both',
       reason = excluded.reason,
       expires_at = excluded.expires_at`,
  ).run(sunucu.id, hedefUye.id, botUser.id, sebep, bitisZamani);

  sicilEkle(sunucu.id, hedefUye.id, botUser.id, 'MUTE', sebep, `Otomatik • ${sureEtiket}`);
}

function panelOlustur(hedefUye, mevcutUyari, durum, devreDisi = false) {
  const yeniSayi = mevcutUyari + 1;

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.warn)
    .setAuthor({
      name: `Resmi Uyarı Kontrol Paneli • ${hedefUye.user.tag}`,
      iconURL: hedefUye.displayAvatarURL(),
    })
    .setThumbnail(hedefUye.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `${E.westonOnay} **Hedef Üye:** <@${hedefUye.id}> (\`${hedefUye.id}\`)`,
        `${E.uyari} **Son 30 Günlük Uyarı:** \`${mevcutUyari}\` → İşlem sonrası: **\`${yeniSayi}\`**`,
        siradakiCezaBilgisi(mevcutUyari),
        AYRAC,
      ].join('\n'),
    )
    .addFields({
      name: `${E.liste} Uyarı Sebebi`,
      value: `│ \`${durum.sebep}\``,
      inline: false,
    })
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: hedefUye.displayAvatarURL(),
    });

  const sebepMenu = new StringSelectMenuBuilder()
    .setCustomId('uyar:sebep_menu')
    .setPlaceholder('Hazır uyarı sebeplerinden seç...')
    .setDisabled(devreDisi)
    .addOptions(
      HAZIR_UYARI_SEBEPLERI.map((s) => ({
        label: s.label,
        description: s.value.slice(0, 100),
        value: s.value,
        emoji: s.emoji,
        default: durum.sebep === s.value,
      })),
    );

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('uyar:ozel_sebep')
      .setLabel('Özel Sebep Yaz')
      .setEmoji(E.settings)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('uyar:onayla')
      .setLabel(`Uyar (${yeniSayi}. Uyarı)`)
      .setEmoji(E.uyari)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('uyar:iptal')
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
    .setName('uyar')
    .setDescription('Kullanıcıya sicile işlenen resmi uyarı verir; eşik aşılırsa otomatik ceza uygular')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Uyarılacak kullanıcıyı etiketle').setRequired(true),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Üyelere Zaman Aşımı Uygula** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    const hedefUser = etkilesim.options.getUser('kullanici');
    if (hedefUser.bot) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Botlara uyarı veremezsin.')], flags: GIZLI });
    }
    if (hedefUser.id === etkilesim.user.id) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Kendine uyarı veremezsin.')], flags: GIZLI });
    }

    await etkilesim.deferReply({ flags: GIZLI });

    const hedefUye = await etkilesim.guild.members.fetch(hedefUser.id).catch(() => null);
    if (!hedefUye) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Bu kullanıcı sunucuda bulunamadı.')],
      });
    }

    if (
      etkilesim.guild.ownerId !== etkilesim.user.id &&
      hedefUye.roles.highest.position >= etkilesim.member.roles.highest.position
    ) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Kendi rolünden yüksek veya eşit yetkideki bir üyeyi uyaramazsın.')],
      });
    }

    const mevcutUyari = aktifUyariSayisiGetir(etkilesim.guildId, hedefUye.id);
    const durum = { sebep: 'Sebep belirtilmedi' };

    const mesaj = await etkilesim.editReply(panelOlustur(hedefUye, mevcutUyari, durum));

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('uyar:') && i.user.id === etkilesim.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'uyar:sebep_menu') {
          durum.sebep = i.values[0];
          return await i.update(panelOlustur(hedefUye, mevcutUyari, durum));
        }

        if (i.customId === 'uyar:ozel_sebep') {
          const modalId = `uyar:modal:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Özel Uyarı Sebebi')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sebep')
                  .setLabel('Uyarı Sebebi')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(durum.sebep === 'Sebep belirtilmedi' ? '' : durum.sebep)
                  .setPlaceholder('Örn: Sohbet kanalında kurallara aykırı davranış')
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
          return await modalYaniti.update(panelOlustur(hedefUye, mevcutUyari, durum));
        }

        if (i.customId === 'uyar:iptal') {
          toplayici.stop('iptal');
          return await i.update({
            embeds: [ui.info(MODUL, `<@${hedefUye.id}> için uyarı işlemi iptal edildi.`)],
            components: [],
          });
        }

        if (i.customId === 'uyar:onayla') {
          await i.deferUpdate();
          toplayici.stop('tamamlandi');

          const guncelUyariSayisi = aktifUyariSayisiGetir(etkilesim.guildId, hedefUye.id) + 1;

          // 1. Uyarıyı sicile işle
          sicilEkle(
            etkilesim.guildId,
            hedefUye.id,
            etkilesim.user.id,
            'WARN',
            durum.sebep,
            `${guncelUyariSayisi}. Uyarı`,
          );

          // 2. Eşleşen otomatik ceza eşiğini kontrol et
          const esikKurali = OTOMATIK_CEZA_ESIKLERI.find((e) => e.esik === guncelUyariSayisi);
          let uygulananOtoCeza = null;

          if (esikKurali) {
            const otoSebep = `${guncelUyariSayisi} uyarı sınırına ulaşıldı (Son sebep: ${durum.sebep})`;

            try {
              if (esikKurali.tur === 'MUTE') {
                await otomatikMuteUygula(
                  etkilesim.guild,
                  hedefUye,
                  etkilesim.client.user,
                  otoSebep,
                  esikKurali.sureMs,
                  esikKurali.sureEtiket,
                );
                uygulananOtoCeza = esikKurali.etiket;
              } else if (esikKurali.tur === 'JAIL') {
                await jailMember({
                  guild: etkilesim.guild,
                  targetMember: hedefUye,
                  moderatorUser: etkilesim.client.user,
                  reason: otoSebep,
                  sureMs: esikKurali.sureMs,
                  sureEtiket: esikKurali.sureEtiket,
                  kanalId: etkilesim.channelId,
                });
                uygulananOtoCeza = esikKurali.etiket;
              } else if (esikKurali.tur === 'BAN' && hedefUye.bannable) {
                await etkilesim.guild.members.ban(hedefUye.id, {
                  reason: `[Weston Oto-Ceza] ${otoSebep}`.slice(0, 512),
                });
                sicilEkle(etkilesim.guildId, hedefUye.id, etkilesim.client.user.id, 'BAN', otoSebep, 'Kalıcı (Süresiz)');
                uygulananOtoCeza = esikKurali.etiket;
              }
            } catch (otoErr) {
              console.error('[uyar:otoCeza] hata:', otoErr.message);
              uygulananOtoCeza = `${esikKurali.etiket} (Uygulanamadı: ${otoErr.message})`;
            }
          }

          // 3. Kullanıcıya DM gönder
          const dmEmbed = ui
            .embed(
              MODUL,
              `${E.uyari} ${etkilesim.guild.name} Sunucusunda Uyarıldın`,
              [
                `│ ${E.westonOnay} **Yetkili:** ${etkilesim.user.tag}`,
                `│ ${E.uyari} **Aktif Uyarı Sayın (30 Gün):** \`${guncelUyariSayisi}\``,
                `│ ${E.liste} **Sebep:** \`${durum.sebep}\``,
                uygulananOtoCeza ? `│ ${E.red} **Otomatik Ek Ceza:** \`${uygulananOtoCeza}\`` : null,
              ]
                .filter(Boolean)
                .join('\n'),
              ui.BRAND.warn,
            )
            .setFooter({ text: `© 2026 developed by westina • ${MODUL}` });

          await hedefUye.send({ embeds: [dmEmbed] }).catch(() => {});

          // 4. ModLog kaydı gönder
          const logEmbed = ui
            .embed(
              MODUL,
              `${E.uyari} Kullanıcı Uyarıldı`,
              [
                `│ ${E.member} **Uyarılan:** <@${hedefUye.id}> (\`${hedefUye.user.tag}\` • \`${hedefUye.id}\`)`,
                `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
                `│ ${E.kanal} **İşlem Kanalı:** <#${etkilesim.channelId}>`,
                `│ ${E.uyari} **Son 30 Gün Uyarı Sayısı:** \`${guncelUyariSayisi}\``,
                `│ ${E.liste} **Sebep:** \`${durum.sebep}\``,
                uygulananOtoCeza ? `│ ${E.red} **Otomatik Ceza:** \`${uygulananOtoCeza}\`` : null,
              ]
                .filter(Boolean)
                .join('\n'),
              uygulananOtoCeza ? ui.BRAND.err : ui.BRAND.warn,
            )
            .setThumbnail(hedefUye.displayAvatarURL())
            .setFooter({
              text: `© 2026 developed by westina • ${MODUL}`,
              iconURL: etkilesim.client.user.displayAvatarURL(),
            });

          await modLogGonder(etkilesim.guild, logEmbed);

          // 5. Yetkiliye sade onay dönüşü
          const sonucMetni = uygulananOtoCeza
            ? `<@${hedefUye.id}> uyarıldı (**${guncelUyariSayisi}. uyarı**) ve eşik aşıldığı için otomatik olarak **${uygulananOtoCeza}** uygulandı.`
            : `<@${hedefUye.id}> uyarıldı (**${guncelUyariSayisi}. uyarı**).`;

          await etkilesim.editReply({
            embeds: [ui.ok(MODUL, sonucMetni)],
            components: [],
          });
        }
      } catch (hata) {
        console.error('[uyar] etkileşim hatası:', hata);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim.editReply(panelOlustur(hedefUye, mevcutUyari, durum, true)).catch(() => {});
      }
    });
  },
};