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
const ui = require('../ui');

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────';

const ROL_ISIMLERI = {
  text: 'Weston Metin Mute',
  voice: 'Weston Ses Mute',
};

const MUTE_TURLERI = {
  text: {
    etiket: 'Metin Kanalları Mutesi',
    aciklama: 'Sadece metin kanallarında yazması ve tepki vermesi engellenir',
    emoji: E.kanal,
  },
  voice: {
    etiket: 'Sesli Mute',
    aciklama: 'Sadece ses kanallarında konuşması engellenir',
    emoji: E.ses,
  },
  both: {
    etiket: 'Ses + Metin (Tam Susturma)',
    aciklama: 'Hem ses hem de metin kanallarında susturulur',
    emoji: E.mute,
  },
};

/* ------------------------------------------------------------------ */
/*  VERİTABANI & ZAMANLAYICI                                           */
/* ------------------------------------------------------------------ */
db.exec(`
  CREATE TABLE IF NOT EXISTS temp_mutes (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    mute_type    TEXT NOT NULL,
    reason       TEXT,
    expires_at   INTEGER,
    UNIQUE(guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS mod_sicil (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    action       TEXT NOT NULL,
    reason       TEXT,
    detail       TEXT,
    created_at   INTEGER NOT NULL
  );
`);

function sicilEkle(guildId, userId, moderatorId, action, reason = null, detail = null) {
  try {
    db.prepare(
      `INSERT INTO mod_sicil (guild_id, user_id, moderator_id, action, reason, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(guildId, userId, moderatorId, action, reason, detail, Date.now());
  } catch (err) {
    console.error('[sicilEkle] Kayıt eklenemedi:', err.message);
  }
}

const aktifMuteSayaclari = new Map();

async function muteRolunuHazirla(sunucu, tur) {
  const rolAdi = ROL_ISIMLERI[tur];
  const roller = await sunucu.roles.fetch().catch(() => sunucu.roles.cache);
  let rol = roller.find((r) => r.name === rolAdi);

  if (!rol) {
    rol = await sunucu.roles.create({
      name: rolAdi,
      color: 0x2b2d31,
      permissions: [],
      reason: `Weston: ${rolAdi} otomatik oluşturuldu`,
    });
  }

  for (const kanal of sunucu.channels.cache.values()) {
    try {
      if (
        tur === 'text' &&
        [
          ChannelType.GuildText,
          ChannelType.GuildAnnouncement,
          ChannelType.GuildForum,
          ChannelType.GuildMedia,
        ].includes(kanal.type)
      ) {
        const mevcut = kanal.permissionOverwrites.cache.get(rol.id);
        if (!mevcut?.deny.has(PermissionFlagsBits.SendMessages)) {
          await kanal.permissionOverwrites.edit(rol, {
            SendMessages: false,
            SendMessagesInThreads: false,
            CreatePublicThreads: false,
            CreatePrivateThreads: false,
            AddReactions: false,
          });
        }
      } else if (
        tur === 'voice' &&
        [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(kanal.type)
      ) {
        const mevcut = kanal.permissionOverwrites.cache.get(rol.id);
        if (!mevcut?.deny.has(PermissionFlagsBits.Speak)) {
          await kanal.permissionOverwrites.edit(rol, {
            Speak: false,
          });
        }
      }
    } catch {
      /* izin düzenlenemeyen özel kanalları atla */
    }
  }

  return rol;
}

async function susturmayiKaldir(client, guildId, userId, sebep = 'Weston: Susturma süresi doldu.', otomatikLog = false) {
  const anahtar = `${guildId}:${userId}`;
  if (aktifMuteSayaclari.has(anahtar)) {
    clearTimeout(aktifMuteSayaclari.get(anahtar));
    aktifMuteSayaclari.delete(anahtar);
  }

  const eskiKayit = db
    .prepare('SELECT * FROM temp_mutes WHERE guild_id = ? AND user_id = ?')
    .get(guildId, userId);

  db.prepare('DELETE FROM temp_mutes WHERE guild_id = ? AND user_id = ?').run(guildId, userId);

  try {
    const sunucu =
      client.guilds.cache.get(guildId) ||
      (await client.guilds.fetch(guildId).catch(() => null));
    if (!sunucu) return;

    const uye = await sunucu.members.fetch({ user: userId, force: true }).catch(() => null);
    if (!uye) return;

    const roller = await sunucu.roles.fetch().catch(() => sunucu.roles.cache);
    const metinRolu = roller.find((r) => r.name === ROL_ISIMLERI.text);
    const sesRolu = roller.find((r) => r.name === ROL_ISIMLERI.voice);

    const alinacakRoller = [];
    if (metinRolu && uye.roles.cache.has(metinRolu.id)) alinacakRoller.push(metinRolu.id);
    if (sesRolu && uye.roles.cache.has(sesRolu.id)) alinacakRoller.push(sesRolu.id);

    if (alinacakRoller.length > 0) {
      await uye.roles.remove(alinacakRoller, sebep).catch((err) => {
        console.error(`[TempMute] Rol alınamadı (${uye.user.tag}):`, err.message);
      });
    }

    if (uye.voice?.channelId && uye.voice.serverMute) {
      await uye.voice.setMute(false, sebep).catch((err) => {
        console.error(`[TempMute] Ses susturması kaldırılamadı (${uye.user.tag}):`, err.message);
      });
    }

    if (otomatikLog) {
      sicilEkle(guildId, userId, client.user.id, 'UNMUTE', 'Susturma süresi doldu');
      const otoLogEmbed = ui
        .embed(
          MODUL,
          `${E.onay} Süreli Susturma Sona Erdi`,
          [
            `│ ${E.member} **Kullanıcı:** <@${uye.id}> (\`${uye.user.tag}\` • \`${uye.id}\`)`,
            `│ ${E.zaman} **Durum:** Süre dolduğu için susturma otomatik kaldırıldı`,
            `│ ${E.liste} **Önceki Sebep:** \`${eskiKayit?.reason || 'Belirtilmedi'}\``,
          ].join('\n'),
          ui.BRAND.ok,
        )
        .setFooter({
          text: `© 2026 developed by westina • ${MODUL}`,
          iconURL: client.user.displayAvatarURL(),
        });

      await modLogGonder(sunucu, otoLogEmbed, 'cezaLog');
    }
  } catch (err) {
    console.error(`[TempMute] Unmute hatası (${userId}):`, err.message);
  }
}

function unmutePlanla(client, kayit) {
  if (!kayit.expires_at) return;

  const anahtar = `${kayit.guild_id}:${kayit.user_id}`;
  if (aktifMuteSayaclari.has(anahtar)) {
    clearTimeout(aktifMuteSayaclari.get(anahtar));
    aktifMuteSayaclari.delete(anahtar);
  }

  const kalanMs = kayit.expires_at - Date.now();
  if (kalanMs <= 0) {
    susturmayiKaldir(client, kayit.guild_id, kayit.user_id, 'Weston: Susturma süresi doldu.', true);
    return;
  }

  if (kalanMs <= 2_147_483_647) {
    const timer = setTimeout(
      () => susturmayiKaldir(client, kayit.guild_id, kayit.user_id, 'Weston: Susturma süresi doldu.', true),
      kalanMs,
    );
    aktifMuteSayaclari.set(anahtar, timer);
  }
}

let zamanlayiciBasladi = false;
function sureliMuteKontrolunuBaslat(client) {
  if (!client || zamanlayiciBasladi) return;
  zamanlayiciBasladi = true;

  const taramaYap = () => {
    let kayitlar = [];
    try {
      kayitlar = db.prepare('SELECT * FROM temp_mutes WHERE expires_at IS NOT NULL').all();
    } catch {
      return;
    }

    const simdi = Date.now();
    for (const kayit of kayitlar) {
      if (kayit.expires_at <= simdi) {
        susturmayiKaldir(client, kayit.guild_id, kayit.user_id, 'Weston: Susturma süresi doldu.', true);
      } else if (!aktifMuteSayaclari.has(`${kayit.guild_id}:${kayit.user_id}`)) {
        unmutePlanla(client, kayit);
      }
    }
  };

  setTimeout(taramaYap, 3_000);
  setInterval(taramaYap, 10_000);
}

/* ------------------------------------------------------------------ */
/*  SÜRE PARSER & HAZIR SEÇENEKLER                                     */
/* ------------------------------------------------------------------ */
function sureCozumle(metin) {
  if (!metin) return null;
  const temiz = metin.trim().toLowerCase();
  if (['kalici', 'kalıcı', 'suresiz', 'süresiz', '0', 'perm'].includes(temiz)) {
    return { ms: null, etiket: 'Kalıcı (Süresiz)' };
  }

  const eslesme = temiz.match(/^(\d+)\s*(d|dk|dakika|m|s|sa|saat|h|g|gun|gün|hf|hafta|w|ay)$/);
  if (!eslesme) return false;

  const miktar = Number(eslesme[1]);
  const birim = eslesme[2];
  if (miktar <= 0) return false;

  const carpanlar = {
    d: 60_000,
    dk: 60_000,
    dakika: 60_000,
    m: 60_000,
    s: 3_600_000,
    sa: 3_600_000,
    saat: 3_600_000,
    h: 3_600_000,
    g: 86_400_000,
    gun: 86_400_000,
    gün: 86_400_000,
    hf: 604_800_000,
    hafta: 604_800_000,
    w: 604_800_000,
    ay: 2_592_000_000,
  };

  const birimIsimleri = {
    d: 'Dakika',
    dk: 'Dakika',
    dakika: 'Dakika',
    m: 'Dakika',
    s: 'Saat',
    sa: 'Saat',
    saat: 'Saat',
    h: 'Saat',
    g: 'Gün',
    gun: 'Gün',
    gün: 'Gün',
    hf: 'Hafta',
    hafta: 'Hafta',
    w: 'Hafta',
    ay: 'Ay',
  };

  const ms = miktar * carpanlar[birim];
  if (ms > 31_536_000_000) return false;
  return { ms, etiket: `${miktar} ${birimIsimleri[birim]}` };
}

const HAZIR_SEBEPLER = [
  { label: 'Spam / Flood / Sohbet Kirletme', value: 'Sohbet düzenini bozan spam ve flood', emoji: E.uyari },
  { label: 'Küfür / Hakaret / Tartışma', value: 'Sunucu içi küfür, hakaret ve kışkırtıcı davranış', emoji: E.mute },
  { label: 'Ses Kanallarında Rahatsızlık / Bas', value: 'Ses kanallarında yüksek ses, bas veya rahatsızlık', emoji: E.ses },
  { label: 'Reklam / İzinsiz Bağlantı', value: 'Kanallarda izinsiz bağlantı veya tanıtım paylaşımı', emoji: E.link },
  { label: 'Yetkili Uyarılarına Uymama', value: 'Yetkili uyarılarına rağmen kural ihlaline devam etme', emoji: E.red },
];

const HAZIR_SURELER = [
  { label: '1 Dakika (Test)', ms: 60_000, value: '1dk' },
  { label: '15 Dakika', ms: 900_000, value: '15dk' },
  { label: '1 Saat', ms: 3_600_000, value: '1s' },
  { label: '6 Saat', ms: 21_600_000, value: '6s' },
  { label: '24 Saat (1 Gün)', ms: 86_400_000, value: '1g' },
  { label: '7 Gün (1 Hafta)', ms: 604_800_000, value: '7g' },
  { label: 'Kalıcı (Süresiz)', ms: null, value: 'kalici' },
];

/* ------------------------------------------------------------------ */
/*  PANEL GÖRÜNÜMÜ                                                     */
/* ------------------------------------------------------------------ */
function panelOlustur(hedefUye, durum, aktifMuteVar, devreDisi = false) {
  const turBilgi = MUTE_TURLERI[durum.tur];
  const bitisMetni = durum.sureMs
    ? `<t:${Math.floor((Date.now() + durum.sureMs) / 1000)}:F> (<t:${Math.floor((Date.now() + durum.sureMs) / 1000)}:R>)`
    : '`Süresiz / Kalıcı`';

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.color)
    .setAuthor({
      name: `Susturma Kontrol Paneli • ${hedefUye.user.tag}`,
      iconURL: hedefUye.displayAvatarURL(),
    })
    .setThumbnail(hedefUye.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `${E.westonOnay} **Hedef Üye:** <@${hedefUye.id}> (\`${hedefUye.id}\`)`,
        aktifMuteVar ? `${E.uyari} *Bu kullanıcının üzerinde şu an aktif bir susturma bulunuyor.*` : null,
        `${E.info} Aşağıdaki menülerden susturma türünü, süresini ve sebebini seçip onaylayabilirsin.`,
        AYRAC,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .addFields(
      {
        name: `${turBilgi.emoji} Susturma Türü`,
        value: `│ **${turBilgi.etiket}**`,
        inline: true,
      },
      {
        name: `${E.zaman} Susturma Süresi`,
        value: `│ **${durum.sureEtiket}**\n│ ${bitisMetni}`,
        inline: true,
      },
      {
        name: `${E.liste} Susturma Sebebi`,
        value: `│ \`${durum.sebep}\``,
        inline: false,
      },
    )
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: hedefUye.displayAvatarURL(),
    });

  const turMenu = new StringSelectMenuBuilder()
    .setCustomId('mute:tur_menu')
    .setPlaceholder('Susturma türünü seç (Metin / Sesli)...')
    .setDisabled(devreDisi)
    .addOptions(
      Object.entries(MUTE_TURLERI).map(([anahtar, t]) => ({
        label: t.etiket,
        description: t.aciklama,
        value: anahtar,
        emoji: t.emoji,
        default: durum.tur === anahtar,
      })),
    );

  const sebepMenu = new StringSelectMenuBuilder()
    .setCustomId('mute:sebep_menu')
    .setPlaceholder('Hazır susturma sebeplerinden seç...')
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
    .setCustomId('mute:sure_menu')
    .setPlaceholder('Susturma süresini seç...')
    .setDisabled(devreDisi)
    .addOptions(
      HAZIR_SURELER.map((s) => ({
        label: s.label,
        description: s.ms ? `${s.label} boyunca susturulur` : 'Yetkili kaldırana kadar susturulur',
        value: s.value,
        emoji: s.ms ? E.zaman : E.red,
        default: durum.sureEtiket === s.label,
      })),
    );

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('mute:ozel_modal')
      .setLabel('Özel Sebep / Süre Yaz')
      .setEmoji(E.settings)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('mute:onayla')
      .setLabel('Sustur')
      .setEmoji(E.mute)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi),
  );

  if (aktifMuteVar) {
    butonSatiri.addComponents(
      new ButtonBuilder()
        .setCustomId('mute:kaldir')
        .setLabel('Susturmayı Kaldır')
        .setEmoji(E.onay)
        .setStyle(ButtonStyle.Success)
        .setDisabled(devreDisi),
    );
  }

  butonSatiri.addComponents(
    new ButtonBuilder()
      .setCustomId('mute:iptal')
      .setLabel('İptal')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(turMenu),
      new ActionRowBuilder().addComponents(sebepMenu),
      new ActionRowBuilder().addComponents(sureMenu),
      butonSatiri,
    ],
  };
}

/* ------------------------------------------------------------------ */
/*  SLASH KOMUTU                                                       */
/* ------------------------------------------------------------------ */
module.exports = {
  category: 'moderasyon',
  sureliMuteKontrolunuBaslat,
  data: new SlashCommandBuilder()
    .setName('mute')
    .setDescription('Kullanıcıyı sesli veya metin kanallarında süreli ya da kalıcı olarak susturur')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Susturulacak kullanıcıyı etiketle'),
    )
    .addStringOption((o) =>
      o.setName('id').setDescription('Susturulacak kullanıcının Discord ID\'si'),
    ),

  async execute(etkilesim) {
    sureliMuteKontrolunuBaslat(etkilesim.client);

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

    if (!hedefId || !/^\d{17,20}$/.test(hedefId)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Geçerli bir kullanıcı etiketlemeli veya 17-20 haneli bir Discord ID\'si girmelisin.')],
        flags: GIZLI,
      });
    }

    if (hedefId === etkilesim.user.id) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Kendini susturamazsın.')], flags: GIZLI });
    }
    if (hedefId === etkilesim.client.user.id) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Beni susturamazsın.')], flags: GIZLI });
    }

    await etkilesim.deferReply({ flags: GIZLI });

    const hedefUye = await etkilesim.guild.members.fetch(hedefId).catch(() => null);
    if (!hedefUye) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Bu kullanıcı şu an sunucuda bulunmuyor.')],
      });
    }

    if (
      etkilesim.guild.ownerId !== etkilesim.user.id &&
      hedefUye.roles.highest.position >= etkilesim.member.roles.highest.position
    ) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Kendi rolünden yüksek veya eşit yetkideki bir üyeyi susturamazsın.')],
      });
    }

    const mevcutKayit = db
      .prepare('SELECT * FROM temp_mutes WHERE guild_id = ? AND user_id = ?')
      .get(etkilesim.guildId, hedefUye.id);
    const aktifRolVar = hedefUye.roles.cache.some(
      (r) => r.name === ROL_ISIMLERI.text || r.name === ROL_ISIMLERI.voice,
    );
    const aktifMuteVar = Boolean(mevcutKayit || aktifRolVar || hedefUye.voice?.serverMute);

    const durum = {
      tur: 'text',
      sebep: 'Sebep belirtilmedi',
      sureMs: 3_600_000,
      sureEtiket: '1 Saat',
    };

    const mesaj = await etkilesim.editReply(panelOlustur(hedefUye, durum, aktifMuteVar));

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('mute:') && i.user.id === etkilesim.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'mute:tur_menu') {
          durum.tur = i.values[0];
          return await i.update(panelOlustur(hedefUye, durum, aktifMuteVar));
        }

        if (i.customId === 'mute:sebep_menu') {
          durum.sebep = i.values[0];
          return await i.update(panelOlustur(hedefUye, durum, aktifMuteVar));
        }

        if (i.customId === 'mute:sure_menu') {
          const secilenSure = HAZIR_SURELER.find((s) => s.value === i.values[0]);
          durum.sureMs = secilenSure?.ms ?? null;
          durum.sureEtiket = secilenSure?.label ?? 'Kalıcı (Süresiz)';
          return await i.update(panelOlustur(hedefUye, durum, aktifMuteVar));
        }

        if (i.customId === 'mute:ozel_modal') {
          const modalId = `mute:modal:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Özel Susturma Sebebi & Süresi')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sebep')
                  .setLabel('Susturma Sebebi')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(durum.sebep === 'Sebep belirtilmedi' ? '' : durum.sebep)
                  .setPlaceholder('Örn: Sohbette spam yapmak')
                  .setMaxLength(400)
                  .setRequired(false),
              ),
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sure')
                  .setLabel('Süre (Örn: 1dk, 30dk, 2s, 3g, kalici)')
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
                embeds: [ui.err(MODUL, 'Geçersiz süre formatı. Örnekler: `1dk`, `15dk`, `2s`, `3g`, `1hf`, `kalici`')],
                flags: GIZLI,
              });
              return;
            }
            durum.sureMs = cozum.ms;
            durum.sureEtiket = cozum.etiket;
          }

          return await modalYaniti.update(panelOlustur(hedefUye, durum, aktifMuteVar));
        }

        if (i.customId === 'mute:kaldir') {
          await i.deferUpdate();
          toplayici.stop('kaldirildi');

          await susturmayiKaldir(
            etkilesim.client,
            etkilesim.guildId,
            hedefUye.id,
            `[${etkilesim.user.tag}] Yetkili tarafından kaldırıldı`,
            false,
          );

          const kaldirmaLogEmbed = ui
            .embed(
              MODUL,
              `${E.onay} Kullanıcı Susturması Kaldırıldı`,
              [
                `│ ${E.member} **Kullanıcı:** <@${hedefUye.id}> (\`${hedefUye.user.tag}\` • \`${hedefUye.id}\`)`,
                `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
                `│ ${E.kanal} **İşlem Kanalı:** <#${etkilesim.channelId}>`,
              ].join('\n'),
              ui.BRAND.ok,
            )
            .setThumbnail(hedefUye.displayAvatarURL())
            .setFooter({
              text: `© 2026 developed by westina • ${MODUL}`,
              iconURL: etkilesim.client.user.displayAvatarURL(),
            });

          sicilEkle(etkilesim.guildId, hedefUye.id, etkilesim.user.id, 'UNMUTE', 'Yetkili tarafından panelden kaldırıldı');
          await modLogGonder(etkilesim.guild, kaldirmaLogEmbed, 'cezaLog');

          await etkilesim.editReply({
            embeds: [ui.ok(MODUL, `<@${hedefUye.id}> susturması kaldırıldı.`)],
            components: [],
          });
          return;
        }

        if (i.customId === 'mute:iptal') {
          toplayici.stop('iptal');
          return await i.update({
            embeds: [ui.info(MODUL, `<@${hedefUye.id}> için susturma işlemi iptal edildi.`)],
            components: [],
          });
        }

        if (i.customId === 'mute:onayla') {
          await i.deferUpdate();
          toplayici.stop('tamamlandi');

          try {
            if (durum.tur === 'text' || durum.tur === 'both') {
              const metinRolu = await muteRolunuHazirla(etkilesim.guild, 'text');
              await hedefUye.roles.add(
                metinRolu,
                `[${etkilesim.user.tag}] (${durum.sureEtiket}) ${durum.sebep}`.slice(0, 512),
              );
            }

            if (durum.tur === 'voice' || durum.tur === 'both') {
              const sesRolu = await muteRolunuHazirla(etkilesim.guild, 'voice');
              await hedefUye.roles.add(
                sesRolu,
                `[${etkilesim.user.tag}] (${durum.sureEtiket}) ${durum.sebep}`.slice(0, 512),
              );
              if (hedefUye.voice?.channelId) {
                await hedefUye.voice
                  .setMute(true, `[${etkilesim.user.tag}] ${durum.sebep}`.slice(0, 512))
                  .catch(() => {});
              }
            }
          } catch (err) {
            console.error('[mute] uygulama hatası:', err);
            return await etkilesim.editReply({
              embeds: [
                ui.err(
                  MODUL,
                  `Susturma uygulanamadı (Botun **Rolleri Yönet** ve **Üyeleri Sustur** yetkilerini kontrol et): \`${err.message}\``,
                ),
              ],
              components: [],
            });
          }

          const bitisZamani = durum.sureMs ? Date.now() + durum.sureMs : null;
          const kayit = {
            guild_id: etkilesim.guildId,
            user_id: hedefUye.id,
            moderator_id: etkilesim.user.id,
            mute_type: durum.tur,
            reason: durum.sebep,
            expires_at: bitisZamani,
          };

          db.prepare(
            `INSERT INTO temp_mutes (guild_id, user_id, moderator_id, mute_type, reason, expires_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(guild_id, user_id) DO UPDATE SET
               moderator_id = excluded.moderator_id,
               mute_type = excluded.mute_type,
               reason = excluded.reason,
               expires_at = excluded.expires_at`,
          ).run(
            kayit.guild_id,
            kayit.user_id,
            kayit.moderator_id,
            kayit.mute_type,
            kayit.reason,
            kayit.expires_at,
          );

          sicilEkle(
            etkilesim.guildId,
            hedefUye.id,
            etkilesim.user.id,
            'MUTE',
            durum.sebep,
            `${MUTE_TURLERI[durum.tur].etiket} • ${durum.sureEtiket}`,
          );

          if (bitisZamani) unmutePlanla(etkilesim.client, kayit);

          const turBilgi = MUTE_TURLERI[durum.tur];

          const dmEmbed = ui
            .embed(
              MODUL,
              `${E.mute} ${etkilesim.guild.name} Sunucusunda Susturuldun`,
              [
                `│ ${turBilgi.emoji} **Tür:** \`${turBilgi.etiket}\``,
                `│ ${E.westonOnay} **Yetkili:** ${etkilesim.user.tag}`,
                `│ ${E.zaman} **Süre:** \`${durum.sureEtiket}\``,
                bitisZamani ? `│ ${E.tarih} **Bitiş:** <t:${Math.floor(bitisZamani / 1000)}:F>` : null,
                `│ ${E.liste} **Sebep:** \`${durum.sebep}\``,
              ]
                .filter(Boolean)
                .join('\n'),
              ui.BRAND.warn,
            )
            .setFooter({ text: `© 2026 developed by westina • ${MODUL}` });

          await hedefUye.send({ embeds: [dmEmbed] }).catch(() => {});

          const logEmbed = ui
            .embed(
              MODUL,
              `${E.mute} Kullanıcı Susturuldu`,
              [
                `│ ${E.member} **Susturulan:** <@${hedefUye.id}> (\`${hedefUye.user.tag}\` • \`${hedefUye.id}\`)`,
                `│ ${turBilgi.emoji} **Susturma Türü:** \`${turBilgi.etiket}\``,
                `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
                `│ ${E.kanal} **İşlem Kanalı:** <#${etkilesim.channelId}>`,
                `│ ${E.zaman} **Süre:** \`${durum.sureEtiket}\`${bitisZamani ? ` (<t:${Math.floor(bitisZamani / 1000)}:R>)` : ''}`,
                `│ ${E.liste} **Sebep:** \`${durum.sebep}\``,
              ].join('\n'),
              ui.BRAND.warn,
            )
            .setThumbnail(hedefUye.displayAvatarURL())
            .setFooter({
              text: `© 2026 developed by westina • ${MODUL}`,
              iconURL: etkilesim.client.user.displayAvatarURL(),
            });

          await modLogGonder(etkilesim.guild, logEmbed, 'cezaLog');

          await etkilesim.editReply({
            embeds: [ui.ok(MODUL, `<@${hedefUye.id}> susturuldu.`)],
            components: [],
          });
        }
      } catch (hata) {
        console.error('[mute] etkileşim hatası:', hata);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim.editReply(panelOlustur(hedefUye, durum, aktifMuteVar, true)).catch(() => {});
      }
    });
  },
};
