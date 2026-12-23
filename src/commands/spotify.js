// src/commands/spotify.js
const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActivityType,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Spotify';
const SPOTIFY_YESIL = 0x1db954;

function sureFormatla(ms) {
  const toplamSaniye = Math.max(0, Math.floor(ms / 1000));
  const dakika = Math.floor(toplamSaniye / 60);
  const saniye = toplamSaniye % 60;
  return `${dakika}:${String(saniye).padStart(2, '0')}`;
}

function ilerlemeBariOlustur(gecenMs, toplamMs, uzunluk = 14) {
  if (!toplamMs || toplamMs <= 0) return '▬'.repeat(uzunluk);
  const oran = Math.min(1, Math.max(0, gecenMs / toplamMs));
  const konum = Math.min(uzunluk - 1, Math.floor(oran * uzunluk));
  let bar = '';
  for (let i = 0; i < uzunluk; i++) {
    bar += i === konum ? '🔘' : '▬';
  }
  return bar;
}

function kapakUrlCoz(aktivite) {
  const buyukGorsel = aktivite?.assets?.largeImage;
  if (!buyukGorsel) return null;
  if (buyukGorsel.startsWith('spotify:')) {
    return `https://i.scdn.co/image/${buyukGorsel.replace('spotify:', '')}`;
  }
  return aktivite.assets.largeImageURL?.({ size: 512 }) || null;
}

async function spotifyGoster(etkilesim) {
  const hedefKullanici = etkilesim.options.getUser('kullanıcı') || etkilesim.user;

  let uye = etkilesim.guild.members.cache.get(hedefKullanici.id);
  if (!uye) {
    uye = await etkilesim.guild.members.fetch({ user: hedefKullanici.id, force: false }).catch(() => null);
  }

  if (!uye) {
    return etkilesim.reply(ui.kartErr(MODUL, 'Belirtilen kullanıcı bu sunucuda bulunamadı.'));
  }

  const aktiviteler = uye.presence?.activities || [];
  const spotify = aktiviteler.find(
    (a) => a.type === ActivityType.Listening && a.name === 'Spotify',
  );

  if (!spotify) {
    const mesaj =
      hedefKullanici.id === etkilesim.user.id
        ? 'Şu anda Spotify üzerinden bir şarkı dinlemiyorsun (veya Discord durum etkinliğin kapalı).'
        : `<@${hedefKullanici.id}> şu anda Spotify üzerinden bir şarkı dinlemiyor.`;
    return etkilesim.reply(ui.kartInfo(MODUL, mesaj));
  }

  const sarki = spotify.details || 'Bilinmeyen Şarkı';
  const sanatci = spotify.state ? spotify.state.replace(/;\s*/g, ', ') : 'Bilinmeyen Sanatçı';
  const album = spotify.assets?.largeText || 'Bilinmeyen Albüm';
  const kapakUrl = kapakUrlCoz(spotify);
  const trackId = spotify.syncId;
  const spotifyLink = trackId
    ? `https://open.spotify.com/track/${trackId}`
    : `https://open.spotify.com/search/${encodeURIComponent(`${sarki} ${sanatci}`)}`;

  const baslangic = spotify.timestamps?.start?.getTime() || null;
  const bitis = spotify.timestamps?.end?.getTime() || null;
  const simdi = Date.now();

  let sureSatiri = '`Süre bilgisi alınamadı`';
  if (baslangic && bitis && bitis > baslangic) {
    const toplamMs = bitis - baslangic;
    const gecenMs = Math.min(toplamMs, Math.max(0, simdi - baslangic));
    const bar = ilerlemeBariOlustur(gecenMs, toplamMs, 14);
    sureSatiri = `\`${sureFormatla(gecenMs)}\` ${bar} \`${sureFormatla(toplamMs)}\``;
  }

  const embed = new EmbedBuilder()
    .setColor(SPOTIFY_YESIL)
    .setAuthor({
      name: `${hedefKullanici.username} • Spotify'da Dinliyor`,
      iconURL: hedefKullanici.displayAvatarURL({ extension: 'png', size: 128 }),
    })
    .setTitle(sarki)
    .setURL(spotifyLink)
    .setDescription(
      [
        `${E.member} **Sanatçı:** ${sanatci}`,
        `${E.liste} **Albüm:** ${album}`,
        '',
        `${E.ses} ${sureSatiri}`,
      ].join('\n'),
    )
    .setThumbnail(kapakUrl || hedefKullanici.displayAvatarURL({ extension: 'png', size: 256 }))
    .setFooter({
      text: `${ui.BRAND.footer} • ${MODUL}`,
    })
    .setTimestamp();

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Spotify'da Dinle")
      .setEmoji(E.link)
      .setStyle(ButtonStyle.Link)
      .setURL(spotifyLink),
    new ButtonBuilder()
      .setCustomId(`sozler:spo:${hedefKullanici.id}`)
      .setLabel('Sözleri Gör')
      .setEmoji(E.liste)
      .setStyle(ButtonStyle.Success),
  );

  return etkilesim.reply({
    embeds: [embed],
    components: [butonSatiri],
  });
}

module.exports = {
  category: 'kullanici',
  spotifyGoster,
  data: new SlashCommandBuilder()
    .setName('spotify')
    .setDescription('Bir kullanıcının Spotify üzerinde şu an ne dinlediğini gösterir')
    .setDMPermission(false)
    .addUserOption((opt) =>
      opt
        .setName('kullanıcı')
        .setDescription('Spotify durumu görüntülenecek kullanıcı (Boş bırakırsan kendin)')
        .setRequired(false),
    ),

  async execute(etkilesim) {
    return spotifyGoster(etkilesim);
  },
};
