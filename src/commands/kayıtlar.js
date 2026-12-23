// src/commands/kayıtlar.js
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const {
  kayitAyarGetir,
  modernKart,
  kayitYetkisiVarMi,
  yetkiliIstatistikGetir,
} = require('../modules/kayıtManager');
const ui = require('../ui');

const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const V2 = MessageFlags.IsComponentsV2;

function sayiAl(deger) {
  const n = Number(deger);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

module.exports = {
  category: 'kayit',
  data: new SlashCommandBuilder()
    .setName('kayıtlar')
    .setDescription('Yetkililerin erkek, kız ve toplam kayıt istatistiklerini gösterir')
    .setDMPermission(false)
    .addUserOption((o) =>
      o
        .setName('kullanici')
        .setDescription('İstatistiğine bakılacak yetkiliyi etiketle (Boş = Sıralama)')
        .setRequired(false),
    )
    .addStringOption((o) =>
      o
        .setName('id')
        .setDescription("İstatistiğine bakılacak yetkilinin Discord ID'si")
        .setRequired(false),
    ),

  async execute(etkilesim) {
    const altBilgiSistem = `${ui.BRAND.footer} • Kayıt Sistemi`;
    const altBilgiIstatistik = `${ui.BRAND.footer} • Kayıt İstatistikleri`;

    const ayar = kayitAyarGetir(etkilesim.guildId);
    if (!kayitYetkisiVarMi(etkilesim.member, ayar)) {
      const kart = modernKart({
        baslik: `${E.red} Yetki Yetersiz`,
        giris: 'Bu komutu kullanmak için **Kayıt Yetkilisi** rolüne veya **Rolleri Yönet** yetkisine sahip olmalısın.',
        altBilgi: altBilgiSistem,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const secilenUser = etkilesim.options.getUser('kullanici');
    const girilenId = etkilesim.options.getString('id')?.trim();
    const hedefId = secilenUser?.id || girilenId;

    if (hedefId && !/^\d{17,20}$/.test(hedefId)) {
      const kart = modernKart({
        baslik: `${E.red} Geçersiz Kullanıcı`,
        giris: "Geçerli bir kullanıcı etiketlemeli veya 17-20 haneli Discord ID'si girmelisin.",
        altBilgi: altBilgiSistem,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    // Tek bir yetkili sorgulandıysa
    if (hedefId) {
      const hedefUser =
        secilenUser || (await etkilesim.client.users.fetch(hedefId).catch(() => null));
      const hamVeri = yetkiliIstatistikGetir(etkilesim.guildId, hedefId) || {};
      const erkek = sayiAl(hamVeri.erkek);
      const kiz = sayiAl(hamVeri.kiz);
      const toplam = Math.max(sayiAl(hamVeri.toplam), erkek + kiz);
      const cinsiyetsiz = Math.max(0, toplam - (erkek + kiz));

      const maddeler = [
        `• ${E.member} **Erkek Kayıt:** \`${erkek}\``,
        `• ${E.westonOnay} **Kız Kayıt:** \`${kiz}\``,
        cinsiyetsiz > 0 ? `• ${E.onay} **Üye (Cinsiyetsiz) Kayıt:** \`${cinsiyetsiz}\`` : null,
        `• ${E.liste} **Toplam Kayıt:** \`${toplam}\``,
      ].filter(Boolean);

      const kart = modernKart({
        baslik: `${E.westonOnay} Kayıt İstatistiği • ${hedefUser?.tag || hedefId}`,
        giris: `<@${hedefId}> (\`${hedefId}\`) yetkilisinin sunucudaki kayıt performansı:`,
        bolumler: [
          {
            baslik: `${E.info} Kayıt Dağılımı:`,
            cizgi: true,
            maddeler,
          },
        ],
        altBilgi: altBilgiIstatistik,
      });

      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    // Boş bırakıldıysa sunucu genel sıralaması (Top 15)
    const hamListe = yetkiliIstatistikGetir(etkilesim.guildId);
    const liste = Array.isArray(hamListe) ? hamListe.slice(0, 15) : [];

    const maddeler =
      liste.length > 0
        ? liste.map((k, idx) => {
            const erkek = sayiAl(k.erkek);
            const kiz = sayiAl(k.kiz);
            const toplam = Math.max(sayiAl(k.toplam), erkek + kiz);
            return `• \`${idx + 1}.\` <@${k.moderator_id}> — Erkek: \`${erkek}\` • Kız: \`${kiz}\` • **Toplam: \`${toplam}\`**`;
          })
        : ['• *Henüz kayıt istatistiği oluşmamış.*'];

    const kart = modernKart({
      baslik: `${E.westonOnay} ${etkilesim.guild.name} • Yetkili Kayıt Sıralaması`,
      giris: 'Sunucuda en çok kayıt yapan yetkililerin **Erkek / Kız / Toplam** istatistikleri:',
      bolumler: [
        {
          baslik: `${E.liste} Kayıt Liderlik Tablosu:`,
          cizgi: true,
          maddeler,
        },
      ],
      altBilgi: altBilgiIstatistik,
    });

    return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
  },
};
