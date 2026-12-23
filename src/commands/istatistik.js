// src/commands/istatistik.js
const os = require('node:os');
const {
  SlashCommandBuilder,
  ButtonStyle,
  Team,
  version: djsVersion,
} = require('discord.js');
const { db } = require('../database');
const ui = require('../ui');

const MODUL = 'İstatistik';
const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;

function sureFormatla(ms) {
  const s = Math.max(0, Math.floor((ms || 0) / 1000));
  const gun = Math.floor(s / 86400);
  const saat = Math.floor((s % 86400) / 3600);
  const dk = Math.floor((s % 3600) / 60);
  const sn = s % 60;
  const parcalar = [];
  if (gun) parcalar.push(`${gun} gün`);
  if (saat) parcalar.push(`${saat} saat`);
  if (dk) parcalar.push(`${dk} dakika`);
  parcalar.push(`${sn} saniye`);
  return parcalar.join(', ');
}

const mb = (bayt) => (bayt / 1024 / 1024).toFixed(2);

function veritabaniGecikmesi() {
  try {
    const baslangic = process.hrtime.bigint();
    db.prepare('SELECT 1').get();
    return Number(process.hrtime.bigint() - baslangic) / 1e6;
  } catch {
    return 0;
  }
}

function platformFormatla() {
  const platform = os.platform();
  if (platform === 'win32') return `Windows ${E.windows}`;
  if (platform === 'linux') return 'Linux';
  if (platform === 'darwin') return 'macOS';
  return platform;
}

function modulVerileriGetir(sunucuId) {
  let aktifSes = 0;
  let acikTicket = 0;
  let toplamTicket = 0;
  let kategoriSayisi = 0;

  try {
    aktifSes = db.prepare('SELECT COUNT(*) AS c FROM temp_channels WHERE guild_id = ?').get(sunucuId).c;
  } catch {
    /* tablo yoksa 0 */
  }

  try {
    acikTicket = db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE guild_id = ? AND status = 'open'").get(sunucuId).c;
    toplamTicket = db.prepare('SELECT COUNT(*) AS c FROM tickets WHERE guild_id = ?').get(sunucuId).c;
    kategoriSayisi = db.prepare('SELECT COUNT(*) AS c FROM ticket_types WHERE guild_id = ?').get(sunucuId).c;
  } catch {
    /* tablo yoksa 0 */
  }

  return { aktifSes, acikTicket, toplamTicket, kategoriSayisi };
}

async function gelistiriciEtiketiGetir(client) {
  const ownerIds = [process.env.OWNER_ID, process.env.BOT_OWNER_ID]
    .filter(Boolean)
    .flatMap((v) => v.split(',').map((s) => s.trim()))
    .filter(Boolean);

  if (ownerIds.length > 0) return `<@${ownerIds[0]}>`;

  try {
    if (!client.application?.owner) await client.application?.fetch();
    const sahip = client.application?.owner;
    if (sahip instanceof Team) return `<@${sahip.ownerId}>`;
    if (sahip?.id) return `<@${sahip.id}>`;
  } catch {
    /* yok say */
  }
  return '**Mert**';
}

function tarihFormatla(timestamp) {
  return new Date(timestamp).toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function kartOlustur(etkilesim, apiMs, devreDisi = false) {
  const client = etkilesim.client;
  const wsMs = Number(client?.ws?.ping);
  const gosterilenPing = Number.isFinite(wsMs) && wsMs >= 0 ? `${Math.round(wsMs)} ms` : `${apiMs} ms`;
  const dbMs = veritabaniGecikmesi();

  const bellek = process.memoryUsage();
  const toplamRam = os.totalmem() || 1;
  const kullanilanRam = Math.max(0, toplamRam - os.freemem());
  const ramYuzde = ((kullanilanRam / toplamRam) * 100).toFixed(0);
  const cpuRaw = os.cpus()[0]?.model?.replace(/\(R\)|\(TM\)|Processor/gi, '').trim() ?? 'Bilinmiyor';
  const cpu = cpuRaw.length > 42 ? `${cpuRaw.slice(0, 41)}…` : cpuRaw;

  const toplamKullanici = client.guilds.cache.reduce((a, g) => a + (g.memberCount || 0), 0);
  const toplamKanal = client.channels.cache.size;
  const gelistirici = await gelistiriciEtiketiGetir(client);
  const moduller = modulVerileriGetir(etkilesim.guildId);

  const kurulusTs = Math.floor(client.user.createdTimestamp / 1000);
  const sonBaslatmaTs = Math.floor((client.readyTimestamp || Date.now()) / 1000);
  const guncelTs = Math.floor(Date.now() / 1000);

  return ui.kart({
    client,
    renk: ui.BRAND.color,
    baslik: `${E.weston} ${client.user.username} • Canlı Sistem & İstatistik Merkezi`,
    giris: `${E.developer} **Geliştirici:** ${gelistirici} • **Sunucu:** \`${etkilesim.guild?.name || 'Bilinmiyor'}\``,
    bolumler: [
      {
        baslik: `${E.genel} Genel Veriler`,
        cizgi: true,
        maddeler: [
          `• ${E.server} **Sunucular:** \`${client.guilds.cache.size.toLocaleString('tr-TR')}\` • ${E.member} **Kullanıcılar:** \`${toplamKullanici.toLocaleString('tr-TR')}\``,
          `• ${E.liste} **Kanallar:** \`${toplamKanal.toLocaleString('tr-TR')}\` • ${E.list} **Komutlar:** \`${client.commands?.size ?? 0}\``,
        ],
      },
      {
        baslik: `${E.surum} Sürümler & Çalışma Süresi`,
        cizgi: true,
        maddeler: [
          `• ${E.djs} **Discord.js:** \`v${djsVersion}\` • ${E.nodejs} **Node.js:** \`${process.version}\` • ${E.indir} **Veritabanı:** \`SQLite\``,
          `• ${E.zaman} **Uptime:** \`${sureFormatla(client.uptime)}\``,
          `• ${E.gecikme} **Ping:** \`${gosterilenPing}\` • ${E.ping} **API / DB:** \`${apiMs} ms\` • \`${dbMs.toFixed(2)} ms\``,
        ],
      },
      {
        baslik: `${E.ticket} Sunucu Modülleri`,
        cizgi: true,
        maddeler: [
          `• ${E.ticket} **Açık Ticket:** \`${moduller.acikTicket}\` • **Toplam Ticket:** \`${moduller.toplamTicket}\` • ${E.liste} **Kategori:** \`${moduller.kategoriSayisi}\``,
          `• ${E.ses} **Aktif Özel Ses Odası:** \`${moduller.aktifSes}\``,
        ],
      },
      {
        baslik: `${E.settings} Bellek ve Sistem`,
        cizgi: true,
        maddeler: [
          `• ${E.islemci} **İşletim Sistemi:** \`${platformFormatla()}\` • ${E.botserver} **İşlemci:** \`${cpu}\` (\`${os.cpus().length} Çekirdek\`)`,
          `• ${E.islemci} **RAM Kullanımı:** \`${mb(bellek.rss)} MB\` (**Heap:** \`${mb(bellek.heapUsed)} MB\`)`,
          `• ${E.search} **Sunucu RAM:** \`${(kullanilanRam / 1024 ** 3).toFixed(1)} / ${(toplamRam / 1024 ** 3).toFixed(1)} GB (%${ramYuzde})\``,
        ],
      },
      {
        baslik: `${E.kod} Bot Kuruluş & Oturum`,
        cizgi: true,
        maddeler: [
          `• ${E.tarih} **Bot Oluşturulma:** \`${tarihFormatla(client.user.createdTimestamp)}\` (<t:${kurulusTs}:R>)`,
          {
            metin: `• ${E.zaman} **Son Başlatma:** <t:${sonBaslatmaTs}:R> • **Son Güncelleme:** <t:${guncelTs}:R>`,
            buton: {
              customId: 'istatistik:yenile',
              label: 'Canlı Yenile',
              emoji: E.yenile,
              style: ButtonStyle.Secondary,
              disabled: devreDisi,
            },
          },
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });
}

async function istatistikEtkilesimIsle(etkilesim) {
  if (!etkilesim.isButton?.() || etkilesim.customId !== 'istatistik:yenile') return false;
  if (etkilesim.replied || etkilesim.deferred) return true;

  const t = Date.now();
  await etkilesim.deferUpdate().catch(() => {});
  const guncelApiMs = Math.max(1, Date.now() - t);
  const guncelKart = await kartOlustur(etkilesim, guncelApiMs, false);

  await etkilesim.editReply({
    components: [guncelKart],
    flags: V2,
  }).catch(() => {});

  return true;
}

module.exports = {
  category: 'sistem',
  etkilesimIsle: istatistikEtkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('istatistik')
    .setDescription(`${ui.BRAND.name} botunun canlı istatistiklerini, gecikme ve sistem bilgilerini gösterir`),

  async execute(etkilesim) {
    const baslangic = Date.now();
    await etkilesim.deferReply();
    let sonApiMs = Math.max(1, Date.now() - baslangic);

    const kart = await kartOlustur(etkilesim, sonApiMs, false);
    const mesaj = await etkilesim.editReply({
      components: [kart],
      flags: V2,
    });

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) =>
        i.message.id === mesaj.id &&
        i.customId === 'istatistik:yenile' &&
        i.user.id === etkilesim.user.id,
      time: 120_000,
    });

    toplayici.on('collect', async (i) => {
      if (i.replied || i.deferred) return;
      const t = Date.now();
      await i.deferUpdate().catch(() => {});
      sonApiMs = Math.max(1, Date.now() - t);
      const guncelKart = await kartOlustur(etkilesim, sonApiMs, false);
      await i.editReply({
        components: [guncelKart],
        flags: V2,
      }).catch(() => {});
    });

    toplayici.on('end', async () => {
      const pasifKart = await kartOlustur(etkilesim, sonApiMs, true).catch(() => null);
      if (pasifKart) {
        await etkilesim.editReply({
          components: [pasifKart],
          flags: V2,
        }).catch(() => {});
      }
    });
  },
};
