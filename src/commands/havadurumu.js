// src/commands/havadurumu.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const MODUL = 'Hava Durumu';

const WMO_ACIKLAMA = {
  0: '☀️ Açık / Güneşli',
  1: '🌤️ Çoğunlukla Açık',
  2: '⛅ Parçalı Bulutlu',
  3: '☁️ Kapalı / Bulutlu',
  45: '🌫️ Sisli',
  48: '🌫️ Kırağılı Sis',
  51: '🌦️ Hafif Çiseleme',
  53: '🌦️ Orta Çiseleme',
  55: '🌧️ Yoğun Çiseleme',
  61: '🌧️ Hafif Yağmurlu',
  63: '🌧️ Orta Yağmurlu',
  65: '🌧️ Şiddetli Yağmurlu',
  71: '🌨️ Hafif Kar Yağışlı',
  73: '🌨️ Orta Kar Yağışlı',
  75: '❄️ Yoğun Kar Yağışlı',
  80: '🌦️ Hafif Sağanak',
  81: '🌧️ Orta Sağanak',
  82: '⛈️ Şiddetli Sağanak',
  95: '⛈️ Gök Gürültülü Fırtına',
  96: '⛈️ Dolu & Fırtına',
  99: '⛈️ Şiddetli Dolu & Fırtına',
};

async function havaKartiOlustur(sehirAdi) {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    sehirAdi,
  )}&count=1&language=tr&format=json`;
  const geoRes = await fetch(geoUrl).catch(() => null);
  if (!geoRes?.ok) throw new Error('Konum servisine şu an ulaşılamıyor.');

  const geoData = await geoRes.json();
  const yer = geoData?.results?.[0];
  if (!yer) throw new Error(`**${sehirAdi}** adında bir şehir bulunamadı.`);

  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${yer.latitude}&longitude=${yer.longitude}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=3`;

  const wRes = await fetch(weatherUrl).catch(() => null);
  if (!wRes?.ok) throw new Error('Hava durumu verileri alınamadı.');

  const wData = await wRes.json();
  const simdi = wData.current;
  const gunluk = wData.daily;

  const durumMetni = WMO_ACIKLAMA[simdi.weather_code] || '🌤️ Bilinmeyen';

  const ucGunSatirlari = (gunluk.time || []).slice(0, 3).map((tarih, idx) => {
    const [, ay, gun] = tarih.split('-');
    const ikon = WMO_ACIKLAMA[gunluk.weather_code[idx]] || '🌤️';
    return `• \`${gun}.${ay}\` — ${ikon} • En Düşük: \`${Math.round(gunluk.temperature_2m_min[idx])}°C\` / En Yüksek: \`${Math.round(gunluk.temperature_2m_max[idx])}°C\``;
  });

  const bolge = [yer.name, yer.admin1, yer.country].filter(Boolean).join(', ');

  return ui.kart({
    baslik: `${E.info} Hava Durumu • ${yer.name}`,
    giris: `**${bolge}** için anlık ve 3 günlük hava tahmini:`,
    bolumler: [
      {
        baslik: `${E.liste} Anlık Durum:`,
        cizgi: true,
        maddeler: [
          `• **Durum:** ${durumMetni}`,
          `• **Sıcaklık:** \`${simdi.temperature_2m}°C\` (Hissedilen: \`${simdi.apparent_temperature}°C\`)`,
          `• **Nem:** \`%${simdi.relative_humidity_2m}\` • **Rüzgar:** \`${simdi.wind_speed_10m} km/s\``,
        ],
      },
      {
        baslik: `${E.zaman} 3 Günlük Tahmin:`,
        cizgi: true,
        maddeler: ucGunSatirlari,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • Open-Meteo`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`havadurumu:yenile:${encodeURIComponent(sehirAdi).slice(0, 70)}`)
          .setLabel('Yenile')
          .setEmoji(E.yenile)
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  });
}

async function etkilesimIsle(i) {
  if (!i.customId?.startsWith('havadurumu:yenile:')) return false;

  const sehir = decodeURIComponent(i.customId.slice('havadurumu:yenile:'.length));
  await i.deferUpdate().catch(() => {});

  try {
    const kart = await havaKartiOlustur(sehir);
    await i.editReply({ components: [kart], flags: V2 }).catch(() => {});
  } catch (err) {
    await i.followUp(ui.kartErr(MODUL, err.message)).catch(() => {});
  }
  return true;
}

module.exports = {
  category: 'kullanici',
  etkilesimOneki: 'havadurumu:',
  etkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('havadurumu')
    .setDescription('İstediğin şehrin anlık hava durumunu ve 3 günlük tahminini gösterir')
    .setDMPermission(false)
    .addStringOption((opt) =>
      opt.setName('şehir').setDescription('Hava durumu bakılacak şehir (Örn: Isparta, İstanbul)').setRequired(true),
    ),

  async execute(etkilesim) {
    const sehir = etkilesim.options.getString('şehir').trim();
    await etkilesim.deferReply();
    try {
      const kart = await havaKartiOlustur(sehir);
      return etkilesim.editReply({ components: [kart], flags: V2 });
    } catch (err) {
      return etkilesim.editReply(ui.kartErr(MODUL, err.message));
    }
  },
};
