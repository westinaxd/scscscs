// src/commands/sunucukur.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  OverwriteType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const { db, getConfig, setConfig } = require('../database');
const { modLogGonder } = require('./modlog');
const tempvoice = require('../modules/tempvoice');
const ui = require('../ui');

const MODUL = 'Sunucu Kurulum';
const E = ui.EMOJIS || {};
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

const SABLONLAR = {
  weston_standart: {
    etiket: 'Weston Modern Topluluk + Özel Oda + Mod-Log',
    aciklama: 'Sunucu, Weston, Genel, Özel Odalar ve Destek & Log kategorilerini içeren tam kurulum şablonu',
    emoji: E.westonOnay || E.onay || '✅',
  },
  sade_topluluk: {
    etiket: 'Sade Topluluk + Özel Oda + Mod-Log',
    aciklama: 'Kurallar, duyuru, sohbet, özel oda ve mod-log içeren hızlı başlangıç şablonu',
    emoji: E.liste || E.list || '📋',
  },
};

const aktifKurulumOturumlari = new Map();

function guvenliMetin(deger, maxUzunluk = 900) {
  const metin = String(deger ?? '');
  const sinir = Number.isFinite(maxUzunluk) && maxUzunluk > 0 ? Math.floor(maxUzunluk) : 900;
  return metin.length > sinir ? `${metin.slice(0, Math.max(0, sinir - 3))}...` : metin;
}

function kanalIzinleriHazirla(sunucu, kanalTipi, ozelDurum) {
  const everyoneId = sunucu.roles.everyone.id;
  const botId = sunucu.client.user.id;
  const izinler = [];

  izinler.push({
    id: botId,
    type: OverwriteType.Member,
    allow: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.ManageChannels,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.MoveMembers,
    ],
  });

  if (ozelDurum === 'kurallar') {
    izinler.push({
      id: everyoneId,
      type: OverwriteType.Role,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      deny: [
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.CreatePublicThreads,
        PermissionFlagsBits.CreatePrivateThreads,
        PermissionFlagsBits.AddReactions,
      ],
    });
    return izinler;
  }

  if (ozelDurum === 'duyuru_salt_okunur') {
    izinler.push({
      id: everyoneId,
      type: OverwriteType.Role,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      deny: [
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.CreatePublicThreads,
        PermissionFlagsBits.CreatePrivateThreads,
      ],
    });
    return izinler;
  }

  if (ozelDurum === 'log_ozel') {
    izinler.push({
      id: everyoneId,
      type: OverwriteType.Role,
      deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages],
    });
    for (const rol of sunucu.roles.cache.values()) {
      if (
        rol.id !== everyoneId &&
        (rol.permissions.has(PermissionFlagsBits.Administrator) ||
          rol.permissions.has(PermissionFlagsBits.ModerateMembers) ||
          rol.permissions.has(PermissionFlagsBits.ManageGuild))
      ) {
        izinler.push({
          id: rol.id,
          type: OverwriteType.Role,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.ManageMessages,
          ],
        });
      }
    }
    return izinler;
  }

  if (kanalTipi === ChannelType.GuildVoice) {
    izinler.push({
      id: everyoneId,
      type: OverwriteType.Role,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
        PermissionFlagsBits.Stream,
      ],
    });
    return izinler;
  }

  izinler.push({
    id: everyoneId,
    type: OverwriteType.Role,
    allow: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.AttachFiles,
    ],
  });
  return izinler;
}

function sablonPlaniniOlustur(sablonAnahtar) {
  if (sablonAnahtar === 'sade_topluluk') {
    return [
      {
        isim: '✦ Sunucu ✦',
        kanallar: [
          { ad: '📜・kurallar', tip: ChannelType.GuildText, ozel: 'kurallar' },
          { ad: '📢・duyurular', tip: ChannelType.GuildText, ozel: 'duyuru_salt_okunur' },
          { ad: '👥・giris-cikis', tip: ChannelType.GuildText, ozel: 'duyuru_salt_okunur' },
        ],
      },
      {
        isim: '✦ Genel ✦',
        kanallar: [
          { ad: '💬・sohbet', tip: ChannelType.GuildText },
          { ad: '🤖・komut', tip: ChannelType.GuildText },
        ],
      },
      {
        isim: '✦ Özel Odalar ✦',
        kanallar: [
          { ad: '➕・Özel Oda Aç', tip: ChannelType.GuildVoice, ozel: 'ozel_oda_tetik' },
          { ad: '🔊・Sohbet', tip: ChannelType.GuildVoice, userLimit: 30 },
        ],
      },
      {
        isim: '✦ Yetkili & Log ✦',
        kanallar: [
          { ad: '🛡️・mod-log', tip: ChannelType.GuildText, ozel: 'mod_log' },
          { ad: '📁・sistem-log', tip: ChannelType.GuildText, ozel: 'log_ozel' },
        ],
      },
    ];
  }

  return [
    {
      isim: '✦ Sunucu ✦',
      kanallar: [
        { ad: '📜・kurallar', tip: ChannelType.GuildText, ozel: 'kurallar' },
        { ad: '📢・duyurular', tip: ChannelType.GuildText, ozel: 'duyuru_salt_okunur' },
        { ad: '💖・boost-basanlar', tip: ChannelType.GuildText, ozel: 'duyuru_salt_okunur' },
        { ad: '🎁・cekilis', tip: ChannelType.GuildText, ozel: 'duyuru_salt_okunur' },
        { ad: '👥・giris-cikis', tip: ChannelType.GuildText, ozel: 'duyuru_salt_okunur' },
      ],
    },
    {
      isim: '✦ Weston ✦',
      kanallar: [
        { ad: '🔍・hata-oneri-bildirim', tip: ChannelType.GuildText },
        { ad: '🔗・baglantilar', tip: ChannelType.GuildText },
        { ad: '✨・yenilikler', tip: ChannelType.GuildText, ozel: 'duyuru_salt_okunur' },
        { ad: '📊・anket', tip: ChannelType.GuildText },
      ],
    },
    {
      isim: '✦ Genel ✦',
      kanallar: [
        { ad: '💬・sohbet', tip: ChannelType.GuildText },
        { ad: '📷・fotograf', tip: ChannelType.GuildText },
        { ad: '🤖・komut', tip: ChannelType.GuildText },
      ],
    },
    {
      isim: '✦ Özel Odalar ✦',
      kanallar: [
        { ad: '➕・Özel Oda Aç', tip: ChannelType.GuildVoice, ozel: 'ozel_oda_tetik' },
        { ad: '🔊・Sohbet', tip: ChannelType.GuildVoice, userLimit: 30 },
        { ad: '🎶・Müzik', tip: ChannelType.GuildVoice, userLimit: 30 },
      ],
    },
    {
      isim: '✦ Destek & Log ✦',
      kanallar: [
        { ad: '📞・destek-talebi', tip: ChannelType.GuildText },
        { ad: '🛡️・mod-log', tip: ChannelType.GuildText, ozel: 'mod_log' },
        { ad: '📁・sistem-log', tip: ChannelType.GuildText, ozel: 'log_ozel' },
      ],
    },
  ];
}

function mevcutKanalOzetiniAl(sunucu) {
  const tumKanallar = sunucu.channels?.cache;
  if (!tumKanallar) {
    return { kategoriSayisi: 0, digerKanalSayisi: 0, toplamSilinecek: 0 };
  }
  const kategoriSayisi = tumKanallar.filter((c) => c.type === ChannelType.GuildCategory).size;
  const digerKanalSayisi = tumKanallar.filter((c) => c.type !== ChannelType.GuildCategory).size;
  return {
    kategoriSayisi,
    digerKanalSayisi,
    toplamSilinecek: kategoriSayisi + digerKanalSayisi,
  };
}

async function mevcutKanallariTemizle(sunucu, yetkili) {
  let silinenKanal = 0;
  let silinenKategori = 0;

  const kanallar = [...(sunucu.channels?.cache?.values() || [])];
  const normalKanallar = kanallar.filter((c) => c.type !== ChannelType.GuildCategory);
  const kategoriler = kanallar.filter((c) => c.type === ChannelType.GuildCategory);

  for (const kanal of normalKanallar) {
    const basarili = await kanal
      .delete(`Weston [${yetkili.user.tag}]: Sunucu kurulumu öncesi mevcut kanal temizliği`)
      .then(() => true)
      .catch(() => false);
    if (basarili) silinenKanal++;
  }

  for (const kategori of kategoriler) {
    const basarili = await kategori
      .delete(`Weston [${yetkili.user.tag}]: Sunucu kurulumu öncesi mevcut kategori temizliği`)
      .then(() => true)
      .catch(() => false);
    if (basarili) silinenKategori++;
  }

  return { silinenKanal, silinenKategori };
}

function ozelOdaSisteminiBagla(sunucu, kategoriId, tetikKanalId) {
  const mevcutTempVoice = getConfig(sunucu.id, 'tempvoice', {});
  setConfig(sunucu.id, 'tempvoice', {
    ...mevcutTempVoice,
    enabled: true,
    categoryId,
    triggerChannelId: tetikKanalId,
    defaultLimit: 0,
  });

  try {
    const tablolar = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((t) => t.name);

    for (const tablo of tablolar) {
      if (!tablo.toLowerCase().includes('temp') && !tablo.toLowerCase().includes('voice')) continue;
      const kolonlar = db.prepare(`PRAGMA table_info(${tablo})`).all().map((c) => c.name);
      if (!kolonlar.includes('guild_id')) continue;

      const guncelle = [];
      const degerler = [];
      if (kolonlar.includes('category_id')) {
        guncelle.push('category_id = ?');
        degerler.push(kategoriId);
      }
      if (kolonlar.includes('trigger_channel_id')) {
        guncelle.push('trigger_channel_id = ?');
        degerler.push(tetikKanalId);
      } else if (kolonlar.includes('channel_id')) {
        guncelle.push('channel_id = ?');
        degerler.push(tetikKanalId);
      }
      if (kolonlar.includes('enabled')) {
        guncelle.push('enabled = ?');
        degerler.push(1);
      }

      if (guncelle.length > 0) {
        const mevcutSatir = db
          .prepare(`SELECT * FROM ${tablo} WHERE guild_id = ?`)
          .get(sunucu.id);
        if (mevcutSatir) {
          db.prepare(`UPDATE ${tablo} SET ${guncelle.join(', ')} WHERE guild_id = ?`).run(
            ...degerler,
            sunucu.id,
          );
        } else {
          const insertKolonlar = ['guild_id'];
          const insertDegerler = [sunucu.id];
          if (kolonlar.includes('category_id')) {
            insertKolonlar.push('category_id');
            insertDegerler.push(kategoriId);
          }
          if (kolonlar.includes('trigger_channel_id')) {
            insertKolonlar.push('trigger_channel_id');
            insertDegerler.push(tetikKanalId);
          } else if (kolonlar.includes('channel_id')) {
            insertKolonlar.push('channel_id');
            insertDegerler.push(tetikKanalId);
          }
          if (kolonlar.includes('enabled')) {
            insertKolonlar.push('enabled');
            insertDegerler.push(1);
          }
          const yerTutucular = insertKolonlar.map(() => '?').join(', ');
          db.prepare(
            `INSERT OR REPLACE INTO ${tablo} (${insertKolonlar.join(', ')}) VALUES (${yerTutucular})`,
          ).run(...insertDegerler);
        }
      }
    }
  } catch {
    /* özel tablo şeması farklıysa getConfig/setConfig üzerinden devam eder */
  }
}

async function sunucuKurulumunuCalistir(sunucu, yetkili, sablonAnahtar) {
  const silinen = await mevcutKanallariTemizle(sunucu, yetkili);
  const plan = sablonPlaniniOlustur(sablonAnahtar);

  let olusturulanKategori = 0;
  let olusturulanKanal = 0;
  let modLogKanalId = null;
  let ozelOdaKategoriId = null;
  let ozelOdaTetikId = null;

  for (const grup of plan) {
    const kategori = await sunucu.channels.create({
      name: grup.isim,
      type: ChannelType.GuildCategory,
      permissionOverwrites: kanalIzinleriHazirla(sunucu, ChannelType.GuildCategory, null),
      reason: `Weston [${yetkili.user.tag}]: Hazır sunucu kurulumu`,
    });
    olusturulanKategori++;

    for (const k of grup.kanallar) {
      const yeniKanal = await sunucu.channels.create({
        name: k.ad,
        type: k.tip,
        parent: kategori.id,
        userLimit: k.userLimit ?? 0,
        permissionOverwrites: kanalIzinleriHazirla(sunucu, k.tip, k.ozel || null),
        reason: `Weston [${yetkili.user.tag}]: Hazır sunucu kurulumu`,
      });
      olusturulanKanal++;

      if (k.ozel === 'mod_log') {
        modLogKanalId = yeniKanal.id;
      }
      if (k.ozel === 'ozel_oda_tetik') {
        ozelOdaKategoriId = kategori.id;
        ozelOdaTetikId = yeniKanal.id;
      }
    }
  }

  if (modLogKanalId) {
    setConfig(sunucu.id, 'modlog', { channelId: modLogKanalId });
  }

  if (ozelOdaKategoriId && ozelOdaTetikId) {
    ozelOdaSisteminiBagla(sunucu, ozelOdaKategoriId, ozelOdaTetikId);
    if (typeof tempvoice.refresh === 'function') {
      await tempvoice.refresh(sunucu).catch(() => {});
    } else if (typeof tempvoice.cleanupOnStart === 'function') {
      await tempvoice.cleanupOnStart(sunucu.client).catch(() => {});
    }
  }

  const logKart = ui.kart({
    baslik: `${E.westonOnay || E.onay || '✅'} Hazır Sunucu Şablonu Kuruldu`,
    giris: `${E.member || '👤'} **Kuran Yetkili:** <@${yetkili.id}> (\`${yetkili.user.tag}\`) • **Şablon:** \`${guvenliMetin(SABLONLAR[sablonAnahtar].etiket, 120)}\``,
    bolumler: [
      {
        baslik: `${E.kanal || '💬'} Kurulum Özeti`,
        cizgi: true,
        maddeler: [
          `• ${E.trash || '🗑️'} **Silinen Eski Yapı:** \`${silinen.silinenKategori} Kategori\` • \`${silinen.silinenKanal} Kanal\``,
          `• ${E.arti || '➕'} **Oluşturulan Yeni Yapı:** \`${olusturulanKategori} Kategori\` • \`${olusturulanKanal} Kanal\``,
          modLogKanalId ? `• ${E.settings || '⚙️'} **Mod-Log:** <#${modLogKanalId}> bağlandı` : null,
          ozelOdaTetikId ? `• ${E.ses || '🔊'} **Özel Oda Tetik:** <#${ozelOdaTetikId}> bağlandı` : null,
        ].filter(Boolean),
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  await modLogGonder(sunucu, { components: [logKart], flags: V2 }).catch(() => {});

  return {
    silinen,
    olusturulanKategori,
    olusturulanKanal,
    modLogKanalId,
    ozelOdaTetikId,
  };
}

function panelGorunumuOlustur(guild, userId, seciliSablon, devreDisi = false, oturumKey = '0') {
  const aktif = SABLONLAR[seciliSablon] || SABLONLAR.weston_standart;
  const plan = sablonPlaniniOlustur(seciliSablon);
  const kategoriSayisi = plan.length;
  const kanalSayisi = plan.reduce((t, g) => t + g.kanallar.length, 0);
  const mevcut = mevcutKanalOzetiniAl(guild);

  const kategoriMaddeleri = plan.map((g) =>
    guvenliMetin(
      `• **${g.isim}** — ${g.kanallar.map((c) => `\`${c.ad}\``).join(', ')}`,
      350,
    ),
  );

  const sablonMenusu = new StringSelectMenuBuilder()
    .setCustomId(`sunucukur:sablon_sec:${oturumKey}`)
    .setPlaceholder('Kurulacak sunucu şablonunu seç...')
    .setDisabled(devreDisi)
    .addOptions(
      Object.entries(SABLONLAR).map(([anahtar, s]) => ({
        label: guvenliMetin(s.etiket, 95),
        description: guvenliMetin(s.aciklama, 95),
        value: anahtar,
        emoji: s.emoji,
        default: seciliSablon === anahtar,
      })),
    );

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sunucukur:onay_iste:${oturumKey}`)
      .setLabel('Kurulum Onayına Geç')
      .setEmoji(E.uyari || '⚠️')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`sunucukur:iptal:${oturumKey}`)
      .setLabel('İptal')
      .setEmoji(E.cikis || '✖️')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  const kart = ui.kart({
    baslik: `${E.settings || '⚙️'} ${guvenliMetin(guild.name, 80)} • Hazır Sunucu Kurulum Merkezi`,
    giris: `${E.westonOnay || E.onay || '✅'} **Yetkili:** <@${userId}> • Şablonu seçip önizlemeyi incele; devam ettiğinde **mevcut kategoriler ve kanallar silinip** yeni yapı kurulacaktır.`,
    bolumler: [
      {
        baslik: `${E.uyari || '⚠️'} Kritik Silme & Kurulum Uyarısı`,
        cizgi: true,
        maddeler: [
          `• ${E.trash || '🗑️'} **Silinecek Mevcut Yapı:** \`${mevcut.kategoriSayisi} Kategori\` ve \`${mevcut.digerKanalSayisi} Kanal\` (\`Toplam ${mevcut.toplamSilinecek}\`) **kalıcı olarak silinecek!**`,
          `• ${E.liste || E.list || '📋'} **Seçili Şablon:** **${guvenliMetin(aktif.etiket, 100)}** (\`${kategoriSayisi} Kategori • ${kanalSayisi} Kanal\`)`,
          `• ${E.settings || '⚙️'} **Otomatik Bağlantılar:** ${E.onay || '✅'} \`Mod-Log Kanalı\` • ${E.onay || '✅'} \`Özel Oda (TempVoice)\``,
        ],
      },
      {
        baslik: `${E.kanal || '💬'} Şablon Kanal & Kategori Önizlemesi`,
        cizgi: true,
        maddeler: kategoriMaddeleri,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(sablonMenusu),
      butonSatiri,
    ],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

function sonOnayGorunumuOlustur(guild, userId, seciliSablon, oturumKey = '0') {
  const aktif = SABLONLAR[seciliSablon] || SABLONLAR.weston_standart;
  const plan = sablonPlaniniOlustur(seciliSablon);
  const kategoriSayisi = plan.length;
  const kanalSayisi = plan.reduce((t, g) => t + g.kanallar.length, 0);
  const mevcut = mevcutKanalOzetiniAl(guild);

  const kart = ui.kart({
    baslik: `${E.uyari || '⚠️'} SON ONAY • Mevcut Kanallar Silinecek!`,
    giris: `<@${userId}>, **${guvenliMetin(guild.name, 80)}** sunucusunda **${guvenliMetin(aktif.etiket, 100)}** şablonunu başlatmak üzeresin.`,
    bolumler: [
      {
        baslik: `${E.trash || '🗑️'} Silinecekler ve Oluşturulacaklar`,
        cizgi: true,
        maddeler: [
          `• ${E.red || '❌'} **Silinecek:** Sunucudaki mevcut \`${mevcut.kategoriSayisi}\` kategori ve \`${mevcut.digerKanalSayisi}\` kanal **silinecek** (içindeki mesajlar ve ses odaları geri alınamaz).`,
          `• ${E.onay || '✅'} **Kurulacak:** \`${kategoriSayisi}\` yeni kategori ve \`${kanalSayisi}\` yeni kanal oluşturulacak.`,
          `• ${E.settings || '⚙️'} **Ayarlar:** \`Mod-Log\` ve \`Özel Oda (TempVoice)\` sistemleri otomatik yapılandırılacak.`,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • Son Onay`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`sunucukur:kesin_kur:${oturumKey}`)
          .setLabel('Evet, Kanalları Sil ve Kur')
          .setEmoji(E.onay || '✅')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`sunucukur:geri_don:${oturumKey}`)
          .setLabel('Geri Dön')
          .setEmoji(E.yenile || '🔄')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sunucukur:iptal:${oturumKey}`)
          .setLabel('İptal Et')
          .setEmoji(E.cikis || '✖️')
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

async function sunucukurEtkilesimIsle(etkilesim) {
  if (!etkilesim.inGuild()) return false;
  const id = etkilesim.customId || '';
  if (!id.startsWith('sunucukur:')) return false;

  const parcalar = id.split(':');
  const aksiyon = parcalar[1];
  const oturumKey = parcalar[2];
  const oturum = aktifKurulumOturumlari.get(oturumKey);

  if (!oturum) {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .reply({
          ...ui.kartWarn(MODUL, 'Bu kurulum oturumunun süresi dolmuş. Lütfen `/sunucukur` komutunu tekrar kullan.', true),
          flags: [GIZLI, V2],
        })
        .catch(() => {});
    }
    return true;
  }

  if (etkilesim.user.id !== oturum.yetkiliId) {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .reply({
          ...ui.kartWarn(MODUL, 'Bu kurulum panelini yalnızca komutu başlatan yetkili kullanabilir.', true),
          flags: [GIZLI, V2],
        })
        .catch(() => {});
    }
    return true;
  }

  if (aksiyon === 'sablon_sec' && etkilesim.isStringSelectMenu()) {
    oturum.seciliSablon = etkilesim.values[0];
    aktifKurulumOturumlari.set(oturumKey, oturum);
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .update(panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, oturum.seciliSablon, false, oturumKey))
        .catch(() => {});
    }
    return true;
  }

  if (aksiyon === 'onay_iste') {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .update(sonOnayGorunumuOlustur(etkilesim.guild, etkilesim.user.id, oturum.seciliSablon, oturumKey))
        .catch(() => {});
    }
    return true;
  }

  if (aksiyon === 'geri_don') {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .update(panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, oturum.seciliSablon, false, oturumKey))
        .catch(() => {});
    }
    return true;
  }

  if (aksiyon === 'iptal') {
    aktifKurulumOturumlari.delete(oturumKey);
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .update({
          ...ui.kartInfo(MODUL, 'Sunucu kurulumu iptal edildi; mevcut kanallara dokunulmadı.', true),
          flags: [GIZLI, V2],
        })
        .catch(() => {});
    }
    return true;
  }

  if (aksiyon === 'kesin_kur') {
    if (oturum.calisiyor) return true;
    oturum.calisiyor = true;
    aktifKurulumOturumlari.set(oturumKey, oturum);

    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .update({
          ...ui.kartInfo(
            MODUL,
            'Mevcut kanallar temizleniyor, seçilen şablon kuruluyor ve mod-log / özel oda ayarları bağlanıyor...',
            true,
          ),
          flags: [GIZLI, V2],
        })
        .catch(() => {});
    }

    try {
      const sonuc = await sunucuKurulumunuCalistir(
        etkilesim.guild,
        etkilesim.member,
        oturum.seciliSablon,
      );
      aktifKurulumOturumlari.delete(oturumKey);

      const tamamKart = ui.kartOk(
        MODUL,
        [
          'Sunucu kurulumu başarıyla tamamlandı!',
          `• ${E.trash || '🗑️'} **Silinen:** \`${sonuc.silinen.silinenKategori} kategori\`, \`${sonuc.silinen.silinenKanal} kanal\``,
          `• ${E.arti || '➕'} **Kurulan:** \`${sonuc.olusturulanKategori} kategori\`, \`${sonuc.olusturulanKanal} kanal\``,
          sonuc.modLogKanalId ? `• ${E.settings || '⚙️'} **Mod-Log:** <#${sonuc.modLogKanalId}>` : null,
          sonuc.ozelOdaTetikId ? `• ${E.ses || '🔊'} **Özel Oda Tetik:** <#${sonuc.ozelOdaTetikId}>` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        true,
      );

      await etkilesim.editReply(tamamKart).catch(() => {});
    } catch (err) {
      aktifKurulumOturumlari.delete(oturumKey);
      console.error('[sunucukur] hata:', err);
      await etkilesim
        .editReply(ui.kartErr(MODUL, `Kurulum sırasında hata oluştu: \`${guvenliMetin(err.message, 300)}\``, true))
        .catch(() => {});
    }
    return true;
  }

  return false;
}

module.exports = {
  category: 'moderasyon',
  etkilesimOneki: 'sunucukur:',
  etkilesimIsle: sunucukurEtkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('sunucukur')
    .setDescription('Mevcut kanalları silip hazır şablonla kategori, kanal, mod-log ve özel oda kurar')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.Administrator)) {
      return etkilesim.reply({
        ...ui.kartErr(MODUL, 'Bu komutu kullanmak için **Yönetici** yetkisine sahip olmalısın.', true),
        flags: [GIZLI, V2],
      });
    }

    if (!etkilesim.guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return etkilesim.reply({
        ...ui.kartErr(
          MODUL,
          'Kanal ve kategori silip oluşturabilmem için **Kanalları Yönet** yetkisine ihtiyacım var.',
          true,
        ),
        flags: [GIZLI, V2],
      });
    }

    const oturumKey = `${etkilesim.guildId}_${etkilesim.user.id}_${Date.now()}`;
    const seciliSablon = 'weston_standart';

    aktifKurulumOturumlari.set(oturumKey, {
      yetkiliId: etkilesim.user.id,
      seciliSablon,
      calisiyor: false,
    });

    setTimeout(() => {
      aktifKurulumOturumlari.delete(oturumKey);
    }, 180_000);

    await etkilesim.reply(
      panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, seciliSablon, false, oturumKey),
    );
  },
};