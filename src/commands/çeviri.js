// src/commands/çeviri.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const GIZLI = MessageFlags.Ephemeral;
const MODUL = 'Çeviri';

const DILLER = [
  { label: 'Türkçe', value: 'tr', emoji: '🇹🇷' },
  { label: 'İngilizce', value: 'en', emoji: '🇬🇧' },
  { label: 'Almanca', value: 'de', emoji: '🇩🇪' },
  { label: 'Fransızca', value: 'fr', emoji: '🇫🇷' },
  { label: 'İspanyolca', value: 'es', emoji: '🇪🇸' },
  { label: 'Rusça', value: 'ru', emoji: '🇷🇺' },
  { label: 'İtalyanca', value: 'it', emoji: '🇮🇹' },
  { label: 'Arapça', value: 'ar', emoji: '🇸🇦' },
  { label: 'Japonca', value: 'ja', emoji: '🇯🇵' },
  { label: 'Korece', value: 'ko', emoji: '🇰🇷' },
];

const DIL_ADLARI = Object.fromEntries(DILLER.map((d) => [d.value, `${d.emoji} ${d.label}`]));
const oturumlar = new Map();

async function metniCevir(metin, hedefDil, kaynakDil = 'auto') {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
    kaynakDil,
  )}&tl=${encodeURIComponent(hedefDil)}&dt=t&q=${encodeURIComponent(metin)}`;

  const res = await fetch(url).catch(() => null);
  if (!res?.ok) throw new Error('Çeviri servisine ulaşılamadı.');

  const data = await res.json();
  const cevrilmis = Array.isArray(data?.[0])
    ? data[0].map((parca) => parca?.[0] || '').join('')
    : '';
  const algilananDil = data?.[2] || kaynakDil;

  if (!cevrilmis) throw new Error('Çeviri sonucu boş döndü.');
  return { cevrilmis, algilananDil };
}

function sonucKarti(oturumId, oturum, gizli = false) {
  const dilMenu = new StringSelectMenuBuilder()
    .setCustomId(`ceviri:dil:${oturumId}`)
    .setPlaceholder('Metni başka bir dile çevir...')
    .addOptions(
      DILLER.map((d) => ({
        label: d.label,
        value: d.value,
        emoji: d.emoji,
        default: d.value === oturum.hedefDil,
      })),
    );

  const butonlar = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ceviri:yeni:${oturumId}`)
      .setLabel('Yeni Metin Gir')
      .setEmoji(E.arti)
      .setStyle(ButtonStyle.Primary),
  );

  const kart = ui.kart({
    baslik: `${E.ceviri} Weston Çeviri`,
    giris: `Algılanan dil: **${DIL_ADLARI[oturum.kaynakDil] || `\`${oturum.kaynakDil}\``}** → Hedef: **${DIL_ADLARI[oturum.hedefDil] || oturum.hedefDil}**`,
    bolumler: [
      {
        baslik: `${E.liste} Orijinal Metin:`,
        cizgi: true,
        maddeler: [oturum.metin.slice(0, 1000)],
      },
      {
        baslik: `${E.onay} Çevrilen Metin:`,
        cizgi: true,
        maddeler: [oturum.cevrilmis.slice(0, 1000)],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [new ActionRowBuilder().addComponents(dilMenu), butonlar],
  });

  return {
    components: [kart],
    flags: gizli ? [V2, GIZLI] : V2,
  };
}

function girisPaneli(oturumId) {
  const dilMenu = new StringSelectMenuBuilder()
    .setCustomId(`ceviri:baslangic:${oturumId}`)
    .setPlaceholder('Önce hedef dili seç, ardından metni yaz.')
    .addOptions(
      DILLER.map((d) => ({
        label: `${d.label} diline çevir`,
        value: d.value,
        emoji: d.emoji,
      })),
    );

  const kart = ui.kart({
    baslik: `${E.ceviri} Weston Çeviri Paneli`,
    giris: 'Aşağıdaki menüden hedef dili seçtiğinde açılan kutucuğa metnini yazarak anında çevirebilirsin.',
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [new ActionRowBuilder().addComponents(dilMenu)],
  });

  return { components: [kart], flags: [V2, GIZLI] };
}

async function etkilesimIsle(i) {
  if (!i.customId?.startsWith('ceviri:')) return false;

  const [, aksiyon, oturumId] = i.customId.split(':');
  const oturum = oturumlar.get(oturumId);

  if (!oturum || oturum.userId !== i.user.id) {
    if (i.isRepliable() && !i.replied && !i.deferred) {
      await i.reply(ui.kartErr(MODUL, 'Bu çeviri panelinin süresi dolmuş. `/çeviri` komutunu tekrar kullan.')).catch(() => {});
    }
    return true;
  }

  // Başlangıç menüsünden dil seçildiğinde modal aç
  if (i.isStringSelectMenu() && aksiyon === 'baslangic') {
    oturum.hedefDil = i.values[0];
    const modal = new ModalBuilder()
      .setCustomId(`ceviri:modal:${oturumId}`)
      .setTitle(`Çeviri → ${DILLER.find((d) => d.value === oturum.hedefDil)?.label || oturum.hedefDil}`);

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('metin')
          .setLabel('Çevrilecek Metin')
          .setPlaceholder('Çevirmek istediğin cümleyi veya kelimeyi yaz...')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1000),
      ),
    );

    await i.showModal(modal);
    return true;
  }

  // "Yeni Metin Gir" butonu
  if (i.isButton() && aksiyon === 'yeni') {
    const modal = new ModalBuilder()
      .setCustomId(`ceviri:modal:${oturumId}`)
      .setTitle('Yeni Metin Çevir');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('metin')
          .setLabel('Çevrilecek Metin')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1000),
      ),
    );

    await i.showModal(modal);
    return true;
  }

  // Modal gönderildiğinde çevir ve kartı güncelle
  if (i.isModalSubmit() && aksiyon === 'modal') {
    const metin = i.fields.getTextInputValue('metin').trim();
    await i.deferUpdate().catch(() => {});

    try {
      const { cevrilmis, algilananDil } = await metniCevir(metin, oturum.hedefDil);
      oturum.metin = metin;
      oturum.cevrilmis = cevrilmis;
      oturum.kaynakDil = algilananDil;

      await oturum.anaEtkilesim.editReply(sonucKarti(oturumId, oturum)).catch(() => {});
    } catch (err) {
      await oturum.anaEtkilesim.editReply(ui.kartErr(MODUL, err.message)).catch(() => {});
    }
    return true;
  }

  // Sonuç kartındaki menüden başka dile anında geçiş
  if (i.isStringSelectMenu() && aksiyon === 'dil') {
    const yeniDil = i.values[0];
    await i.deferUpdate().catch(() => {});

    try {
      const { cevrilmis, algilananDil } = await metniCevir(oturum.metin, yeniDil);
      oturum.hedefDil = yeniDil;
      oturum.cevrilmis = cevrilmis;
      oturum.kaynakDil = algilananDil;

      await i.editReply(sonucKarti(oturumId, oturum)).catch(() => {});
    } catch (err) {
      await i.followUp(ui.kartErr(MODUL, err.message)).catch(() => {});
    }
    return true;
  }

  return false;
}

module.exports = {
  category: 'kullanici',
  etkilesimOneki: 'ceviri:',
  etkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('çeviri')
    .setDescription('Menülü ve anlık çok dilli çeviri paneli')
    .setDMPermission(false)
    .addStringOption((opt) =>
      opt.setName('metin').setDescription('Hızlı çevirmek istediğin metin (Boş bırakırsan menü açılır)').setRequired(false),
    )
    .addStringOption((opt) =>
      opt
        .setName('dil')
        .setDescription('Hedef dil')
        .setRequired(false)
        .addChoices(...DILLER.map((d) => ({ name: `${d.emoji} ${d.label}`, value: d.value }))),
    ),

  async execute(etkilesim) {
    const metin = etkilesim.options.getString('metin')?.trim();
    const hedefDil = etkilesim.options.getString('dil') || 'tr';
    const oturumId = etkilesim.id;

    const oturum = {
      userId: etkilesim.user.id,
      anaEtkilesim: etkilesim,
      metin: metin || '',
      cevrilmis: '',
      kaynakDil: 'auto',
      hedefDil,
    };
    oturumlar.set(oturumId, oturum);
    setTimeout(() => oturumlar.delete(oturumId), 300_000);

    // Parametre yoksa interaktif paneli aç
    if (!metin) {
      return etkilesim.reply(girisPaneli(oturumId));
    }

    await etkilesim.deferReply();
    try {
      const { cevrilmis, algilananDil } = await metniCevir(metin, hedefDil);
      oturum.cevrilmis = cevrilmis;
      oturum.kaynakDil = algilananDil;
      return etkilesim.editReply(sonucKarti(oturumId, oturum, false));
    } catch (err) {
      return etkilesim.editReply(ui.kartErr(MODUL, err.message));
    }
  },
};
