// src/modules/ticket.js

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  UserSelectMenuBuilder,
  ChannelType,
  PermissionFlagsBits,
  AttachmentBuilder,
  MessageFlags,
} = require('discord.js');

const dbModulu = require('../database');
const ui = require('../ui');

const db = dbModulu.db || dbModulu;
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;
const MODUL = 'Ticket';

/* ------------------------------------------------------------------ */
/*  VERİTABANI TABLOLARI & GEÇİŞLER                                    */
/* ------------------------------------------------------------------ */
db.exec(`
CREATE TABLE IF NOT EXISTS ticket_settings (
  guild_id            TEXT PRIMARY KEY,
  enabled             INTEGER DEFAULT 0,
  log_channel         TEXT,
  support_role        TEXT,
  max_open            INTEGER DEFAULT 1,
  transcript          INTEGER DEFAULT 1,
  claim               INTEGER DEFAULT 1,
  auto_close_hours    INTEGER DEFAULT 0,
  panel_channel       TEXT,
  panel_message       TEXT,
  panel_title         TEXT DEFAULT 'Destek Merkezi',
  panel_desc          TEXT DEFAULT 'Aşağıdan ihtiyacına uygun kategoriyi seçerek destek talebi oluşturabilirsin.',
  panel_style         TEXT DEFAULT 'button',
  panel_button        TEXT DEFAULT 'Ticket Oluştur',
  menu_placeholder    TEXT DEFAULT 'Bir destek kategorisi seç...',
  default_question    TEXT DEFAULT 'Destek talebi sebebiniz nedir?',
  default_placeholder TEXT DEFAULT 'Sorununuzu veya talebinizi detaylıca açıklayın...',
  btn_close           TEXT DEFAULT 'Kapat',
  btn_claim           TEXT DEFAULT 'Üstlen',
  btn_add             TEXT DEFAULT 'Üye Ekle',
  btn_remove          TEXT DEFAULT 'Üye Çıkar',
  counter             INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ticket_types (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id     TEXT NOT NULL,
  name         TEXT NOT NULL,
  emoji        TEXT,
  description  TEXT,
  category_id  TEXT,
  support_role TEXT,
  welcome      TEXT,
  style        TEXT DEFAULT 'Secondary',
  questions    TEXT DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS tickets (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id        TEXT NOT NULL,
  channel_id      TEXT UNIQUE,
  control_msg_id  TEXT,
  user_id         TEXT NOT NULL,
  type_id         INTEGER,
  number          INTEGER,
  status          TEXT DEFAULT 'open',
  claimed_by      TEXT,
  answers_json    TEXT DEFAULT '[]',
  created_at      INTEGER,
  last_activity   INTEGER,
  closed_at       INTEGER,
  closed_by       TEXT,
  close_reason    TEXT
);
`);

const gecisSorgulari = [
  'ALTER TABLE ticket_settings ADD COLUMN enabled INTEGER DEFAULT 0',
  "ALTER TABLE ticket_settings ADD COLUMN panel_button TEXT DEFAULT 'Ticket Oluştur'",
  "ALTER TABLE ticket_settings ADD COLUMN menu_placeholder TEXT DEFAULT 'Bir destek kategorisi seç...'",
  "ALTER TABLE ticket_settings ADD COLUMN default_question TEXT DEFAULT 'Destek talebi sebebiniz nedir?'",
  "ALTER TABLE ticket_settings ADD COLUMN default_placeholder TEXT DEFAULT 'Sorununuzu veya talebinizi detaylıca açıklayın...'",
  "ALTER TABLE ticket_settings ADD COLUMN btn_close TEXT DEFAULT 'Kapat'",
  "ALTER TABLE ticket_settings ADD COLUMN btn_claim TEXT DEFAULT 'Üstlen'",
  "ALTER TABLE ticket_settings ADD COLUMN btn_add TEXT DEFAULT 'Üye Ekle'",
  "ALTER TABLE ticket_settings ADD COLUMN btn_remove TEXT DEFAULT 'Üye Çıkar'",
  'ALTER TABLE ticket_settings ADD COLUMN auto_close_hours INTEGER DEFAULT 0',
  'ALTER TABLE tickets ADD COLUMN control_msg_id TEXT',
  "ALTER TABLE tickets ADD COLUMN answers_json TEXT DEFAULT '[]'",
  'ALTER TABLE tickets ADD COLUMN last_activity INTEGER',
];
for (const sorgu of gecisSorgulari) {
  try {
    db.exec(sorgu);
  } catch {
    /* sütun zaten mevcut */
  }
}

/* ------------------------------------------------------------------ */
/*  VERİTABANI YARDIMCILARI                                            */
/* ------------------------------------------------------------------ */
function ayarlariGetir(sunucuId) {
  db.prepare('INSERT OR IGNORE INTO ticket_settings (guild_id) VALUES (?)').run(sunucuId);
  return db.prepare('SELECT * FROM ticket_settings WHERE guild_id = ?').get(sunucuId);
}

function ayarlariGuncelle(sunucuId, veri) {
  ayarlariGetir(sunucuId);
  const anahtarlar = Object.keys(veri);
  if (!anahtarlar.length) return;
  const degerler = anahtarlar.map((k) => (typeof veri[k] === 'boolean' ? Number(veri[k]) : veri[k]));
  db.prepare(`UPDATE ticket_settings SET ${anahtarlar.map((k) => `${k} = ?`).join(', ')} WHERE guild_id = ?`).run(
    ...degerler,
    sunucuId,
  );
}

function turleriGetir(sunucuId) {
  return db.prepare('SELECT * FROM ticket_types WHERE guild_id = ? ORDER BY id').all(sunucuId);
}

function turGetir(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM ticket_types WHERE id = ?').get(id);
}

function turEkle(sunucuId, d) {
  const sonuc = db
    .prepare(
      `INSERT INTO ticket_types (guild_id, name, emoji, description, category_id, support_role, welcome, style)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      sunucuId,
      d.name,
      d.emoji ?? null,
      d.description ?? null,
      d.category_id ?? null,
      d.support_role ?? null,
      d.welcome ?? null,
      d.style ?? 'Secondary',
    );
  return sonuc.lastInsertRowid;
}

function turGuncelle(id, veri) {
  const anahtarlar = Object.keys(veri);
  if (!anahtarlar.length) return;
  db.prepare(`UPDATE ticket_types SET ${anahtarlar.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(
    ...anahtarlar.map((k) => veri[k]),
    id,
  );
}

function turSil(id) {
  db.prepare('DELETE FROM ticket_types WHERE id = ?').run(id);
}

function sorulariGetir(tur) {
  if (!tur) return [];
  try {
    return JSON.parse(tur.questions || '[]');
  } catch {
    return [];
  }
}

function gecerliSorulariGetir(tur, ayarlar) {
  const ozel = sorulariGetir(tur);
  if (ozel.length) return ozel;
  return [
    {
      label: ayarlar.default_question || 'Destek talebi sebebiniz nedir?',
      placeholder: ayarlar.default_placeholder || 'Sorununuzu veya talebinizi detaylıca açıklayın...',
      long: true,
      required: true,
    },
  ];
}

function sorulariKaydet(turId, sorular) {
  turGuncelle(turId, { questions: JSON.stringify(sorular) });
}

function kanaldanTicketGetir(kanalId) {
  return db.prepare('SELECT * FROM tickets WHERE channel_id = ?').get(kanalId);
}

function sonAktiviteGuncelle(kanalId) {
  db.prepare("UPDATE tickets SET last_activity = ? WHERE channel_id = ? AND status = 'open'").run(Date.now(), kanalId);
}

/* ------------------------------------------------------------------ */
/*  YETKİ KONTROLÜ                                                     */
/* ------------------------------------------------------------------ */
function destekRolIdleri(ayarlar, tur) {
  return [...new Set([ayarlar.support_role, tur?.support_role].filter(Boolean))];
}

function yetkiliMi(uye, tur) {
  if (!uye) return false;
  const ayarlar = ayarlariGetir(uye.guild.id);
  return (
    uye.permissions.has(PermissionFlagsBits.ManageGuild) ||
    destekRolIdleri(ayarlar, tur).some((id) => uye.roles.cache.has(id))
  );
}

/* ------------------------------------------------------------------ */
/*  KURULUM VE YÖNETİM MENÜSÜ (COMPONENTS V2)                          */
/* ------------------------------------------------------------------ */
function kurulumGorunumuOlustur(sunucu) {
  const ayarlar = ayarlariGetir(sunucu.id);
  const turler = turleriGetir(sunucu.id);
  const sistemAcik = Boolean(ayarlar.enabled);
  const acikSayisi =
    db.prepare("SELECT COUNT(*) as c FROM tickets WHERE guild_id = ? AND status = 'open'").get(sunucu.id)?.c || 0;

  const stilMetni =
    {
      select: 'Açılır Seçim Menüsü',
      topic: 'Tek Buton + Konu Menüsü',
    }[ayarlar.panel_style] || 'Her Kategori Ayrı Buton';

  const turMaddeleri = turler.length
    ? turler.map(
        (t) =>
          `• ${t.emoji || E.ticket} **${t.name}** — Kategori: ${t.category_id ? `<#${t.category_id}>` : '`Sunucu Üstü`'} • Rol: ${t.support_role ? `<@&${t.support_role}>` : '`Genel`'}`,
      )
    : ['• *Henüz kategori eklenmedi. Aşağıdaki **Yeni Kategori Ekle** butonuna basarak başlayabilirsin.*'];

  const genelMenu = new StringSelectMenuBuilder()
    .setCustomId('ticket:kurulum_menu')
    .setPlaceholder('Genel ayarları ve otomasyonları düzenle...')
    .addOptions([
      { label: 'Log Kanalı Seç', description: 'Kapanış ve HTML döküm kayıtlarının düşeceği kanal', value: 'log_sec', emoji: E.kanal },
      { label: 'Genel Destek Rolü Seç', description: 'Tüm ticketları görecek ana yetkili rolü', value: 'rol_sec', emoji: E.destekrol },
      { label: 'Panel Görünüm Stili Seç', description: 'Butonlar, Açılır Menü veya Tek Buton + Konu Menüsü', value: 'stil_sec', emoji: E.stil },
      { label: 'Panel Başlık, Açıklama & Menü Yazısı', description: 'Panel metinlerini ve menü ipucunu düzenle', value: 'panel_metin', emoji: E.kalem },
      { label: 'Açılış Sebep Sorusunu Düzenle', description: 'Varsayılan açılış formu sorusunu değiştir', value: 'soru_duzenle', emoji: E.question },
      { label: 'Ticket İçi Buton İsimlerini Düzenle', description: 'Kapat, Üstlen, Üye Ekle/Çıkar yazılarını değiştir', value: 'buton_metin', emoji: E.bookmark_2 },
      { label: 'Otomatik Kapatma Süresi (İnaktif)', description: 'Uzun süre mesaj atılmayan ticketları otomatik kapat', value: 'oto_kapat_sec', emoji: E.zaman },
      { label: 'Maksimum Açık Ticket Limiti', description: 'Bir üyenin aynı anda açabileceği ticket sayısı (1-5)', value: 'limit_sec', emoji: E.maksticket },
      { label: `Üstlenme Sistemi: ${ayarlar.claim ? 'Açık (Kapat)' : 'Kapalı (Aç)'}`, description: 'Yetkili üstlenme / devretme butonunu aç/kapat', value: 'ustlenme_degistir', emoji: E.ustlen },
      { label: `HTML Konuşma Dökümü: ${ayarlar.transcript ? 'Açık (Kapat)' : 'Kapalı (Aç)'}`, description: 'Kapanışta tarayıcıda açılan .html döküm almayı aç/kapat', value: 'dokum_degistir', emoji: E.indir },
    ]);

  const durumButonu = {
    customId: 'ticket:kurulum_durum',
    label: sistemAcik ? 'Sistemi Kapat' : 'Sistemi Aktif Et',
    emoji: sistemAcik ? E.kapali : E.acik,
    style: sistemAcik ? ButtonStyle.Danger : ButtonStyle.Success,
  };

  const aksiyonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:kurulum_tur_ekle')
      .setLabel('Yeni Kategori Ekle')
      .setEmoji(E.arti)
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('ticket:kurulum_tur_duzenle_sec')
      .setLabel('Kategorileri Düzenle')
      .setEmoji(E.settings)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(turler.length === 0),
    new ButtonBuilder()
      .setCustomId('ticket:kurulum_panel_kanal_sec')
      .setLabel('Paneli Kanala Gönder')
      .setEmoji(E.send)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(turler.length === 0),
  );

  const kart = ui.kart({
    baslik: `${E.ticketgif} ${sunucu.name} • Ticket Kontrol Merkezi`,
    giris: 'Destek kategorilerini, otomasyon kurallarını ve panel görünümünü tek merkezden yönetebilirsin.',
    bolumler: [
      {
        baslik: `${E.info_2} Sistem Yapılandırması:`,
        cizgi: true,
        maddeler: [
          {
            metin: `• **Sistem Durumu:** ${sistemAcik ? `${E.onay} \`Aktif\`` : `${E.red} \`Kapalı (Varsayılan)\``}`,
            buton: durumButonu,
          },
          `• **Log Kanalı:** ${ayarlar.log_channel ? `<#${ayarlar.log_channel}>` : '`Ayarlanmadı`'} • **Genel Rol:** ${ayarlar.support_role ? `<@&${ayarlar.support_role}>` : '`Ayarlanmadı`'}`,
          `• **Panel Kanalı:** ${ayarlar.panel_channel ? `<#${ayarlar.panel_channel}>` : '`Gönderilmedi`'} • **Stil:** \`${stilMetni}\``,
          `• **Üstlenme:** ${ayarlar.claim ? `${E.onay} \`Açık\`` : `${E.red} \`Kapalı\``} • **HTML Döküm:** ${ayarlar.transcript ? `${E.onay} \`Açık\`` : `${E.red} \`Kapalı\``}`,
          `• **Oto-Kapatma:** \`${ayarlar.auto_close_hours ? `${ayarlar.auto_close_hours} Saat İnaktiflik` : 'Kapalı'}\` • **Üye Limiti:** \`${ayarlar.max_open} Ticket\` • **Şu An Açık:** \`${acikSayisi}\``,
        ],
      },
      {
        baslik: `${E.liste2} Tanımlı Destek Kategorileri (${turler.length}):`,
        cizgi: true,
        maddeler: turMaddeleri,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(genelMenu),
      aksiyonSatiri,
    ],
  });

  return {
    components: [kart],
  };
}

function turDuzenleGorunumuOlustur(tur) {
  const sorular = sorulariGetir(tur);
  const stilIsimleri = {
    Primary: 'Mavi',
    Secondary: 'Gri (Koyu)',
    Success: 'Yeşil',
    Danger: 'Kırmızı',
  };

  const duzenleMenu = new StringSelectMenuBuilder()
    .setCustomId(`ticket:tur_islem:${tur.id}`)
    .setPlaceholder('Bu kategoride neyi değiştirmek istiyorsun?')
    .addOptions([
      { label: 'İsim, Emoji, Açıklama & Karşılama Metni', description: 'Buton/menü adını, açıklamasını ve karşılama mesajını yaz', value: 'metin_duzenle', emoji: E.info },
      { label: 'Ticketların Açılacağı Kategoriyi Seç', description: 'Kanalların oluşturulacağı Discord kategorisini menüden seç', value: 'kategori_sec', emoji: E.kanal },
      { label: 'Bu Kategoriye Özel Yetkili Rolü Seç', description: 'Sadece bu kategorideki ticketları görecek rolü seç', value: 'rol_sec', emoji: E.westonOnay },
      { label: 'Buton Rengini Seç', description: 'Mavi, Gri, Yeşil veya Kırmızı buton rengi seç', value: 'renk_sec', emoji: E.settings },
      { label: 'Bu Kategoriye Özel Açılış Sorusu Ekle', description: 'Açılış formuna özel soru ekle (en fazla 5)', value: 'soru_ekle', emoji: E.search },
      { label: 'Özel Soruları Sıfırla', description: 'Varsayılan sebep sorusuna geri döndür', value: 'soru_sifirla', emoji: E.yenile },
    ]);

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:kurulum_ana')
      .setLabel('Ana Menüye Dön')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`ticket:tur_sil_onay:${tur.id}`)
      .setLabel('Bu Kategoriyi Sil')
      .setEmoji(E.trash)
      .setStyle(ButtonStyle.Danger),
  );

  const kart = ui.kart({
    baslik: `${E.settings} Kategori Düzenle • ${tur.name}`,
    giris: 'Bu destek kategorisine ait tüm parametreleri aşağıdan özelleştirebilirsin.',
    bolumler: [
      {
        baslik: `${E.ticket} Kategori Detayları:`,
        cizgi: true,
        maddeler: [
          `• **Görünen Ad:** ${tur.emoji || E.ticket} **${tur.name}** • **Buton Rengi:** \`${stilIsimleri[tur.style] || 'Gri (Koyu)'}\``,
          `• **Hedef Kategori:** ${tur.category_id ? `<#${tur.category_id}>` : '`Sunucu Üstü (Seçilmedi)`'}`,
          `• **Özel Yetkili Rolü:** ${tur.support_role ? `<@&${tur.support_role}>` : '`Genel Destek Rolü`'}`,
          `• **Özel Form Soruları:** \`${sorular.length ? `${sorular.length} soru tanımlı` : 'Varsayılan sebep sorusu'}\``,
          `• **Menü Açıklaması:** ${tur.description || '*Belirtilmedi*'}`,
          `• **Karşılama Mesajı:** ${tur.welcome || 'Merhaba {user}, yetkililer en kısa sürede seninle ilgilenecek.'}`,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [new ActionRowBuilder().addComponents(duzenleMenu), butonSatiri],
  });

  return {
    components: [kart],
  };
}

function istatistikGorunumuOlustur(sunucu) {
  const toplam = db.prepare('SELECT COUNT(*) as c FROM tickets WHERE guild_id = ?').get(sunucu.id)?.c || 0;
  const acik =
    db.prepare("SELECT COUNT(*) as c FROM tickets WHERE guild_id = ? AND status = 'open'").get(sunucu.id)?.c || 0;
  const kapali = Math.max(0, toplam - acik);

  const yetkililer = db
    .prepare(
      `SELECT claimed_by as staff_id, COUNT(*) as adet
       FROM tickets
       WHERE guild_id = ? AND claimed_by IS NOT NULL
       GROUP BY claimed_by
       ORDER BY adet DESC
       LIMIT 12`,
    )
    .all(sunucu.id);

  const siralamaMaddeleri = yetkililer.length
    ? yetkililer.map((y, idx) => `• \`${idx + 1}.\` <@${y.staff_id}> — **\`${y.adet}\`** ticket üstlendi`)
    : ['• *Henüz hiçbir yetkili ticket üstlenmemiş.*'];

  const kart = ui.kart({
    baslik: `${E.liste} ${sunucu.name} • Ticket İstatistikleri`,
    giris: 'Sunucunun genel destek talebi verileri ve yetkili performans sıralaması:',
    bolumler: [
      {
        baslik: `${E.info} Genel Özet:`,
        cizgi: true,
        maddeler: [`• **Toplam Ticket:** \`${toplam}\` • **Açık:** \`${acik}\` • **Çözülen / Kapalı:** \`${kapali}\``],
      },
      {
        baslik: `${E.staff} En Çok Ticket Üstlenen Yetkililer:`,
        cizgi: true,
        maddeler: siralamaMaddeleri,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  return { components: [kart] };
}

/* ------------------------------------------------------------------ */
/*  PANEL OLUŞTURMA (COMPONENTS V2)                                    */
/* ------------------------------------------------------------------ */
function guvenliEmoji(olusturucu, emoji) {
  if (!emoji) return olusturucu;
  try {
    olusturucu.setEmoji(emoji);
  } catch {
    /* geçersiz emoji */
  }
  return olusturucu;
}

function turSecimMenusuSatiri(ozelId, yerTutucu, turler) {
  const olustur = (emojili) =>
    new StringSelectMenuBuilder()
      .setCustomId(ozelId)
      .setPlaceholder((yerTutucu || 'Bir kategori seç...').slice(0, 150))
      .addOptions(
        turler.slice(0, 25).map((t) => {
          const secenek = { label: t.name.slice(0, 100), value: String(t.id) };
          if (t.description) secenek.description = t.description.slice(0, 100);
          if (emojili) secenek.emoji = t.emoji || E.ticket;
          return secenek;
        }),
      );
  let menu;
  try {
    menu = olustur(true);
  } catch {
    menu = olustur(false);
  }
  return new ActionRowBuilder().addComponents(menu);
}

function panelOlustur(sunucuId) {
  const ayarlar = ayarlariGetir(sunucuId);
  const turler = turleriGetir(sunucuId);
  if (!turler.length) return null;

  const satirlar = [];

  if (ayarlar.panel_style === 'select') {
    satirlar.push(turSecimMenusuSatiri('ticket:select', ayarlar.menu_placeholder || 'Bir kategori seç...', turler));
  } else if (ayarlar.panel_style === 'topic') {
    const buton = new ButtonBuilder()
      .setCustomId('ticket:topics')
      .setLabel((ayarlar.panel_button || 'Ticket Oluştur').slice(0, 80))
      .setEmoji(E.ticket)
      .setStyle(ButtonStyle.Secondary);
    satirlar.push(new ActionRowBuilder().addComponents(buton));
  } else {
    for (let i = 0; i < Math.min(turler.length, 20); i += 5) {
      const satir = new ActionRowBuilder();
      for (const t of turler.slice(i, i + 5)) {
        const buton = new ButtonBuilder()
          .setCustomId(`ticket:open:${t.id}`)
          .setLabel(t.name.slice(0, 80))
          .setStyle(ButtonStyle[t.style] ?? ButtonStyle.Secondary);
        guvenliEmoji(buton, t.emoji || E.ticket);
        satir.addComponents(buton);
      }
      satirlar.push(satir);
    }
  }

  const kategoriOzeti = turler.map(
    (t) => `• ${t.emoji || E.ticket} **${t.name}**${t.description ? ` — *${t.description}*` : ''}`,
  );

  const kart = ui.kart({
    baslik: `${E.ticket} ${ayarlar.panel_title}`,
    giris: ayarlar.panel_desc,
    bolumler: [
      {
        baslik: `${E.liste} Destek Kategorileri:`,
        cizgi: true,
        maddeler: kategoriOzeti,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: satirlar,
  });

  return { components: [kart], flags: V2 };
}

async function paneliYenile(sunucu) {
  const ayarlar = ayarlariGetir(sunucu.id);
  if (!ayarlar.panel_channel || !ayarlar.panel_message) return;
  try {
    const kanal = await sunucu.channels.fetch(ayarlar.panel_channel);
    const mesaj = await kanal.messages.fetch(ayarlar.panel_message);
    const panel = panelOlustur(sunucu.id);
    if (!panel) return mesaj.delete().catch(() => {});
    await mesaj.edit(panel);
  } catch {
    /* mesaj veya kanal silinmiş olabilir */
  }
}

async function panelGonder(sunucu, kanal) {
  const panel = panelOlustur(sunucu.id);
  if (!panel) throw new Error('TUR_YOK');
  const ayarlar = ayarlariGetir(sunucu.id);

  if (ayarlar.panel_channel && ayarlar.panel_message) {
    try {
      const eskiKanal = await sunucu.channels.fetch(ayarlar.panel_channel);
      const eskiMesaj = await eskiKanal.messages.fetch(ayarlar.panel_message);
      await eskiMesaj.delete();
    } catch {
      /* yok say */
    }
  }

  const mesaj = await kanal.send(panel);
  ayarlariGuncelle(sunucu.id, { panel_channel: kanal.id, panel_message: mesaj.id });
  return mesaj;
}

/* ------------------------------------------------------------------ */
/*  TICKET KARTI & BUTONLARI                                           */
/* ------------------------------------------------------------------ */
function kanalAdiDuzenle(metin) {
  return (
    String(metin || '')
      .toLowerCase()
      .replace(/ı/g, 'i')
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 20) || 'ticket'
  );
}

function ticketButonlari(ayarlar, ustlenenId = null) {
  const satir = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:close')
      .setLabel((ayarlar.btn_close || 'Kapat').slice(0, 80))
      .setEmoji(E.red)
      .setStyle(ButtonStyle.Danger),
  );

  if (ayarlar.claim) {
    satir.addComponents(
      new ButtonBuilder()
        .setCustomId('ticket:claim')
        .setLabel(ustlenenId ? 'Üstlenmeyi Bırak' : (ayarlar.btn_claim || 'Üstlen').slice(0, 80))
        .setEmoji(ustlenenId ? E.yenile : E.westonOnay)
        .setStyle(ustlenenId ? ButtonStyle.Primary : ButtonStyle.Secondary),
    );
  }

  satir.addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:notify_user')
      .setLabel('Üyeyi Uyar')
      .setEmoji(E.uyari)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('ticket:adduser_btn')
      .setLabel((ayarlar.btn_add || 'Üye Ekle').slice(0, 80))
      .setEmoji(E.arti)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('ticket:remuser_btn')
      .setLabel((ayarlar.btn_remove || 'Üye Çıkar').slice(0, 80))
      .setEmoji(E.eksi)
      .setStyle(ButtonStyle.Secondary),
  );

  return satir;
}

function ticketIciKartOlustur({
  ayarlar,
  tur,
  numara,
  userId,
  rolIdleri,
  cevaplar,
  ustlenenId = null,
  acilisTs = Date.now(),
}) {
  const karsilamaMetni = (tur?.welcome || 'Merhaba {user}, yetkililer en kısa sürede seninle ilgilenecek.')
    .replaceAll('{user}', `<@${userId}>`)
    .replaceAll('{type}', tur?.name || 'Destek')
    .replaceAll('{number}', String(numara));

  const bolumler = [
    {
      baslik: `${E.info} Talep Bilgileri:`,
      cizgi: true,
      maddeler: [
        `• **Talep Sahibi:** <@${userId}> (\`${userId}\`)`,
        `• **İlgili Ekip:** ${rolIdleri.length ? rolIdleri.map((r) => `<@&${r}>`).join(' ') : '`Genel Yetkililer`'}`,
        `• **İlgilenen Yetkili:** ${ustlenenId ? `${E.westonOnay} <@${ustlenenId}>` : '*Henüz üstlenilmedi*'}`,
        `• **Açılış Zamanı:** <t:${Math.floor(acilisTs / 1000)}:R>`,
      ],
    },
  ];

  if (cevaplar && cevaplar.length > 0) {
    bolumler.push({
      baslik: `${E.liste} Kullanıcı Form Yanıtları:`,
      cizgi: true,
      maddeler: cevaplar.map((c) => `• **${c.q}:**\n  ${(c.a || '—').slice(0, 900)}`),
    });
  }

  return ui.kart({
    baslik: `${tur?.emoji || E.ticket} ${tur?.name || 'Destek'} • #${String(numara).padStart(4, '0')}`,
    giris: karsilamaMetni,
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [ticketButonlari(ayarlar, ustlenenId)],
  });
}

async function acilisAkisiBaslat(etkilesim, turId) {
  const ayarlar = ayarlariGetir(etkilesim.guildId);
  if (!ayarlar.enabled) {
    return etkilesim.reply(ui.kartWarn(MODUL, 'Ticket sistemi şu an kapalı. Yetkililer aktif ettiğinde talep açabilirsin.'));
  }

  const tur = turGetir(turId);
  if (!tur || tur.guild_id !== etkilesim.guildId) {
    return etkilesim.reply(ui.kartErr(MODUL, 'Bu kategori artık mevcut değil.'));
  }

  const aciklar = db
    .prepare("SELECT channel_id FROM tickets WHERE guild_id = ? AND user_id = ? AND status = 'open'")
    .all(etkilesim.guildId, etkilesim.user.id);

  if (aciklar.length >= ayarlar.max_open) {
    const liste = aciklar.map((t) => `<#${t.channel_id}>`).join(', ');
    return etkilesim.reply(
      ui.kartErr(MODUL, `En fazla **${ayarlar.max_open}** açık ticket'ın olabilir. Açık olanlar: ${liste}`),
    );
  }

  const sorular = gecerliSorulariGetir(tur, ayarlar);
  const pencere = new ModalBuilder().setCustomId(`ticket:modal:${tur.id}`).setTitle(tur.name.slice(0, 45));
  sorular.slice(0, 5).forEach((s, i) => {
    const kutu = new TextInputBuilder()
      .setCustomId(`q${i}`)
      .setLabel(s.label.slice(0, 45))
      .setStyle(s.long ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(s.required !== false)
      .setMaxLength(1000);
    if (s.placeholder) kutu.setPlaceholder(s.placeholder.slice(0, 100));
    pencere.addComponents(new ActionRowBuilder().addComponents(kutu));
  });
  return etkilesim.showModal(pencere);
}

async function ticketOlustur(etkilesim, tur, cevaplar) {
  const { guild: sunucu, user: kullanici } = etkilesim;
  const ayarlar = ayarlariGetir(sunucu.id);

  const numara = ayarlar.counter + 1;
  ayarlariGuncelle(sunucu.id, { counter: numara });

  const rolIdleri = destekRolIdleri(ayarlar, tur);
  const izinler = [
    { id: sunucu.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: kullanici.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
      ],
    },
    {
      id: sunucu.members.me.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AttachFiles,
      ],
    },
    ...rolIdleri.map((id) => ({
      id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ManageMessages,
      ],
    })),
  ];

  let kanal;
  try {
    kanal = await sunucu.channels.create({
      name: `${kanalAdiDuzenle(tur.name)}-${String(numara).padStart(4, '0')}`,
      type: ChannelType.GuildText,
      parent: tur.category_id || undefined,
      topic: `Ticket sahibi: ${kullanici.tag} (${kullanici.id}) | Kategori: ${tur.name}`,
      permissionOverwrites: izinler,
    });
  } catch (hata) {
    console.error('[ticket] kanal oluşturulamadı:', hata);
    return etkilesim.editReply(
      ui.kartErr(
        MODUL,
        'Ticket kanalı oluşturulamadı. Botun **Kanalları Yönet** yetkisi ve seçilen kategoriyi kontrol et.',
      ),
    );
  }

  const simdi = Date.now();
  const kart = ticketIciKartOlustur({
    ayarlar,
    tur,
    numara,
    userId: kullanici.id,
    rolIdleri,
    cevaplar,
    ustlenenId: null,
    acilisTs: simdi,
  });

  const kontrolMesaji = await kanal.send({
    components: [kart],
    flags: V2,
    allowedMentions: { users: [kullanici.id], roles: rolIdleri },
  });

  db.prepare(
    `INSERT INTO tickets (guild_id, channel_id, control_msg_id, user_id, type_id, number, answers_json, created_at, last_activity)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(sunucu.id, kanal.id, kontrolMesaji.id, kullanici.id, tur.id, numara, JSON.stringify(cevaplar), simdi, simdi);

  const acilisLogEmbed = ui.logEmbed(
    MODUL,
    `${E.ticket} Yeni Ticket Açıldı`,
    [
      { emoji: E.kanal, ad: 'Kanal', deger: `<#${kanal.id}> (\`#${String(numara).padStart(4, '0')}\`)` },
      { emoji: E.member, ad: 'Açan Üye', deger: `<@${kullanici.id}> (\`${kullanici.tag}\`)` },
      { emoji: tur.emoji || E.ticket, ad: 'Kategori', deger: `**${tur.name}**` },
    ],
    ui.BRAND.ok,
  );

  await logGonder(sunucu, acilisLogEmbed);

  return etkilesim.editReply(ui.kartOk(MODUL, `Destek talebin oluşturuldu: <#${kanal.id}>`));
}

/* ------------------------------------------------------------------ */
/*  KAPATMA VE HTML TRANSKRİPT LOGLAMA                                 */
/* ------------------------------------------------------------------ */
async function logGonder(sunucu, logIcerik, dosyalar = []) {
  const ayarlar = ayarlariGetir(sunucu.id);
  if (!ayarlar.log_channel) return;
  try {
    const kanal = await sunucu.channels.fetch(ayarlar.log_channel);
    if (logIcerik?.data || typeof logIcerik?.toJSON === 'function') {
      await kanal.send({ embeds: [logIcerik] });
    } else {
      await kanal.send({ components: [logIcerik], flags: V2 });
    }
    if (dosyalar.length > 0) {
      await kanal.send({ files: dosyalar });
    }
  } catch (err) {
    console.error('[ticket:log] gönderim hatası:', err);
  }
}

function htmlKacis(metin) {
  return String(metin || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function htmlDokumOlustur(kanal, ticket, tur) {
  const tumu = [];
  let onceki;
  while (tumu.length < 2000) {
    const paket = await kanal.messages.fetch({ limit: 100, before: onceki });
    if (!paket.size) break;
    tumu.push(...paket.values());
    onceki = paket.last().id;
  }
  tumu.reverse();

  const mesajSatirlari = tumu
    .map((m) => {
      const zaman = new Date(m.createdTimestamp).toLocaleString('tr-TR');
      const avatar = m.author.displayAvatarURL({ extension: 'png', size: 64 });
      const icerik = m.content ? `<div class="msg-text">${htmlKacis(m.content).replace(/\n/g, '<br>')}</div>` : '';
      const ekler = m.attachments.size
        ? `<div class="msg-att">${[...m.attachments.values()]
            .map((a) => `<a href="${htmlKacis(a.url)}" target="_blank">📎 ${htmlKacis(a.name || 'Dosya')}</a>`)
            .join(' ')}</div>`
        : '';
      const kartNotu =
        !m.content && !m.attachments.size ? `<div class="msg-card">[Sistem Kartı / Bileşen Mesajı]</div>` : '';

      return `
        <div class="msg">
          <img class="avatar" src="${avatar}" alt="">
          <div class="msg-body">
            <div class="msg-head">
              <span class="author">${htmlKacis(m.author.tag)}</span>
              ${m.author.bot ? '<span class="badge">BOT</span>' : ''}
              <span class="time">${zaman}</span>
            </div>
            ${icerik}${ekler}${kartNotu}
          </div>
        </div>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
<title>Ticket #${String(ticket.number).padStart(4, '0')} Dökümü</title>
<style>
  body { background:#111214; color:#e3e5e8; font-family:system-ui,-apple-system,sans-serif; margin:0; padding:24px; }
  .header { background:#1e1f22; border:1px solid #2b2d31; border-radius:12px; padding:18px 22px; margin-bottom:20px; }
  .header h1 { margin:0 0 6px; font-size:20px; color:#fff; }
  .header p { margin:0; font-size:13px; color:#949ba4; }
  .chat { background:#1e1f22; border:1px solid #2b2d31; border-radius:12px; padding:16px; }
  .msg { display:flex; gap:12px; padding:10px 8px; border-bottom:1px solid #26282c; }
  .msg:last-child { border-bottom:none; }
  .avatar { width:38px; height:38px; border-radius:50%; flex-shrink:0; }
  .msg-head { display:flex; align-items:center; gap:8px; margin-bottom:4px; }
  .author { font-weight:600; color:#fff; font-size:14px; }
  .badge { background:#5865f2; color:#fff; font-size:10px; padding:1px 5px; border-radius:4px; font-weight:700; }
  .time { font-size:11px; color:#80848e; }
  .msg-text { font-size:14px; line-height:1.45; color:#dbdee1; word-break:break-word; }
  .msg-att a { display:inline-block; margin-top:6px; color:#00a8fc; text-decoration:none; font-size:13px; }
  .msg-card { font-size:12px; color:#80848e; font-style:italic; }
</style>
</head>
<body>
  <div class="header">
    <h1>${htmlKacis(ui.BRAND.name.toUpperCase())} Destek Dökümü • #${String(ticket.number).padStart(4, '0')} (${htmlKacis(tur?.name || 'Genel')})</h1>
    <p>Sunucu: ${htmlKacis(kanal.guild.name)} • Toplam Mesaj: ${tumu.length} • Oluşturulma: ${new Date().toLocaleString('tr-TR')}</p>
  </div>
  <div class="chat">
    ${mesajSatirlari || '<p style="color:#80848e">Mesaj kaydı bulunamadı.</p>'}
  </div>
</body>
</html>`;

  return Buffer.from(html, 'utf8');
}

async function ticketKapat(etkilesim, sebep, zorlaOto = false) {
  const kanal = etkilesim.channel;
  const guild = etkilesim.guild;
  const ticket = kanaldanTicketGetir(kanal.id);

  if (!ticket || ticket.status !== 'open') {
    if (!zorlaOto) {
      return etkilesim.reply(ui.kartErr(MODUL, 'Bu kanal açık bir ticket değil.'));
    }
    return;
  }

  const tur = turGetir(ticket.type_id);
  if (!zorlaOto) {
    const sahibiMi = ticket.user_id === etkilesim.user.id;
    if (!sahibiMi && !yetkiliMi(etkilesim.member, tur)) {
      return etkilesim.reply(ui.kartErr(MODUL, "Bu ticket'ı kapatma yetkin yok."));
    }
    await etkilesim.deferReply();
  }

  const kapatanId = zorlaOto ? guild.client.user.id : etkilesim.user.id;
  sebep = sebep?.trim() || 'Sebep belirtilmedi';

  db.prepare("UPDATE tickets SET status = 'closed', closed_at = ?, closed_by = ?, close_reason = ? WHERE id = ?").run(
    Date.now(),
    kapatanId,
    sebep,
    ticket.id,
  );

  const ayarlar = ayarlariGetir(guild.id);
  let tampon = null;
  if (ayarlar.transcript) {
    try {
      tampon = await htmlDokumOlustur(kanal, ticket, tur);
    } catch (hata) {
      console.error('[ticket] HTML döküm hatası:', hata);
    }
  }
  const dosyaOlustur = () =>
    tampon ? [new AttachmentBuilder(tampon, { name: `ticket-${String(ticket.number).padStart(4, '0')}.html` })] : [];

  const kapanisLogEmbed = ui.logEmbed(
    MODUL,
    `${E.red} Ticket Kapatıldı • #${String(ticket.number).padStart(4, '0')}`,
    [
      { emoji: tur?.emoji || E.ticket, ad: 'Kategori', deger: `**${tur?.name ?? 'Silinmiş Kategori'}**` },
      { emoji: E.member, ad: 'Talep Sahibi', deger: `<@${ticket.user_id}> • **Kapatan:** <@${kapatanId}>` },
      { emoji: E.westonOnay, ad: 'Üstlenen Yetkili', deger: ticket.claimed_by ? `<@${ticket.claimed_by}>` : '*Üstlenilmedi*' },
      { emoji: E.info, ad: 'Kapanış Sebebi', deger: `\`${sebep.slice(0, 300)}\`` },
    ],
    ui.BRAND.err,
  );

  await logGonder(guild, kapanisLogEmbed, dosyaOlustur());

  try {
    const sahip = await guild.client.users.fetch(ticket.user_id);
    await sahip.send({ embeds: [kapanisLogEmbed] });
    const dmDosya = dosyaOlustur();
    if (dmDosya.length > 0) {
      await sahip.send({ files: dmDosya });
    }
  } catch {
    /* DM kapalı */
  }

  const kapaniyorKart = ui.kart({
    baslik: `${E.zaman} Ticket Kapatılıyor`,
    giris: `Talep kaydedildi. Bu kanal **5 saniye** içinde kalıcı olarak silinecek.`,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  if (zorlaOto) {
    await kanal.send({ components: [kapaniyorKart], flags: V2 }).catch(() => {});
  } else {
    await etkilesim.editReply({ components: [kapaniyorKart], flags: V2 });
  }

  setTimeout(() => kanal.delete('Ticket kapatıldı').catch(() => {}), 5000);
}

/* ------------------------------------------------------------------ */
/*  ÜSTLENME / DEVRALMA BIRAKMA (TOGGLE)                               */
/* ------------------------------------------------------------------ */
async function ticketUstlen(etkilesim) {
  const ticket = kanaldanTicketGetir(etkilesim.channelId);
  if (!ticket || ticket.status !== 'open') {
    return etkilesim.reply(ui.kartErr(MODUL, 'Bu kanal açık bir ticket değil.'));
  }
  const tur = turGetir(ticket.type_id);
  if (!yetkiliMi(etkilesim.member, tur)) {
    return etkilesim.reply(ui.kartErr(MODUL, 'Sadece yetkililer ticket üstlenebilir.'));
  }

  if (
    ticket.claimed_by &&
    ticket.claimed_by !== etkilesim.user.id &&
    !etkilesim.member.permissions.has(PermissionFlagsBits.ManageGuild)
  ) {
    return etkilesim.reply(
      ui.kartErr(MODUL, `Bu ticket şu anda <@${ticket.claimed_by}> tarafından üstlenilmiş durumda.`),
    );
  }

  const ayarlar = ayarlariGetir(etkilesim.guildId);
  const yeniUstlenen = ticket.claimed_by === etkilesim.user.id ? null : etkilesim.user.id;

  db.prepare('UPDATE tickets SET claimed_by = ? WHERE id = ?').run(yeniUstlenen, ticket.id);

  let cevaplar = [];
  try {
    cevaplar = JSON.parse(ticket.answers_json || '[]');
  } catch {}

  const guncelKart = ticketIciKartOlustur({
    ayarlar,
    tur,
    numara: ticket.number,
    userId: ticket.user_id,
    rolIdleri: destekRolIdleri(ayarlar, tur),
    cevaplar,
    ustlenenId: yeniUstlenen,
    acilisTs: ticket.created_at || Date.now(),
  });

  await etkilesim.update({ components: [guncelKart], flags: V2 });

  const bildirimKart = ui.kart({
    baslik: yeniUstlenen ? `${E.westonOnay} Ticket Üstlenildi` : `${E.yenile} Ticket Devredildi`,
    giris: yeniUstlenen
      ? `<@${etkilesim.user.id}> bu destek talebiyle ilgilenmeye başladı.`
      : `<@${etkilesim.user.id}> ticket üstlenmesini bıraktı. Başka bir yetkili devralabilir.`,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  await etkilesim.channel.send({ components: [bildirimKart], flags: V2 }).catch(() => {});
}

/* ------------------------------------------------------------------ */
/*  ÜYEYİ UYAR (AKTİFLİK BİLDİRİMİ)                                    */
/* ------------------------------------------------------------------ */
async function uyeyiUyar(etkilesim) {
  const ticket = kanaldanTicketGetir(etkilesim.channelId);
  if (!ticket || ticket.status !== 'open') {
    return etkilesim.reply(ui.kartErr(MODUL, 'Bu kanal açık bir ticket değil.'));
  }
  const tur = turGetir(ticket.type_id);
  if (!yetkiliMi(etkilesim.member, tur)) {
    return etkilesim.reply(ui.kartErr(MODUL, 'Bu butonu sadece ticket yetkilileri kullanabilir.'));
  }

  await etkilesim.deferReply({ flags: GIZLI });

  const dmKart = ui.kart({
    baslik: `${E.uyari} Destek Talebinde Yanıt Bekleniyor`,
    giris: `**${etkilesim.guild.name}** sunucusundaki <#${etkilesim.channelId}> numaralı destek talebinde yetkililer yanıtını bekliyor.`,
    bolumler: [
      {
        baslik: `${E.info} Bilgilendirme:`,
        cizgi: true,
        maddeler: [
          `• **Uyaran Yetkili:** <@${etkilesim.user.id}>`,
          `• Dönüş yapılmaması halinde talebin kapatılabilir.`,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  let dmGitti = false;
  try {
    const hedefUser = await etkilesim.client.users.fetch(ticket.user_id);
    await hedefUser.send({ components: [dmKart], flags: V2 });
    dmGitti = true;
  } catch {
    /* DM kapalı */
  }

  await etkilesim.channel.send({
    content: `<@${ticket.user_id}> — Yetkililer bu talepte yanıtını bekliyor!`,
    allowedMentions: { users: [ticket.user_id] },
  });

  return etkilesim.editReply(
    ui.kartOk(
      MODUL,
      dmGitti
        ? `<@${ticket.user_id}> kullanıcısına hem kanaldan etiket atıldı hem de DM üzerinden bildirim gönderildi.`
        : `<@${ticket.user_id}> kanaldan etiketlendi *(kullanıcının DM kutusu kapalı olduğu için özel mesaj iletilemedi)*.`,
    ),
  );
}

/* ------------------------------------------------------------------ */
/*  ÜYE EKLEME / ÇIKARMA                                               */
/* ------------------------------------------------------------------ */
async function uyeSecimMenusuAc(etkilesim, mod) {
  const ticket = kanaldanTicketGetir(etkilesim.channelId);
  if (!ticket || ticket.status !== 'open') {
    return etkilesim.reply(ui.kartErr(MODUL, 'Bu kanal açık bir ticket değil.'));
  }
  const tur = turGetir(ticket.type_id);
  if (!yetkiliMi(etkilesim.member, tur)) {
    return etkilesim.reply(ui.kartErr(MODUL, 'Bu işlemi sadece yetkililer yapabilir.'));
  }

  const eklemeMi = mod === 'ekle';
  const menu = new UserSelectMenuBuilder()
    .setCustomId(eklemeMi ? 'ticket:adduser_select' : 'ticket:remuser_select')
    .setPlaceholder(eklemeMi ? 'Eklenecek üyeleri seç...' : 'Çıkarılacak üyeleri seç...')
    .setMinValues(1)
    .setMaxValues(5);

  return etkilesim.reply(
    ui.kartYanit(
      {
        baslik: eklemeMi ? `${E.giris} Ticket'a Üye Ekle` : `${E.cikis} Ticket'tan Üye Çıkar`,
        giris: eklemeMi
          ? 'Bu destek kanalını görebilecek üyeleri aşağıdan seç:'
          : 'Bu destek kanalından erişimi kaldırılacak üyeleri seç:',
        altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
        bilesenSatirlari: [new ActionRowBuilder().addComponents(menu)],
      },
      true,
    ),
  );
}

async function uyeSeciminiIsle(etkilesim, mod) {
  const ticket = kanaldanTicketGetir(etkilesim.channelId);
  if (!ticket || ticket.status !== 'open') {
    return etkilesim.update(ui.kartErr(MODUL, 'Bu kanal artık açık değil.'));
  }
  const tur = turGetir(ticket.type_id);
  if (!yetkiliMi(etkilesim.member, tur)) {
    return etkilesim.update(ui.kartErr(MODUL, 'Bu işlemi sadece yetkililer yapabilir.'));
  }

  const eklemeMi = mod === 'ekle';
  const islenenler = [];
  const atlananlar = [];

  for (const kullaniciId of etkilesim.values) {
    if (!eklemeMi && (kullaniciId === ticket.user_id || kullaniciId === etkilesim.client.user.id)) {
      atlananlar.push(`<@${kullaniciId}>`);
      continue;
    }

    if (eklemeMi) {
      await etkilesim.channel.permissionOverwrites.edit(kullaniciId, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
        AttachFiles: true,
        EmbedLinks: true,
      });
    } else {
      await etkilesim.channel.permissionOverwrites.delete(kullaniciId).catch(() => {});
    }
    islenenler.push(`<@${kullaniciId}>`);
  }

  if (!islenenler.length) {
    return etkilesim.update(
      ui.kartErr(
        MODUL,
        `Seçilen kullanıcılar işlenemedi (ticket sahibi veya bot çıkarılamaz): ${atlananlar.join(', ')}`,
      ),
    );
  }

  await etkilesim.update(
    ui.kartOk(
      MODUL,
      `${islenenler.join(', ')} ticket'a **${eklemeMi ? 'eklendi' : 'çıkarıldı'}**.` +
        (atlananlar.length ? `\nAtlananlar: ${atlananlar.join(', ')}` : ''),
    ),
  );

  const bilgiKart = ui.kart({
    baslik: eklemeMi ? `${E.giris} Üye Eklendi` : `${E.cikis} Üye Çıkarıldı`,
    giris: eklemeMi
      ? `${islenenler.join(', ')} yetkililer tarafından bu destek talebine eklendi.`
      : `${islenenler.join(', ')} yetkililer tarafından bu destek talebinden çıkarıldı.`,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  await etkilesim.channel.send({
    components: [bilgiKart],
    flags: V2,
    allowedMentions: { users: eklemeMi ? etkilesim.values : [] },
  });
}

/* ------------------------------------------------------------------ */
/*  OTOMATİK İNAKTİF TİCKET KONTROLÜ (PERİYODİK)                       */
/* ------------------------------------------------------------------ */
let otoKapatmaBasladi = false;
function otoKapatmaDongusunuBaslat(client) {
  if (otoKapatmaBasladi) return;
  otoKapatmaBasladi = true;

  setInterval(async () => {
    try {
      const simdi = Date.now();
      for (const [, guild] of client.guilds.cache) {
        const ayarlar = ayarlariGetir(guild.id);
        if (!ayarlar.enabled) continue;
        if (!ayarlar.auto_close_hours || ayarlar.auto_close_hours <= 0) continue;

        const esikMs = ayarlar.auto_close_hours * 60 * 60 * 1000;
        const aciklar = db.prepare("SELECT * FROM tickets WHERE guild_id = ? AND status = 'open'").all(guild.id);

        for (const t of aciklar) {
          const sonHareket = t.last_activity || t.created_at || simdi;
          if (simdi - sonHareket >= esikMs) {
            const kanal =
              guild.channels.cache.get(t.channel_id) ||
              (await guild.channels.fetch(t.channel_id).catch(() => null));

            if (!kanal) {
              db.prepare("UPDATE tickets SET status = 'closed', closed_at = ?, close_reason = ? WHERE id = ?").run(
                simdi,
                'Kanal silinmiş',
                t.id,
              );
              continue;
            }

            await ticketKapat(
              { channel: kanal, guild },
              `Otomatik Kapatma (${ayarlar.auto_close_hours} saat hareketsizlik)`,
              true,
            ).catch(() => {});
          }
        }
      }
    } catch (err) {
      console.error('[ticket:otokapat] hata:', err);
    }
  }, 5 * 60 * 1000);
}

/* ------------------------------------------------------------------ */
/*  ETKİLEŞİM YÖNLENDİRİCİSİ                                           */
/* ------------------------------------------------------------------ */
async function handleInteraction(etkilesim) {
  if (!etkilesim.inGuild()) return false;
  const id = etkilesim.customId;
  if (!id || !id.startsWith('ticket:')) return false;

  const [, islem, parametre] = id.split(':');

  const yoneticiIslemleri = new Set([
    'kurulum_ana',
    'kurulum_durum',
    'kurulum_menu',
    'kurulum_log_sec',
    'kurulum_rol_sec',
    'kurulum_stil_sec',
    'kurulum_otokapat_sec',
    'kurulum_limit_sec',
    'kurulum_panel_metin_modal',
    'kurulum_soru_modal',
    'kurulum_buton_modal',
    'kurulum_tur_ekle',
    'kurulum_tur_ekle_modal',
    'kurulum_tur_duzenle_sec',
    'kurulum_tur_secildi',
    'kurulum_panel_kanal_sec',
    'kurulum_panel_gonder',
    'tur_islem',
    'tur_metin_modal',
    'tur_kategori_sec',
    'tur_rol_sec',
    'tur_renk_sec',
    'tur_soru_modal',
    'tur_sil_onay',
  ]);

  if (yoneticiIslemleri.has(islem) && !etkilesim.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
    return (
      etkilesim.reply(
        ui.kartErr(MODUL, 'Bu ayar menüsünü kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
      ),
      true
    );
  }

  try {
    switch (islem) {
      case 'kurulum_ana':
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;

      case 'kurulum_durum': {
        const mevcutAyar = ayarlariGetir(etkilesim.guildId);
        ayarlariGuncelle(etkilesim.guildId, { enabled: !mevcutAyar.enabled });
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;
      }

      case 'kurulum_menu': {
        const secim = etkilesim.values[0];
        const ayarlar = ayarlariGetir(etkilesim.guildId);

        const geriSatiri = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('ticket:kurulum_ana')
            .setLabel('İptal / Geri Dön')
            .setEmoji(E.cikis)
            .setStyle(ButtonStyle.Secondary),
        );

        if (secim === 'log_sec') {
          const menu = new ChannelSelectMenuBuilder()
            .setCustomId('ticket:kurulum_log_sec')
            .setPlaceholder('Log kanalını listeden seç...')
            .addChannelTypes(ChannelType.GuildText);
          await etkilesim.update({
            components: [
              ui.kart({
                baslik: `${E.kanal} Log Kanalı Seçimi`,
                giris: 'Ticket açılış/kapanış ve HTML döküm kayıtlarının gönderileceği kanalı seç:',
                altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), geriSatiri],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'rol_sec') {
          const menu = new RoleSelectMenuBuilder()
            .setCustomId('ticket:kurulum_rol_sec')
            .setPlaceholder('Genel destek rolünü listeden seç...');
          await etkilesim.update({
            components: [
              ui.kart({
                baslik: `${E.westonOnay} Genel Destek Rolü Seçimi`,
                giris: 'Açılan tüm destek taleplerini görebilecek ana yetkili rolünü seç:',
                altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), geriSatiri],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'stil_sec') {
          const menu = new StringSelectMenuBuilder()
            .setCustomId('ticket:kurulum_stil_sec')
            .setPlaceholder('Panel görünüm stilini seç...')
            .addOptions([
              { label: 'Her Kategori Ayrı Buton', description: 'Panel altında her kategori için ayrı buton görünür', value: 'button', emoji: E.settings },
              { label: 'Açılır Seçim Menüsü', description: 'Panel altında tek bir açılır liste görünür', value: 'select', emoji: E.list },
              { label: 'Tek Buton + Konu Menüsü', description: 'Tek bir "Ticket Oluştur" butonuna basınca menü açılır', value: 'topic', emoji: E.ticket },
            ]);
          await etkilesim.update({
            components: [
              ui.kart({
                baslik: `${E.list} Panel Görünüm Stili`,
                giris: 'Kullanıcıların destek talebi açarken göreceği arayüz stilini seç:',
                altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), geriSatiri],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'oto_kapat_sec') {
          const menu = new StringSelectMenuBuilder()
            .setCustomId('ticket:kurulum_otokapat_sec')
            .setPlaceholder('Otomatik kapatma süresini seç...')
            .addOptions([
              { label: 'Kapalı (Otomatik Kapatma Yok)', value: '0', emoji: E.red },
              { label: '12 Saat Hareketsizlik Sonrası', value: '12', emoji: E.zaman },
              { label: '24 Saat Hareketsizlik Sonrası', value: '24', emoji: E.zaman },
              { label: '48 Saat Hareketsizlik Sonrası', value: '48', emoji: E.zaman },
              { label: '72 Saat Hareketsizlik Sonrası', value: '72', emoji: E.zaman },
            ]);
          await etkilesim.update({
            components: [
              ui.kart({
                baslik: `${E.zaman} Otomatik İnaktif Ticket Kapatma`,
                giris: 'Belirlenen süre boyunca hiç mesaj yazılmayan ticketlar otomatik kaydedilip kapatılır:',
                altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), geriSatiri],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'limit_sec') {
          const menu = new StringSelectMenuBuilder()
            .setCustomId('ticket:kurulum_limit_sec')
            .setPlaceholder('Maksimum açık ticket limitini seç...')
            .addOptions([
              { label: '1 Açık Ticket (Önerilen)', value: '1', emoji: E.member },
              { label: '2 Açık Ticket', value: '2', emoji: E.member },
              { label: '3 Açık Ticket', value: '3', emoji: E.member },
              { label: '5 Açık Ticket', value: '5', emoji: E.member },
            ]);
          await etkilesim.update({
            components: [
              ui.kart({
                baslik: `${E.member} Üye Başına Ticket Limiti`,
                giris: 'Bir kullanıcının aynı anda açık tutabileceği maksimum destek talebi sayısını seç:',
                altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), geriSatiri],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'panel_metin') {
          const modal = new ModalBuilder().setCustomId('ticket:kurulum_panel_metin_modal').setTitle('Panel & Menü Yazıları');
          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('baslik').setLabel('Panel Başlığı').setStyle(TextInputStyle.Short).setValue(ayarlar.panel_title).setMaxLength(256),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('aciklama').setLabel('Panel Açıklaması').setStyle(TextInputStyle.Paragraph).setValue(ayarlar.panel_desc).setMaxLength(2000),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('menu_yazi').setLabel('Açılır Menü Üst Yazısı').setStyle(TextInputStyle.Short).setValue(ayarlar.menu_placeholder || 'Bir kategori seç...').setMaxLength(150),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('buton_yazi').setLabel('Tek Buton Modu Buton Yazısı').setStyle(TextInputStyle.Short).setValue(ayarlar.panel_button || 'Ticket Oluştur').setMaxLength(80),
            ),
          );
          await etkilesim.showModal(modal);
        } else if (secim === 'soru_duzenle') {
          const modal = new ModalBuilder().setCustomId('ticket:kurulum_soru_modal').setTitle('Açılış Sebep Sorusu');
          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('soru')
                .setLabel('Form Başlığı / Sebep Sorusu (Maks. 45 krk)')
                .setStyle(TextInputStyle.Short)
                .setValue(ayarlar.default_question || 'Destek talebi sebebiniz nedir?')
                .setMaxLength(45),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('ipucu')
                .setLabel('Kutu İçindeki Silik Örnek Metin')
                .setStyle(TextInputStyle.Short)
                .setValue(ayarlar.default_placeholder || 'Sorununuzu veya talebinizi detaylıca açıklayın...')
                .setMaxLength(100),
            ),
          );
          await etkilesim.showModal(modal);
        } else if (secim === 'buton_metin') {
          const modal = new ModalBuilder().setCustomId('ticket:kurulum_buton_modal').setTitle('Ticket İçi Buton İsimleri');
          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('kapat').setLabel('Kapat Butonu Yazısı').setStyle(TextInputStyle.Short).setValue(ayarlar.btn_close || 'Kapat').setMaxLength(80),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('ustlen').setLabel('Üstlen Butonu Yazısı').setStyle(TextInputStyle.Short).setValue(ayarlar.btn_claim || 'Üstlen').setMaxLength(80),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('ekle').setLabel('Üye Ekle Butonu Yazısı').setStyle(TextInputStyle.Short).setValue(ayarlar.btn_add || 'Üye Ekle').setMaxLength(80),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('cikar').setLabel('Üye Çıkar Butonu Yazısı').setStyle(TextInputStyle.Short).setValue(ayarlar.btn_remove || 'Üye Çıkar').setMaxLength(80),
            ),
          );
          await etkilesim.showModal(modal);
        } else if (secim === 'ustlenme_degistir') {
          ayarlariGuncelle(etkilesim.guildId, { claim: !ayarlar.claim });
          await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        } else if (secim === 'dokum_degistir') {
          ayarlariGuncelle(etkilesim.guildId, { transcript: !ayarlar.transcript });
          await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        }
        break;
      }

      case 'kurulum_log_sec':
        ayarlariGuncelle(etkilesim.guildId, { log_channel: etkilesim.values[0] });
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;

      case 'kurulum_rol_sec':
        ayarlariGuncelle(etkilesim.guildId, { support_role: etkilesim.values[0] });
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;

      case 'kurulum_stil_sec':
        ayarlariGuncelle(etkilesim.guildId, { panel_style: etkilesim.values[0] });
        await paneliYenile(etkilesim.guild);
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;

      case 'kurulum_otokapat_sec':
        ayarlariGuncelle(etkilesim.guildId, { auto_close_hours: Number(etkilesim.values[0]) || 0 });
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;

      case 'kurulum_limit_sec':
        ayarlariGuncelle(etkilesim.guildId, { max_open: Number(etkilesim.values[0]) || 1 });
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;

      case 'kurulum_panel_metin_modal': {
        ayarlariGuncelle(etkilesim.guildId, {
          panel_title: etkilesim.fields.getTextInputValue('baslik'),
          panel_desc: etkilesim.fields.getTextInputValue('aciklama'),
          menu_placeholder: etkilesim.fields.getTextInputValue('menu_yazi'),
          panel_button: etkilesim.fields.getTextInputValue('buton_yazi'),
        });
        await paneliYenile(etkilesim.guild);
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;
      }

      case 'kurulum_soru_modal':
        ayarlariGuncelle(etkilesim.guildId, {
          default_question: etkilesim.fields.getTextInputValue('soru'),
          default_placeholder: etkilesim.fields.getTextInputValue('ipucu'),
        });
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;

      case 'kurulum_buton_modal':
        ayarlariGuncelle(etkilesim.guildId, {
          btn_close: etkilesim.fields.getTextInputValue('kapat'),
          btn_claim: etkilesim.fields.getTextInputValue('ustlen'),
          btn_add: etkilesim.fields.getTextInputValue('ekle'),
          btn_remove: etkilesim.fields.getTextInputValue('cikar'),
        });
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;

      case 'kurulum_tur_ekle': {
        if (turleriGetir(etkilesim.guildId).length >= 20) {
          return etkilesim.reply(ui.kartErr(MODUL, 'En fazla 20 destek kategorisi ekleyebilirsin.')), true;
        }
        const modal = new ModalBuilder().setCustomId('ticket:kurulum_tur_ekle_modal').setTitle('Yeni Ticket Kategorisi Ekle');
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('isim').setLabel('Buton / Menü Seçeneği Adı').setPlaceholder('Örn: Genel Destek').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80),
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('emoji').setLabel('Özel Emoji (Boş bırakılırsa Weston ikonu)').setPlaceholder('Örn: <:ticket:1577446026716119081>').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(64),
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('aciklama').setLabel('Kısa Açıklama (Panelde ve menüde görünür)').setPlaceholder('Örn: Teknik destek ve sorularınız için').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100),
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('karsilama').setLabel('Karşılama Mesajı ({user} {type} {number})').setValue('Merhaba {user}, yetkililer en kısa sürede seninle ilgilenecek.').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1500),
          ),
        );
        await etkilesim.showModal(modal);
        break;
      }

      case 'kurulum_tur_ekle_modal': {
        const yeniId = turEkle(etkilesim.guildId, {
          name: etkilesim.fields.getTextInputValue('isim'),
          emoji: etkilesim.fields.getTextInputValue('emoji') || null,
          description: etkilesim.fields.getTextInputValue('aciklama') || null,
          welcome: etkilesim.fields.getTextInputValue('karsilama') || null,
        });
        await paneliYenile(etkilesim.guild);
        const yeniTur = turGetir(yeniId);
        await etkilesim.update({ ...turDuzenleGorunumuOlustur(yeniTur), flags: V2 });
        break;
      }

      case 'kurulum_tur_duzenle_sec': {
        const turler = turleriGetir(etkilesim.guildId);
        if (!turler.length) return etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 }), true;
        await etkilesim.update({
          components: [
            ui.kart({
              baslik: `${E.list} Kategori Seçimi`,
              giris: 'Düzenlemek veya silmek istediğin destek kategorisini aşağıdan seç:',
              altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
              bilesenSatirlari: [
                turSecimMenusuSatiri('ticket:kurulum_tur_secildi', 'Kategori seç...', turler),
                new ActionRowBuilder().addComponents(
                  new ButtonBuilder().setCustomId('ticket:kurulum_ana').setLabel('Ana Menüye Dön').setEmoji(E.cikis).setStyle(ButtonStyle.Secondary),
                ),
              ],
            }),
          ],
          flags: V2,
        });
        break;
      }

      case 'kurulum_tur_secildi': {
        const tur = turGetir(Number(etkilesim.values[0]));
        if (!tur) return etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 }), true;
        await etkilesim.update({ ...turDuzenleGorunumuOlustur(tur), flags: V2 });
        break;
      }

      case 'kurulum_panel_kanal_sec': {
        const menu = new ChannelSelectMenuBuilder()
          .setCustomId('ticket:kurulum_panel_gonder')
          .setPlaceholder('Panelin gönderileceği kanalı seç...')
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);
        await etkilesim.update({
          components: [
            ui.kart({
              baslik: `${E.link} Panel Kanalı Seçimi`,
              giris: 'Yeni nesil destek panelinin gönderileceği metin kanalını seç:',
              altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
              bilesenSatirlari: [
                new ActionRowBuilder().addComponents(menu),
                new ActionRowBuilder().addComponents(
                  new ButtonBuilder().setCustomId('ticket:kurulum_ana').setLabel('İptal / Geri Dön').setEmoji(E.cikis).setStyle(ButtonStyle.Secondary),
                ),
              ],
            }),
          ],
          flags: V2,
        });
        break;
      }

      case 'kurulum_panel_gonder': {
        const kanalId = etkilesim.values[0];
        const kanal = await etkilesim.guild.channels.fetch(kanalId);
        await panelGonder(etkilesim.guild, kanal);
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        await etkilesim.followUp(
          ui.kartOk(MODUL, `Yeni nesil destek paneli başarıyla <#${kanal.id}> kanalına gönderildi!`),
        );
        break;
      }

      /* ---------------- KATEGORİ DETAY İŞLEMLERİ ---------------- */
      case 'tur_islem': {
        const tur = turGetir(Number(parametre));
        if (!tur) return etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 }), true;
        const secim = etkilesim.values[0];

        if (secim === 'metin_duzenle') {
          const modal = new ModalBuilder().setCustomId(`ticket:tur_metin_modal:${tur.id}`).setTitle('Kategori Metinlerini Düzenle');
          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('isim').setLabel('Buton / Menü Seçeneği Adı').setValue(tur.name).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('emoji').setLabel('Emoji').setValue(tur.emoji || '').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(64),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('aciklama').setLabel('Kısa Açıklama').setValue(tur.description || '').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('karsilama').setLabel('Karşılama Mesajı').setValue(tur.welcome || 'Merhaba {user}, yetkililer en kısa sürede seninle ilgilenecek.').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1500),
            ),
          );
          await etkilesim.showModal(modal);
        } else if (secim === 'kategori_sec') {
          const menu = new ChannelSelectMenuBuilder()
            .setCustomId(`ticket:tur_kategori_sec:${tur.id}`)
            .setPlaceholder('Ticketların açılacağı Discord kategorisini seç...')
            .addChannelTypes(ChannelType.GuildCategory);
          await etkilesim.update({
            components: [
              ui.kart({
                baslik: `${E.kanal} Hedef Kategori Seçimi`,
                giris: `**${tur.name}** taleplerinin hangi Discord kategorisi altında açılacağını seç:`,
                altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                bilesenSatirlari: [
                  new ActionRowBuilder().addComponents(menu),
                  new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId('ticket:kurulum_ana').setLabel('Ana Menüye Dön').setEmoji(E.cikis).setStyle(ButtonStyle.Secondary),
                  ),
                ],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'rol_sec') {
          const menu = new RoleSelectMenuBuilder()
            .setCustomId(`ticket:tur_rol_sec:${tur.id}`)
            .setPlaceholder('Bu kategoriye özel yetkili rolünü seç...');
          await etkilesim.update({
            components: [
              ui.kart({
                baslik: `${E.westonOnay} Özel Yetkili Rolü`,
                giris: `**${tur.name}** kategorisine özel ilgilenecek yetkili rolünü seç:`,
                altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                bilesenSatirlari: [
                  new ActionRowBuilder().addComponents(menu),
                  new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId('ticket:kurulum_ana').setLabel('Ana Menüye Dön').setEmoji(E.cikis).setStyle(ButtonStyle.Secondary),
                  ),
                ],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'renk_sec') {
          const menu = new StringSelectMenuBuilder()
            .setCustomId(`ticket:tur_renk_sec:${tur.id}`)
            .setPlaceholder('Buton rengini seç...')
            .addOptions([
              { label: 'Gri / Koyu (Secondary - Önerilen)', value: 'Secondary', emoji: E.settings },
              { label: 'Mavi (Primary)', value: 'Primary', emoji: E.info },
              { label: 'Yeşil (Success)', value: 'Success', emoji: E.onay },
              { label: 'Kırmızı (Danger)', value: 'Danger', emoji: E.red },
            ]);
          await etkilesim.update({
            components: [
              ui.kart({
                baslik: `${E.settings} Buton Rengi Seçimi`,
                giris: `**${tur.name}** kategorisinin buton rengini seç:`,
                altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                bilesenSatirlari: [new ActionRowBuilder().addComponents(menu)],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'soru_ekle') {
          const sorular = sorulariGetir(tur);
          if (sorular.length >= 5) {
            return etkilesim.reply(ui.kartErr(MODUL, 'Bir kategoriye en fazla 5 özel soru eklenebilir.')), true;
          }
          const modal = new ModalBuilder().setCustomId(`ticket:tur_soru_modal:${tur.id}`).setTitle('Özel Açılış Sorusu Ekle');
          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('soru').setLabel('Soru Metni (Maks. 45 karakter)').setPlaceholder('Örn: Oyun içi kullanıcı adınız nedir?').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(45),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('ipucu').setLabel('Kutu İçi İpucu (İsteğe bağlı)').setPlaceholder('Örn: Örnek: weston#2797').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100),
            ),
          );
          await etkilesim.showModal(modal);
        } else if (secim === 'soru_sifirla') {
          sorulariKaydet(tur.id, []);
          await etkilesim.update({ ...turDuzenleGorunumuOlustur(turGetir(tur.id)), flags: V2 });
        }
        break;
      }

      case 'tur_metin_modal': {
        const turId = Number(parametre);
        turGuncelle(turId, {
          name: etkilesim.fields.getTextInputValue('isim'),
          emoji: etkilesim.fields.getTextInputValue('emoji') || null,
          description: etkilesim.fields.getTextInputValue('aciklama') || null,
          welcome: etkilesim.fields.getTextInputValue('karsilama') || null,
        });
        await paneliYenile(etkilesim.guild);
        await etkilesim.update({ ...turDuzenleGorunumuOlustur(turGetir(turId)), flags: V2 });
        break;
      }

      case 'tur_kategori_sec': {
        const turId = Number(parametre);
        turGuncelle(turId, { category_id: etkilesim.values[0] });
        await etkilesim.update({ ...turDuzenleGorunumuOlustur(turGetir(turId)), flags: V2 });
        break;
      }

      case 'tur_rol_sec': {
        const turId = Number(parametre);
        turGuncelle(turId, { support_role: etkilesim.values[0] });
        await etkilesim.update({ ...turDuzenleGorunumuOlustur(turGetir(turId)), flags: V2 });
        break;
      }

      case 'tur_renk_sec': {
        const turId = Number(parametre);
        turGuncelle(turId, { style: etkilesim.values[0] });
        await paneliYenile(etkilesim.guild);
        await etkilesim.update({ ...turDuzenleGorunumuOlustur(turGetir(turId)), flags: V2 });
        break;
      }

      case 'tur_soru_modal': {
        const turId = Number(parametre);
        const tur = turGetir(turId);
        const sorular = sorulariGetir(tur);
        sorular.push({
          label: etkilesim.fields.getTextInputValue('soru'),
          placeholder: etkilesim.fields.getTextInputValue('ipucu') || null,
          long: true,
          required: true,
        });
        sorulariKaydet(turId, sorular);
        await etkilesim.update({ ...turDuzenleGorunumuOlustur(turGetir(turId)), flags: V2 });
        break;
      }

      case 'tur_sil_onay': {
        turSil(Number(parametre));
        await paneliYenile(etkilesim.guild);
        await etkilesim.update({ ...kurulumGorunumuOlustur(etkilesim.guild), flags: V2 });
        break;
      }

      /* ---------------- KULLANICI TICKET İŞLEMLERİ ---------------- */
      case 'open':
        await acilisAkisiBaslat(etkilesim, Number(parametre));
        break;

      case 'select': {
        await acilisAkisiBaslat(etkilesim, Number(etkilesim.values[0]));
        const panel = panelOlustur(etkilesim.guildId);
        if (panel) etkilesim.message.edit(panel).catch(() => {});
        break;
      }

      case 'topics': {
        const ayarlar = ayarlariGetir(etkilesim.guildId);
        if (!ayarlar.enabled) {
          return etkilesim.reply(ui.kartWarn(MODUL, 'Ticket sistemi şu an kapalı. Yetkililer aktif ettiğinde talep açabilirsin.')), true;
        }
        const turler = turleriGetir(etkilesim.guildId);
        if (!turler.length) {
          return etkilesim.reply(ui.kartErr(MODUL, 'Şu an açılabilecek bir destek kategorisi yok.')), true;
        }
        await etkilesim.reply(
          ui.kartYanit(
            {
              baslik: `${E.list} Destek Konusu Seç`,
              giris: 'Hangi konuda yardıma ihtiyacın var? Aşağıdan ilgili kategoriyi seç:',
              altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
              bilesenSatirlari: [
                turSecimMenusuSatiri('ticket:pick', ayarlar.menu_placeholder || 'Konuyu seç...', turler),
              ],
            },
            true,
          ),
        );
        break;
      }

      case 'pick':
        await acilisAkisiBaslat(etkilesim, Number(etkilesim.values[0]));
        break;

      case 'modal': {
        const ayarlar = ayarlariGetir(etkilesim.guildId);
        if (!ayarlar.enabled) {
          return etkilesim.reply(ui.kartWarn(MODUL, 'Ticket sistemi şu an kapalı.')), true;
        }
        const tur = turGetir(Number(parametre));
        if (!tur) return etkilesim.reply(ui.kartErr(MODUL, 'Bu kategori artık mevcut değil.')), true;
        const sorular = gecerliSorulariGetir(tur, ayarlar);
        const cevaplar = sorular.slice(0, 5).map((s, i) => ({
          q: s.label,
          a: etkilesim.fields.getTextInputValue(`q${i}`),
        }));
        await etkilesim.deferReply({ flags: GIZLI });
        await ticketOlustur(etkilesim, tur, cevaplar);
        break;
      }

      case 'close': {
        const ticket = kanaldanTicketGetir(etkilesim.channelId);
        if (!ticket || ticket.status !== 'open') {
          return etkilesim.reply(ui.kartErr(MODUL, 'Bu kanal açık bir ticket değil.')), true;
        }
        const tur = turGetir(ticket.type_id);
        if (ticket.user_id !== etkilesim.user.id && !yetkiliMi(etkilesim.member, tur)) {
          return etkilesim.reply(ui.kartErr(MODUL, "Bu ticket'ı kapatma yetkin yok.")), true;
        }
        const pencere = new ModalBuilder().setCustomId('ticket:closemodal').setTitle("Ticket'ı Kapat");
        pencere.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('reason')
              .setLabel('Kapatma sebebi (isteğe bağlı)')
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(false)
              .setMaxLength(500),
          ),
        );
        await etkilesim.showModal(pencere);
        break;
      }

      case 'closemodal':
        await ticketKapat(etkilesim, etkilesim.fields.getTextInputValue('reason'));
        break;

      case 'claim':
        await ticketUstlen(etkilesim);
        break;

      case 'notify_user':
        await uyeyiUyar(etkilesim);
        break;

      case 'adduser_btn':
        await uyeSecimMenusuAc(etkilesim, 'ekle');
        break;

      case 'remuser_btn':
        await uyeSecimMenusuAc(etkilesim, 'cikar');
        break;

      case 'adduser_select':
        await uyeSeciminiIsle(etkilesim, 'ekle');
        break;

      case 'remuser_select':
        await uyeSeciminiIsle(etkilesim, 'cikar');
        break;

      default:
        return false;
    }
  } catch (hata) {
    console.error('[ticket] etkileşim hatası:', hata);
    const mesaj = ui.kartErr(MODUL, 'İşlem sırasında beklenmeyen bir hata oluştu.');
    if (etkilesim.deferred || etkilesim.replied) etkilesim.followUp(mesaj).catch(() => {});
    else etkilesim.reply(mesaj).catch(() => {});
  }

  return true;
}

module.exports = {
  ayarlariGetir,
  ayarlariGuncelle,
  panelOlustur,
  kurulumGorunumuOlustur,
  istatistikGorunumuOlustur,
  kanaldanTicketGetir,
  sonAktiviteGuncelle,
  otoKapatmaDongusunuBaslat,
  turGetir,
  yetkiliMi,
  ticketKapat,
  handleInteraction,
};