// web/lib/oauth.js
// Discord OAuth2 (Authorization Code + PKCE) ve sunucu sahipleri/Yöneticiler için kullanıcı oturumları.
//
// - Sunucu sahipleri Discord hesabıyla giriş yapar; şifre gerekmez.
// - Kullanıcının yönetici olduğu sunucular Discord'dan alınır ve web_sessions tablosunda saklanır.
// - Bot tokenı burada kullanılmaz; yalnızca kullanıcıya ait OAuth access token'ı ile Discord API'ye gidilir.

const crypto = require('node:crypto');
const { db } = require('../../src/database');

const DISCORD_API = 'https://discord.com/api/v10';
const OTURUM_SURESI_MS = 12 * 60 * 60 * 1000;
const SUNUCU_TAZELEME_MS = 60 * 1000;

const YONETICI_IZNI = 1n << 3n; // ADMINISTRATOR (0x8)
const SUNUCU_YONETME_IZNI = 1n << 5n; // MANAGE_GUILD (0x20)

class OAuthHata extends Error {
  constructor(message, status = 502, kod = null) {
    super(message);
    this.name = 'OAuthHata';
    this.status = status;
    this.kod = kod;
  }
}

/* ------------------------------------------------------------------ */
/*  Veritabanı                                                         */
/* ------------------------------------------------------------------ */

db.exec(`
  CREATE TABLE IF NOT EXISTS web_sessions (
    id                TEXT PRIMARY KEY,
    user_id           TEXT NOT NULL,
    username          TEXT NOT NULL,
    global_name       TEXT,
    discriminator     TEXT,
    avatar_url        TEXT,
    access_token      TEXT NOT NULL,
    refresh_token     TEXT,
    scope             TEXT,
    guilds_json       TEXT NOT NULL DEFAULT '[]',
    guilds_updated_at INTEGER NOT NULL DEFAULT 0,
    created_at        INTEGER NOT NULL,
    expires_at        INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_web_sessions_expires ON web_sessions (expires_at);
`);

const oturumEkleStmt = db.prepare(`
  INSERT INTO web_sessions (
    id, user_id, username, global_name, discriminator, avatar_url,
    access_token, refresh_token, scope, guilds_json, guilds_updated_at, created_at, expires_at
  ) VALUES (
    @id, @user_id, @username, @global_name, @discriminator, @avatar_url,
    @access_token, @refresh_token, @scope, @guilds_json, @guilds_updated_at, @created_at, @expires_at
  )
`);
const oturumBulStmt = db.prepare('SELECT * FROM web_sessions WHERE id = ?');
const oturumSilStmt = db.prepare('DELETE FROM web_sessions WHERE id = ?');
const oturumGuildGuncelleStmt = db.prepare(
  'UPDATE web_sessions SET guilds_json = ?, guilds_updated_at = ? WHERE id = ?',
);
const oturumTemizleStmt = db.prepare('DELETE FROM web_sessions WHERE expires_at <= ?');

/* ------------------------------------------------------------------ */
/*  Yapılandırma                                                       */
/* ------------------------------------------------------------------ */

function clientId() {
  return String(process.env.CLIENT_ID || '').trim();
}

function clientSecret() {
  return String(process.env.CLIENT_SECRET || '').trim();
}

function publicClientMi() {
  return ['1', 'true', 'yes', 'evet', 'acik', 'açık'].includes(
    String(process.env.DISCORD_PUBLIC_CLIENT || '').trim().toLowerCase(),
  );
}

function genelUrl() {
  const tanimli = String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (tanimli) return tanimli;
  const port = Number(process.env.WEB_PORT || 3000) || 3000;
  return `http://localhost:${port}`;
}

function yonlendirmeAdresi() {
  const ozel = String(process.env.DISCORD_REDIRECT_URI || '').trim().replace(/\/+$/, '');
  return ozel || `${genelUrl()}/auth/discord/callback`;
}

function eksikAyarlar() {
  const eksik = [];
  if (!/^\d{15,22}$/.test(clientId())) eksik.push('CLIENT_ID');
  if (!clientSecret() && !publicClientMi()) eksik.push('CLIENT_SECRET (veya DISCORD_PUBLIC_CLIENT=true)');
  return eksik;
}

function yapilandirildiMi() {
  return eksikAyarlar().length === 0;
}

function kurulumBilgisi() {
  return {
    hazir: yapilandirildiMi(),
    yonlendirmeAdresi: yonlendirmeAdresi(),
    publicClient: publicClientMi(),
  };
}

/* ------------------------------------------------------------------ */
/*  Güvenli yönlendirme & davet bağlantıları                           */
/* ------------------------------------------------------------------ */

function guvenliDonusYolu(deger, yedek = '/panel') {
  const metin = String(deger ?? '').trim();
  if (!metin || !metin.startsWith('/') || metin.startsWith('//')) return yedek;
  if (metin.includes('\\') || /[\u0000-\u001f\u007f]/.test(metin)) return yedek;
  if (metin.startsWith('/auth/')) return yedek;
  return metin;
}

function botDavetUrl(guildId) {
  const id = clientId();
  if (!/^\d{15,22}$/.test(id)) return null;
  if (!guildId) {
    const ozel = String(process.env.PUBLIC_INVITE_URL || '').trim();
    if (ozel) return ozel;
  }
  const url = new URL('https://discord.com/oauth2/authorize');
  url.searchParams.set('client_id', id);
  url.searchParams.set('permissions', String(process.env.INVITE_PERMISSIONS || '8').trim() || '8');
  url.searchParams.set('integration_type', '0');
  url.searchParams.set('scope', 'bot applications.commands');
  if (guildId) {
    url.searchParams.set('guild_id', guildId);
    url.searchParams.set('disable_guild_select', 'true');
  }
  return url.href;
}

function yetkilendirmeUrl({ state, codeChallenge }) {
  const url = new URL('https://discord.com/oauth2/authorize');
  url.searchParams.set('client_id', clientId());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', yonlendirmeAdresi());
  url.searchParams.set('scope', 'identify guilds');
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.href;
}

function pkceUret() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

/* ------------------------------------------------------------------ */
/*  Discord kullanıcı API'si                                           */
/* ------------------------------------------------------------------ */

async function kullaniciApiIstek(yol, accessToken) {
  let res;
  try {
    res = await fetch(`${DISCORD_API}${yol}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new OAuthHata('Discord’a ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.', 502, 'discord_ag');
  }

  const metin = await res.text();
  let veri = null;
  try {
    veri = metin ? JSON.parse(metin) : null;
  } catch {
    veri = null;
  }

  if (!res.ok) {
    if (res.status === 401) {
      throw new OAuthHata('Discord oturumunun süresi doldu. Yeniden giriş yapman gerekiyor.', 401, 'discord_token_expired');
    }
    throw new OAuthHata('Discord bilgilerine ulaşılamadı. Lütfen biraz sonra tekrar dene.', 502, 'discord_api');
  }
  return veri;
}

async function kodDegistir(code, codeVerifier) {
  const govde = new URLSearchParams({
    client_id: clientId(),
    grant_type: 'authorization_code',
    code: String(code || ''),
    redirect_uri: yonlendirmeAdresi(),
    code_verifier: String(codeVerifier || ''),
  });
  const gizli = clientSecret();
  if (gizli) govde.set('client_secret', gizli);

  let res;
  try {
    res = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: govde,
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new OAuthHata('Discord’a bağlanılamadı. Lütfen tekrar dene.', 502, 'discord_ag');
  }

  const metin = await res.text();
  let veri = null;
  try {
    veri = metin ? JSON.parse(metin) : null;
  } catch {
    veri = null;
  }

  if (!res.ok) {
    const hataKodu = String(veri?.error || '').toLowerCase();
    const aciklama = String(veri?.error_description || '').toLowerCase();
    if (hataKodu === 'invalid_client') {
      throw new OAuthHata(
        'Discord girişi henüz yapılandırılmamış. .env içine CLIENT_SECRET ekleyin ya da Discord Developer Portal’da Public Client’ı açıp DISCORD_PUBLIC_CLIENT=true yapın.',
        503,
        'discord_yapilandirma',
      );
    }
    if (aciklama.includes('redirect') || hataKodu === 'invalid_redirect_uri') {
      throw new OAuthHata(
        'Discord girişi yapılandırması eksik. Discord Developer Portal > OAuth2 > Redirects kısmına yönlendirme adresini ekleyin.',
        503,
        'discord_yapilandirma',
      );
    }
    if (hataKodu === 'invalid_grant' || res.status === 400) {
      throw new OAuthHata('Discord yetkilendirmesi doğrulanamadı. Lütfen tekrar giriş yapmayı dene.', 400, 'discord_dogrulama');
    }
    throw new OAuthHata('Discord girişi tamamlanamadı. Lütfen tekrar dene.', 502, 'discord_token');
  }

  if (!veri?.access_token) {
    throw new OAuthHata('Discord girişi tamamlanamadı. Lütfen tekrar dene.', 502, 'discord_token');
  }
  return veri;
}

function yoneticiMi(guild) {
  if (guild?.owner === true) return true;
  let izinler = 0n;
  try {
    izinler = BigInt(String(guild?.permissions ?? '0'));
  } catch {
    izinler = 0n;
  }
  return (izinler & YONETICI_IZNI) === YONETICI_IZNI || (izinler & SUNUCU_YONETME_IZNI) === SUNUCU_YONETME_IZNI;
}

function kullaniciAvatarUrl(user) {
  if (!user?.id) return null;
  if (user.avatar) {
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${String(user.avatar).startsWith('a_') ? 'gif' : 'png'}?size=128`;
  }
  let index = 0;
  try {
    index = Number((BigInt(user.id) >> 22n) % 6n);
  } catch {
    index = 0;
  }
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

function sunucuIconUrl(guildId, icon) {
  if (!guildId || !icon) return null;
  return `https://cdn.discordapp.com/icons/${guildId}/${icon}.${String(icon).startsWith('a_') ? 'gif' : 'png'}?size=128`;
}

async function kullaniciGetir(accessToken) {
  const user = await kullaniciApiIstek('/users/@me', accessToken);
  return {
    id: String(user.id || ''),
    username: String(user.username || 'kullanici'),
    globalName: user.global_name || null,
    discriminator: String(user.discriminator || '0'),
    avatarUrl: kullaniciAvatarUrl(user),
  };
}

async function kullaniciSunuculariGetir(accessToken) {
  const hepsi = [];
  let sonId = null;
  for (let sayfa = 0; sayfa < 10; sayfa += 1) {
    const sorgu = new URLSearchParams({ limit: '200' });
    if (sonId) sorgu.set('after', sonId);
    const parca = await kullaniciApiIstek(`/users/@me/guilds?${sorgu.toString()}`, accessToken);
    if (!Array.isArray(parca) || !parca.length) break;
    hepsi.push(...parca);
    if (parca.length < 200) break;
    const yeniSon = String(parca[parca.length - 1]?.id || '');
    if (!yeniSon || yeniSon === sonId) break;
    sonId = yeniSon;
  }

  return hepsi
    .filter((g) => g && g.id && yoneticiMi(g))
    .map((g) => ({
      id: String(g.id),
      name: String(g.name || 'İsimsiz Sunucu'),
      iconUrl: sunucuIconUrl(g.id, g.icon),
      owner: Boolean(g.owner),
      permissions: String(g.permissions ?? '0'),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

/* ------------------------------------------------------------------ */
/*  Oturumlar                                                          */
/* ------------------------------------------------------------------ */

function oturumOlustur({ tokenData, user, guilds }) {
  const simdi = Date.now();
  const id = crypto.randomBytes(32).toString('hex');
  oturumTemizleStmt.run(simdi);
  const sunucular = Array.isArray(guilds) ? guilds : [];
  oturumEkleStmt.run({
    id,
    user_id: String(user.id),
    username: String(user.username || 'kullanici'),
    global_name: user.globalName || null,
    discriminator: String(user.discriminator || '0'),
    avatar_url: user.avatarUrl || null,
    access_token: String(tokenData.access_token),
    refresh_token: tokenData.refresh_token ? String(tokenData.refresh_token) : null,
    scope: tokenData.scope ? String(tokenData.scope) : null,
    guilds_json: JSON.stringify(sunucular),
    guilds_updated_at: simdi,
    created_at: simdi,
    expires_at: simdi + OTURUM_SURESI_MS,
  });
  return oturumBul(id);
}

function oturumBul(id) {
  const anahtar = String(id || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(anahtar)) return null;
  const satir = oturumBulStmt.get(anahtar);
  if (!satir) return null;
  if (Number(satir.expires_at) <= Date.now()) {
    oturumSilStmt.run(anahtar);
    return null;
  }
  let guilds = [];
  try {
    const cozulen = JSON.parse(satir.guilds_json || '[]');
    guilds = Array.isArray(cozulen) ? cozulen : [];
  } catch {
    guilds = [];
  }
  return {
    id: satir.id,
    user: {
      id: satir.user_id,
      username: satir.username,
      globalName: satir.global_name || null,
      discriminator: satir.discriminator || '0',
      avatarUrl: satir.avatar_url || null,
    },
    accessToken: satir.access_token,
    refreshToken: satir.refresh_token || null,
    scope: satir.scope || '',
    guilds,
    guildsUpdatedAt: Number(satir.guilds_updated_at) || 0,
    createdAt: Number(satir.created_at) || 0,
    expiresAt: Number(satir.expires_at) || 0,
  };
}

function oturumSil(id) {
  const anahtar = String(id || '').trim();
  if (!anahtar) return false;
  try {
    return oturumSilStmt.run(anahtar).changes > 0;
  } catch {
    return false;
  }
}

async function sunuculariTazele(oturum, zorla = false) {
  if (!zorla && Date.now() - oturum.guildsUpdatedAt < SUNUCU_TAZELEME_MS) {
    return oturum.guilds;
  }
  const sunucular = await kullaniciSunuculariGetir(oturum.accessToken);
  const simdi = Date.now();
  oturumGuildGuncelleStmt.run(JSON.stringify(sunucular), simdi, oturum.id);
  oturum.guilds = sunucular;
  oturum.guildsUpdatedAt = simdi;
  return sunucular;
}

module.exports = {
  OAuthHata,
  OTURUM_SURESI_MS,
  clientId,
  clientSecret,
  genelUrl,
  yonlendirmeAdresi,
  yapilandirildiMi,
  eksikAyarlar,
  kurulumBilgisi,
  guvenliDonusYolu,
  botDavetUrl,
  yetkilendirmeUrl,
  pkceUret,
  kodDegistir,
  kullaniciGetir,
  kullaniciSunuculariGetir,
  yoneticiMi,
  oturumOlustur,
  oturumBul,
  oturumSil,
  sunuculariTazele,
};
