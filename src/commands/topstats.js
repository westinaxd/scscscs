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

const MODUL = 'En Aktifler';
const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const GIZLI = MessageFlags.Ephemeral;
const SAYFA_BOYUTU = 10;

const PERIYOTLAR = {
  gunluk: { etiket: 'Günlük', saniye: 86400 },
  haftalik: { etiket: 'Haftalık', saniye: 7 * 86400 },
  aylik: { etiket: 'Aylık', saniye: 30 * 86400 },
  tum: { etiket: 'Tüm Zamanlar', saniye: null },
};

const aktifTopStatsOturumlari = new Map();

function sureFormatla(saniye) {
  saniye = Math.max(0, Math.floor(Number(saniye) || 0));

  const gun = Math.floor(saniye / 86400);
  const saat = Math.floor((saniye % 86400) / 3600);
  const dakika = Math.floor((saniye % 3600) / 60);
  const saniyeKalan = saniye % 60;

  const parcalar = [];
  if (gun) parcalar.push(`${gun}g`);
  if (saat) parcalar.push(`${saat}sa`);
  if (dakika) parcalar.push(`${dakika}dk`);
  if (saniyeKalan || parcalar.length === 0) parcalar.push(`${saniyeKalan}sn`);

  return parcalar.join(' ');
}

function tabloSutunlari(tabloAdi) {
  try {
    return db
      .prepare(`PRAGMA table_info('${tabloAdi}')`)
      .all()
      .map((s) => s.name);
  } catch {
    return [];
  }
}

function mesajSutununuBul(sutunlar) {
  return ['message_count', 'total_messages', 'messages', 'count'].find((isim) =>
    sutunlar.includes(isim),
  );
}

function tarihSutununuBul(sutunlar) {
  const adaylar = [
    'recorded_at',
    'created_at',
    'updated_at',
    'timestamp',
    'date',
    'day',
    'bucket_date',
    'period_key',
    'last_message_at',
  ];

  const tamEslesme = adaylar.find((isim) => sutunlar.includes(isim));
  if (tamEslesme) return tamEslesme;

  return sutunlar.find((isim) => /(date|time|_at|day|period)/i.test(isim)) || null;
}

function zamanEsigiHesapla(periyotKey) {
  const bilgi = PERIYOTLAR[periyotKey] || PERIYOTLAR.tum;
  if (!bilgi.saniye) return null;
  return Math.floor(Date.now() / 1000) - bilgi.saniye;
}

function unixZamanIfadesi(sutunAdi) {
  return `
    CASE
      WHEN "${sutunAdi}" IS NULL THEN NULL
      WHEN typeof("${sutunAdi}") IN ('integer', 'real') THEN
        CASE WHEN "${sutunAdi}" > 100000000000 THEN CAST("${sutunAdi}" / 1000 AS INTEGER) ELSE CAST("${sutunAdi}" AS INTEGER) END
      WHEN CAST("${sutunAdi}" AS TEXT) GLOB '[0-9]*' AND length(CAST("${sutunAdi}" AS TEXT)) >= 10 THEN
        CASE WHEN CAST("${sutunAdi}" AS INTEGER) > 100000000000 THEN CAST(CAST("${sutunAdi}" AS INTEGER) / 1000 AS INTEGER) ELSE CAST("${sutunAdi}" AS INTEGER) END
      ELSE
        CAST(strftime('%s', "${sutunAdi}") AS INTEGER)
    END
  `;
}

function mesajSiralamaGetir(guildId, periyotKey) {
  const settings = getSettings(guildId);
  if (!settings?.enabled || !settings?.messageTracking?.enabled) {
    return { durum: 'disabled', liste: [] };
  }

  const sutunlar = tabloSutunlari('message_stats');
  const mesajSutunu = mesajSutununuBul(sutunlar);
  if (!mesajSutunu) {
    return { durum: 'no_column', liste: [] };
  }

  const esikUnix = zamanEsigiHesapla(periyotKey);
  const tarihSutunu = tarihSutununuBul(sutunlar);

  if (esikUnix && !tarihSutunu) {
    return { durum: 'no_date_column', liste: [] };
  }

  if (esikUnix && tarihSutunu) {
    const unixIfade = unixZamanIfadesi(tarihSutunu);
    const filtreliListe = db
      .prepare(
        `
        SELECT
          user_id,
          COALESCE(SUM("${mesajSutunu}"), 0) AS toplam
        FROM message_stats
        WHERE guild_id = ?
          AND (${unixIfade}) >= ?
        GROUP BY user_id
        HAVING toplam > 0
        ORDER BY toplam DESC
      `,
      )
      .all(guildId, esikUnix);

    return { durum: 'ok', liste: filtreliListe };
  }

  const liste = db
    .prepare(
      `
      SELECT
        user_id,
        COALESCE(SUM("${mesajSutunu}"), 0) AS toplam
      FROM message_stats
      WHERE guild_id = ?
      GROUP BY user_id
      HAVING toplam > 0
      ORDER BY toplam DESC
    `,
    )
    .all(guildId);

  return { durum: 'ok', liste };
}

function sesSiralamaGetir(guildId, periyotKey) {
  const esikUnix = zamanEsigiHesapla(periyotKey);
  const simdiUnix = Math.floor(Date.now() / 1000);

  if (!esikUnix) {
    const kayitlar = db
      .prepare(
        `
        SELECT user_id, COALESCE(total_seconds, 0) AS toplam
        FROM voice_stats
        WHERE guild_id = ?
      `,
      )
      .all(guildId);

    const harita = new Map();
    for (const r of kayitlar) {
      harita.set(r.user_id, Number(r.toplam || 0));
    }

    const aktifOturumlar = db
      .prepare(
        `
        SELECT user_id, joined_at
        FROM voice_sessions
        WHERE guild_id = ? AND left_at IS NULL
      `,
      )
      .all(guildId);

    for (const a of aktifOturumlar) {
      const joinHam = Number(a.joined_at || 0);
      const joinUnix = joinHam > 100000000000 ? Math.floor(joinHam / 1000) : Math.floor(joinHam);
      if (joinUnix > 0) {
        const eklenecek = Math.max(0, simdiUnix - joinUnix);
        harita.set(a.user_id, (harita.get(a.user_id) || 0) + eklenecek);
      }
    }

    const liste = [...harita.entries()]
      .map(([user_id, toplam]) => ({ user_id, toplam }))
      .filter((x) => x.toplam > 0)
      .sort((a, b) => b.toplam - a.toplam);

    return { durum: 'ok', liste };
  }

  const oturumlar = db
    .prepare(
      `
      SELECT user_id, joined_at, left_at
      FROM voice_sessions
      WHERE guild_id = ?
        AND COALESCE(left_at, ?) >= ?
    `,
    )
    .all(guildId, simdiUnix * 1000, esikUnix);

  const harita = new Map();

  for (const o of oturumlar) {
    const joinHam = Number(o.joined_at || 0);
    const joinUnix = joinHam > 100000000000 ? Math.floor(joinHam / 1000) : Math.floor(joinHam);
    if (joinUnix <= 0) continue;

    const leftHam = o.left_at != null ? Number(o.left_at) : simdiUnix;
    const leftUnix = leftHam > 100000000000 ? Math.floor(leftHam / 1000) : Math.floor(leftHam);

    const baslangic = Math.max(joinUnix, esikUnix);
    const bitis = Math.max(baslangic, leftUnix);
    const sure = Math.max(0, bitis - baslangic);

    if (sure > 0) {
      harita.set(o.user_id, (harita.get(o.user_id) || 0) + sure);
    }
  }

  const liste = [...harita.entries()]
    .map(([user_id, toplam]) => ({ user_id, toplam }))
    .filter((x) => x.toplam > 0)
    .sort((a, b) => b.toplam - a.toplam);

  return { durum: 'ok', liste };
}

async function sunucudakiAktifUyeleriFiltrele(guild, liste) {
  if (!guild || !Array.isArray(liste) || liste.length === 0) return [];

  const eksikIdler = [];
  for (const item of liste) {
    if (!guild.members.cache.has(item.user_id)) {
      eksikIdler.push(item.user_id);
    }
  }

  if (eksikIdler.length > 0) {
    const parcalar = [];
    for (let i = 0; i < eksikIdler.length; i += 100) {
      parcalar.push(eksikIdler.slice(i, i + 100));
    }

    for (const parca of parcalar) {
      await guild.members.fetch({ user: parca }).catch(() => null);
    }
  }

  return liste.filter((item) => {
    const uye = guild.members.cache.get(item.user_id);
    if (!uye) return false;
    if (uye.user?.bot) return false;
    return true;
  });
}

async function siralamaVerisiTopla(guild, kategori, periyot) {
  const hamVeri =
    kategori === 'ses'
      ? sesSiralamaGetir(guild.id, periyot)
      : mesajSiralamaGetir(guild.id, periyot);

  if (hamVeri.durum !== 'ok') {
    return { durum: hamVeri.durum, liste: [] };
  }

  const filtrelenmisListe = await sunucudakiAktifUyeleriFiltrele(guild, hamVeri.liste);
  return { durum: 'ok', liste: filtrelenmisListe };
}

function topStatsGorunumuOlustur(
  interaction,
  { kategori = 'mesaj', periyot = 'gunluk', sayfa = 0, veri },
  devreDisi = false,
  oturumKey = null,
) {
  const key = oturumKey || interaction.id;
  const periyotBilgi = PERIYOTLAR[periyot] || PERIYOTLAR.gunluk;
  const liste = veri?.liste || [];
  const toplamKayit = liste.length;
  const toplamSayfa = Math.max(1, Math.ceil(toplamKayit / SAYFA_BOYUTU));
  const guvenliSayfa = Math.min(Math.max(0, sayfa), toplamSayfa - 1);

  const baslangicIdx = guvenliSayfa * SAYFA_BOYUTU;
  const sayfaKayitlari = liste.slice(baslangicIdx, baslangicIdx + SAYFA_BOYUTU);

  const kategoriEtiket = kategori === 'ses' ? 'Ses' : 'Mesaj';
  const veriTuruEtiket = kategori === 'ses' ? 'ses' : 'mesaj';
  const baslik = `${kategori === 'ses' ? E.ses : E.send} ${periyotBilgi.etiket} ${kategoriEtiket} Sıralaması`;

  const bolumler = [];

  if (kategori === 'mesaj' && veri?.durum === 'disabled') {
    bolumler.push({
      baslik: `${E.uyari} Sistem Durumu`,
      cizgi: true,
      maddeler: ['• `Mesaj istatistik sistemi şu anda devre dışı.`'],
    });
  } else if (kategori === 'mesaj' && veri?.durum === 'no_column') {
    bolumler.push({
      baslik: `${E.uyari} Tablo Hatası`,
      cizgi: true,
      maddeler: ['• `Mesaj istatistik tablosunda tanınan bir mesaj sayısı sütunu bulunamadı.`'],
    });
  } else if (kategori === 'mesaj' && veri?.durum === 'no_date_column') {
    bolumler.push({
      baslik: `${E.uyari} Tarih Sütunu Eksik`,
      cizgi: true,
      maddeler: [
        `• \`${periyotBilgi.etiket} mesaj filtresi için message_stats tablosunda tarih/zaman sütunu bulunamadı.\``,
        '• `Tüm Zamanlar seçeneğini kullanabilir veya message_stats tablosuna tarih sütunu ekleyebilirsin.`',
      ],
    });
  } else if (sayfaKayitlari.length === 0) {
    bolumler.push({
      baslik: `${E.liste} Sıralama Listesi`,
      cizgi: true,
      maddeler: [`• \`${periyotBilgi.etiket} hiç ${veriTuruEtiket} verisi bulunmuyor.\``],
    });
  } else {
    const satirlar = sayfaKayitlari.map((kayit, index) => {
      const siraNo = baslangicIdx + index + 1;
      const degerMetni =
        kategori === 'ses'
          ? `\`${sureFormatla(kayit.toplam)}\``
          : `\`${Number(kayit.toplam).toLocaleString('tr-TR')} mesaj\``;

      return `• **${siraNo}.** <@${kayit.user_id}> — ${degerMetni}`;
    });

    bolumler.push({
      baslik: `${E.liste} Sıralama Listesi (Sayfa ${guvenliSayfa + 1}/${toplamSayfa})`,
      cizgi: true,
      maddeler: satirlar,
    });
  }

  const periyotMenusu = new StringSelectMenuBuilder()
    .setCustomId(`topstats:periyot:${key}`)
    .setPlaceholder('Zaman dilimi seç (Günlük / Haftalık / Aylık / Tüm Zamanlar)...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Günlük',
        description: 'Son 24 saatlik aktif veriler',
        value: 'gunluk',
        emoji: E.zaman,
        default: periyot === 'gunluk',
      },
      {
        label: 'Haftalık',
        description: 'Son 7 günlük aktif veriler',
        value: 'haftalik',
        emoji: E.zaman,
        default: periyot === 'haftalik',
      },
      {
        label: 'Aylık',
        description: 'Son 30 günlük aktif veriler',
        value: 'aylik',
        emoji: E.zaman,
        default: periyot === 'aylik',
      },
      {
        label: 'Tüm Zamanlar',
        description: 'Başlangıçtan bugüne tüm kayıtlar',
        value: 'tum',
        emoji: E.genel,
        default: periyot === 'tum',
      },
    ]);

  const kategoriMenusu = new StringSelectMenuBuilder()
    .setCustomId(`topstats:kategori:${key}`)
    .setPlaceholder('Kategori seç (Mesaj veya Ses)...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Mesaj Sıralaması',
        description: 'En çok mesaj gönderen üyeler (0 ve bot/ayrılan hariç)',
        value: 'mesaj',
        emoji: E.send,
        default: kategori === 'mesaj',
      },
      {
        label: 'Ses Sıralaması',
        description: 'Ses kanallarında en uzun kalan üyeler (0 ve bot/ayrılan hariç)',
        value: 'ses',
        emoji: E.ses,
        default: kategori === 'ses',
      },
    ]);

  const sayfaButonlari = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`topstats:onceki:${key}`)
      .setLabel('Önceki')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi || guvenliSayfa <= 0),
    new ButtonBuilder()
      .setCustomId(`topstats:sonraki:${key}`)
      .setLabel('Sonraki')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi || guvenliSayfa >= toplamSayfa - 1),
    new ButtonBuilder()
      .setCustomId(`topstats:yenile:${key}`)
      .setLabel('Yenile')
      .setEmoji(E.yenile)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  const kart = ui.kart({
    baslik,
    giris: `${E.kanal} **Sunucu:** \`${interaction.guild.name}\` • ${E.member} **Listelenen Kişi:** \`${toplamKayit}\` • **Sayfa:** \`${guvenliSayfa + 1}/${toplamSayfa}\``,
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • İsteyen: ${interaction.user.tag}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(periyotMenusu),
      new ActionRowBuilder().addComponents(kategoriMenusu),
      sayfaButonlari,
    ],
  });

  return {
    components: [kart],
    flags: V2,
  };
}

async function topStatsEtkilesimIsle(etkilesim) {
  const id = etkilesim.customId || '';
  if (!id.startsWith('topstats:')) return false;

  const parcalar = id.split(':');
  const oturumKey = parcalar[parcalar.length - 1];
  const oturum = aktifTopStatsOturumlari.get(oturumKey);

  if (!oturum) return false;

  if (etkilesim.user.id !== oturum.isteyenId) {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .reply({
          ...ui.kartWarn(MODUL, 'Bu sıralama panelini yalnızca komutu kullanan kişi yönetebilir.', true),
          flags: [GIZLI, V2],
        })
        .catch(() => {});
    }
    return true;
  }

  if (etkilesim.isStringSelectMenu() && id === `topstats:periyot:${oturumKey}`) {
    oturum.periyot = etkilesim.values[0] || 'gunluk';
    oturum.sayfa = 0;
  } else if (etkilesim.isStringSelectMenu() && id === `topstats:kategori:${oturumKey}`) {
    oturum.kategori = etkilesim.values[0] || 'mesaj';
    oturum.sayfa = 0;
  } else if (etkilesim.isButton()) {
    if (id === `topstats:onceki:${oturumKey}`) {
      oturum.sayfa = Math.max(0, oturum.sayfa - 1);
    } else if (id === `topstats:sonraki:${oturumKey}`) {
      oturum.sayfa = oturum.sayfa + 1;
    }
  }

  oturum.veri = await siralamaVerisiTopla(oturum.guild, oturum.kategori, oturum.periyot);
  aktifTopStatsOturumlari.set(oturumKey, oturum);

  if (!etkilesim.replied && !etkilesim.deferred) {
    await etkilesim
      .update(topStatsGorunumuOlustur(oturum.interaction, oturum, false, oturumKey))
      .catch((err) => {
        if (err?.code !== 10062 && err?.code !== 40060) throw err;
      });
  }

  return true;
}

module.exports = {
  category: 'istatistik',
  etkilesimOneki: 'topstats:',
  etkilesimIsle: topStatsEtkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('topstats')
    .setDescription('Günlük, haftalık, aylık ve tüm zamanlar aktiflik sıralamasını sayfalı gösterir.')
    .setDMPermission(false)
    .addStringOption((option) =>
      option
        .setName('kategori')
        .setDescription('Sıralama kategorisi')
        .setRequired(false)
        .addChoices(
          { name: 'Mesaj', value: 'mesaj' },
          { name: 'Ses', value: 'ses' },
        ),
    )
    .addStringOption((option) =>
      option
        .setName('periyot')
        .setDescription('Zaman dilimi')
        .setRequired(false)
        .addChoices(
          { name: 'Günlük', value: 'gunluk' },
          { name: 'Haftalık', value: 'haftalik' },
          { name: 'Aylık', value: 'aylik' },
          { name: 'Tüm Zamanlar', value: 'tum' },
        ),
    ),

  async execute(interaction) {
    if (!interaction.guild) return;
    if (!(await checkVisibility(interaction))) return;

    await interaction.deferReply();

    try {
      const kategori = interaction.options.getString('kategori') || 'mesaj';
      const periyot = interaction.options.getString('periyot') || 'gunluk';
      const veri = await siralamaVerisiTopla(interaction.guild, kategori, periyot);

      const oturum = {
        interaction,
        guild: interaction.guild,
        kategori,
        periyot,
        sayfa: 0,
        veri,
        isteyenId: interaction.user.id,
      };

      aktifTopStatsOturumlari.set(interaction.id, oturum);

      setTimeout(() => {
        aktifTopStatsOturumlari.delete(interaction.id);
      }, 180_000);

      const mesaj = await interaction.editReply(
        topStatsGorunumuOlustur(interaction, oturum, false, interaction.id),
      );

      const toplayici = mesaj.createMessageComponentCollector({
        filter: (i) =>
          i.user.id === interaction.user.id && i.customId.endsWith(`:${interaction.id}`),
        time: 180_000,
      });

      toplayici.on('collect', async (i) => {
        try {
          if (i.replied || i.deferred) return;

          if (i.isStringSelectMenu() && i.customId === `topstats:periyot:${interaction.id}`) {
            oturum.periyot = i.values[0] || 'gunluk';
            oturum.sayfa = 0;
          } else if (i.isStringSelectMenu() && i.customId === `topstats:kategori:${interaction.id}`) {
            oturum.kategori = i.values[0] || 'mesaj';
            oturum.sayfa = 0;
          } else if (i.isButton()) {
            if (i.customId === `topstats:onceki:${interaction.id}`) {
              oturum.sayfa = Math.max(0, oturum.sayfa - 1);
            } else if (i.customId === `topstats:sonraki:${interaction.id}`) {
              oturum.sayfa = oturum.sayfa + 1;
            }
          }

          oturum.veri = await siralamaVerisiTopla(
            interaction.guild,
            oturum.kategori,
            oturum.periyot,
          );

          return await i
            .update(topStatsGorunumuOlustur(interaction, oturum, false, interaction.id))
            .catch((err) => {
              if (err?.code !== 10062 && err?.code !== 40060) throw err;
            });
        } catch (err) {
          console.error('[En Aktifler] etkileşim hatası:', err);
        }
      });

      toplayici.on('end', (_, sebep) => {
        if (sebep === 'time') {
          const sonOturum = aktifTopStatsOturumlari.get(interaction.id) || oturum;
          aktifTopStatsOturumlari.delete(interaction.id);
          interaction
            .editReply(topStatsGorunumuOlustur(interaction, sonOturum, true, interaction.id))
            .catch(() => {});
        }
      });
    } catch (error) {
      console.error('[En Aktifler]', error);

      return interaction.editReply({
        ...ui.kartErr(MODUL, 'Sıralama verileri alınırken bir hata oluştu.', false),
        components: [],
      });
    }
  },
};