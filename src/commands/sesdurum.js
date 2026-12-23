// src/commands/sesdurum.js
const {
  SlashCommandBuilder,
  ChannelType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const MODUL = 'Ses Durumu';

function durumBayraklari(member) {
  const bayraklar = [];
  if (member.voice?.selfMute || member.voice?.serverMute) {
    bayraklar.push(`${E.mute} Mikrofon Kapalı`);
  }
  if (member.voice?.selfDeaf || member.voice?.serverDeaf) {
    bayraklar.push(`${E.deaf} Kulaklık Kapalı`);
  }
  if (member.voice?.streaming) {
    bayraklar.push('📡 Yayın Açık');
  }
  if (member.voice?.selfVideo) {
    bayraklar.push('📷 Kamera Açık');
  }
  return bayraklar;
}

function uyeKisaEtiketi(member) {
  const bayraklar = [];
  if (member.voice?.selfMute || member.voice?.serverMute) bayraklar.push(E.mute);
  if (member.voice?.selfDeaf || member.voice?.serverDeaf) bayraklar.push(E.kulaklik);
  if (member.voice?.streaming) bayraklar.push('📡');
  if (member.voice?.selfVideo) bayraklar.push('📷');
  return `<@${member.id}>${bayraklar.length ? ` ${bayraklar.join('')}` : ''}`;
}

async function sesDurumKartOlustur(guild, seciliKanalId = 'tum') {
  await guild.channels.fetch().catch(() => null);

  const sesKanallari = guild.channels.cache
    .filter((ch) => ch.type === ChannelType.GuildVoice || ch.type === ChannelType.GuildStageVoice)
    .sort((a, b) => a.rawPosition - b.rawPosition);

  const aktifKanallar = [];
  let toplamUye = 0;
  let toplamBot = 0;
  let susturulmusSayisi = 0;
  let sagirsaglanSayisi = 0;
  let yayinSayisi = 0;

  for (const [, kanal] of sesKanallari) {
    const uyeler = [...kanal.members.values()];
    if (uyeler.length === 0) continue;

    aktifKanallar.push({ kanal, uyeler });

    const insanSayisi = uyeler.filter((m) => !m.user.bot).length;
    const botSayisi = uyeler.filter((m) => m.user.bot).length;
    toplamUye += insanSayisi;
    toplamBot += botSayisi;

    for (const m of uyeler) {
      if (m.voice?.selfMute || m.voice?.serverMute) susturulmusSayisi++;
      if (m.voice?.selfDeaf || m.voice?.serverDeaf) sagirsaglanSayisi++;
      if (m.voice?.streaming) yayinSayisi++;
    }
  }

  const gecerliKanalKaydi =
    seciliKanalId && seciliKanalId !== 'tum'
      ? aktifKanallar.find((k) => k.kanal.id === seciliKanalId) || null
      : null;

  const aktifSecimDegeri = gecerliKanalKaydi ? gecerliKanalKaydi.kanal.id : 'tum';

  const menuSecenekleri = [
    {
      label: 'Tüm Aktif Odalar (Genel Özet)',
      description: `${aktifKanallar.length} aktif oda • ${toplamUye} üye`,
      value: 'tum',
      emoji: E.genel,
      default: aktifSecimDegeri === 'tum',
    },
    ...aktifKanallar.slice(0, 24).map(({ kanal, uyeler }) => ({
      label: kanal.name.slice(0, 100),
      description: `${uyeler.length} katılımcı`.slice(0, 100),
      value: kanal.id,
      emoji: E.kanal,
      default: aktifSecimDegeri === kanal.id,
    })),
  ];

  const kanalMenusu = new StringSelectMenuBuilder()
    .setCustomId('sesdurum:kanal')
    .setPlaceholder('Detaylı görmek istediğin ses kanalını seç...')
    .setDisabled(aktifKanallar.length === 0)
    .addOptions(menuSecenekleri);

  const bilesenSatirlari = [new ActionRowBuilder().addComponents(kanalMenusu)];

  let baslik = `${E.ses} ${guild.name} • Ses Durumu`;
  let giris =
    aktifKanallar.length > 0
      ? 'Sunucudaki ses odalarının güncel yoğunluk ve katılımcı görünümü. Detay için menüden kanal seçebilirsin:'
      : 'Şu anda sunucudaki hiçbir ses kanalında aktif üye bulunmuyor.';
  let bolumler = [];

  if (gecerliKanalKaydi) {
    const { kanal, uyeler } = gecerliKanalKaydi;
    const limitMetni = kanal.userLimit > 0 ? `${uyeler.length} / ${kanal.userLimit}` : `${uyeler.length} (Limitsiz)`;
    const kanalSustu = uyeler.filter((m) => m.voice?.selfMute || m.voice?.serverMute).length;
    const kanalSagir = uyeler.filter((m) => m.voice?.selfDeaf || m.voice?.serverDeaf).length;
    const kanalYayin = uyeler.filter((m) => m.voice?.streaming).length;

    baslik = `${E.kanal} ${kanal.name} • Oda Detayı`;
    giris = `Seçili ses kanalındaki katılımcıların anlık durumu (\`${limitMetni}\`):`;

    const detayMaddeler = uyeler.map((m, idx) => {
      const etiket = m.user.bot ? `${E.bot} \`BOT\`` : `${E.member} Üye`;
      const durumlar = durumBayraklari(m);
      const durumMetni = durumlar.length > 0 ? durumlar.join(' • ') : `${E.ses} Aktif / Konuşabilir`;
      return `• **${idx + 1}.** <@${m.id}> (${etiket})\n  ↳ ${durumMetni}`;
    });

    bolumler = [
      {
        baslik: `${E.liste} Oda Özeti:`,
        cizgi: true,
        maddeler: [
          `• **Katılımcı:** \`${limitMetni}\` • **Yayın:** \`${kanalYayin}\``,
          `• ${E.mute} **Mikrofon Kapalı:** \`${kanalSustu}\` • ${E.deaf} **Kulaklık Kapalı:** \`${kanalSagir}\``,
        ],
      },
      {
        baslik: `${E.westonOnay} Katılımcı Listesi (${uyeler.length}):`,
        cizgi: true,
        maddeler: detayMaddeler.slice(0, 20),
      },
    ];

    bilesenSatirlari.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('sesdurum:yenile:tum')
          .setLabel('Genel Özet')
          .setEmoji(E.genel)
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`sesdurum:yenile:${kanal.id}`)
          .setLabel('Odayı Yenile')
          .setEmoji(E.yenile)
          .setStyle(ButtonStyle.Primary),
      ),
    );
  } else {
    const kanalMaddeleri = aktifKanallar.map(({ kanal, uyeler }) => {
      const onizleme = uyeler.slice(0, 8).map(uyeKisaEtiketi).join(', ');
      const kalan = uyeler.length > 8 ? ` *+${uyeler.length - 8}*` : '';
      const limitMetni = kanal.userLimit > 0 ? `\`${uyeler.length}/${kanal.userLimit}\`` : `\`${uyeler.length}\``;
      return `• ${E.kanal} **${kanal.name}** (${limitMetni}): ${onizleme}${kalan}`;
    });

    bolumler = [
      {
        baslik: `${E.liste} Genel Ses Özeti:`,
        cizgi: true,
        maddeler: [
          `• ${E.ses} **Aktif Oda:** \`${aktifKanallar.length}\` / \`${sesKanallari.size}\``,
          `• ${E.member} **Sesli Üye:** \`${toplamUye}\` (Bot: \`${toplamBot}\`)`,
          `• ${E.mute} **Mikrofon Kapalı:** \`${susturulmusSayisi}\` • ${E.deaf} **Kulaklık Kapalı:** \`${sagirsaglanSayisi}\` • 📡 **Yayın:** \`${yayinSayisi}\``,
        ],
      },
    ];

    if (kanalMaddeleri.length > 0) {
      bolumler.push({
        baslik: `${E.westonOnay} Odalardaki Katılımcılar:`,
        cizgi: true,
        maddeler: kanalMaddeleri.slice(0, 15),
      });
    }

    bilesenSatirlari.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('sesdurum:yenile:tum')
          .setLabel('Durumu Yenile')
          .setEmoji(E.yenile)
          .setStyle(ButtonStyle.Secondary),
      ),
    );
  }

  return ui.kart({
    baslik,
    giris,
    gorselUrl: guild.iconURL({ extension: 'png', size: 256 }) || undefined,
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari,
  });
}

async function etkilesimIsle(i) {
  if (!i.customId?.startsWith('sesdurum:')) return false;

  let hedefKanalId = 'tum';

  if (i.isStringSelectMenu() && i.customId === 'sesdurum:kanal') {
    hedefKanalId = i.values[0] || 'tum';
  } else if (i.isButton() && i.customId.startsWith('sesdurum:yenile')) {
    const parcalar = i.customId.split(':');
    hedefKanalId = parcalar[2] || 'tum';
  } else {
    return false;
  }

  await i.deferUpdate().catch(() => {});
  try {
    const kart = await sesDurumKartOlustur(i.guild, hedefKanalId);
    await i.editReply({ components: [kart], flags: V2 }).catch(() => {});
  } catch (err) {
    await i.followUp(ui.kartErr(MODUL, err.message || 'Ses durumu güncellenemedi.')).catch(() => {});
  }
  return true;
}

module.exports = {
  category: 'sistem',
  etkilesimOneki: 'sesdurum:',
  etkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('sesdurum')
    .setDescription('Sunucudaki aktif ses kanallarını, katılımcıları ve ses durumlarını gösterir')
    .setDMPermission(false),

  async execute(etkilesim) {
    await etkilesim.deferReply();
    try {
      const kart = await sesDurumKartOlustur(etkilesim.guild, 'tum');
      return etkilesim.editReply({ components: [kart], flags: V2 });
    } catch (err) {
      return etkilesim.editReply(ui.kartErr(MODUL, err.message || 'Ses durumu alınamadı.'));
    }
  },
};
