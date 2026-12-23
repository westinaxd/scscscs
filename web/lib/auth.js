// web/lib/auth.js
// Oturum yönetimi:
// - Sahip paneli: imzalı, HttpOnly çerezle korunan şifreli oturum (weston_panel).
// - Sunucu sahipleri/yöneticiler: Discord OAuth oturumu (weston_user + web_sessions tablosu).
// - OAuth akışı sırasında kısa ömürlü imzalı state çerezi (weston_oauth).

const crypto = require('node:crypto');
const oauth = require('./oauth');

const COOKIE_ADI = 'weston_panel';
const KULLANICI_COOKIE = 'weston_user';
const OAUTH_COOKIE = 'weston_oauth';
const OTURUM_SURESI_MS = 12 * 60 * 60 * 1000;
const OAUTH_COOKIE_SURESI_MS = 10 * 60 * 1000;
const GIRIS_PENCERESI_MS = 15 * 60 * 1000;
const MAKS_DENEME = 8;

const girisDenemeleri = new Map();

function gizliAnahtar() {
  const secret = String(process.env.SESSION_SECRET || '').trim();
  if (secret.length < 32) {
    throw new Error('SESSION_SECRET en az 32 karakter olmalı. .env dosyasını kontrol edin.');
  }
  return secret;
}

function panelSifresi() {
  return String(process.env.PANEL_PASSWORD || '').trim();
}

function base64Url(buffer) {
  return Buffer.from(buffer).toString('base64url');
}

function imzaOlustur(veri) {
  return crypto.createHmac('sha256', gizliAnahtar()).update(veri).digest('base64url');
}

function imzaliDegerOlustur(veri) {
  const govde = base64Url(Buffer.from(String(veri), 'utf8'));
  return `${govde}.${imzaOlustur(govde)}`;
}

function imzaliDegerCoz(token) {
  if (!token || typeof token !== 'string') return null;
  const parcalar = token.split('.');
  if (parcalar.length !== 2) return null;
  const [govde, imza] = parcalar;
  if (!govde || !imza) return null;

  const beklenen = Buffer.from(imzaOlustur(govde));
  const gelen = Buffer.from(imza);
  if (beklenen.length !== gelen.length || !crypto.timingSafeEqual(beklenen, gelen)) return null;

  try {
    return Buffer.from(govde, 'base64url').toString('utf8');
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/*  Sahip oturumu (imzalı token)                                       */
/* ------------------------------------------------------------------ */

function oturumTokeniOlustur() {
  const simdi = Date.now();
  const payload = {
    sub: 'admin',
    rol: 'owner',
    iat: simdi,
    exp: simdi + OTURUM_SURESI_MS,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const govde = base64Url(JSON.stringify(payload));
  return `${govde}.${imzaOlustur(govde)}`;
}

function oturumTokeniDogrula(token) {
  if (!token || typeof token !== 'string') return null;
  const parcalar = token.split('.');
  if (parcalar.length !== 2) return null;
  const [govde, imza] = parcalar;
  if (!govde || !imza) return null;

  const beklenen = Buffer.from(imzaOlustur(govde));
  const gelen = Buffer.from(imza);
  if (beklenen.length !== gelen.length || !crypto.timingSafeEqual(beklenen, gelen)) return null;

  try {
    const payload = JSON.parse(Buffer.from(govde, 'base64url').toString('utf8'));
    if (payload?.sub !== 'admin' || payload?.rol !== 'owner') return null;
    if (!Number.isFinite(payload.exp) || Date.now() >= payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/*  Çerez yardımcıları                                                 */
/* ------------------------------------------------------------------ */

function cerezleriCoz(header) {
  const sonuc = {};
  if (!header || typeof header !== 'string') return sonuc;
  for (const parca of header.split(';')) {
    const idx = parca.indexOf('=');
    if (idx < 0) continue;
    const ad = parca.slice(0, idx).trim();
    const deger = parca.slice(idx + 1).trim();
    if (!ad) continue;
    try {
      sonuc[ad] = decodeURIComponent(deger);
    } catch {
      sonuc[ad] = deger;
    }
  }
  return sonuc;
}

function cerezGuvenliMi(req) {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  return Boolean(req.secure);
}

function ortakCerezSecenekleri(req, path = '/') {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: cerezGuvenliMi(req),
    path,
  };
}

function oturumCereziYaz(req, res) {
  res.cookie(COOKIE_ADI, oturumTokeniOlustur(), {
    ...ortakCerezSecenekleri(req, '/'),
    maxAge: OTURUM_SURESI_MS,
  });
}

function oturumCereziSil(req, res) {
  res.clearCookie(COOKIE_ADI, ortakCerezSecenekleri(req, '/'));
}

function kullaniciCereziYaz(req, res, oturumId) {
  res.cookie(KULLANICI_COOKIE, imzaliDegerOlustur(oturumId), {
    ...ortakCerezSecenekleri(req, '/'),
    maxAge: OTURUM_SURESI_MS,
  });
}

function kullaniciCereziSil(req, res) {
  res.clearCookie(KULLANICI_COOKIE, ortakCerezSecenekleri(req, '/'));
}

function kullaniciCerezindenSid(req) {
  const cerezler = cerezleriCoz(req.headers.cookie);
  const ham = imzaliDegerCoz(cerezler[KULLANICI_COOKIE]);
  if (!ham || !/^[a-f0-9]{64}$/i.test(ham)) return null;
  return ham;
}

function oauthCereziYaz(req, res, payload) {
  res.cookie(OAUTH_COOKIE, imzaliDegerOlustur(JSON.stringify(payload)), {
    ...ortakCerezSecenekleri(req, '/auth'),
    maxAge: OAUTH_COOKIE_SURESI_MS,
  });
}

function oauthCereziOku(req) {
  const cerezler = cerezleriCoz(req.headers.cookie);
  const ham = imzaliDegerCoz(cerezler[OAUTH_COOKIE]);
  if (!ham) return null;
  try {
    const payload = JSON.parse(ham);
    if (!payload || typeof payload !== 'object') return null;
    if (!Number.isFinite(payload.exp) || Date.now() >= payload.exp) return null;
    if (typeof payload.state !== 'string' || typeof payload.verifier !== 'string') return null;
    return payload;
  } catch {
    return null;
  }
}

function oauthCereziSil(req, res) {
  res.clearCookie(OAUTH_COOKIE, ortakCerezSecenekleri(req, '/auth'));
}

/* ------------------------------------------------------------------ */
/*  Birleşik oturum okuma                                              */
/* ------------------------------------------------------------------ */

function istektenOturum(req) {
  const cerezler = cerezleriCoz(req.headers.cookie);

  const sahip = oturumTokeniDogrula(cerezler[COOKIE_ADI]);
  if (sahip) {
    return {
      tip: 'sahip',
      rol: 'owner',
      sub: 'admin',
      iat: sahip.iat,
      exp: sahip.exp,
      jti: sahip.jti,
    };
  }

  const sid = kullaniciCerezindenSid(req);
  if (!sid) return null;
  const oturum = oauth.oturumBul(sid);
  if (!oturum) return null;
  return {
    tip: 'discord',
    rol: 'kullanici',
    sub: oturum.user.id,
    sid,
    user: oturum.user,
    exp: oturum.expiresAt,
    session: oturum,
  };
}

function kullaniciOturumlariKapat(req, res) {
  const sid = kullaniciCerezindenSid(req);
  if (sid) oauth.oturumSil(sid);
  kullaniciCereziSil(req, res);
}

function tumOturumlariKapat(req, res) {
  const oturum = istektenOturum(req);
  if (oturum?.tip === 'discord' && oturum.sid) oauth.oturumSil(oturum.sid);
  const sid = kullaniciCerezindenSid(req);
  if (sid) oauth.oturumSil(sid);
  oturumCereziSil(req, res);
  kullaniciCereziSil(req, res);
  oauthCereziSil(req, res);
  return oturum;
}

/* ------------------------------------------------------------------ */
/*  Şifre doğrulama ve giriş denemesi sınırı                           */
/* ------------------------------------------------------------------ */

function sifreDogrula(aday) {
  const beklenen = panelSifresi();
  if (!beklenen) return false;
  const a = crypto.createHash('sha256').update(String(aday ?? '')).digest();
  const b = crypto.createHash('sha256').update(beklenen).digest();
  return crypto.timingSafeEqual(a, b);
}

function istemciAnahtari(req) {
  return String(req.ip || req.socket?.remoteAddress || 'bilinmiyor');
}

function girisLimitiKontrol(req) {
  const anahtar = istemciAnahtari(req);
  const simdi = Date.now();
  const kayit = girisDenemeleri.get(anahtar);
  if (!kayit || simdi - kayit.ilk > GIRIS_PENCERESI_MS) {
    girisDenemeleri.delete(anahtar);
    return { engelli: false, kalan: MAKS_DENEME };
  }
  if (kayit.adet >= MAKS_DENEME) {
    const kalanSn = Math.max(1, Math.ceil((GIRIS_PENCERESI_MS - (simdi - kayit.ilk)) / 1000));
    return { engelli: true, kalanSn, kalan: 0 };
  }
  return { engelli: false, kalan: MAKS_DENEME - kayit.adet };
}

function girisHatasiKaydet(req) {
  const anahtar = istemciAnahtari(req);
  const simdi = Date.now();
  const kayit = girisDenemeleri.get(anahtar);
  if (!kayit || simdi - kayit.ilk > GIRIS_PENCERESI_MS) {
    girisDenemeleri.set(anahtar, { ilk: simdi, adet: 1 });
  } else {
    kayit.adet += 1;
  }
  if (girisDenemeleri.size > 2000) {
    for (const [k, v] of girisDenemeleri) {
      if (simdi - v.ilk > GIRIS_PENCERESI_MS) girisDenemeleri.delete(k);
    }
  }
}

function girisHatalariniTemizle(req) {
  girisDenemeleri.delete(istemciAnahtari(req));
}

/* ------------------------------------------------------------------ */
/*  CSRF ve oturum ara katmanları                                      */
/* ------------------------------------------------------------------ */

function csrfKontrol(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  if (req.get('x-requested-with') !== 'weston-panel') {
    return res.status(403).json({ error: 'İstek doğrulanamadı. Sayfayı yenileyip tekrar dene.' });
  }

  const origin = req.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== req.get('host')) {
        return res.status(403).json({ error: 'İstek kaynağı doğrulanamadı.' });
      }
    } catch {
      return res.status(403).json({ error: 'İstek kaynağı geçersiz.' });
    }
  }
  return next();
}

function oturumGerekli(req, res, next) {
  const oturum = istektenOturum(req);
  if (!oturum) {
    return res.status(401).json({
      error: 'Oturumun sona erdi ya da giriş yapmadın. Lütfen tekrar giriş yap.',
      code: 'UNAUTHORIZED',
    });
  }
  req.oturum = oturum;
  req.sahipMi = oturum.tip === 'sahip';
  return next();
}

module.exports = {
  COOKIE_ADI,
  KULLANICI_COOKIE,
  OAUTH_COOKIE,
  OTURUM_SURESI_MS,
  OAUTH_COOKIE_SURESI_MS,
  istektenOturum,
  oturumCereziYaz,
  oturumCereziSil,
  kullaniciCereziYaz,
  kullaniciCereziSil,
  kullaniciCerezindenSid,
  kullaniciOturumlariKapat,
  tumOturumlariKapat,
  oauthCereziYaz,
  oauthCereziOku,
  oauthCereziSil,
  sifreDogrula,
  panelSifresi,
  girisLimitiKontrol,
  girisHatasiKaydet,
  girisHatalariniTemizle,
  csrfKontrol,
  oturumGerekli,
  imzaliDegerOlustur,
  imzaliDegerCoz,
};
