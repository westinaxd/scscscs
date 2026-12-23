// src/commands/isimler.js
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const {
  kayitAyarGetir,
  modernKart,
  kayitYetkisiVarMi,
  isimGecmisiGetir,
} = require('../modules/kayıtManager');
const ui = require('../ui');

const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const V2 = MessageFlags.IsComponentsV2;

function unixZamanGetir(deger) {
  const sayi = Number(deger);
  if (!Number.isFinite(sayi) || sayi <= 0) return null;
  return sayi > 1e12 ? Math.floor(sayi / 1000) : Math.floor(sayi);
}

module.exports = {
  category: 'kayit',
  data: new SlashCommandBuilder()
    .setName('isimler')
    .setDescription('Kullanıcının sunucudaki geçmiş isim kayıtlarını gösterir')
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('İsim geçmişine bakılacak üyeyi etiketle').setRequired(false),
    )
    .addStringOption((o) =>
      o.setName('id').setDescription("İsim geçmişine bakılacak kullanıcının Discord ID'si").setRequired(false),
    ),

  async execute(etkilesim) {
    const altBilgiSistem = `${ui.BRAND.footer} • Kayıt Sistemi`;
    const altBilgiGecmis = `${ui.BRAND.footer} • İsim Geçmişi`;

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
    const hedefId = secilenUser?.id || girilenId || etkilesim.user.id;

    if (!/^\d{17,20}$/.test(hedefId)) {
      const kart = modernKart({
        baslik: `${E.red} Geçersiz Kullanıcı`,
        giris: "Geçerli bir kullanıcı etiketlemeli veya 17-20 haneli Discord ID'si girmelisin.",
        altBilgi: altBilgiSistem,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const hedefUser =
      secilenUser || (await etkilesim.client.users.fetch(hedefId).catch(() => null));
    const gecmis = isimGecmisiGetir(etkilesim.guildId, hedefId, 20);

    const maddeler =
      gecmis.length > 0
        ? gecmis.map((g, idx) => {
            const ts = unixZamanGetir(g.created_at);
            const tarihKismi = ts ? ` • <t:${ts}:d>` : '';
            const yetkiliKismi = g.moderator_id ? ` — Yetkili: <@${g.moderator_id}>` : '';
            const eskiKismi =
              g.old_name && g.old_name !== g.new_name ? ` (\`${g.old_name}\` ➔ \`${g.new_name}\`)` : '';

            return `• \`${idx + 1}.\` **\`${g.new_name}\`**${eskiKismi} (${g.gender || 'Üye'})${yetkiliKismi}${tarihKismi}`;
          })
        : ['• *Bu kullanıcının sunucuda kayıtlı isim geçmişi bulunmuyor.*'];

    const kart = modernKart({
      baslik: `${E.liste} İsim Geçmişi • ${hedefUser?.tag || hedefId}`,
      giris: `<@${hedefId}> (\`${hedefId}\`) kullanıcısının toplam **${gecmis.length}** isim kaydı listeleniyor.`,
      bolumler: [
        {
          baslik: `${E.member} Kayıtlı İsimler:`,
          cizgi: true,
          maddeler,
        },
      ],
      altBilgi: altBilgiGecmis,
    });

    return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
  },
};
