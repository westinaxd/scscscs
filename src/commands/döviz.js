// src/commands/döviz.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const MODUL = 'Döviz';

const ANA_BIRIMLER = [
  { kod: 'USD', ad: 'Amerikan Doları', emoji: '🇺🇸' },
  { kod: 'EUR', ad: 'Euro', emoji: '🇪🇺' },
  { kod: 'GBP', ad: 'İngiliz Sterlini', emoji: '🇬🇧' },
  { kod: 'CHF', ad: 'İsviçre Frangı', emoji: '🇨🇭' },
  { kod: 'CAD', ad: 'Kanada Doları', emoji: '🇨🇦' },
  { kod: 'AUD', ad: 'Avustralya Doları', emoji: '🇦🇺' },
  { kod: 'JPY', ad: 'Japon Yeni', emoji: '🇯🇵' },
];

function sayiFormatla(n, hane = 2) {
  return Number(n).toLocaleString('tr-TR', {
    minimumFractionDigits: hane,
    maximumFractionDigits: hane,
  });
}

async function kurlariCek(baz = 'TRY') {
  const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(baz)}`).catch(() => null);
  if (!res?.ok) throw new Error('Döviz servisine şu an ulaşılamıyor.');
  const data = await res.json();
  if (data?.result !== 'success' || !data?.rates) throw new Error('Kur verileri alınamadı.');
  return data.rates;
}

async function dovizKartOlustur(miktar, birim) {
  if (miktar && birim) {
    const oranlar = await kurlariCek(birim);
    const tl = miktar * (oranlar.TRY || 0);
    const usd = miktar * (oranlar.USD || 0);
    const eur = miktar * (oranlar.EUR || 0);
    const gbp = miktar * (oranlar.GBP || 0);

    return ui.kart({
      baslik: `${E.trade} Döviz Çevirici • ${sayiFormatla(miktar)} ${birim}`,
      giris: `**${sayiFormatla(miktar)} ${birim}** tutarının anlık piyasa karşılıkları:`,
      bolumler: [
        {
          baslik: `${E.liste} Dönüşüm Sonuçları:`,
          cizgi: true,
          maddeler: [
            `• 🇹🇷 **TRY:** \`${sayiFormatla(tl)} ₺\``,
            `• 🇺🇸 **USD:** \`${sayiFormatla(usd)} $\``,
            `• 🇪🇺 **EUR:** \`${sayiFormatla(eur)} €\``,
            `• 🇬🇧 **GBP:** \`${sayiFormatla(gbp)} £\``,
          ],
        },
      ],
      altBilgi: `${ui.BRAND.footer} • ${MODUL} • Anlık Kur`,
      bilesenSatirlari: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`doviz:yenile:${miktar}:${birim}`)
            .setLabel('Kuru Yenile')
            .setEmoji(E.yenile)
            .setStyle(ButtonStyle.Secondary),
        ),
      ],
    });
  }

  const oranlar = await kurlariCek('TRY');
  const maddeler = ANA_BIRIMLER.map((b) => {
    const tlKarsiligi = oranlar[b.kod] ? 1 / oranlar[b.kod] : 0;
    return `• ${b.emoji} **1 ${b.kod}** (${b.ad}): \`${sayiFormatla(tlKarsiligi, 4)} ₺\``;
  });

  return ui.kart({
    baslik: `${E.trade} Anlık Döviz Kurları (TRY)`,
    giris: 'Piyasadaki ana para birimlerinin güncel Türk Lirası karşılıkları:\n*Özel hesaplama için:* `/döviz miktar: 100 birim: USD`',
    bolumler: [
      {
        baslik: `${E.liste} Güncel Tablo:`,
        cizgi: true,
        maddeler,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • Anlık Kur`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('doviz:yenile:tablo')
          .setLabel('Kurları Yenile')
          .setEmoji(E.yenile)
          .setStyle(ButtonStyle.Secondary),
      ),
    ],
  });
}

async function etkilesimIsle(i) {
  if (!i.customId?.startsWith('doviz:yenile:')) return false;

  const parcalar = i.customId.split(':');
  await i.deferUpdate().catch(() => {});

  try {
    const kart =
      parcalar[2] === 'tablo'
        ? await dovizKartOlustur()
        : await dovizKartOlustur(Number(parcalar[2]), parcalar[3]);

    await i.editReply({ components: [kart], flags: V2 }).catch(() => {});
  } catch (err) {
    await i.followUp(ui.kartErr(MODUL, err.message)).catch(() => {});
  }
  return true;
}

module.exports = {
  category: 'kullanici',
  etkilesimOneki: 'doviz:',
  etkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('döviz')
    .setDescription('Anlık döviz kurlarını gösterir veya para birimi dönüştürür')
    .setDMPermission(false)
    .addNumberOption((opt) =>
      opt.setName('miktar').setDescription('Çevrilecek miktar (Örn: 100)').setRequired(false).setMinValue(0.01),
    )
    .addStringOption((opt) =>
      opt
        .setName('birim')
        .setDescription('Para birimi')
        .setRequired(false)
        .addChoices(...ANA_BIRIMLER.map((b) => ({ name: `${b.emoji} ${b.kod} - ${b.ad}`, value: b.kod }))),
    ),

  async execute(etkilesim) {
    const miktar = etkilesim.options.getNumber('miktar');
    const birim = etkilesim.options.getString('birim') || 'USD';

    await etkilesim.deferReply();
    try {
      const kart = await dovizKartOlustur(miktar, miktar ? birim : null);
      return etkilesim.editReply({ components: [kart], flags: V2 });
    } catch (err) {
      return etkilesim.editReply(ui.kartErr(MODUL, err.message));
    }
  },
};
