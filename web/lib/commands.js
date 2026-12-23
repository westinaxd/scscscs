// web/lib/commands.js
// Slash komut dosyalarından güvenli komut kataloğu çıkarır (Discord'a istek atmaz).

const fs = require('node:fs');
const path = require('node:path');

const KOMUT_KLASORU = path.join(__dirname, '..', '..', 'src', 'commands');

const KATEGORILER = {
  kayit: {
    ad: 'Kayıt & İsim',
    aciklama: 'Üye kayıt, isim geçmişi ve yetkili kayıt istatistikleri',
    icon: 'userCheck',
    renk: '#ff7a59',
  },
  moderasyon: {
    ad: 'Moderasyon & Koruma',
    aciklama: 'Ban, mute, jail, uyarı, AutoMod, ModLog ve sunucu güvenliği',
    icon: 'shield',
    renk: '#ff4d6d',
  },
  ticket: {
    ad: 'Ticket & Destek',
    aciklama: 'Destek talebi oluşturma, üstlenme, kapatma ve istatistikler',
    icon: 'lifeBuoy',
    renk: '#8b7cf6',
  },
  tempvoice: {
    ad: 'Özel Ses Odaları',
    aciklama: 'TempVoice kurulumu ve kişiye özel geçici ses kanalları',
    icon: 'mic',
    renk: '#f59e0b',
  },
  kullanici: {
    ad: 'Kullanıcı & Araçlar',
    aciklama: 'Avatar, banner, profil, çeviri, hava durumu ve eğlence araçları',
    icon: 'sparkles',
    renk: '#38bdf8',
  },
  topluluk: {
    ad: 'Topluluk & Etkinlik',
    aciklama: 'Çekilişler, davet sistemi, AFK ve üye istatistikleri',
    icon: 'gift',
    renk: '#fb7185',
  },
  yonetim: {
    ad: 'Yönetim & Ayarlar',
    aciklama: 'Sunucu ayarları, duyurular, oto-cevap ve yönetim panelleri',
    icon: 'sliders',
    renk: '#f472b6',
  },
  sistem: {
    ad: 'Sistem & Bilgi',
    aciklama: 'Bot durumu, yardım, davet bağlantısı ve genel bilgi komutları',
    icon: 'cpu',
    renk: '#34d399',
  },
  sahip: {
    ad: 'Sahip Komutları',
    aciklama: 'Yalnızca bot sahibinin kullanabildiği yönetim ve bakım komutları',
    icon: 'key',
    renk: '#facc15',
  },
};

const KATEGORI_SIRASI = Object.keys(KATEGORILER);

// Sitede daha doğal görünmesi için bazı komut açıklamalarının görünen metinleri.
// Discord tarafındaki komut açıklamalarına dokunulmaz; yalnızca web kataloğunda kullanılır.
const ACIKLAMA_DUZELTMELERI = {
  isimler: 'Üyenin sunucudaki geçmiş isim kayıtlarını gösterir',
  'kayıt': 'Kayıt kanalında bir üyeyi etiketleyerek ya da ID’sini yazarak kaydeder',
  kayıtkur: 'Kayıt sistemini kurar; karşılama, roller ve isimlendirmeyi ayarlar',
  'kayıtlar': 'Yetkililerin erkek, kız ve toplam kayıt sayılarını gösterir',
  'kayıtsız': 'Kayıtlı bir üyeyi etiketle ya da ID’siyle tekrar kayıtsıza çevirir',
  automod: 'Reklam, davet, küfür, spam, CAPS ve etiket koruması panelini açar',
  jailkur: 'Cezalı rolünü ve ceza kanalını oluşturur, diğer kanalları bu üyelere kapatır',
  kanalsil: 'Menüden ya da ID listesiyle birden fazla kanalı tek seferde siler',
  koruma: 'Anti-Nuke, Anti-Raid, Lockdown ve sunucu yedekleme panelini açar',
  modlog: 'Ceza, üye, rol, kanal, mesaj ve ses logları için ayrı kanallar ayarlar',
  sicil: 'Üyenin ceza geçmişini (uyarı, ban, mute, jail) gösterir ve yönetmeni sağlar',
  ticket: 'Ticket sistemini kurar; destek taleplerini açar, üstlenir, kapatır ve istatistiklerini gösterir',
  'ticket kurulum': 'Ticket ayarlarını ve kategorileri yönetebileceğin paneli açar',
  'ticket kullanici-ekle': 'Bulunduğun ticket kanalına bir kullanıcı ekler',
  'ticket kullanici-cikar': 'Bulunduğun ticket kanalından bir kullanıcıyı çıkarır',
  'ticket kapat': 'Bulunduğun ticket’ı kapatır ve dökümünü kaydeder',
  'ticket istatistik': 'Sunucudaki ticket istatistiklerini ve yetkililerin sıralamasını gösterir',
  tempvoice: 'Geçici ses odalarını kurar; oda ismi, kişi limiti ve oda içi kontrolleri ayarlar',
  'tempvoice kurulum': 'Geçici ses odası ayarlarını menülerle yönetebileceğin paneli açar',
  stats: 'Bir üyenin ses ve mesaj istatistiklerini menülü panelde gösterir',
  otocevap: 'Oto-cevap ve özel komut kurallarını yönetebileceğin paneli açar',
  rolveral: 'Menüden seçtiğin kullanıcıya rol verir ya da rolünü alır',
  uyeyonetim: 'Üye yönetimi ve istatistik panelini açar',
  emoji: 'Yazdığın emojileri ya da görsel bağlantılarını sunucuya ekler',
  istatistik: 'Weston’ın canlı istatistiklerini, gecikmesini ve sistem bilgilerini gösterir',
  'yardım': 'Weston’ın komutlarını kategorilere göre listeler; arama yapmanı sağlar',
  botprofil: 'Botun sunucu profil fotoğrafını ve banner’ını ayarlama menüsünü açar',
  dmduyuru: 'Bot sahibinin, o an aktif olan üyelere DM’den duyuru göndermesini sağlar',
  katıl: 'Bot sahibinin bir ses kanalına katılmasını ve ses kontrollerini açar',
  metin2svkur: 'Şablon Metin2 sunucusunu; topluluk ayarları, rolleri ve kanallarıyla birlikte kurar',
  restart: 'Komutları yeniden yükleme ve botu yeniden başlatma menüsünü açar',
};
const SAHIP_DOSYALARI = new Set(['botprofil.js', 'dmduyuru.js', 'durumkanal.js', 'metin2svkur.js', 'restart.js', 'katıl.js']);
const DOSYA_KATEGORILERI = {
  'temizle.js': 'moderasyon',
  'rolveral.js': 'yonetim',
  'uyeyonetim.js': 'yonetim',
  'istatistikayar.js': 'yonetim',
  'istatistiktest.js': 'yonetim',
  'rolbilgi.js': 'sistem',
  'stats.js': 'topluluk',
  'topstats.js': 'topluluk',
  'hosgeldin.js': 'yonetim',
};

const EXTERNAL_KATEGORI_ESLEME = {
  kayit: 'kayit',
  moderasyon: 'moderasyon',
  guvenlik: 'moderasyon',
  ticket: 'ticket',
  tempvoice: 'tempvoice',
  ses: 'tempvoice',
  kullanici: 'kullanici',
  topluluk: 'topluluk',
  yonetim: 'yonetim',
  sistem: 'sistem',
  bilgi: 'sistem',
  istatistik: 'sistem',
  sunucu: 'sistem',
  sahip: 'sahip',
};

const AD_KATEGORILERI = new Map([
  ['kayıt', 'kayit'],
  ['kayit', 'kayit'],
  ['kayıtkur', 'kayit'],
  ['kayitkur', 'kayit'],
  ['kayıtlar', 'kayit'],
  ['kayitlar', 'kayit'],
  ['kayıtsız', 'kayit'],
  ['kayitsiz', 'kayit'],
  ['isimler', 'kayit'],
  ['ticket', 'ticket'],
  ['tempvoice', 'tempvoice'],
  ['avatar', 'kullanici'],
  ['banner', 'kullanici'],
  ['spotify', 'kullanici'],
  ['sözler', 'kullanici'],
  ['sozler', 'kullanici'],
  ['kullanıcıbilgi', 'kullanici'],
  ['kullanici bilgi', 'kullanici'],
  ['sunucubilgi', 'sistem'],
  ['yardım', 'sistem'],
  ['yardim', 'sistem'],
  ['istatistik', 'sistem'],
  ['davet', 'sistem'],
  ['sesdurum', 'sistem'],
  ['afk', 'topluluk'],
  ['çekiliş', 'topluluk'],
  ['cekilis', 'topluluk'],
]);

let onbellek = null;

function optionParametreleri(options = []) {
  return options
    .filter((o) => o.type !== 1 && o.type !== 2)
    .map((o) => ({
      ad: o.name,
      aciklama: o.description || '',
      zorunlu: Boolean(o.required),
      tur: o.type,
    }));
}

function parametreMetni(params = []) {
  return params.map((p) => (p.zorunlu ? `<${p.ad}>` : `[${p.ad}]`)).join(' ');
}

function kategoriBelirle(dosyaAdi, json, modul) {
  if (SAHIP_DOSYALARI.has(dosyaAdi) || modul?.ownerOnly === true) return 'sahip';
  const disKategori = String(modul?.category || '').trim().toLowerCase();
  if (disKategori === 'sahip' || disKategori === 'owner') return 'sahip';
  if (DOSYA_KATEGORILERI[dosyaAdi]) return DOSYA_KATEGORILERI[dosyaAdi];
  if (EXTERNAL_KATEGORI_ESLEME[disKategori]) return EXTERNAL_KATEGORI_ESLEME[disKategori];
  const ad = String(json.name || '').toLocaleLowerCase('tr');
  if (AD_KATEGORILERI.has(ad)) return AD_KATEGORILERI.get(ad);
  if (/(ban|kick|mute|jail|uyar|sicil|automod|modlog|koruma|kanal)/.test(ad)) return 'moderasyon';
  if (/(davet|cekilis|afk|stats)/.test(ad)) return 'topluluk';
  return 'sistem';
}

function komutlariYukle() {
  const sonuc = [];
  if (!fs.existsSync(KOMUT_KLASORU)) return sonuc;

  const dosyalar = fs.readdirSync(KOMUT_KLASORU).filter((f) => f.endsWith('.js'));
  const gorulen = new Set();

  for (const dosya of dosyalar) {
    let modul;
    try {
      modul = require(path.join(KOMUT_KLASORU, dosya));
    } catch (err) {
      console.error(`[komutlar] ${dosya} yüklenemedi:`, err.message);
      continue;
    }
    if (!modul?.data?.toJSON) continue;

    let json;
    try {
      json = modul.data.toJSON();
    } catch {
      continue;
    }
    if (!json?.name || gorulen.has(json.name)) continue;
    if (modul.hidden === true) continue;
    gorulen.add(json.name);

    const kategori = kategoriBelirle(dosya, json, modul);
    const ownerOnly = kategori === 'sahip' || modul.ownerOnly === true;
    const params = optionParametreleri(json.options || []);
    const altKomutlar = [];
    const altGruplar = [];

    for (const oge of json.options || []) {
      if (oge.type === 1) {
        const p = optionParametreleri(oge.options || []);
        altKomutlar.push({
          ad: `${json.name} ${oge.name}`,
          kisaAd: oge.name,
          aciklama: oge.description || '',
          parametreler: p,
          parametreMetni: parametreMetni(p),
        });
      } else if (oge.type === 2) {
        altGruplar.push(oge);
      }
    }

    for (const grup of altGruplar) {
      for (const alt of grup.options || []) {
        if (alt.type !== 1) continue;
        const p = optionParametreleri(alt.options || []);
        altKomutlar.push({
          ad: `${json.name} ${grup.name} ${alt.name}`,
          kisaAd: `${grup.name} ${alt.name}`,
          aciklama: alt.description || '',
          parametreler: p,
          parametreMetni: parametreMetni(p),
        });
      }
    }

    const ilkKullanim = altKomutlar.length
      ? `/${json.name} ${altKomutlar[0].kisaAd}${altKomutlar[0].parametreMetni ? ` ${altKomutlar[0].parametreMetni}` : ''}`
      : `/${json.name}${parametreMetni(params) ? ` ${parametreMetni(params)}` : ''}`;

    sonuc.push({
      name: json.name,
      description: json.description || 'Açıklama belirtilmedi.',
      category: kategori,
      categoryName: KATEGORILER[kategori].ad,
      ownerOnly,
      usage: `/${json.name}`,
      example: ilkKullanim,
      params,
      subcommands: altKomutlar,
    });
  }

  for (const komut of sonuc) {
    if (ACIKLAMA_DUZELTMELERI[komut.name]) komut.description = ACIKLAMA_DUZELTMELERI[komut.name];
    for (const alt of komut.subcommands) {
      const ozel = ACIKLAMA_DUZELTMELERI[alt.ad] || ACIKLAMA_DUZELTMELERI[`${komut.name} ${alt.kisaAd}`];
      if (ozel) alt.aciklama = ozel;
    }
  }

  sonuc.sort((a, b) => {
    const kat = KATEGORI_SIRASI.indexOf(a.category) - KATEGORI_SIRASI.indexOf(b.category);
    return kat !== 0 ? kat : a.name.localeCompare(b.name, 'tr');
  });

  return sonuc;
}

function katalogGetir() {
  if (onbellek) return onbellek;
  const commands = komutlariYukle();
  const countsByCategory = {};
  for (const k of KATEGORI_SIRASI) countsByCategory[k] = 0;
  for (const komut of commands) countsByCategory[komut.category] = (countsByCategory[komut.category] || 0) + 1;

  const categories = KATEGORI_SIRASI.map((id) => ({
    id,
    ...KATEGORILER[id],
    count: countsByCategory[id] || 0,
    ownerOnly: id === 'sahip',
  }));

  onbellek = {
    commands,
    categories,
    counts: {
      total: commands.length,
      public: commands.filter((c) => !c.ownerOnly).length,
      owner: commands.filter((c) => c.ownerOnly).length,
      subcommands: commands.reduce((toplam, c) => toplam + c.subcommands.length, 0),
      byCategory: countsByCategory,
    },
  };
  return onbellek;
}

function genelKatalog() {
  const katalog = katalogGetir();
  return {
    ...katalog,
    commands: katalog.commands.filter((c) => !c.ownerOnly),
    categories: katalog.categories.filter((c) => !c.ownerOnly && c.count > 0),
  };
}

function panelKatalogu() {
  const katalog = katalogGetir();
  return {
    ...katalog,
    categories: katalog.categories.filter((c) => c.count > 0),
  };
}

module.exports = { katalogGetir, genelKatalog, panelKatalogu };
