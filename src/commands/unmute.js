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
const { db } = require('../database');
const { modLogGonder } = require('./modlog');
const ui = require('../ui');
const { sicilEkle } = require('../modules/jailManager');

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────';
const SAYFA_BOYUTU = 25;

const ROL_ISIMLERI = {
  text: 'Weston Metin Mute',
  voice: 'Weston Ses Mute',
};

const HAZIR_UNMUTE_SEBEPLERI = [
  { label: 'Ceza Süresi / Yetkili Kararı', value: 'Yetkili kararı ile susturma kaldırıldı', emoji: E.onay },
  { label: 'Hatalı / Yanlış Susturma', value: 'Hatalı veya yanlışlıkla uygulanan susturma kaldırıldı', emoji: E.uyari },
  { label: 'İtiraz Kabul Edildi', value: 'Kullanıcının susturma itirazı kabul edildi', emoji: E.westonOnay },
  { label: 'Uyarı ile Kaldırıldı', value: 'Sözlü uyarı verilerek susturması açıldı', emoji: E.info },
];

function uyeMuteDurumuGetir(sunucu, uye) {
  let dbKayit = null;
  try {
    dbKayit = db
      .prepare('SELECT * FROM temp_mutes WHERE guild_id = ? AND user_id = ?')
      .get(sunucu.id, uye.id);
  } catch {
    /* yok say */
  }

  const metinRolu = sunucu.roles.cache.find((r) => r.name === ROL_ISIMLERI.text);
  const sesRolu = sunucu.roles.cache.find((r) => r.name === ROL_ISIMLERI.voice);

  const metinVar = Boolean(
    (metinRolu && uye.roles.cache.has(metinRolu.id)) ||
      dbKayit?.mute_type === 'text' ||
      dbKayit?.mute_type === 'both',
  );
  const sesVar = Boolean(
    (sesRolu && uye.roles.cache.has(sesRolu.id)) ||
      uye.voice?.serverMute ||
      dbKayit?.mute_type === 'voice' ||
      dbKayit?.mute_type === 'both',
  );

  return {
    aktif: metinVar || sesVar,
    metinVar,
    sesVar,
    dbKayit,
    metinRolu,
    sesRolu,
  };
}

async function susturulmusListesiGetir(sunucu) {
  const harita = new Map();

  let dbKayitlar = [];
  try {
    dbKayitlar = db.prepare('SELECT * FROM temp_mutes WHERE guild_id = ?').all(sunucu.id);
  } catch {
    /* yok say */
  }

  for (const kayit of dbKayitlar) {
    const uye = await sunucu.members.fetch(kayit.user_id).catch(() => null);
    if (!uye) {
      db.prepare('DELETE FROM temp_mutes WHERE id = ?').run(kayit.id);
      continue;
    }
    const durum = uyeMuteDurumuGetir(sunucu, uye);
    if (durum.aktif) harita.set(uye.id, { uye, durum });
  }

  const metinRolu = sunucu.roles.cache.find((r) => r.name === ROL_ISIMLERI.text);
  const sesRolu = sunucu.roles.cache.find((r) => r.name === ROL_ISIMLERI.voice);

  for (const uye of sunucu.members.cache.values()) {
    if (harita.has(uye.id)) continue;
    const hasRole =
      (metinRolu && uye.roles.cache.has(metinRolu.id)) ||
      (sesRolu && uye.roles.cache.has(sesRolu.id));
    if (hasRole || uye.voice?.serverMute) {
      const durum = uyeMuteDurumuGetir(sunucu, uye);
      if (durum.aktif) harita.set(uye.id, { uye, durum });
    }
  }

  return [...harita.values()];
}

function turEtiketiOlustur(durum) {
  if (durum.metinVar && durum.sesVar) return 'Ses + Metin (Tam Susturma)';
  if (durum.metinVar) return 'Metin Kanalları Mutesi';
  if (durum.sesVar) return 'Sesli Mute';
  return 'Yok';
}

function listeGorunumuOlustur(sunucu, liste, sayfa = 0, devreDisi = false) {
  const toplamSayfa = Math.max(1, Math.ceil(liste.length / SAYFA_BOYUTU));
  const gecerliSayfa = Math.min(Math.max(0, sayfa), toplamSayfa - 1);
  const baslangic = gecerliSayfa * SAYFA_BOYUTU;
  const parca = liste.slice(baslangic, baslangic + SAYFA_BOYUTU);

  const onizleme = parca
    .slice(0, 10)
    .map(({ uye, durum }, idx) => {
      const sira = baslangic + idx + 1;
      const tur = durum.metinVar && durum.sesVar ? 'Ses + Metin' : durum.metinVar ? 'Metin' : 'Sesli';
      const bitis = durum.dbKayit?.expires_at
        ? ` • <t:${Math.floor(durum.dbKayit.expires_at / 1000)}:R>`
        : ' • `Kalıcı`';
      return `│ \`${sira}.\` <@${uye.id}> (\`${tur}\`${bitis})`;
    })
    .join('\n');

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.color)
    .setAuthor({
      name: `${sunucu.name} • Susturulmuş Üyeler Listesi`,
      iconURL: sunucu.iconURL() || undefined,
    })
    .setDescription(
      [
        `${E.mute} Sunucuda şu an susturulmuş **${liste.length}** kullanıcı bulunuyor.`,
        `${E.info} Susturmasını kaldırmak istediğin üyeyi aşağıdaki menüden seç:`,
        AYRAC,
        onizleme,
        parca.length > 10 ? `│ *...ve bu sayfada ${parca.length - 10} kullanıcı daha*` : null,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .setFooter({
      text: `© 2026 developed by westina • Sayfa ${gecerliSayfa + 1}/${toplamSayfa}`,
      iconURL: sunucu.client.user.displayAvatarURL(),
    });

  const secimMenusu = new StringSelectMenuBuilder()
    .setCustomId('unmute:kullanici_sec')
    .setPlaceholder(`Susturulmuş üye seç... (Sayfa ${gecerliSayfa + 1}/${toplamSayfa})`)
    .setDisabled(devreDisi)
    .addOptions(
      parca.map(({ uye, durum }) => ({
        label: `${uye.user.username} (${uye.id})`.slice(0, 100),
        description: `${turEtiketiOlustur(durum)} • ${durum.dbKayit?.reason || 'Sebep belirtilmedi'}`.slice(0, 100),
        value: uye.id,
        emoji: durum.metinVar && durum.sesVar ? E.mute : durum.metinVar ? E.kanal : E.ses,
      })),
    );

  const bilesenler = [new ActionRowBuilder().addComponents(secimMenusu)];

  const butonlar = [];
  if (toplamSayfa > 1) {
    butonlar.push(
      new ButtonBuilder()
        .setCustomId('unmute:onceki_sayfa')
        .setLabel('Önceki')
        .setEmoji(E.cikis)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi || gecerliSayfa === 0),
      new ButtonBuilder()
        .setCustomId('unmute:sonraki_sayfa')
        .setLabel('Sonraki')
        .setEmoji(E.giris)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi || gecerliSayfa >= toplamSayfa - 1),
    );
  }

  butonlar.push(
    new ButtonBuilder()
      .setCustomId('unmute:iptal')
      .setLabel('Kapat')
      .setEmoji(E.red)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  bilesenler.push(new ActionRowBuilder().addComponents(butonlar));
  return { embeds: [embed], components: bilesenler };
}

function panelOlustur(uye, muteDurum, secimDurum, listeyeDonusVar, devreDisi = false) {
  const kalanSureMetni = muteDurum.dbKayit?.expires_at
    ? `<t:${Math.floor(muteDurum.dbKayit.expires_at / 1000)}:F> (<t:${Math.floor(muteDurum.dbKayit.expires_at / 1000)}:R>)`
    : '`Kalıcı Susturma`';

  const kaldirmaEtiketleri = {
    all: 'Tüm Susturmaları Kaldır',
    text: 'Sadece Metin Mutesini Kaldır',
    voice: 'Sadece Sesli Muteyi Kaldır',
  };

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.color)
    .setAuthor({
      name: `Susturma Kaldırma Paneli • ${uye.user.tag}`,
      iconURL: uye.displayAvatarURL(),
    })
    .setThumbnail(uye.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `${E.westonOnay} **Hedef Üye:** <@${uye.id}> (\`${uye.id}\`)`,
        `${E.info} Kaldırılacak susturma kapsamını ve sebebini seçip onaylayabilirsin.`,
        AYRAC,
      ].join('\n'),
    )
    .addFields(
      {
        name: `${E.mute} Mevcut Ceza Türü`,
        value: `│ **${turEtiketiOlustur(muteDurum)}**`,
        inline: true,
      },
      {
        name: `${E.zaman} Ceza Bitiş Süresi`,
        value: `│ ${kalanSureMetni}`,
        inline: true,
      },
      {
        name: `${E.liste} Mevcut Sebep`,
        value: `│ \`${(muteDurum.dbKayit?.reason || 'Sebep belirtilmedi').slice(0, 200)}\``,
        inline: false,
      },
      {
        name: `${E.settings} Uygulanacak İşlem`,
        value: `│ **${kaldirmaEtiketleri[secimDurum.hedefTur]}**`,
        inline: true,
      },
      {
        name: `${E.onay} Kaldırma Sebebi`,
        value: `│ \`${secimDurum.sebep}\``,
        inline: true,
      },
    )
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: uye.displayAvatarURL(),
    });

  const bilesenler = [];

  if (muteDurum.metinVar && muteDurum.sesVar) {
    const turMenu = new StringSelectMenuBuilder()
      .setCustomId('unmute:tur_menu')
      .setPlaceholder('Kaldırılacak susturma türünü seç...')
      .setDisabled(devreDisi)
      .addOptions([
        {
          label: 'Tüm Susturmaları Kaldır (Ses + Metin)',
          description: 'Hem sesli hem de metin kanalı susturmasını açar',
          value: 'all',
          emoji: E.onay,
          default: secimDurum.hedefTur === 'all',
        },
        {
          label: 'Sadece Metin Mutesini Kaldır',
          description: 'Yazma yasağını açar, sesli susturma devam eder',
          value: 'text',
          emoji: E.kanal,
          default: secimDurum.hedefTur === 'text',
        },
        {
          label: 'Sadece Sesli Muteyi Kaldır',
          description: 'Ses kanalı susturmasını açar, metin yasağı devam eder',
          value: 'voice',
          emoji: E.ses,
          default: secimDurum.hedefTur === 'voice',
        },
      ]);
    bilesenler.push(new ActionRowBuilder().addComponents(turMenu));
  }

  const sebepMenu = new StringSelectMenuBuilder()
    .setCustomId('unmute:sebep_menu')
    .setPlaceholder('Hazır kaldırma sebeplerinden seç...')
    .setDisabled(devreDisi)
    .addOptions(
      HAZIR_UNMUTE_SEBEPLERI.map((s) => ({
        label: s.label,
        description: s.value.slice(0, 100),
        value: s.value,
        emoji: s.emoji,
        default: secimDurum.sebep === s.value,
      })),
    );
  bilesenler.push(new ActionRowBuilder().addComponents(sebepMenu));

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('unmute:ozel_sebep')
      .setLabel('Özel Sebep Yaz')
      .setEmoji(E.settings)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('unmute:onayla')
      .setLabel('Susturmayı Kaldır')
      .setEmoji(E.onay)
      .setStyle(ButtonStyle.Success)
      .setDisabled(devreDisi),
  );

  if (listeyeDonusVar) {
    butonSatiri.addComponents(
      new ButtonBuilder()
        .setCustomId('unmute:listeye_don')
        .setLabel('Listeye Dön')
        .setEmoji(E.liste)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi),
    );
  }

  butonSatiri.addComponents(
    new ButtonBuilder()
      .setCustomId('unmute:iptal')
      .setLabel('İptal')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  bilesenler.push(butonSatiri);
  return { embeds: [embed], components: bilesenler };
}

module.exports = {
  category: 'moderasyon',
  data: new SlashCommandBuilder()
    .setName('unmute')
    .setDescription('Susturulmuş üyeler listesinden seçerek veya etiket/ID ile susturmayı kaldırır')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Susturması kaldırılacak kullanıcıyı etiketle'),
    )
    .addStringOption((o) =>
      o.setName('id').setDescription('Susturması kaldırılacak kullanıcının Discord ID\'si'),
    ),

  async execute(etkilesim) {
    if (
      !etkilesim.member.permissions.has(PermissionFlagsBits.ModerateMembers) &&
      !etkilesim.member.permissions.has(PermissionFlagsBits.MuteMembers)
    ) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Üyelere Zaman Aşımı Uygula** veya **Üyeleri Sustur** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    const secilenUser = etkilesim.options.getUser('kullanici');
    const girilenId = etkilesim.options.getString('id')?.trim();
    const hedefId = secilenUser?.id || girilenId;

    if (hedefId && !/^\d{17,20}$/.test(hedefId)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Geçerli bir kullanıcı etiketlemeli veya 17-20 haneli bir Discord ID\'si girmelisin.')],
        flags: GIZLI,
      });
    }

    await etkilesim.deferReply({ flags: GIZLI });

    let muteListesi = [];
    let seciliUye = null;
    let seciliMuteDurumu = null;

    if (hedefId) {
      seciliUye = await etkilesim.guild.members.fetch(hedefId).catch(() => null);
      if (!seciliUye) {
        return etkilesim.editReply({
          embeds: [ui.err(MODUL, 'Bu kullanıcı şu an sunucuda bulunmuyor.')],
        });
      }

      seciliMuteDurumu = uyeMuteDurumuGetir(etkilesim.guild, seciliUye);
      if (!seciliMuteDurumu.aktif) {
        return etkilesim.editReply({
          embeds: [ui.info(MODUL, `<@${seciliUye.id}> kullanıcısının üzerinde aktif bir susturma bulunmuyor.`)],
        });
      }
    } else {
      muteListesi = await susturulmusListesiGetir(etkilesim.guild);
      if (muteListesi.length === 0) {
        return etkilesim.editReply({
          embeds: [ui.info(MODUL, 'Bu sunucuda şu an susturulmuş hiçbir üye bulunmuyor.')],
        });
      }
    }

    let sayfa = 0;
    const secimDurum = {
      hedefTur: 'all',
      sebep: 'Sebep belirtilmedi',
    };

    const ilkGorunum = seciliUye
      ? panelOlustur(seciliUye, seciliMuteDurumu, secimDurum, false)
      : listeGorunumuOlustur(etkilesim.guild, muteListesi, sayfa);

    const mesaj = await etkilesim.editReply(ilkGorunum);

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('unmute:') && i.user.id === etkilesim.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'unmute:onceki_sayfa') {
          sayfa = Math.max(0, sayfa - 1);
          return await i.update(listeGorunumuOlustur(etkilesim.guild, muteListesi, sayfa));
        }

        if (i.customId === 'unmute:sonraki_sayfa') {
          sayfa++;
          return await i.update(listeGorunumuOlustur(etkilesim.guild, muteListesi, sayfa));
        }

        if (i.customId === 'unmute:kullanici_sec') {
          const secilenId = i.values[0];
          seciliUye = await etkilesim.guild.members.fetch(secilenId).catch(() => null);
          if (!seciliUye) {
            return await i.update({
              embeds: [ui.err(MODUL, 'Seçilen kullanıcı sunucudan ayrılmış.')],
              components: [],
            });
          }

          seciliMuteDurumu = uyeMuteDurumuGetir(etkilesim.guild, seciliUye);
          if (!seciliMuteDurumu.aktif) {
            return await i.update({
              embeds: [ui.info(MODUL, `<@${seciliUye.id}> kullanıcısının susturması zaten kaldırılmış.`)],
              components: [],
            });
          }

          secimDurum.hedefTur = 'all';
          secimDurum.sebep = 'Sebep belirtilmedi';
          return await i.update(
            panelOlustur(seciliUye, seciliMuteDurumu, secimDurum, muteListesi.length > 0),
          );
        }

        if (i.customId === 'unmute:listeye_don') {
          seciliUye = null;
          seciliMuteDurumu = null;
          muteListesi = await susturulmusListesiGetir(etkilesim.guild);
          if (muteListesi.length === 0) {
            toplayici.stop('bos');
            return await i.update({
              embeds: [ui.info(MODUL, 'Sunucuda susturulmuş üye kalmadı.')],
              components: [],
            });
          }
          return await i.update(listeGorunumuOlustur(etkilesim.guild, muteListesi, sayfa));
        }

        if (i.customId === 'unmute:tur_menu') {
          secimDurum.hedefTur = i.values[0];
          return await i.update(
            panelOlustur(seciliUye, seciliMuteDurumu, secimDurum, muteListesi.length > 0),
          );
        }

        if (i.customId === 'unmute:sebep_menu') {
          secimDurum.sebep = i.values[0];
          return await i.update(
            panelOlustur(seciliUye, seciliMuteDurumu, secimDurum, muteListesi.length > 0),
          );
        }

        if (i.customId === 'unmute:ozel_sebep') {
          const modalId = `unmute:modal:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Susturma Kaldırma Sebebi')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sebep')
                  .setLabel('Kaldırma Sebebi')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(secimDurum.sebep === 'Sebep belirtilmedi' ? '' : secimDurum.sebep)
                  .setPlaceholder('Örn: Yetkili kararı ile susturma kaldırıldı')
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
          secimDurum.sebep = modalYaniti.fields.getTextInputValue('sebep').trim() || 'Sebep belirtilmedi';
          return await modalYaniti.update(
            panelOlustur(seciliUye, seciliMuteDurumu, secimDurum, muteListesi.length > 0),
          );
        }

        if (i.customId === 'unmute:iptal') {
          toplayici.stop('iptal');
          return await i.update({
            embeds: [ui.info(MODUL, 'Susturma kaldırma işlemi iptal edildi.')],
            components: [],
          });
        }

        if (i.customId === 'unmute:onayla') {
          await i.deferUpdate();
          toplayici.stop('tamamlandi');

          const tazeDurum = uyeMuteDurumuGetir(etkilesim.guild, seciliUye);
          const yetkiliNot = `[${etkilesim.user.tag}] ${secimDurum.sebep}`.slice(0, 512);

          const metinKaldir = secimDurum.hedefTur === 'all' || secimDurum.hedefTur === 'text';
          const sesKaldir = secimDurum.hedefTur === 'all' || secimDurum.hedefTur === 'voice';

          try {
            if (metinKaldir && tazeDurum.metinRolu && seciliUye.roles.cache.has(tazeDurum.metinRolu.id)) {
              await seciliUye.roles.remove(tazeDurum.metinRolu, yetkiliNot);
            }

            if (sesKaldir) {
              if (tazeDurum.sesRolu && seciliUye.roles.cache.has(tazeDurum.sesRolu.id)) {
                await seciliUye.roles.remove(tazeDurum.sesRolu, yetkiliNot);
              }
              if (seciliUye.voice?.channelId && seciliUye.voice.serverMute) {
                await seciliUye.voice.setMute(false, yetkiliNot).catch(() => {});
              }
            }
          } catch (err) {
            console.error('[unmute] kaldırma hatası:', err);
            return await etkilesim.editReply({
              embeds: [ui.err(MODUL, `Susturma kaldırılamadı: \`${err.message}\``)],
              components: [],
            });
          }

          const kalanMetin = tazeDurum.metinVar && !metinKaldir;
          const kalanSes = tazeDurum.sesVar && !sesKaldir;

          try {
            if (!kalanMetin && !kalanSes) {
              db.prepare('DELETE FROM temp_mutes WHERE guild_id = ? AND user_id = ?').run(
                etkilesim.guildId,
                seciliUye.id,
              );
            } else if (tazeDurum.dbKayit) {
              const yeniTur = kalanMetin ? 'text' : 'voice';
              db.prepare('UPDATE temp_mutes SET mute_type = ? WHERE guild_id = ? AND user_id = ?').run(
                yeniTur,
                etkilesim.guildId,
                seciliUye.id,
              );
            }
          } catch {
            /* yok say */
          }

          const islemMetni =
            secimDurum.hedefTur === 'all'
              ? 'Tüm Susturmalar (Ses + Metin)'
              : secimDurum.hedefTur === 'text'
                ? 'Metin Kanalları Mutesi'
                : 'Sesli Mute';

          const dmEmbed = ui
            .embed(
              MODUL,
              `${E.onay} ${etkilesim.guild.name} Sunucusunda Susturman Kaldırıldı`,
              [
                `│ ${E.mute} **Kaldırılan Ceza:** \`${islemMetni}\``,
                `│ ${E.westonOnay} **Yetkili:** ${etkilesim.user.tag}`,
                `│ ${E.liste} **Sebep:** \`${secimDurum.sebep}\``,
              ].join('\n'),
              ui.BRAND.ok,
            )
            .setFooter({ text: `© 2026 developed by westina • ${MODUL}` });

          await seciliUye.send({ embeds: [dmEmbed] }).catch(() => {});

          const logEmbed = ui
            .embed(
              MODUL,
              `${E.onay} Kullanıcı Susturması Kaldırıldı`,
              [
                `│ ${E.member} **Kullanıcı:** <@${seciliUye.id}> (\`${seciliUye.user.tag}\` • \`${seciliUye.id}\`)`,
                `│ ${E.mute} **Kaldırılan Ceza:** \`${islemMetni}\``,
                `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
                `│ ${E.kanal} **İşlem Kanalı:** <#${etkilesim.channelId}>`,
                `│ ${E.liste} **Sebep:** \`${secimDurum.sebep}\``,
              ].join('\n'),
              ui.BRAND.ok,
            )
            .setThumbnail(seciliUye.displayAvatarURL())
            .setFooter({
              text: `© 2026 developed by westina • ${MODUL}`,
              iconURL: etkilesim.client.user.displayAvatarURL(),
            });

          sicilEkle(etkilesim.guildId, seciliUye.id, etkilesim.user.id, 'UNMUTE', `${secimDurum.sebep} (${islemMetni})`);
          await modLogGonder(etkilesim.guild, logEmbed, 'cezaLog');

          await etkilesim.editReply({
            embeds: [ui.ok(MODUL, `<@${seciliUye.id}> kullanıcısının susturması kaldırıldı.`)],
            components: [],
          });
        }
      } catch (hata) {
        console.error('[unmute] etkileşim hatası:', hata);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        const sonGorunum = seciliUye
          ? panelOlustur(seciliUye, seciliMuteDurumu, secimDurum, muteListesi.length > 0, true)
          : listeGorunumuOlustur(etkilesim.guild, muteListesi, sayfa, true);
        etkilesim.editReply(sonGorunum).catch(() => {});
      }
    });
  },
};
