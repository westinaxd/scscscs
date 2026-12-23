const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const { siralamaGetir } = require('../modules/inviteTracker');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Davet';
const V2 = ui.V2_FLAG;
const SAYFA_BOYUTU = 10;

const PERIYOTLAR = [
  { id: 'daily', etiket: 'Günlük', bosMesaj: 'Günlük dönemde 0\'dan fazla net daveti bulunan üye yok.' },
  { id: 'weekly', etiket: 'Haftalık', bosMesaj: 'Haftalık dönemde 0\'dan fazla net daveti bulunan üye yok.' },
  { id: 'monthly', etiket: 'Aylık', bosMesaj: 'Aylık dönemde 0\'dan fazla net daveti bulunan üye yok.' },
  { id: 'all', etiket: 'Tüm Zamanlar', bosMesaj: 'Tüm zamanlarda 0\'dan fazla net daveti bulunan üye yok.' },
];

function madalyaGetir(siraNo) {
  if (siraNo === 1) return '🥇';
  if (siraNo === 2) return '🥈';
  if (siraNo === 3) return '🥉';
  return `\`${siraNo}.\``;
}

function periyotButonlariOlustur(aktifPeriyot, panelId) {
  return PERIYOTLAR.map((p) =>
    new ButtonBuilder()
      .setCustomId(`topdavet:periyot:${p.id}:1:${panelId}`)
      .setLabel(p.etiket)
      .setStyle(p.id === aktifPeriyot ? ButtonStyle.Success : ButtonStyle.Secondary),
  );
}

function topDavetKartOlustur(guild, periyot, sayfa, panelId, devreDisi = false) {
  const periyotBilgi = PERIYOTLAR.find((p) => p.id === periyot) || PERIYOTLAR[3];
  const tumListe = siralamaGetir(guild.id, periyot); // 0 daveti olanlar listeye dahil edilmez
  const toplamSayfa = Math.max(1, Math.ceil(tumListe.length / SAYFA_BOYUTU));
  const aktifSayfa = Math.min(Math.max(1, sayfa), toplamSayfa);

  const baslangicIdx = (aktifSayfa - 1) * SAYFA_BOYUTU;
  const sayfaKayitlari = tumListe.slice(baslangicIdx, baslangicIdx + SAYFA_BOYUTU);

  const maddeler =
    sayfaKayitlari.length === 0
      ? [`*${periyotBilgi.bosMesaj}*`]
      : sayfaKayitlari.map((k, i) => {
          const siraNo = baslangicIdx + i + 1;
          const bonusMetni = k.bonus ? ` • Bonus: \`${k.bonus > 0 ? `+${k.bonus}` : k.bonus}\`` : '';
          return `${madalyaGetir(siraNo)} <@${k.userId}> — **${k.net}** net davet *(Geçerli: \`${k.gecerli}\` • Ayrılan: \`${k.ayrilan}\` • Sahte: \`${k.sahte}\`${bonusMetni})*`;
        });

  const periyotSatiri = new ActionRowBuilder().addComponents(
    periyotButonlariOlustur(periyot, panelId).map((btn) => btn.setDisabled(devreDisi)),
  );

  const sayfaButonlari = [];
  const baslangicSayfa = Math.max(1, aktifSayfa - 2);
  const bitisSayfa = Math.min(toplamSayfa, baslangicSayfa + 4);

  sayfaButonlari.push(
    new ButtonBuilder()
      .setCustomId(`topdavet:onceki:${periyot}:${aktifSayfa}:${panelId}`)
      .setLabel('◀')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi || aktifSayfa <= 1),
  );

  for (let p = baslangicSayfa; p <= bitisSayfa; p++) {
    sayfaButonlari.push(
      new ButtonBuilder()
        .setCustomId(`topdavet:sayfa:${periyot}:${p}:${panelId}`)
        .setLabel(`Sayfa ${p}`)
        .setStyle(p === aktifSayfa ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(devreDisi || p === aktifSayfa),
    );
  }

  sayfaButonlari.push(
    new ButtonBuilder()
      .setCustomId(`topdavet:sonraki:${periyot}:${aktifSayfa}:${panelId}`)
      .setLabel('▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi || aktifSayfa >= toplamSayfa),
  );

  const sayfaSatiri = new ActionRowBuilder().addComponents(sayfaButonlari.slice(0, 5));

  return ui.kart({
    baslik: `${E.link} ${guild.name} • En Çok Davet Edenler (${periyotBilgi.etiket})`,
    giris: `Hiç kimseyi davet etmeyen kişiler listeye alınmaz. • **Sayfa ${aktifSayfa} / ${toplamSayfa}** (Listelenen \`${tumListe.length}\` kişi)`,
    bolumler: [
      {
        baslik: `${E.liste} Sıralama:`,
        cizgi: true,
        maddeler,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [periyotSatiri, sayfaSatiri],
  });
}

module.exports = {
  category: 'topluluk',
  data: new SlashCommandBuilder()
    .setName('topdavet')
    .setDescription('Günlük, haftalık, aylık ve tüm zamanlar davet sıralamasını gösterir')
    .setDMPermission(false)
    .addStringOption((opt) =>
      opt
        .setName('donem')
        .setDescription('Sıralama dönemini seç')
        .addChoices(
          { name: 'Günlük', value: 'daily' },
          { name: 'Haftalık', value: 'weekly' },
          { name: 'Aylık', value: 'monthly' },
          { name: 'Tüm Zamanlar', value: 'all' },
        ),
    ),

  async execute(etkilesim) {
    let periyot = etkilesim.options.getString('donem') || 'all';
    let sayfa = 1;
    const panelId = etkilesim.id;

    const yanit = await etkilesim.reply({
      components: [topDavetKartOlustur(etkilesim.guild, periyot, sayfa, panelId)],
      flags: V2,
      withResponse: true,
    });

    const mesaj = yanit.resource?.message || (await etkilesim.fetchReply());
    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.user.id === etkilesim.user.id && i.customId.endsWith(`:${panelId}`),
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        const [, aksiyon, gelenPeriyot, gelenSayfa] = i.customId.split(':');
        if (aksiyon === 'periyot') {
          periyot = gelenPeriyot || 'all';
          sayfa = 1;
        } else if (aksiyon === 'sayfa') {
          periyot = gelenPeriyot || periyot;
          sayfa = Number.parseInt(gelenSayfa, 10) || 1;
        } else if (aksiyon === 'onceki') {
          periyot = gelenPeriyot || periyot;
          sayfa = Math.max(1, (Number.parseInt(gelenSayfa, 10) || 1) - 1);
        } else if (aksiyon === 'sonraki') {
          periyot = gelenPeriyot || periyot;
          sayfa = (Number.parseInt(gelenSayfa, 10) || 1) + 1;
        }

        await i.update({
          components: [topDavetKartOlustur(etkilesim.guild, periyot, sayfa, panelId)],
          flags: V2,
        });
      } catch (err) {
        console.error('[topdavet] hata:', err);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim
          .editReply({
            components: [topDavetKartOlustur(etkilesim.guild, periyot, sayfa, panelId, true)],
            flags: V2,
          })
          .catch(() => {});
      }
    });
  },
};