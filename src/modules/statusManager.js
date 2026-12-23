// src/modules/statusManager.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const MODUL = 'Durum';

const VERI_KLASORU = path.resolve(process.cwd(), '.data');
const DURUM_DOSYASI = path.join(VERI_KLASORU, 'statusState.json');

let aktifKanalId = process.env.STATUS_CHANNEL_ID ? String(process.env.STATUS_CHANNEL_ID).trim() : null;
let bagliClient = null;
let kapatmaBasladi = false;

function sureFormatla(ms) {
  const toplamSn = Math.max(0, Math.floor((ms || 0) / 1000));
  const saat = Math.floor(toplamSn / 3600);
  const dk = Math.floor((toplamSn % 3600) / 60);
  const sn = toplamSn % 60;
  const salise = Math.max(0, Math.floor(((ms || 0) % 1000) / 100));

  const parcalar = [];
  if (saat > 0) parcalar.push(`${saat} saat`);
  if (dk > 0) parcalar.push(`${dk} dakika`);
  if (sn > 0 || parcalar.length === 0) {
    parcalar.push(saat === 0 && dk === 0 ? `${sn}.${salise} saniye` : `${sn} saniye`);
  }
  return parcalar.join(', ');
}

function durumDosyasiniOku() {
  try {
    if (!fs.existsSync(DURUM_DOSYASI)) return {};
    const ham = fs.readFileSync(DURUM_DOSYASI, 'utf8');
    return JSON.parse(ham || '{}');
  } catch {
    return {};
  }
}

function durumDosyasinaYaz(veri) {
  try {
    fs.mkdirSync(VERI_KLASORU, { recursive: true });
    fs.writeFileSync(DURUM_DOSYASI, JSON.stringify(veri, null, 2), 'utf8');
  } catch (err) {
    console.error('[status:yazmaHatasi]', err);
  }
}

function statusKanaliniAyarla(kanalId) {
  aktifKanalId = kanalId ? String(kanalId).trim() : null;
  const mevcut = durumDosyasiniOku();
  durumDosyasinaYaz({
    ...mevcut,
    channelId: aktifKanalId,
  });
  return aktifKanalId;
}

function statusKanaliniGetir() {
  if (aktifKanalId) return aktifKanalId;
  const kayitli = durumDosyasiniOku();
  if (kayitli.channelId) {
    aktifKanalId = String(kayitli.channelId).trim();
    return aktifKanalId;
  }
  return null;
}

async function kanalBul(client, kanalId) {
  if (!client || !kanalId) return null;
  const onbellek = client.channels?.cache?.get(kanalId);
  if (onbellek) return onbellek;
  return client.channels?.fetch?.(kanalId).catch(() => null);
}

async function statusKartGonder(client, secenekler, ozelKanalId = null) {
  const hedefKanalId = ozelKanalId || statusKanaliniGetir();
  if (!hedefKanalId || !client) return null;

  const kanal = await kanalBul(client, hedefKanalId);
  if (!kanal || typeof kanal.send !== 'function') return null;

  const kart = ui.kart({
    client,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    ...secenekler,
  });

  return kanal
    .send({
      components: [kart],
      flags: V2,
    })
    .catch((err) => {
      console.error('[status:gonderimHatasi]', err);
      return null;
    });
}

async function botAktifOlduBildir(client, ozelKanalId = null) {
  const simdi = Date.now();
  const kayitli = durumDosyasiniOku();
  const referansTs = kayitli.restartAt || kayitli.shutdownAt || null;
  const kesintiSuresiMs = referansTs && simdi >= referansTs ? simdi - referansTs : null;
  const aktifSureMs = Math.max(50, Math.round(process.uptime() * 1000));

  let acilisModu = 'İlk / Temiz Başlatma';
  if (kesintiSuresiMs !== null) {
    acilisModu = kayitli.cleanShutdown ? 'Yeniden Başlatma' : 'Beklenmedik Kapanma';
  } else if (kayitli.lastReadyAt) {
    acilisModu = 'Yeniden Başlatma';
  }

  const sunucuSayisi = client.guilds?.cache?.size ?? 0;
  const ping = client.ws?.ping >= 0 ? `${Math.round(client.ws.ping)}ms` : 'Ölçülüyor';
  const ramMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
  const unixSimdi = Math.floor(simdi / 1000);

  durumDosyasinaYaz({
    ...kayitli,
    channelId: ozelKanalId || statusKanaliniGetir(),
    lastReadyAt: simdi,
    restartAt: null,
    shutdownAt: null,
    cleanShutdown: false,
  });

  return statusKartGonder(
    client,
    {
      renk: ui.BRAND.ok,
      baslik: `${E.yesil07} ${ui.BRAND.name} Aktif Oldu`,
      giris: `${E.greendot} Bot başarıyla başlatıldı ve tüm sistemler hazır.`,
      bolumler: [
        {
          baslik: `${E.info_2} Başlatma & Sistem Bilgileri`,
          cizgi: true,
          maddeler: [
            `• ${E.mod} **Başlatma Modu:** \`${acilisModu}\``,
            kesintiSuresiMs !== null
              ? `• ${E.sleeptime} **Kesinti Süresi:** \`${sureFormatla(kesintiSuresiMs)}\``
              : `• ${E.uptime} **Aktif Olma Süresi:** \`${sureFormatla(aktifSureMs)}\``,
            `• ${E.gecikme} **Gecikme:** \`${ping}\` • ${E.server} **Sunucu:** \`${sunucuSayisi}\``,
            `• ${E.islemci} **Bellek (RSS):** \`${ramMb} MB\` • ${E.nodejs} **Node:** \`${process.version}\``,
            `• ${E.zaman} **Aktiflik Zamanı:** <t:${unixSimdi}:T> (<t:${unixSimdi}:R>)`,
          ],
        },
      ],
    },
    ozelKanalId,
  );
}

async function yenidenBaslatiliyorBildir(client, sebep = 'PM2 Restart / Kapanış', ozelKanalId = null) {
  const simdi = Date.now();
  const kayitli = durumDosyasiniOku();
  const kanalId = ozelKanalId || statusKanaliniGetir();

  durumDosyasinaYaz({
    ...kayitli,
    channelId: kanalId,
    restartAt: simdi,
    shutdownAt: simdi,
    cleanShutdown: true,
  });

  if (!client || !kanalId) return null;

  const uptimeMetni = client.uptime ? sureFormatla(client.uptime) : 'Bilinmiyor';
  const hostAdi = os.hostname();

  return statusKartGonder(
    client,
    {
      renk: ui.BRAND.warn,
      baslik: `${E.yenile} Bot Yeniden Başlatılıyor`,
      giris: `${E.yellowdot} **${ui.BRAND.name}** için kapanma / yeniden başlatma sinyali alındı.`,
      bolumler: [
        {
          baslik: `${E.info} Kapanış Detayları`,
          cizgi: true,
          maddeler: [
            `• ${E.settings} **Sebep:** \`${sebep}\``,
            `• ${E.zaman} **Önceki Çalışma Süresi:** \`${uptimeMetni}\``,
            `• ${E.botserver} **Sunucu / Host:** \`${hostAdi}\``,
          ],
        },
      ],
    },
    kanalId,
  );
}

function pm2VeSurecDinleyicileriniBagla(client, ozelKanalId = null) {
  bagliClient = client || bagliClient;
  if (ozelKanalId) {
    statusKanaliniAyarla(ozelKanalId);
  }

  if (pm2VeSurecDinleyicileriniBagla._baglandi) return;
  pm2VeSurecDinleyicileriniBagla._baglandi = true;

  const guvenliKapat = async (sinyal, sebep) => {
    if (kapatmaBasladi) return;
    kapatmaBasladi = true;

    try {
      const aktifYanit = Promise.race([
        yenidenBaslatiliyorBildir(bagliClient, sebep),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
      await aktifYanit;
    } catch {
      // Kapanış sırasında hata çıkarsa süreci kilitleme
    } finally {
      if (sinyal !== 'EXIT') {
        process.exit(0);
      }
    }
  };

  process.on('SIGTERM', () => guvenliKapat('SIGTERM', 'PM2 Restart / SIGTERM'));
  process.on('SIGINT', () => guvenliKapat('SIGINT', 'Manuel Kapanma / SIGINT'));
  process.on('message', (msg) => {
    if (msg === 'shutdown' || msg?.type === 'shutdown') {
      guvenliKapat('SHUTDOWN', 'PM2 Shutdown Mesajı');
    }
  });
}

module.exports = {
  statusKanaliniAyarla,
  statusKanaliniGetir,
  statusKartGonder,
  botAktifOlduBildir,
  yenidenBaslatiliyorBildir,
  pm2VeSurecDinleyicileriniBagla,
};
