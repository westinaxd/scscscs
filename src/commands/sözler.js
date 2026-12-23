// src/commands/sözler.js
const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActivityType,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Şarkı Sözleri';
const SPOTIFY_YESIL = 0x1db954;
const GIZLI = MessageFlags.Ephemeral;
const SAYFA_LIMITI = 1800;

const sayfaOturumlari = new Map();

function aktifSpotifyBilgisi(uye) {
  const aktiviteler = uye?.presence?.activities || [];
  const spotify = aktiviteler.find(
    (a) => a.type === ActivityType.Listening && a.name === 'Spotify',
  );
  if (!spotify) return null;

  const sarki = spotify.details || '';
  const sanatci = spotify.state ? spotify.state.split(';')[0].trim() : '';
  return { sarki, sanatci };
}

function sozleriSayfala(metin) {
  const satirlar = String(metin || '').split('\n');
  const sayfalar = [];
  let mevcut = '';

  for (const satir of satirlar) {
    if ((mevcut + '\n' + satir).length > SAYFA_LIMITI) {
      if (mevcut.trim()) sayfalar.push(mevcut.trim());
      mevcut = satir;
    } else {
      mevcut = mevcut ? `${mevcut}\n${satir}` : satir;
    }
  }

  if (mevcut.trim()) sayfalar.push(mevcut.trim());
  return sayfalar.length ? sayfalar : ['Söz bulunamadı.'];
}

async function lrclibAra(sarki, sanatci = '') {
  const sorgu = sanatci ? `${sanatci} ${sarki}`.trim() : sarki.trim();
  if (!sorgu) return null;

  // Önce kesin eşleşme dene
  if (sanatci && sarki) {
    const getUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(sarki)}&artist_name=${encodeURIComponent(sanatci)}`;
    const getRes = await fetch(getUrl, {
      headers: { 'User-Agent': 'WestonDiscordBot/1.0' },
    }).catch(() => null);

    if (getRes?.ok) {
      const veri = await getRes.json().catch(() => null);
      if (veri?.plainLyrics) return veri;
    }
  }

  // Bulamazsa genel arama yap
  const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(sorgu)}`;
  const searchRes = await fetch(searchUrl, {
    headers: { 'User-Agent': 'WestonDiscordBot/1.0' },
  }).catch(() => null);

  if (!searchRes?.ok) return null;
  const sonuclar = await searchRes.json().catch(() => []);
  if (!Array.isArray(sonuclar) || sonuclar.length === 0) return null;

  return sonuclar.find((x) => x.plainLyrics) || sonuclar[0] || null;
}

function sozEmbedVeButon(veri, sayfalar, sayfa, oturumId, gizli = false) {
  const toplam = sayfalar.length;
  const gecerli = Math.min(Math.max(0, sayfa), toplam - 1);

  const embed = new EmbedBuilder()
    .setColor(SPOTIFY_YESIL)
    .setTitle(`${E.ses} ${veri.trackName || 'Bilinmeyen Şarkı'}`)
    .setDescription(sayfalar[gecerli])
    .setFooter({
      text: `${veri.artistName || 'Bilinmeyen Sanatçı'} • Sayfa ${gecerli + 1}/${toplam} • ${ui.BRAND.footer}`,
    });

  const bilesenler = [];
  if (toplam > 1) {
    bilesenler.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`sozler:onceki:${oturumId}`)
          .setLabel('Önceki Sayfa')
          .setEmoji(E.cikis)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(gecerli === 0),
        new ButtonBuilder()
          .setCustomId(`sozler:bilgi:${oturumId}`)
          .setLabel(`${gecerli + 1} / ${toplam}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`sozler:sonraki:${oturumId}`)
          .setLabel('Sonraki Sayfa')
          .setEmoji(E.giris)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(gecerli >= toplam - 1),
      ),
    );
  }

  return {
    embeds: [embed],
    components: bilesenler,
    ...(gizli ? { flags: GIZLI } : {}),
  };
}

async function etkilesimIsle(i) {
  if (!i.customId?.startsWith('sozler:')) return false;

  const parcalar = i.customId.split(':');
  const aksiyon = parcalar[1];

  // /spotify kartındaki "Sözleri Gör" butonu
  if (i.isButton() && aksiyon === 'spo') {
    const hedefUserId = parcalar[2];
    const uye =
      i.guild.members.cache.get(hedefUserId) ||
      (await i.guild.members.fetch({ user: hedefUserId, force: false }).catch(() => null));

    const spo = aktifSpotifyBilgisi(uye);
    if (!spo || !spo.sarki) {
      await i.reply(
        ui.kartInfo(MODUL, 'Kullanıcı artık Spotify üzerinde bu şarkıyı dinlemiyor.', true),
      ).catch(() => {});
      return true;
    }

    await i.deferReply({ flags: GIZLI });
    const veri = await lrclibAra(spo.sarki, spo.sanatci);

    if (!veri?.plainLyrics) {
      await i.editReply(
        ui.kartErr(MODUL, `**${spo.sarki}** için şarkı sözü bulunamadı.`),
      ).catch(() => {});
      return true;
    }

    const sayfalar = sozleriSayfala(veri.plainLyrics);
    const oturumId = i.id;
    sayfaOturumlari.set(oturumId, { veri, sayfalar, sayfa: 0, userId: i.user.id });
    setTimeout(() => sayfaOturumlari.delete(oturumId), 300_000);

    await i.editReply(sozEmbedVeButon(veri, sayfalar, 0, oturumId, false)).catch(() => {});
    return true;
  }

  // Sayfalama butonları
  if (i.isButton() && (aksiyon === 'onceki' || aksiyon === 'sonraki')) {
    const oturumId = parcalar[2];
    const oturum = sayfaOturumlari.get(oturumId);
    if (!oturum || oturum.userId !== i.user.id) {
      await i.reply(ui.kartErr(MODUL, 'Bu sayfa oturumunun süresi dolmuş.', true)).catch(() => {});
      return true;
    }

    oturum.sayfa =
      aksiyon === 'onceki'
        ? Math.max(0, oturum.sayfa - 1)
        : Math.min(oturum.sayfalar.length - 1, oturum.sayfa + 1);

    await i.update(sozEmbedVeButon(oturum.veri, oturum.sayfalar, oturum.sayfa, oturumId, false)).catch(() => {});
    return true;
  }

  return false;
}

module.exports = {
  category: 'kullanici',
  etkilesimOneki: 'sozler:',
  etkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('sözler')
    .setDescription('Spotify’da dinlediğin veya adını yazdığın şarkının sözlerini getirir')
    .setDMPermission(false)
    .addStringOption((opt) =>
      opt
        .setName('şarkı')
        .setDescription('Şarkı adı (Boş bırakırsan Spotify’da çalan şarkıyı arar)')
        .setRequired(false),
    ),

  async execute(etkilesim) {
    const girilen = etkilesim.options.getString('şarkı')?.trim();
    let sarki = girilen || '';
    let sanatci = '';

    if (!sarki) {
      const spo = aktifSpotifyBilgisi(etkilesim.member);
      if (!spo?.sarki) {
        return etkilesim.reply(
          ui.kartInfo(
            MODUL,
            'Şu an Spotify üzerinde bir şarkı dinlemiyorsun. Bir şarkı adı yazarak da arayabilirsin: `/sözler şarkı: ...`',
          ),
        );
      }
      sarki = spo.sarki;
      sanatci = spo.sanatci;
    }

    await etkilesim.deferReply();
    const veri = await lrclibAra(sarki, sanatci);

    if (!veri?.plainLyrics) {
      return etkilesim.editReply(
        ui.kartErr(MODUL, `**${sarki}** için şarkı sözü bulunamadı.`),
      );
    }

    const sayfalar = sozleriSayfala(veri.plainLyrics);
    const oturumId = etkilesim.id;
    sayfaOturumlari.set(oturumId, { veri, sayfalar, sayfa: 0, userId: etkilesim.user.id });
    setTimeout(() => sayfaOturumlari.delete(oturumId), 300_000);

    return etkilesim.editReply(sozEmbedVeButon(veri, sayfalar, 0, oturumId, false));
  },
};
