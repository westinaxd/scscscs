// src/commands/kripto.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const MODUL = 'Kripto';

const POPULER = [
  { id: 'bitcoin', sembol: 'BTC', ad: 'Bitcoin' },
  { id: 'ethereum', sembol: 'ETH', ad: 'Ethereum' },
  { id: 'solana', sembol: 'SOL', ad: 'Solana' },
  { id: 'binancecoin', sembol: 'BNB', ad: 'BNB' },
  { id: 'ripple', sembol: 'XRP', ad: 'XRP' },
  { id: 'dogecoin', sembol: 'DOGE', ad: 'Dogecoin' },
];

const KISALTMALAR = {
  btc: 'bitcoin',
  eth: 'ethereum',
  sol: 'solana',
  bnb: 'binancecoin',
  xrp: 'ripple',
  doge: 'dogecoin',
  ada: 'cardano',
  cardano: 'cardano',
  ltc: 'litecoin',
  litecoin: 'litecoin',
  trx: 'tron',
  tron: 'tron',
  link: 'chainlink',
  chainlink: 'chainlink',
  atom: 'cosmos',
  cosmos: 'cosmos',
  usdc: 'usdc',
  etc: 'ethereumclassic',
  ethereumclassic: 'ethereumclassic',
  avax: 'avalanche',
  avalanche: 'avalanche',
  usdt: 'tether',
  tether: 'tether',
  dot: 'polkadot',
  polkadot: 'polkadot',
  zec: 'zcash',
  zcash: 'zcash',
  okb: 'okb',
  shib: 'shiba-inu',
  pepe: 'pepe',
  matic: 'matic-network',
  pol: 'polygon-ecosystem-token',
};

function coinIkonu(coinId) {
  return E[coinId] || E.info;
}

function formatla(n, hane = 2) {
  if (n == null || Number.isNaN(Number(n))) return '-';
  const mutlak = Math.abs(Number(n));
  const hassasiyet = mutlak < 1 ? 6 : hane;
  return Number(n).toLocaleString('tr-TR', {
    minimumFractionDigits: Math.min(2, hassasiyet),
    maximumFractionDigits: hassasiyet,
  });
}

function degisimMetni(yuzde) {
  if (yuzde == null) return '`%0.00`';
  const ikon = yuzde >= 0 ? '🟢' : '🔴';
  const isaret = yuzde >= 0 ? '+' : '';
  return `${ikon} \`${isaret}${Number(yuzde).toFixed(2)}%\``;
}

async function coinFiyatiCek(coinId) {
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
    coinId,
  )}&vs_currencies=usd,try&include_24hr_change=true&include_market_cap=true`;

  const res = await fetch(url, { headers: { Accept: 'application/json' } }).catch(() => null);
  if (!res?.ok) throw new Error('CoinGecko servisine şu an ulaşılamıyor (Birazdan tekrar dene).');

  const data = await res.json();
  return data?.[coinId] || null;
}

async function coinIdBul(aranan) {
  const temiz = aranan.trim().toLowerCase();
  if (KISALTMALAR[temiz]) return { id: KISALTMALAR[temiz], etiket: temiz.toUpperCase() };

  const dogrudan = await coinFiyatiCek(temiz);
  if (dogrudan) return { id: temiz, etiket: temiz.toUpperCase(), veri: dogrudan };

  const searchUrl = `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(temiz)}`;
  const searchRes = await fetch(searchUrl, { headers: { Accept: 'application/json' } }).catch(() => null);
  if (!searchRes?.ok) return null;

  const searchData = await searchRes.json();
  const coinler = Array.isArray(searchData?.coins) ? searchData.coins : [];
  if (coinler.length === 0) return null;

  const eslesen =
    coinler.find((c) => String(c.symbol || '').toLowerCase() === temiz) || coinler[0];

  return {
    id: eslesen.id,
    etiket: `${eslesen.name} (${String(eslesen.symbol || '').toUpperCase()})`,
  };
}

async function kriptoKartOlustur(arananCoin = null) {
  if (arananCoin) {
    const bulunan = await coinIdBul(arananCoin);
    if (!bulunan) {
      throw new Error(`**${arananCoin}** bulunamadı. Coin adını veya sembolünü kontrol edip tekrar dene.`);
    }

    const info = bulunan.veri || (await coinFiyatiCek(bulunan.id));
    if (!info) {
      throw new Error(`**${bulunan.etiket}** için anlık fiyat verisi alınamadı.`);
    }

    const ikon = coinIkonu(bulunan.id);

    return ui.kart({
      baslik: `${ikon} Kripto • ${bulunan.etiket}`,
      giris: `**${bulunan.etiket}** için anlık piyasa verileri:`,
      bolumler: [
        {
          baslik: `${E.liste} Fiyat & Piyasa:`,
          cizgi: true,
          maddeler: [
            `• **USD Fiyatı:** \`$${formatla(info.usd)}\``,
            `• **TRY Fiyatı:** \`${formatla(info.try)} ₺\``,
            `• **24s Değişim:** ${degisimMetni(info.usd_24h_change)}`,
            `• **Piyasa Değeri:** \`$${formatla(info.usd_market_cap, 0)}\``,
          ],
        },
      ],
      altBilgi: `${ui.BRAND.footer} • ${MODUL} • CoinGecko`,
      bilesenSatirlari: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`kripto:yenile:${bulunan.id}`)
            .setLabel('Fiyatı Yenile')
            .setEmoji(E.yenile)
            .setStyle(ButtonStyle.Secondary),
        ),
      ],
    });
  }

  const ids = POPULER.map((c) => c.id).join(',');
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd,try&include_24hr_change=true`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } }).catch(() => null);
  if (!res?.ok) throw new Error('CoinGecko servisine şu an ulaşılamıyor (Birazdan tekrar dene).');

  const data = await res.json();
  const maddeler = POPULER.map((c) => {
    const ikon = coinIkonu(c.id);
    const info = data?.[c.id];
    if (!info) return `• ${ikon} **${c.sembol}** (${c.ad}): Veri yok`;
    return `• ${ikon} **${c.sembol}** — \`$${formatla(info.usd)}\` | \`${formatla(info.try)} ₺\` • ${degisimMetni(info.usd_24h_change)}`;
  });

  return ui.kart({
    baslik: `${E.bitcoin} Popüler Kripto Piyasası`,
    giris: 'Öne çıkan kripto paraların anlık USD / TRY fiyatları ve 24 saatlik değişimleri:\n*Herhangi bir coin için:* `/kripto coin: solana` veya `/kripto coin: cardano`',
    bolumler: [
      {
        baslik: `${E.liste} Canlı Liste:`,
        cizgi: true,
        maddeler,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • CoinGecko`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('kripto:yenile:tablo')
          .setLabel('Piyasayı Yenile')
          .setEmoji(E.yenile)
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  });
}

async function etkilesimIsle(i) {
  if (!i.customId?.startsWith('kripto:yenile:')) return false;

  const hedef = i.customId.split(':')[2];
  await i.deferUpdate().catch(() => {});

  try {
    const kart = hedef === 'tablo' ? await kriptoKartOlustur() : await kriptoKartOlustur(hedef);
    await i.editReply({ components: [kart], flags: V2 }).catch(() => {});
  } catch (err) {
    await i.followUp(ui.kartErr(MODUL, err.message)).catch(() => {});
  }
  return true;
}

module.exports = {
  category: 'kullanici',
  etkilesimOneki: 'kripto:',
  etkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('kripto')
    .setDescription('Canlı kripto para fiyatlarını ve 24 saatlik değişimlerini gösterir')
    .setDMPermission(false)
    .addStringOption((opt) =>
      opt.setName('coin').setDescription('Aranacak coin adı veya sembolü (Örn: btc, solana, cardano)').setRequired(false),
    ),

  async execute(etkilesim) {
    const coin = etkilesim.options.getString('coin');
    await etkilesim.deferReply();
    try {
      const kart = await kriptoKartOlustur(coin);
      return etkilesim.editReply({ components: [kart], flags: V2 });
    } catch (err) {
      return etkilesim.editReply(ui.kartErr(MODUL, err.message));
    }
  },
};
