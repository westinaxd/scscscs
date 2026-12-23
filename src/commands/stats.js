// src/commands/stats.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const { db } = require('../modules/memberManagement/database');
const { getSettings } = require('../modules/memberManagement/settingsService');
const { checkVisibility } = require('../modules/memberManagement/visibilityService');
const ui = require('../ui');

const MODUL = 'Üye İstatistikleri';
const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const GIZLI = MessageFlags.Ephemeral;

const aktifStatsOturumlari = new Map();

function sureFormatla(saniye) {
  saniye = Math.max(0, Math.floor(saniye || 0));

  const gun = Math.floor(saniye / 86400);
  const saat = Math.floor((saniye % 86400) / 3600);
  const dakika = Math.floor((saniye % 3600) / 60);
  const saniyeKalan = saniye % 60;

  const parcalar = [];

  if (gun) parcalar.push(`${gun} gün`);
  if (saat) parcalar.push(`${saat} saat`);
  if (dakika) parcalar.push(`${dakika} dakika`);

  if (saniyeKalan || parcalar.length === 0) {
    parcalar.push(`${saniyeKalan} saniye`);
  }

  return parcalar.join(', ');
}

function unixSaniyeCevir(zamanDegeri) {
  const sayi = Number(zamanDegeri || 0);
  if (!Number.isFinite(sayi) || sayi <= 0) return null;
  return sayi > 100000000000 ? Math.floor(sayi / 1000) : Math.floor(sayi);
}

function mesajSutununuBul() {
  const sutunlar = db.prepare("PRAGMA table_info('message_stats')").all();
  const isimler = sutunlar.map((s) => s.name);

  return ['message_count', 'total_messages', 'messages', 'count'].find((isim) =>
    isimler.includes(isim),
  );
}

async function istatistikVerileriniTopla(guild, hedef) {
  const guildId = guild.id;
  const member = await guild.members.fetch(hedef.id).catch(() => null);

  // --- SES VERİLERİ ---
  const sesIstatistik = db
    .prepare(
      `
      SELECT
        total_seconds,
        session_count,
        last_channel_id,
        last_join_at,
        last_leave_at
      FROM voice_stats
      WHERE guild_id = ? AND user_id = ?
    `,
    )
    .get(guildId, hedef.id);

  const aktifOturum = db
    .prepare(
      `
      SELECT channel_id, joined_at
      FROM voice_sessions
      WHERE guild_id = ? AND user_id = ? AND left_at IS NULL
      ORDER BY id DESC
      LIMIT 1
    `,
    )
    .get(guildId, hedef.id);

  const sonTamamlananOturum = db
    .prepare(
      `
      SELECT left_at
      FROM voice_sessions
      WHERE guild_id = ? AND user_id = ? AND left_at IS NOT NULL
      ORDER BY id DESC
      LIMIT 1
    `,
    )
    .get(guildId, hedef.id);

  const toplamSure = sesIstatistik?.total_seconds || 0;
  const joinedAtUnix = unixSaniyeCevir(aktifOturum?.joined_at);

  const aktifSure =
    aktifOturum && joinedAtUnix
      ? Math.max(0, Math.floor(Date.now() / 1000) - joinedAtUnix)
      : 0;

  const genelSure = toplamSure + aktifSure;
  const mevcutKanal = member?.voice?.channel || null;
  const sonKanalId = aktifOturum?.channel_id || sesIstatistik?.last_channel_id || null;
  const sonCikisUnix =
    unixSaniyeCevir(sesIstatistik?.last_leave_at) ||
    unixSaniyeCevir(sonTamamlananOturum?.left_at);

  // --- MESAJ VERİLERİ ---
  const settings = getSettings(guildId);
  const mesajTakipAktif = Boolean(settings?.enabled && settings?.messageTracking?.enabled);
  const sutun = mesajTakipAktif ? mesajSutununuBul() : null;

  let mesajDurum = 'ok';
  let toplamMesaj = 0;
  let uyeMesaj = 0;
  let sira = '-';
  let siralama = [];

  if (!mesajTakipAktif) {
    mesajDurum = 'disabled';
  } else if (!sutun) {
    mesajDurum = 'no_column';
  } else {
    toplamMesaj =
      db
        .prepare(
          `
          SELECT COALESCE(SUM("${sutun}"), 0) AS toplam
          FROM message_stats
          WHERE guild_id = ?
        `,
        )
        .get(guildId)?.toplam || 0;

    const uyeVerisi = db
      .prepare(
        `
        SELECT COALESCE(SUM("${sutun}"), 0) AS toplam
        FROM message_stats
        WHERE guild_id = ? AND user_id = ?
      `,
      )
      .get(guildId, hedef.id);

    uyeMesaj = uyeVerisi?.toplam || 0;

    siralama = db
      .prepare(
        `
        SELECT user_id, SUM("${sutun}") AS toplam
        FROM message_stats
        WHERE guild_id = ?
        GROUP BY user_id
        ORDER BY toplam DESC
        LIMIT 5
      `,
      )
      .all(guildId);

    sira =
      db
        .prepare(
          `
          SELECT COUNT(*) + 1 AS sira
          FROM (
            SELECT user_id, SUM("${sutun}") AS toplam
            FROM message_stats
            WHERE guild_id = ?
            GROUP BY user_id
          )
          WHERE toplam > ?
        `,
        )
        .get(guildId, uyeMesaj)?.sira || '-';
  }

  return {
    hedef,
    guild,
    ses: {
      istatistik: sesIstatistik,
      aktifOturum,
      aktifSure,
      genelSure,
      mevcutKanal,
      sonKanalId,
      sonCikisUnix,
    },
    mesaj: {
      durum: mesajDurum,
      toplam: toplamMesaj,
      uyeMesaj,
      sira,
      siralama,
    },
  };
}

function panelGorunumuOlustur(interaction, veri, sekme = 'genel', devreDisi = false, oturumKey = null) {
  const { hedef, guild, ses, mesaj } = veri;
  const key = oturumKey || interaction.id;

  let baslik = `${E.genel} Genel Aktivite Özeti`;
  const bolumler = [];

  if (sekme === 'ses') {
    baslik = `${E.ses} Ses İstatistikleri • ${hedef.username}`;
    bolumler.push(
      {
        baslik: `${E.kulaklik} Süre & Oturum Bilgileri`,
        cizgi: true,
        maddeler: [
          `• ${E.kulaklik} **Toplam Ses Süresi:** \`${sureFormatla(ses.genelSure)}\``,
          `• ${E.giris} **Oturum Sayısı:** \`${ses.istatistik?.session_count || 0}\` • ${E.ses} **Aktif Oturum:** ${
            ses.aktifOturum ? `\`${sureFormatla(ses.aktifSure)}\`` : '`Aktif oturum yok`'
          }`,
        ],
      },
      {
        baslik: `${E.kanal} Kanal & Zaman Bilgileri`,
        cizgi: true,
        maddeler: [
          `• ${E.kanal} **Şu An Bulunduğu Kanal:** ${ses.mevcutKanal ? `${ses.mevcutKanal}` : '`Ses kanalında değil`'}`,
          `• ${E.giris} **Son Katıldığı Kanal:** ${ses.sonKanalId ? `<#${ses.sonKanalId}>` : '`Henüz kayıt yok`'}`,
          `• ${E.cikis} **Son Oturum:** ${
            ses.sonCikisUnix ? `<t:${ses.sonCikisUnix}:R>` : '`Henüz tamamlanmış oturum yok`'
          }`,
        ],
      },
    );
  } else if (sekme === 'mesaj') {
    baslik = `${E.send} Mesaj İstatistikleri • ${hedef.username}`;

    if (mesaj.durum === 'disabled') {
      bolumler.push({
        baslik: `${E.uyari} Sistem Durumu`,
        cizgi: true,
        maddeler: ['• `Mesaj istatistik sistemi şu anda devre dışı.`'],
      });
    } else if (mesaj.durum === 'no_column') {
      bolumler.push({
        baslik: `${E.uyari} Tablo Hatası`,
        cizgi: true,
        maddeler: ['• `Mesaj istatistik tablosunda tanınan bir mesaj sayısı sütunu bulunamadı.`'],
      });
    } else {
      const liderler = mesaj.siralama.length
        ? mesaj.siralama.map(
            (u, i) =>
              `• **${i + 1}.** <@${u.user_id}> — \`${Number(u.toplam).toLocaleString('tr-TR')}\` mesaj`,
          )
        : ['• `Henüz veri bulunmuyor.`'];

      bolumler.push(
        {
          baslik: `${E.send} Mesaj & Sıralama Özeti`,
          cizgi: true,
          maddeler: [
            `• ${E.send} **Üyenin Mesaj Sayısı:** \`${Number(mesaj.uyeMesaj).toLocaleString('tr-TR')}\` • ${E.list} **Sunucu Sıralaması:** \`${mesaj.sira}.\``,
            `• ${E.member} **Sunucu Toplamı:** \`${Number(mesaj.toplam).toLocaleString('tr-TR')}\``,
          ],
        },
        {
          baslik: `${E.genel} En Aktif 5 Üye`,
          cizgi: true,
          maddeler: liderler,
        },
      );
    }
  } else {
    baslik = `${E.genel} Genel Aktivite Özeti • ${hedef.username}`;
    const mesajOzetDegeri =
      mesaj.durum === 'ok'
        ? `\`${Number(mesaj.uyeMesaj).toLocaleString('tr-TR')} mesaj\``
        : '`Devre dışı`';

    const siraOzetDegeri = mesaj.durum === 'ok' ? `\`${mesaj.sira}. sıra\`` : '`—`';

    bolumler.push(
      {
        baslik: `${E.ses} Ses Aktivitesi`,
        cizgi: true,
        maddeler: [
          `• ${E.kulaklik} **Toplam Ses Süresi:** \`${sureFormatla(ses.genelSure)}\` • ${E.giris} **Oturum:** \`${ses.istatistik?.session_count || 0}\``,
          `• ${E.ses} **Anlık Ses Durumu:** ${
            ses.mevcutKanal ? `${ses.mevcutKanal} (\`${sureFormatla(ses.aktifSure)}\`)` : '`Ses kanalında değil`'
          } • ${E.kanal} **Son Kanal:** ${ses.sonKanalId ? `<#${ses.sonKanalId}>` : '`Henüz kayıt yok`'}`,
        ],
      },
      {
        baslik: `${E.send} Mesaj Aktivitesi`,
        cizgi: true,
        maddeler: [
          `• ${E.send} **Toplam Mesaj:** ${mesajOzetDegeri} • ${E.list} **Mesaj Sıralaması:** ${siraOzetDegeri}`,
        ],
      },
    );
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`stats:menu:${key}`)
    .setPlaceholder('Görüntülemek istediğin istatistik kategorisini seç...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Genel Aktivite Özeti',
        description: 'Ses ve mesaj istatistiklerinin özet görünümü',
        value: 'genel',
        emoji: E.genel,
        default: sekme === 'genel',
      },
      {
        label: 'Ses İstatistikleri',
        description: 'Toplam ses süresi, oturum sayısı ve kanal bilgileri',
        value: 'ses',
        emoji: E.ses,
        default: sekme === 'ses',
      },
      {
        label: 'Mesaj İstatistikleri',
        description: 'Mesaj sayısı, sunucu sıralaması ve en aktif 5 üye',
        value: 'mesaj',
        emoji: E.send,
        default: sekme === 'mesaj',
      },
    ]);

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`stats:btn:genel:${key}`)
      .setLabel('Genel Özet')
      .setEmoji(E.genel)
      .setStyle(sekme === 'genel' ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(devreDisi || sekme === 'genel'),
    new ButtonBuilder()
      .setCustomId(`stats:btn:ses:${key}`)
      .setLabel('Ses')
      .setEmoji(E.ses)
      .setStyle(sekme === 'ses' ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(devreDisi || sekme === 'ses'),
    new ButtonBuilder()
      .setCustomId(`stats:btn:mesaj:${key}`)
      .setLabel('Mesaj')
      .setEmoji(E.send)
      .setStyle(sekme === 'mesaj' ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(devreDisi || sekme === 'mesaj'),
    new ButtonBuilder()
      .setCustomId(`stats:btn:yenile:${key}`)
      .setLabel('Yenile')
      .setEmoji(E.yenile)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  const kart = ui.kart({
    baslik,
    giris: `${E.member} **Üye:** ${hedef} • ${E.kanal} **Sunucu:** \`${guild.name}\``,
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • İsteyen: ${interaction.user.tag}`,
    bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), butonSatiri],
  });

  return {
    components: [kart],
    flags: V2,
  };
}

async function statsEtkilesimIsle(etkilesim) {
  const id = etkilesim.customId || '';
  if (!id.startsWith('stats:')) return false;

  const parcalar = id.split(':');
  const oturumKey = parcalar[parcalar.length - 1];
  const oturum = aktifStatsOturumlari.get(oturumKey);

  if (!oturum) return false;

  if (etkilesim.user.id !== oturum.isteyenId) {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .reply({
          ...ui.kartWarn(MODUL, 'Bu istatistik panelini yalnızca komutu kullanan kişi yönetebilir.', true),
          flags: [GIZLI, V2],
        })
        .catch(() => {});
    }
    return true;
  }

  let yeniSekme = oturum.aktifSekme;
  if (etkilesim.isStringSelectMenu() && id === `stats:menu:${oturumKey}`) {
    yeniSekme = etkilesim.values[0] || 'genel';
  } else if (etkilesim.isButton()) {
    if (id === `stats:btn:genel:${oturumKey}`) yeniSekme = 'genel';
    else if (id === `stats:btn:ses:${oturumKey}`) yeniSekme = 'ses';
    else if (id === `stats:btn:mesaj:${oturumKey}`) yeniSekme = 'mesaj';
  }

  const guncelVeri = await istatistikVerileriniTopla(oturum.guild, oturum.hedef);
  oturum.aktifSekme = yeniSekme;
  oturum.veri = guncelVeri;
  aktifStatsOturumlari.set(oturumKey, oturum);

  if (!etkilesim.replied && !etkilesim.deferred) {
    await etkilesim
      .update(panelGorunumuOlustur(oturum.interaction, guncelVeri, yeniSekme, false, oturumKey))
      .catch((err) => {
        if (err?.code !== 10062 && err?.code !== 40060) throw err;
      });
  }

  return true;
}

module.exports = {
  category: 'istatistik',
  etkilesimOneki: 'stats:',
  etkilesimIsle: statsEtkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Bir üyenin ses ve mesaj istatistiklerini menülü panelde görüntüler.')
    .setDMPermission(false)
    .addUserOption((option) =>
      option
        .setName('kişi')
        .setDescription('İstatistiklerini görüntülemek istediğin kişi')
        .setRequired(false),
    ),

  async execute(interaction) {
    if (!interaction.guild) return;

    if (!(await checkVisibility(interaction))) return;

    await interaction.deferReply();

    try {
      const hedef = interaction.options.getUser('kişi') || interaction.user;
      let aktifSekme = 'genel';
      let veri = await istatistikVerileriniTopla(interaction.guild, hedef);

      aktifStatsOturumlari.set(interaction.id, {
        interaction,
        guild: interaction.guild,
        hedef,
        veri,
        aktifSekme,
        isteyenId: interaction.user.id,
      });

      setTimeout(() => {
        aktifStatsOturumlari.delete(interaction.id);
      }, 180_000);

      const mesaj = await interaction.editReply(
        panelGorunumuOlustur(interaction, veri, aktifSekme, false, interaction.id),
      );

      const toplayici = mesaj.createMessageComponentCollector({
        filter: (i) =>
          i.user.id === interaction.user.id && i.customId.endsWith(`:${interaction.id}`),
        time: 180_000,
      });

      toplayici.on('collect', async (i) => {
        try {
          if (i.replied || i.deferred) return;

          if (i.isStringSelectMenu() && i.customId === `stats:menu:${interaction.id}`) {
            aktifSekme = i.values[0] || 'genel';
          } else if (i.isButton()) {
            if (i.customId === `stats:btn:genel:${interaction.id}`) aktifSekme = 'genel';
            else if (i.customId === `stats:btn:ses:${interaction.id}`) aktifSekme = 'ses';
            else if (i.customId === `stats:btn:mesaj:${interaction.id}`) aktifSekme = 'mesaj';
          }

          veri = await istatistikVerileriniTopla(interaction.guild, hedef);
          const mevcutOturum = aktifStatsOturumlari.get(interaction.id);
          if (mevcutOturum) {
            mevcutOturum.aktifSekme = aktifSekme;
            mevcutOturum.veri = veri;
          }

          return await i
            .update(panelGorunumuOlustur(interaction, veri, aktifSekme, false, interaction.id))
            .catch((err) => {
              if (err?.code !== 10062 && err?.code !== 40060) throw err;
            });
        } catch (err) {
          console.error('[Üye İstatistikleri] etkileşim hatası:', err);
        }
      });

      toplayici.on('end', (_, sebep) => {
        if (sebep === 'time') {
          const sonVeri = aktifStatsOturumlari.get(interaction.id)?.veri || veri;
          const sonSekme = aktifStatsOturumlari.get(interaction.id)?.aktifSekme || aktifSekme;
          aktifStatsOturumlari.delete(interaction.id);
          interaction
            .editReply(panelGorunumuOlustur(interaction, sonVeri, sonSekme, true, interaction.id))
            .catch(() => {});
        }
      });
    } catch (error) {
      console.error('[Üye İstatistikleri]', error);

      return interaction.editReply({
        ...ui.kartErr(MODUL, 'Üye istatistikleri alınırken bir hata oluştu.', false),
        components: [],
      });
    }
  },
};