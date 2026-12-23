
const { AttachmentBuilder } = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const GENISLIK = 1600;
const YUKSEKLIK = 600;

const TEMALAR = {
  welcome: {
    vurgu: '#39e00f',
    vurguAcik: '#5aa06b',
    durum: 'SUNUCUYA KATILDI',
    baslik: (sunucu) => `${turkceYonelme(sunucu)} hoş geldin!`,
    // mesaj: 'Aramıza',
  },

  leave: {
    vurgu: '#8d5963',
    vurguAcik: '#c18b91',
    durum: 'SUNUCUDAN AYRILDI',
    baslik: (sunucu) => `${turkceAyrilma(sunucu)} ayrıldı.`,
   // mesaj: 'Birlikte geçirdiğimiz zaman için teşekkür ederiz.',
  },

  quarantine: {
    vurgu: '#b58b50',
    vurguAcik: '#d8b77d',
    durum: 'GÜVENLİK İNCELEMESİ',
    baslik: (sunucu) => `${turkceBulunma(sunucu)} güvenlik incelemesi.`,
    mesaj: 'Hesabın güvenlik kontrolüne alındı.',
  },
};

// --------------------------------------------------
// TÜRKÇE DİL VE EK SİSTEMİ
// --------------------------------------------------

function temizSunucuAdi(isim) {
  return String(isim || 'Sunucu')
    .trim()
    .replace(/\s+/g, ' ');
}

function sonHarf(isim) {
  const temiz = temizSunucuAdi(isim)
    .replace(/[^\p{L}\p{N}]+$/gu, '');

  return temiz.slice(-1).toLocaleLowerCase('tr-TR');
}

function sonSesliHarf(isim) {
  const sesliler = 'aıoueiöü';

  const temiz = temizSunucuAdi(isim)
    .toLocaleLowerCase('tr-TR');

  for (let i = temiz.length - 1; i >= 0; i--) {
    if (sesliler.includes(temiz[i])) {
      return temiz[i];
    }
  }

  return 'a';
}

function turkceYonelme(isim) {
  const sunucu = temizSunucuAdi(isim);
  const son = sonHarf(sunucu);
  const sesli = sonSesliHarf(sunucu);

  const ek = 'eiöü'.includes(sesli) ? 'e' : 'a';

  // Ünlüyle biten isimlerde kaynaştırma harfi.
  const kaynastirma = 'aeıioöuü'.includes(son) ? 'y' : '';

  return `${sunucu}'${kaynastirma}${ek}`;
}

function turkceBulunma(isim) {
  const sunucu = temizSunucuAdi(isim);
  const son = sonHarf(sunucu);
  const sesli = sonSesliHarf(sunucu);

  const ince = 'eiöü'.includes(sesli);
  const sert = 'çfhkpsşt'.includes(son);

  const ek = ince
    ? (sert ? 'te' : 'de')
    : (sert ? 'ta' : 'da');

  return `${sunucu}'${ek}`;
}

function turkceAyrilma(isim) {
  const sunucu = temizSunucuAdi(isim);
  const son = sonHarf(sunucu);
  const sesli = sonSesliHarf(sunucu);

  const ince = 'eiöü'.includes(sesli);
  const sert = 'çfhkpsşt'.includes(son);

  const ek = ince
    ? (sert ? 'ten' : 'den')
    : (sert ? 'tan' : 'dan');

  return `${sunucu}'${ek}`;
}

// --------------------------------------------------
// GÖRSEL YÜKLEME
// --------------------------------------------------

async function gorselYukle(url) {
  if (!url) return null;

  try {
    const parsed = new URL(url);

    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return null;
    }

    const response = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(7000),
    });

    if (!response.ok) return null;

    const buffer = Buffer.from(await response.arrayBuffer());

    if (!buffer.length || buffer.length > 8 * 1024 * 1024) {
      return null;
    }

    return await loadImage(buffer);
  } catch {
    return null;
  }
}

// --------------------------------------------------
// ÇİZİM YARDIMCILARI
// --------------------------------------------------

function yuvarlakKose(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function metin(ctx, yazi, x, y, font, renk, maxWidth = 1000) {
  ctx.save();

  ctx.font = font;
  ctx.fillStyle = renk;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  let sonuc = String(yazi ?? '');

  while (
    sonuc.length > 1 &&
    ctx.measureText(sonuc).width > maxWidth
  ) {
    sonuc = sonuc.slice(0, -1);
  }

  if (sonuc !== String(yazi ?? '')) {
    sonuc = sonuc.slice(0, -1) + '…';
  }

  ctx.fillText(sonuc, x, y);

  ctx.restore();
}

function cizgi(ctx, x1, y1, x2, y2, renk, kalinlik = 1) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);

  ctx.strokeStyle = renk;
  ctx.lineWidth = kalinlik;
  ctx.stroke();
}

function fotografCiz(ctx, img, x, y, w, h) {
  if (!img) return;

  const oran = Math.max(
    w / img.width,
    h / img.height
  );

  const genislik = img.width * oran;
  const yukseklik = img.height * oran;

  ctx.drawImage(
    img,
    x + (w - genislik) / 2,
    y + (h - yukseklik) / 2,
    genislik,
    yukseklik
  );
}

// --------------------------------------------------
// ARKA PLAN
// --------------------------------------------------

function arkaPlan(ctx, tema) {
  const zemin = ctx.createLinearGradient(
    0, 0, GENISLIK, YUKSEKLIK
  );

  zemin.addColorStop(0, '#171719');
  zemin.addColorStop(0.55, '#202023');
  zemin.addColorStop(1, '#151517');

  ctx.fillStyle = zemin;
  ctx.fillRect(0, 0, GENISLIK, YUKSEKLIK);

  // Hafif doğal yüzey dokusu.
  for (let i = 0; i < 2400; i++) {
    const x = (i * 127.13) % GENISLIK;
    const y = (i * 71.73) % YUKSEKLIK;

    const alpha = 0.012 + ((i % 5) * 0.003);

    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.fillRect(x, y, 1, 1);
  }

  // Kontrollü sıcak ton.
  const isik = ctx.createRadialGradient(
    240, 270, 20,
    240, 270, 520
  );

  isik.addColorStop(
    0,
    'rgba(168,59,83,0.13)'
  );

  isik.addColorStop(
    1,
    'rgba(168,59,83,0)'
  );

  ctx.fillStyle = isik;
  ctx.fillRect(0, 0, GENISLIK, YUKSEKLIK);

  // İnce çerçeve.
  yuvarlakKose(
    ctx,
    1,
    1,
    GENISLIK - 2,
    YUKSEKLIK - 2,
    24
  );

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = tema.vurgu;
  ctx.fillRect(0, 80, 5, 440);
}

// --------------------------------------------------
// ÜYE FOTOĞRAFI
// --------------------------------------------------

function fotografPaneli(ctx, avatar, isim, tema, sunucuAdi) {
  const x = 65;
  const y = 65;
  const w = 440;
  const h = 470;

  ctx.save();

  yuvarlakKose(ctx, x, y, w, h, 15);
  ctx.clip();

  if (avatar) {
    fotografCiz(ctx, avatar, x, y, w, h);
  } else {
    const gecis = ctx.createLinearGradient(
      x, y, x + w, y + h
    );

    gecis.addColorStop(0, '#393237');
    gecis.addColorStop(1, '#19191d');

    ctx.fillStyle = gecis;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 130px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillText(
      String(isim).charAt(0).toUpperCase(),
      x + w / 2,
      y + h / 2
    );
  }

  const golge = ctx.createLinearGradient(
    x,
    y + 230,
    x,
    y + h
  );

  golge.addColorStop(0, 'rgba(0,0,0,0)');
  golge.addColorStop(1, 'rgba(0,0,0,0.82)');

  ctx.fillStyle = golge;
  ctx.fillRect(x, y, w, h);

  ctx.restore();

  yuvarlakKose(ctx, x, y, w, h, 15);

  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = tema.vurguAcik;
  ctx.fillRect(x + 28, y + h - 95, 42, 3);

  metin(
    ctx,
    sunucuAdi,
    x + 28,
    y + h - 76,
    '600 11px sans-serif',
    'rgba(255,255,255,0.72)',
    360
  );

  metin(
    ctx,
    isim,
    x + 28,
    y + h - 38,
    'bold 25px sans-serif',
    '#ffffff',
    360
  );
}

// --------------------------------------------------
// BİLGİ PANELLERİ
// --------------------------------------------------

function bilgiAlani(ctx, x, y, w, baslik, deger, tema) {
  ctx.fillStyle = '#262629';

  yuvarlakKose(ctx, x, y, w, 105, 9);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.075)';
  ctx.lineWidth = 1;

  yuvarlakKose(ctx, x, y, w, 105, 9);
  ctx.stroke();

  ctx.fillStyle = tema.vurgu;
  ctx.fillRect(x, y + 20, 3, 24);

  metin(
    ctx,
    baslik,
    x + 19,
    y + 35,
    '600 12px sans-serif',
    '#a7a5aa',
    w - 35
  );

  metin(
    ctx,
    deger,
    x + 19,
    y + 76,
    'bold 27px sans-serif',
    '#f5f3f1',
    w - 35
  );
}

// --------------------------------------------------
// HESAP YAŞI
// --------------------------------------------------

function hesapYasi(timestamp) {
  if (!timestamp) return 'Bilinmiyor';

  const gun = Math.max(
    0,
    Math.floor(
      (Date.now() - timestamp) / 86400000
    )
  );

  if (gun === 0) return 'Bugün';

  if (gun < 30) {
    return `${gun} gün`;
  }

  const ay = Math.floor(gun / 30);

  if (ay < 12) {
    return `${ay} ay`;
  }

  return `${Math.floor(ay / 12)} yıl`;
}

// --------------------------------------------------
// ÜST BİLGİ
// --------------------------------------------------

function ustBaslik(ctx, tema, sunucuAdi) {
  metin(
    ctx,
    sunucuAdi,
    570,
    88,
    'bold 12px sans-serif',
    '#a8a5a8',
    800
  );

  cizgi(
    ctx,
    570,
    110,
    1510,
    110,
    'rgba(255,255,255,0.12)',
    1
  );

  ctx.fillStyle = tema.vurgu;
  ctx.fillRect(570, 108, 65, 3);
}

// --------------------------------------------------
// ALT BİLGİ
// --------------------------------------------------

function altBilgi(ctx, tema, uyeId) {
  cizgi(
    ctx,
    570,
    500,
    1510,
    500,
    'rgba(255,255,255,0.12)',
    1
  );

  metin(
    ctx,
    `KULLANICI ID  ·  ${uyeId}`,
    570,
    535,
    '600 12px sans-serif',
    '#858287',
    620
  );

  const yazi = tema.durum;

  ctx.font = 'bold 11px sans-serif';

  const genislik = ctx.measureText(yazi).width + 32;
  const x = 1510 - genislik;

  ctx.fillStyle = 'rgba(255,255,255,0.055)';

  yuvarlakKose(
    ctx,
    x,
    514,
    genislik,
    32,
    6
  );

  ctx.fill();

  ctx.fillStyle = tema.vurgu;
  ctx.fillRect(x + 11, 527, 5, 5);

  metin(
    ctx,
    yazi,
    x + 24,
    535,
    'bold 11px sans-serif',
    '#dedadd',
    genislik - 30
  );
}

// --------------------------------------------------
// ANA KART FONKSİYONU
// --------------------------------------------------

async function welcomeCardOlustur({
  tur = 'welcome',
  uye,
  sunucu,
  ayar = {},
}) {
  const aktifTur = TEMALAR[tur] ? tur : 'welcome';
  const tema = TEMALAR[aktifTur];

  const canvas = createCanvas(
    GENISLIK,
    YUKSEKLIK
  );

  const ctx = canvas.getContext('2d');

  const isim =
    uye?.user?.globalName ||
    uye?.user?.username ||
    'Üye';

  const sunucuAdi = temizSunucuAdi(
    sunucu?.name || 'Sunucu'
  );

  const uyeSirasi =
    `#${sunucu?.memberCount ?? '?'}`;

  const yas = hesapYasi(
    uye?.user?.createdTimestamp
  );

  const uyeId = String(uye?.id || '?');

  const avatarUrl =
    uye?.user?.displayAvatarURL?.({
      extension: 'png',
      size: 512,
    }) || null;

  const avatar = await gorselYukle(avatarUrl);

  ctx.save();

  yuvarlakKose(
    ctx,
    0,
    0,
    GENISLIK,
    YUKSEKLIK,
    24
  );

  ctx.clip();

  arkaPlan(ctx, tema);

  fotografPaneli(
    ctx,
    avatar,
    isim,
    tema,
    sunucuAdi
  );

  ustBaslik(
    ctx,
    tema,
    sunucuAdi
  );

  // Sunucu adına göre otomatik oluşturulan başlık.
  metin(
    ctx,
    tema.baslik(sunucuAdi),
    570,
    187,
    'bold 17px sans-serif',
    tema.vurguAcik,
    900
  );

  // Üye adı.
  metin(
    ctx,
    isim,
    566,
    275,
    'bold 65px sans-serif',
    '#f5f2ef',
    900
  );

  // Kısa ve doğal mesaj.
  metin(
    ctx,
    tema.mesaj,
    570,
    322,
    '500 20px sans-serif',
    '#d0cdd0',
    880
  );

  // Üye bilgileri.
  const bosluk = 18;
  const baslangic = 570;
  const kartGenislik = (940 - bosluk * 2) / 3;

  bilgiAlani(
    ctx,
    baslangic,
    382,
    kartGenislik,
    'ÜYE SAYISI ',
    uyeSirasi,
    tema
  );

  bilgiAlani(
    ctx,
    baslangic + kartGenislik + bosluk,
    382,
    kartGenislik,
    'HESAP YAŞI',
    yas,
    tema
  );

  bilgiAlani(
    ctx,
    baslangic + (kartGenislik + bosluk) * 2,
    382,
    kartGenislik,
    'SUNUCU',
    sunucuAdi,
    tema
  );

  altBilgi(
    ctx,
    tema,
    uyeId
  );

  ctx.restore();

  const dosyaAdi =
    `${aktifTur}-${uyeId}.png`;

  const buffer = await canvas.encode('png');

  const eki = new AttachmentBuilder(
    buffer,
    { name: dosyaAdi }
  );

  return {
    eki,
    dosyaAdi,
    attachmentUrl: `attachment://${dosyaAdi}`,
  };
}

module.exports = {
  welcomeCardOlustur,
};
