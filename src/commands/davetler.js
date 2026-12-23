const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { kullaniciDavetIstatistigi } = require('../modules/inviteTracker');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Davet';
const V2 = ui.V2_FLAG;

function istatistikKartOlustur(guild, hedefKullanici) {
  const tum = kullaniciDavetIstatistigi(guild.id, hedefKullanici.id, 'all');
  const gunluk = kullaniciDavetIstatistigi(guild.id, hedefKullanici.id, 'daily');
  const haftalik = kullaniciDavetIstatistigi(guild.id, hedefKullanici.id, 'weekly');
  const aylik = kullaniciDavetIstatistigi(guild.id, hedefKullanici.id, 'monthly');

  return ui.kart({
    baslik: `${E.link} Davet İstatistikleri • ${hedefKullanici.username}`,
    giris: `<@${hedefKullanici.id}> kullanıcısının sunucu davet raporu:`,
    gorselUrl: hedefKullanici.displayAvatarURL({ size: 256 }),
    bolumler: [
      {
        baslik: `${E.liste} Genel Özet (Tüm Zamanlar):`,
        cizgi: true,
        maddeler: [
          `• ${E.westonOnay} **Net Davet:** \`${tum.net}\``,
          `• ${E.onay} **Geçerli Davet:** \`${tum.gecerli}\``,
          `• ${E.cikis} **Ayrılan:** \`${tum.ayrilan}\``,
          `• ${E.uyari} **Sahte / Yeni Hesap:** \`${tum.sahte}\``,
          `• ${E.arti} **Bonus / Düzeltme:** \`${tum.bonus > 0 ? `+${tum.bonus}` : tum.bonus}\``,
          `• ${E.member} **Toplam Giriş:** \`${tum.toplam}\``,
        ],
      },
      {
        baslik: `${E.zaman} Dönemsel Net Davetler:`,
        cizgi: true,
        maddeler: [
          `• **Günlük (24s):** \`${gunluk.net}\` • **Haftalık (7g):** \`${haftalik.net}\` • **Aylık (30g):** \`${aylik.net}\``,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });
}

module.exports = {
  category: 'topluluk',
  data: new SlashCommandBuilder()
    .setName('davetler')
    .setDescription('Kullanıcının davet istatistiklerini gösterir')
    .setDMPermission(false)
    .addUserOption((opt) =>
      opt.setName('kullanici').setDescription('Davetleri görüntülenecek üye (Boşsa sen)'),
    ),

  async execute(etkilesim) {
    const hedefKullanici = etkilesim.options.getUser('kullanici') || etkilesim.user;

    await etkilesim.reply({
      components: [istatistikKartOlustur(etkilesim.guild, hedefKullanici)],
      flags: V2,
    });
  },
};