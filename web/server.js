// web/server.js
// Weston kontrol paneli: Express tabanlı, bot ile aynı SQLite ayarlarını kullanan web uygulaması.

require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const auth = require('./lib/auth');
const oauth = require('./lib/oauth');
const discord = require('./lib/discord');
const commandsLib = require('./lib/commands');
const featuresLib = require('./lib/features');
const activity = require('./lib/activity');
const { db } = require('../src/database');

const PUBLIC_DIR = path.join(__dirname, 'public');
const KOK_DIZIN = path.join(__dirname, '..');
const KALP_ATISI_DOSYASI = path.join(KOK_DIZIN, '.data', 'bot-heartbeat.json');

const PORT = Number(process.env.WEB_PORT || 3000);
const HOST = String(process.env.WEB_HOST || '127.0.0.1').trim() || '127.0.0.1';
const CANLI_ESIK_MS = 60_000;

/* ------------------------------------------------------------------ */
/*  Yardımcılar                                                        */
/* ------------------------------------------------------------------ */

const as = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function botKalpAtisiOku() {
  try {
    if (!fs.existsSync(KALP_ATISI_DOSYASI)) return null;
    const ham = fs.readFileSync(KALP_ATISI_DOSYASI, 'utf8');
    const veri = JSON.parse(ham);
    if (!veri || typeof veri !== 'object' || !Number.isFinite(Number(veri.updatedAt))) return null;
    return veri;
  } catch {
    return null;
  }
}

function botDurumu() {
  const kalp = botKalpAtisiOku();
  if (!kalp) {
    return {
      online: false,
      lastSeenAt: null,
      ping: null,
      uptimeSec: null,
      rssMb: null,
      guildCount: null,
      heartbeat: false,
    };
  }
  const online = Date.now() - Number(kalp.updatedAt) <= CANLI_ESIK_MS;
  return {
    online,
    lastSeenAt: Number(kalp.updatedAt),
    ping: Number.isFinite(Number(kalp.ping)) ? Number(kalp.ping) : null,
    uptimeSec: Number.isFinite(Number(kalp.uptimeSec)) ? Number(kalp.uptimeSec) : null,
    rssMb: Number.isFinite(Number(kalp.rssMb)) ? Number(kalp.rssMb) : null,
    guildCount: Number.isFinite(Number(kalp.guildCount)) ? Number(kalp.guildCount) : null,
    heartbeat: true,
  };
}

function davetBaglantisi() {
  return oauth.botDavetUrl();
}

// Tanıtım metni: Discord uygulama açıklaması (eski Metin2/westina metni) sitede ve panelde
// gösterilmez; her yerde bu kısa ve doğal tanıtım kullanılır.
const BOT_TANITIMI =
  'Weston; moderasyon, güvenlik, destek ve topluluk araçlarını tek bir botta toplar. Bir özelliği açıp kapatmak için web paneline girmen yeterli.';

const YEDEK_PROFIL = {
  id: String(process.env.CLIENT_ID || ''),
  username: 'weston',
  name: 'Weston',
  tag: 'Weston',
  discriminator: '0',
  description: BOT_TANITIMI,
  avatarUrl: null,
  botPublic: true,
};

async function profilGetir() {
  try {
    const profil = await discord.botProfiliGetir();
    return { ...YEDEK_PROFIL, ...profil, description: BOT_TANITIMI };
  } catch {
    return { ...YEDEK_PROFIL };
  }
}

function sayimAl(sorgu, ...parametreler) {
  try {
    const satir = db.prepare(sorgu).get(...parametreler);
    return Number(satir?.c) || 0;
  } catch {
    return 0;
  }
}

function sunucuIstatistikleri(guildId) {
  return {
    openTickets: sayimAl("SELECT COUNT(*) AS c FROM tickets WHERE guild_id = ? AND status = 'open'", guildId),
    totalTickets: sayimAl('SELECT COUNT(*) AS c FROM tickets WHERE guild_id = ?', guildId),
    ticketTypes: sayimAl('SELECT COUNT(*) AS c FROM ticket_types WHERE guild_id = ?', guildId),
    activeJails: sayimAl('SELECT COUNT(*) AS c FROM active_jails WHERE guild_id = ?', guildId),
    nameRecords: sayimAl('SELECT COUNT(*) AS c FROM isim_gecmisi WHERE guild_id = ?', guildId),
    inviteRecords: sayimAl("SELECT COUNT(*) AS c FROM davet_kayitlari WHERE guild_id = ? AND status = 'valid'", guildId),
    openTicketsList: (() => {
      try {
        return db
          .prepare('SELECT id, number, user_id, type_id, created_at FROM tickets WHERE guild_id = ? ORDER BY id DESC LIMIT 5')
          .all(guildId)
          .map((t) => ({
            id: t.id,
            number: t.number,
            userId: t.user_id,
            typeId: t.type_id,
            createdAt: t.created_at,
          }));
      } catch {
        return [];
      }
    })(),
  };
}

async function kaynaklariGetir(guildId, tazele = false) {
  if (tazele) discord.onbellekTenizle(`guild:resources:${guildId}`);
  return discord.sunucuKaynaklariniGetir(guildId);
}

async function profilOzeti() {
  const [profil, hb] = await Promise.all([profilGetir(), Promise.resolve(botDurumu())]);
  return {
    profile: { ...profil, inviteUrl: davetBaglantisi() },
    status: hb,
    inviteUrl: davetBaglantisi(),
  };
}

function genelKullaniciBilgisi(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    displayName: user.globalName || user.username,
    avatarUrl: user.avatarUrl || null,
  };
}

// Normal (Discord) oturumu için kullanıcının yönetici olduğu sunucuları döndürür.
// Discord token'ı geçersizse kullanıcı oturumunu kapatır ve 401 yanıtı yazar.
async function kullaniciSunuculari(req, res, { force = false } = {}) {
  if (req.oturum?.tip !== 'discord') return null;
  try {
    return await oauth.sunuculariTazele(req.oturum.session, force);
  } catch (err) {
    if (err instanceof oauth.OAuthHata && err.status === 401) {
      auth.kullaniciOturumlariKapat(req, res);
      res.status(401).json({
        error: 'Discord oturumunun süresi doldu. Yeniden giriş yapman gerekiyor.',
        code: 'DISCORD_SESSION_EXPIRED',
      });
      return null;
    }
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/*  Uygulama                                                           */
/* ------------------------------------------------------------------ */

const app = express();
app.disable('x-powered-by');
if (['1', 'true', 'yes'].includes(String(process.env.TRUST_PROXY || '').toLowerCase())) {
  app.set('trust proxy', 1);
}

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: https:",
      "style-src 'self'",
      "script-src 'self'",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; '),
  );
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

app.use(express.json({ limit: '128kb' }));

/* ------------------------------------------------------------------ */
/*  Genel (oturumsuz) API                                              */
/* ------------------------------------------------------------------ */

app.get(
  '/api/public/site',
  as(async (req, res) => {
    const [profil, guildsSonuc] = await Promise.allSettled([
      discord.botProfiliGetir(),
      discord.sunuculariGetir(),
    ]);
    const hb = botDurumu();
    const profilDegeri =
      profil.status === 'fulfilled'
        ? {
            id: profil.value.id,
            username: profil.value.username,
            name: profil.value.name,
            tag: profil.value.tag,
            description: BOT_TANITIMI,
            avatarUrl: profil.value.avatarUrl,
            botPublic: profil.value.botPublic,
            ownerId: profil.value.ownerId,
          }
        : { ...YEDEK_PROFIL };
    const guilds = guildsSonuc.status === 'fulfilled' ? guildsSonuc.value : [];
    const guildCount = guilds.length || hb.guildCount || 0;

    const komutlar = commandsLib.genelKatalog();
    const kategoriler = new Map(featuresLib.KATEGORILER.map((k) => [k.id, k]));
    const ozellikler = featuresLib.FEATURES.map((f) => ({
      id: f.id,
      name: f.name,
      description: f.description,
      icon: f.icon,
      accent: f.accent,
      command: f.command,
      category: f.category,
      categoryName: kategoriler.get(f.category)?.ad || 'Özellik',
    }));

    res.json({
      profile: { ...profilDegeri, inviteUrl: davetBaglantisi() },
      inviteUrl: davetBaglantisi(),
      status: hb,
      guildCount,
      commands: {
        items: komutlar.commands,
        categories: komutlar.categories,
        counts: komutlar.counts,
      },
      features: ozellikler,
      fetchedAt: Date.now(),
    });
  }),
);

app.get('/api/session', (req, res) => {
  const oturum = auth.istektenOturum(req);
  if (!oturum) {
    return res.json({ authenticated: false, owner: false, user: null, expiresAt: null });
  }
  if (oturum.tip === 'sahip') {
    return res.json({
      authenticated: true,
      owner: true,
      user: { id: 'sahip', username: 'sahip', displayName: 'Sahip', avatarUrl: null },
      expiresAt: oturum.exp || null,
    });
  }
  return res.json({
    authenticated: true,
    owner: false,
    user: genelKullaniciBilgisi(oturum.user),
    expiresAt: oturum.exp || null,
  });
});

app.get('/api/auth/discord/status', (req, res) => {
  res.json(oauth.kurulumBilgisi());
});

// Sahip paneli girişi: yalnızca .env içindeki PANEL_PASSWORD ile.
app.post(
  '/api/login',
  auth.csrfKontrol,
  as(async (req, res) => {
    const limit = auth.girisLimitiKontrol(req);
    if (limit.engelli) {
      res.setHeader('Retry-After', String(limit.kalanSn));
      return res.status(429).json({
        error: `Çok fazla yanlış deneme yaptın. ${limit.kalanSn} saniye sonra tekrar dene.`,
      });
    }

    if (!auth.panelSifresi()) {
      return res.status(503).json({
        error: 'Sahip paneli şifresi tanımlı değil. .env dosyasındaki PANEL_PASSWORD alanını ayarla.',
      });
    }

    const sifre = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!sifre) {
      return res.status(400).json({ error: 'Lütfen şifreni gir.' });
    }

    if (!auth.sifreDogrula(sifre)) {
      auth.girisHatasiKaydet(req);
      return res.status(401).json({ error: 'Şifre yanlış. Lütfen tekrar dene.' });
    }

    auth.girisHatalariniTemizle(req);
    auth.oturumCereziYaz(req, res);
    activity.kaydet({ action: 'login', detail: 'Sahip panele giriş yaptı.' });
    return res.json({ success: true });
  }),
);

/* ------------------------------------------------------------------ */
/*  Discord OAuth (sunucu sahipleri / yöneticiler)                     */
/* ------------------------------------------------------------------ */

app.get('/auth/discord', (req, res) => {
  if (!oauth.yapilandirildiMi()) {
    const hedef = oauth.guvenliDonusYolu(req.query.next, '/panel');
    return res.redirect(`/giris?next=${encodeURIComponent(hedef)}&error=discord_yapilandirma`);
  }
  const next = oauth.guvenliDonusYolu(req.query.next, '/panel');
  const state = crypto.randomBytes(24).toString('hex');
  const { verifier, challenge } = oauth.pkceUret();
  auth.oauthCereziYaz(req, res, {
    state,
    verifier,
    next,
    exp: Date.now() + auth.OAUTH_COOKIE_SURESI_MS,
  });
  return res.redirect(oauth.yetkilendirmeUrl({ state, codeChallenge: challenge }));
});

app.get(
  '/auth/discord/callback',
  as(async (req, res) => {
    const cerez = auth.oauthCereziOku(req);
    auth.oauthCereziSil(req, res);

    if (req.query.error) {
      const kod = req.query.error === 'access_denied' ? 'discord_iptal' : 'discord_dogrulama';
      return res.redirect(`/giris?error=${kod}`);
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const stateGecerli =
      Boolean(cerez) &&
      Boolean(code) &&
      Boolean(state) &&
      state.length === cerez.state.length &&
      crypto.timingSafeEqual(Buffer.from(state), Buffer.from(cerez.state));

    if (!stateGecerli) {
      return res.redirect('/giris?error=discord_durum');
    }
    if (!oauth.yapilandirildiMi()) {
      return res.redirect('/giris?error=discord_yapilandirma');
    }

    try {
      const tokenData = await oauth.kodDegistir(code, cerez.verifier);
      const user = await oauth.kullaniciGetir(tokenData.access_token);
      const guilds = await oauth.kullaniciSunuculariGetir(tokenData.access_token);
      const oturum = oauth.oturumOlustur({ tokenData, user, guilds });
      auth.kullaniciCereziYaz(req, res, oturum.id);
      activity.kaydet({
        action: 'login',
        detail: `${user.globalName || user.username} Discord ile panele giriş yaptı.`,
      });
      return res.redirect(oauth.guvenliDonusYolu(cerez.next, '/panel'));
    } catch (err) {
      if (err instanceof oauth.OAuthHata) {
        console.error('[web] Discord giriş hatası:', err.kod || err.status, err.message);
        const kod = encodeURIComponent(err.kod || 'discord_token');
        const next = encodeURIComponent(oauth.guvenliDonusYolu(cerez.next, '/panel'));
        return res.redirect(`/giris?next=${next}&error=${kod}`);
      }
      throw err;
    }
  }),
);

/* ------------------------------------------------------------------ */
/*  Oturum gerektiren API                                              */
/* ------------------------------------------------------------------ */

// Oturum gereken tüm uç noktalar: önce oturum (sahip ya da Discord kullanıcısı), ardından CSRF doğrulaması.
// (csrfKontrol GET/HEAD/OPTIONS isteklerini serbest bırakır.)
app.use('/api', auth.oturumGerekli, auth.csrfKontrol);

app.post('/api/logout', (req, res) => {
  const kapanan = auth.tumOturumlariKapat(req, res);
  if (kapanan) {
    activity.kaydet({
      action: 'logout',
      detail: kapanan.tip === 'sahip' ? 'Sahip paneli oturumu kapatıldı.' : 'Panel oturumu kapatıldı.',
    });
  }
  res.json({ success: true });
});

const guildGerekli = as(async (req, res, next) => {
  const guildId = String(req.params.guildId || '');
  if (!discord.snowflakeGecerliMi(guildId)) {
    return res.status(400).json({ error: 'Geçersiz sunucu kimliği.' });
  }

  // Sahip her sunucuya erişebilir. Discord kullanıcısı yalnızca yönetici olduğu sunuculara erişebilir.
  if (!req.sahipMi) {
    const izinli = await kullaniciSunuculari(req, res, { force: false });
    if (res.headersSent) return undefined;
    if (!izinli || !izinli.some((g) => g.id === guildId)) {
      return res.status(403).json({
        error: 'Bu sunucuyu yönetme yetkin yok. Yalnızca yönetici olduğun sunuculara erişebilirsin.',
      });
    }
  }

  const guilds = await discord.sunuculariGetir();
  const guild = guilds.find((g) => g.id === guildId);
  if (!guild) {
    return res.status(404).json({ error: 'Weston bu sunucuda yok. Önce botu sunucuna eklemen gerekiyor.' });
  }
  req.guildId = guildId;
  req.guild = guild;
  return next();
});

app.get(
  '/api/guilds',
  as(async (req, res) => {
    const botGuilds = await discord.sunuculariGetir();
    const davetUrl = davetBaglantisi();

    if (req.sahipMi) {
      const guilds = botGuilds.map((g) => ({ ...g, hasBot: true, owner: true }));
      return res.json({
        guilds,
        managedGuilds: guilds.map((g) => ({ ...g, hasBot: true, inviteUrl: null })),
        isOwner: true,
        user: { id: 'sahip', username: 'sahip', displayName: 'Sahip', avatarUrl: null },
        inviteUrl: davetUrl,
      });
    }

    const yonettigi = await kullaniciSunuculari(req, res, { force: req.query.refresh === '1' });
    if (!yonettigi) return undefined;

    const botMap = new Map(botGuilds.map((g) => [g.id, g]));
    const managedGuilds = yonettigi.map((g) => {
      const varMi = botMap.has(g.id);
      return { ...g, hasBot: varMi, inviteUrl: varMi ? null : oauth.botDavetUrl(g.id) };
    });
    const guilds = yonettigi
      .filter((g) => botMap.has(g.id))
      .map((g) => ({ ...botMap.get(g.id), owner: g.owner }));

    return res.json({
      guilds,
      managedGuilds,
      isOwner: false,
      user: genelKullaniciBilgisi(req.oturum.user),
      inviteUrl: davetUrl,
    });
  }),
);

app.get(
  '/api/commands',
  as(async (req, res) => {
    res.json(commandsLib.panelKatalogu());
  }),
);

app.get(
  '/api/guilds/:guildId/overview',
  guildGerekli,
  as(async (req, res) => {
    const guildId = req.guildId;
    const tazele = req.query.refresh === '1';

    const [kaynakSonuc, profilSonuc] = await Promise.allSettled([
      kaynaklariGetir(guildId, tazele),
      profilOzeti(),
    ]);

    const kaynaklar = kaynakSonuc.status === 'fulfilled' ? kaynakSonuc.value : null;
    const kaynakHatasi =
      kaynakSonuc.status === 'rejected'
        ? kaynakSonuc.reason?.message || 'Sunucu kaynakları alınamadı.'
        : null;

    const ozellikler = featuresLib.ozellikleriGetir(guildId);
    const botBilgisi =
      profilSonuc.status === 'fulfilled'
        ? profilSonuc.value
        : { profile: { ...YEDEK_PROFIL, inviteUrl: davetBaglantisi() }, status: botDurumu(), inviteUrl: davetBaglantisi() };

    res.json({
      guild: req.guild,
      resources: kaynaklar,
      resourcesError: kaynakHatasi,
      bot: botBilgisi,
      features: ozellikler.features,
      categories: ozellikler.categories,
      stats: sunucuIstatistikleri(guildId),
      activity: activity.listele(guildId, 8),
      fetchedAt: Date.now(),
    });
  }),
);

app.get(
  '/api/guilds/:guildId/resources',
  guildGerekli,
  as(async (req, res) => {
    const kaynaklar = await kaynaklariGetir(req.guildId, req.query.refresh === '1');
    res.json(kaynaklar);
  }),
);

app.get(
  '/api/guilds/:guildId/features',
  guildGerekli,
  as(async (req, res) => {
    res.json(featuresLib.ozellikleriGetir(req.guildId));
  }),
);

app.get(
  '/api/guilds/:guildId/features/:featureId',
  guildGerekli,
  as(async (req, res) => {
    res.json({ feature: featuresLib.ozellikGetir(req.params.featureId, req.guildId, true) });
  }),
);

app.patch(
  '/api/guilds/:guildId/features/:featureId',
  guildGerekli,
  as(async (req, res) => {
    const resources = await kaynaklariGetir(req.guildId).catch(() => null);
    const sonuc = featuresLib.ozellikGuncelle(req.params.featureId, req.guildId, req.body, resources);
    const kayit = activity.kaydet({
      guildId: req.guildId,
      action: sonuc.activity.action,
      feature: sonuc.activity.feature,
      detail: sonuc.activity.detail || `${sonuc.activity.feature} güncellendi.`,
    });
    res.json({ feature: sonuc.feature, activity: kayit });
  }),
);

app.get(
  '/api/guilds/:guildId/features/:featureId/items',
  guildGerekli,
  as(async (req, res) => {
    res.json(featuresLib.koleksiyonListele(req.params.featureId, req.guildId));
  }),
);

app.post(
  '/api/guilds/:guildId/features/:featureId/items',
  guildGerekli,
  as(async (req, res) => {
    const resources = await kaynaklariGetir(req.guildId).catch(() => null);
    const sonuc = featuresLib.koleksiyonOgeEkle(
      req.params.featureId,
      req.guildId,
      req.body,
      resources,
    );
    const kayit = activity.kaydet({
      guildId: req.guildId,
      action: 'create',
      feature: sonuc.activity.feature,
      detail: sonuc.activity.detail,
    });
    res.status(201).json({ item: sonuc.item, activity: kayit });
  }),
);

app.patch(
  '/api/guilds/:guildId/features/:featureId/items/:itemId',
  guildGerekli,
  as(async (req, res) => {
    const resources = await kaynaklariGetir(req.guildId).catch(() => null);
    const sonuc = featuresLib.koleksiyonOgeGuncelle(
      req.params.featureId,
      req.guildId,
      req.params.itemId,
      req.body,
      resources,
    );
    const kayit = activity.kaydet({
      guildId: req.guildId,
      action: 'update',
      feature: sonuc.activity.feature,
      detail: sonuc.activity.detail,
    });
    res.json({ item: sonuc.item, activity: kayit });
  }),
);

app.delete(
  '/api/guilds/:guildId/features/:featureId/items/:itemId',
  guildGerekli,
  as(async (req, res) => {
    const sonuc = featuresLib.koleksiyonOgeSil(
      req.params.featureId,
      req.guildId,
      req.params.itemId,
    );
    const kayit = activity.kaydet({
      guildId: req.guildId,
      action: 'delete',
      feature: sonuc.activity.feature,
      detail: sonuc.activity.detail,
    });
    res.json({ item: sonuc.item, activity: kayit });
  }),
);

app.post(
  '/api/guilds/:guildId/features/ticket/publish',
  guildGerekli,
  as(async (req, res) => {
    const sonuc = await featuresLib.ticketPaneliniYayinla(req.guildId, {
      discordIstek: discord.discordIstek,
    });
    const kayit = activity.kaydet({
      guildId: req.guildId,
      action: 'publish',
      feature: 'Ticket & Destek',
      detail: `Ticket paneli Discord’a yayınlandı (${sonuc.categoryCount} kategori).`,
    });
    res.json({ ...sonuc, activity: kayit });
  }),
);

app.get(
  '/api/guilds/:guildId/activity',
  guildGerekli,
  as(async (req, res) => {
    res.json({ items: activity.listele(req.guildId, req.query.limit) });
  }),
);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API uç noktası bulunamadı.' });
});

/* ------------------------------------------------------------------ */
/*  Sayfalar & statik dosyalar                                         */
/* ------------------------------------------------------------------ */

app.get('/', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.get('/giris', (req, res) => {
  const oturum = auth.istektenOturum(req);
  if (oturum?.tip === 'discord') return res.redirect(oauth.guvenliDonusYolu(req.query.next, '/panel'));
  if (oturum?.tip === 'sahip') return res.redirect('/panel');
  return res.sendFile(path.join(PUBLIC_DIR, 'giris.html'));
});

app.get('/panel', (req, res) => {
  if (!auth.istektenOturum(req)) return res.redirect('/giris?next=%2Fpanel');
  return res.sendFile(path.join(PUBLIC_DIR, 'panel.html'));
});

// Sahip paneli: adres hiçbir menüde/bağlantıda yer almaz, yalnızca sahip bilir.
app.get('/sahip', (req, res) => {
  const oturum = auth.istektenOturum(req);
  if (oturum?.tip === 'sahip') return res.sendFile(path.join(PUBLIC_DIR, 'panel.html'));
  return res.sendFile(path.join(PUBLIC_DIR, 'sahip-giris.html'));
});

// Sunucu sahipleri/yöneticiler için bot ekleme (yetkilendirme) sayfası.
app.get('/davet', (req, res) => {
  if (!auth.istektenOturum(req)) return res.redirect('/giris?next=%2Fdavet');
  return res.sendFile(path.join(PUBLIC_DIR, 'davet.html'));
});

app.use(
  express.static(PUBLIC_DIR, {
    index: false,
    maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
    etag: true,
  }),
);

app.use((req, res) => {
  if (req.method === 'GET' && req.accepts('html')) {
    return res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
  }
  return res.status(404).json({ error: 'Sayfa bulunamadı.' });
});

/* ------------------------------------------------------------------ */
/*  Hata yakalama                                                      */
/* ------------------------------------------------------------------ */

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  let status = Number(err.status || err.statusCode) || 500;
  let mesaj = 'Sunucuda beklenmeyen bir hata oluştu. Lütfen biraz sonra tekrar dene.';

  if (err.type === 'entity.parse.failed') {
    status = 400;
    mesaj = 'Gönderilen veri okunamadı. Lütfen tekrar dene.';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    mesaj = 'Gönderilen veri çok büyük.';
  } else if (err.name === 'HttpError' || err.name === 'DiscordApiError' || err.name === 'OAuthHata') {
    mesaj = err.message;
  } else if (err.code === 'SQLITE_CONSTRAINT' || err.code === 'SQLITE_ERROR') {
    status = 400;
    mesaj = 'Veritabanı işlemi tamamlanamadı. Seçimlerini kontrol edip tekrar dene.';
    console.error('[web] SQLite hatası:', err.message);
  } else if (status >= 400 && status < 500) {
    mesaj = err.message || 'İstek geçersiz.';
  }

  if (status >= 500) console.error('[web] hata:', err);
  if (req.path.startsWith('/api')) {
    return res.status(status).json({ error: mesaj });
  }
  return res.status(status).type('text/plain; charset=utf-8').send(mesaj);
});

/* ------------------------------------------------------------------ */
/*  Başlatma                                                           */
/* ------------------------------------------------------------------ */

function yapilandirmaKontrolEt() {
  const eksikler = [];
  if (!auth.panelSifresi()) eksikler.push('PANEL_PASSWORD');
  const secret = String(process.env.SESSION_SECRET || '').trim();
  if (!secret || secret.length < 32) eksikler.push('SESSION_SECRET (en az 32 karakter)');
  if (!String(process.env.TOKEN || '').trim()) eksikler.push('TOKEN');
  if (eksikler.length) {
    throw new Error(`Eksik ortam değişkenleri: ${eksikler.join(', ')}. .env dosyasını düzenleyin.`);
  }
}

if (require.main === module) {
  try {
    yapilandirmaKontrolEt();
  } catch (err) {
    console.error(`[web] Başlatma hatası: ${err.message}`);
    process.exit(1);
  }

  const server = app.listen(PORT, HOST, () => {
    const gosterim = HOST === '0.0.0.0' || HOST === '::' ? 'localhost' : HOST;
    console.log(`[web] Weston web sitesi ve paneli hazır: http://${gosterim}:${PORT}`);
    console.log(`[web] Sahip paneli: http://${gosterim}:${PORT}/sahip`);
    console.log(`[web] Yayın adresi (.env PUBLIC_URL): ${oauth.genelUrl()}`);
    if (oauth.yapilandirildiMi()) {
      console.log(`[web] Discord girişi hazır. Yönlendirme adresi: ${oauth.yonlendirmeAdresi()}`);
    } else {
      console.warn(`[web] Discord girişi henüz hazır değil. Eksik: ${oauth.eksikAyarlar().join(', ')}`);
      console.warn(`[web] Discord Developer Portal > OAuth2 > Redirects kısmına şunu ekle: ${oauth.yonlendirmeAdresi()}`);
    }
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[web] ${PORT} portu kullanımda. .env içindeki WEB_PORT değerini değiştirin.`);
    } else {
      console.error('[web] Sunucu hatası:', err.message);
    }
    process.exit(1);
  });

  const kapat = () => {
    server.close(() => {
      try {
        db.close();
      } catch {
        /* yok say */
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', kapat);
  process.on('SIGTERM', kapat);
}

module.exports = app;
