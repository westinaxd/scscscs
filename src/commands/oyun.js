// src/commands/oyun.js
const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActivityType,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Oyun';
const VARSAYILAN_RENK = 0x5865f2;

// Bilinen oyunlara özel embed renkleri
const OYUN_RENKLERI = [
  { anahtar: 'valorant', renk: 0xff4655 },
  { anahtar: 'league of legends', renk: 0xc89b3c },
  { anahtar: 'counter-strike', renk: 0xde9b35 },
  { anahtar: 'cs2', renk: 0xde9b35 },
  { anahtar: 'cs:go', renk: 0xde9b35 },
  { anahtar: 'minecraft', renk: 0x55a630 },
  { anahtar: 'grand theft auto', renk: 0x2e7d32 },
  { anahtar: 'fivem', renk: 0xf47f20 },
  { anahtar: 'metin2', renk: 0x8b0000 },
  { anahtar: 'fortnite', renk: 0x2b9dff },
  { anahtar: 'rocket league', renk: 0x0080ff },
  { anahtar: 'apex legends', renk: 0xda292a },
  { anahtar: 'rust', renk: 0xce422b },
  { anahtar: 'ea sports fc', renk: 0x1a1a1a },
  { anahtar: 'fifa', renk: 0x1a1a1a },
];

function renkBul(oyunAdi) {
  const kucuk = String(oyunAdi || '').toLowerCase();
  const eslesen = OYUN_RENKLERI.find((o) => kucuk.includes(o.anahtar));
  return eslesen ? eslesen.renk : VARSAYILAN_RENK;
}

function sureFormatla(ms) {
  const toplamSaniye = Math.max(0, Math.floor(ms / 1000));
  const saat = Math.floor(toplamSaniye / 3600);
  const dakika = Math.floor((toplamSaniye % 3600) / 60);
  const saniye = toplamSaniye % 60;

  if (saat > 0) return `${saat} sa ${dakika} dk`;
  if (dakika > 0) return `${dakika} dk ${saniye} sn`;
  return `${saniye} sn`;
}

function gorselUrlCoz(aktivite) {
  try {
    if (aktivite?.assets?.largeImage) {
      return aktivite.assets.largeImageURL({ size: 512 });
    }
    if (aktivite?.assets?.smallImage) {
      return aktivite.assets.smallImageURL({ size: 512 });
    }
  } catch {
    return null;
  }
  return null;
}

module.exports = {
  category: 'kullanici',
  data: new SlashCommandBuilder()
    .setName('oyun')
    .setDescription('Bir kullanıcının şu an oynadığı oyunu ve aktif oyun detaylarını gösterir')
    .setDMPermission(false)
    .addUserOption((opt) =>
      opt
        .setName('kullanıcı')
        .setDescription('Oyun durumu görüntülenecek kullanıcı (Boş bırakırsan kendin)')
        .setRequired(false),
    ),

  async execute(etkilesim) {
    const hedefKullanici = etkilesim.options.getUser('kullanıcı') || etkilesim.user;

    let uye = etkilesim.guild.members.cache.get(hedefKullanici.id);
    if (!uye) {
      uye = await etkilesim.guild.members.fetch({ user: hedefKullanici.id, force: false }).catch(() => null);
    }

    if (!uye) {
      return etkilesim.reply(ui.kartErr(MODUL, 'Belirtilen kullanıcı bu sunucuda bulunamadı.'));
    }

    const aktiviteler = uye.presence?.activities || [];
    const oyun = aktiviteler.find((a) => a.type === ActivityType.Playing);

    if (!oyun) {
      const mesaj =
        hedefKullanici.id === etkilesim.user.id
          ? 'Şu anda bir oyun oynamıyorsun (veya Discord oyun etkinliğin kapalı).'
          : `<@${hedefKullanici.id}> şu anda bir oyun oynamıyor.`;
      return etkilesim.reply(ui.kartInfo(MODUL, mesaj));
    }

    const oyunAdi = oyun.name || 'Bilinmeyen Oyun';
    const detay = oyun.details || null;
    const durum = oyun.state || null;
    const gorselUrl = gorselUrlCoz(oyun);
    const baslangic = oyun.timestamps?.start?.getTime() || null;
    const gecenSure = baslangic ? sureFormatla(Date.now() - baslangic) : null;

    const satirlar = [
      `${E.info} **Oyun:** **${oyunAdi}**`,
      detay ? `${E.liste} **Detay:** ${detay}` : null,
      durum ? `${E.member} **Durum:** ${durum}` : null,
      gecenSure ? `${E.zaman} **Oynama Süresi:** \`${gecenSure}\`` : `${E.zaman} **Oynama Süresi:** \`Bilinmiyor\``,
      oyun.party?.size?.length === 2
        ? `${E.member} **Parti / Grup:** \`${oyun.party.size[0]} / ${oyun.party.size[1]}\``
        : null,
    ].filter(Boolean);

    const embed = new EmbedBuilder()
      .setColor(renkBul(oyunAdi))
      .setAuthor({
        name: `${hedefKullanici.username} • Şu An Oynuyor`,
        iconURL: hedefKullanici.displayAvatarURL({ extension: 'png', size: 128 }),
      })
      .setTitle(oyunAdi)
      .setDescription(satirlar.join('\n'))
      .setThumbnail(gorselUrl || hedefKullanici.displayAvatarURL({ extension: 'png', size: 256 }))
      .setFooter({
        text: `${ui.BRAND.footer} • ${MODUL}`,
      })
      .setTimestamp();

    return etkilesim.reply({ embeds: [embed] });
  },
};
