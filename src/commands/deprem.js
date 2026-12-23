// src/commands/deprem.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const MODUL = 'Deprem';

function siddetIkonu(mag) {
  const m = Number(mag);
  if (m >= 5.0) return E.reddot;
  if (m >= 4.0) return E.orangedot;
  if (m >= 3.0) return E.yellowdot;
  return E.greendot;
}

async function depremleriCek() {
  const res = await fetch('https://api.orhanaydogdu.com.tr/deprem/kandilli/live?limit=50').catch(() => null);
  if (!res?.ok) throw new Error('Kandilli deprem servisine şu an ulaşılamıyor.');

  const data = await res.json();
  if (!data?.status || !Array.isArray(data?.result)) {
    throw new Error('Deprem verileri okunamadı.');
  }
  return data.result;
}

async function depremKartiOlustur(filtre = 'son10') {
  const tum = await depremleriCek();

  let filtrelenmis = tum;
  let filtreBaslik = 'Son 10 Deprem';

  if (filtre === '3plus') {
    filtrelenmis = tum.filter((d) => Number(d.mag) >= 3.0);
    filtreBaslik = 'Büyüklük ≥ 3.0';
  } else if (filtre === '4plus') {
    filtrelenmis = tum.filter((d) => Number(d.mag) >= 4.0);
    filtreBaslik = 'Büyüklük ≥ 4.0';
      } else if (filtre === '5plus') {
    filtrelenmis = tum.filter((d) => Number(d.mag) >= 5.0);
    filtreBaslik = 'Büyüklük ≥ 5.0';
  }

  const liste = filtrelenmis.slice(0, 10);
  const maddeler =
    liste.length === 0
      ? ['• *Bu filtreye uygun yakın zamanlı deprem kaydı bulunamadı.*']
      : liste.map((d) => {
          const ikon = siddetIkonu(d.mag);
          const saat = d.date_time || d.date || '';
          return `• ${ikon} **\`${Number(d.mag).toFixed(1)}\`** — **${d.title}**\n  ↳ Derinlik: \`${d.depth} km\` • Zaman: \`${saat}\``;
        });

  const menu = new StringSelectMenuBuilder()
    .setCustomId('deprem:filtre')
    .setPlaceholder('Filtre seç...')
    .addOptions([
      { label: 'Son 10 Deprem', value: 'son10', emoji: E.liste, default: filtre === 'son10' },
      { label: 'Büyüklük ≥ 3.0', value: '3plus', emoji: E.yellowdot, default: filtre === '3plus' },
      { label: 'Büyüklük ≥ 4.0', value: '4plus', emoji: E.orangedot, default: filtre === '4plus' },
      { label: 'Büyüklük ≥ 5.0', value: '5plus', emoji: E.reddot, default: filtre === '5plus' },
    ]);

  const yenileSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`deprem:yenile:${filtre}`)
      .setLabel('Listeyi Yenile')
      .setEmoji(E.yenile)
      .setStyle(ButtonStyle.Secondary),
  );

  return ui.kart({
    baslik: `${E.pulse} Kandilli • Son Depremler (${filtreBaslik})`,
    giris: 'Türkiye ve çevresindeki anlık deprem kayıtları:',
    bolumler: [
      {
        baslik: `${E.liste} Kayıtlar (${liste.length}):`,
        cizgi: true,
        maddeler,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • Kandilli Rasathanesi`,
    bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), yenileSatiri],
  });
}

async function etkilesimIsle(i) {
  if (!i.customId?.startsWith('deprem:')) return false;

  let filtre = 'son10';
  if (i.isStringSelectMenu() && i.customId === 'deprem:filtre') {
    filtre = i.values[0];
  } else if (i.isButton() && i.customId.startsWith('deprem:yenile:')) {
    filtre = i.customId.split(':')[2] || 'son10';
  } else {
    return false;
  }

  await i.deferUpdate().catch(() => {});
  try {
    const kart = await depremKartiOlustur(filtre);
    await i.editReply({ components: [kart], flags: V2 }).catch(() => {});
  } catch (err) {
    await i.followUp(ui.kartErr(MODUL, err.message)).catch(() => {});
  }
  return true;
}

module.exports = {
  category: 'kullanici',
  etkilesimOneki: 'deprem:',
  etkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('deprem')
    .setDescription('Türkiye’deki anlık son depremleri Kandilli verisiyle listeler')
    .setDMPermission(false),

  async execute(etkilesim) {
    await etkilesim.deferReply();
    try {
      const kart = await depremKartiOlustur('son10');
      return etkilesim.editReply({ components: [kart], flags: V2 });
    } catch (err) {
      return etkilesim.editReply(ui.kartErr(MODUL, err.message));
    }
  },
};
