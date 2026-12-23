const fs = require('node:fs');
const path = require('node:path');
const { Events, ActivityType } = require('discord.js');
const tempvoice = require('../modules/tempvoice');
const { sureliBanKontrolunuBaslat } = require('../commands/ban');
const { sureliMuteKontrolunuBaslat } = require('../commands/mute');
const {
  baslatOtomatikRaporlama,
} = require('../modules/memberManagement/reportService');
const {
  botAktifOlduBildir,
  pm2VeSurecDinleyicileriniBagla,
} = require('../modules/statusManager');

// Seçtiğin durum kanalının ID'sini buraya gir veya .env içine STATUS_CHANNEL_ID ekle
const DURUM_KANAL_ID = process.env.STATUS_CHANNEL_ID || 'KANAL_ID_BURAYA';
const KALP_ATISI_DOSYASI = path.join(__dirname, '..', '..', '.data', 'bot-heartbeat.json');

function kalpAtisiYaz(client) {
  try {
    fs.mkdirSync(path.dirname(KALP_ATISI_DOSYASI), { recursive: true });
    fs.writeFileSync(
      KALP_ATISI_DOSYASI,
      JSON.stringify({
        updatedAt: Date.now(),
        id: client.user.id,
        tag: client.user.tag,
        ping: Number.isFinite(client.ws.ping) ? client.ws.ping : -1,
        guildCount: client.guilds.cache.size,
        uptimeSec: Math.floor(process.uptime()),
        rssMb: Math.round(process.memoryUsage().rss / 1048576),
      }),
      'utf8',
    );
  } catch (err) {
    console.error('[heartbeat] Durum dosyası yazılamadı:', err.message);
  }
}

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`✅ ${client.user.tag} çevrimiçi!`);

    kalpAtisiYaz(client);
    const kalpInterval = setInterval(() => kalpAtisiYaz(client), 15_000);
    kalpInterval.unref?.();

    // Başlangıç temizliği ve süreli ceza zamanlayıcıları
    await tempvoice.cleanupOnStart(client);
    sureliBanKontrolunuBaslat(client);
    sureliMuteKontrolunuBaslat(client);

    // Otomatik istatistik raporlama
    baslatOtomatikRaporlama(client);

    // Dinamik Özel Durum (Custom Status) döngüsü
    const durumlar = () => {
      const toplamUye = client.guilds.cache.reduce(
        (a, g) => a + g.memberCount,
        0
      );

      return [
        'developed by westina',
        // `${toplamUye.toLocaleString('tr-TR')} kullanıcıya hizmet veriyor`,
        '14.692 kullanıcıya hizmet veriyor',
        `${client.guilds.cache.size} sunucuya hizmet veriyor`,
      ];
    };

    let sira = 0;

    const durumuGuncelle = () => {
      const liste = durumlar();
      const metin = liste[sira % liste.length];

      client.user.setPresence({
        status: 'dnd',
        activities: [
          {
            name: 'custom',
            type: ActivityType.Custom,
            state: metin,
          },
        ],
      });

      sira++;
    };

    durumuGuncelle();
    const durumInterval = setInterval(durumuGuncelle, 10_000);
    durumInterval.unref?.();

    // PM2 restart / kapanma sinyalleri ve aktif oldu kartı
    pm2VeSurecDinleyicileriniBagla(client, DURUM_KANAL_ID);
    await botAktifOlduBildir(client, DURUM_KANAL_ID);
  },
};
