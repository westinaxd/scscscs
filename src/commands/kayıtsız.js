// src/commands/kayıtsız.js
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { kayitAyarGetir, modernKart, kayitYetkisiVarMi } = require('../modules/kayıtManager');
const ui = require('../ui');

const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const V2 = MessageFlags.IsComponentsV2;

function kayitsizIsimHazirla(sablon, member) {
  if (!sablon || typeof sablon !== 'string') return null;
  return sablon
    .replace(/\{username\}/gi, member.user.username)
    .replace(/\{tag\}/gi, member.user.tag)
    .replace(/\{id\}/gi, member.id)
    .slice(0, 32);
}

module.exports = {
  category: 'kayit',
  data: new SlashCommandBuilder()
    .setName('kayıtsız')
    .setDescription('Kayıtlı bir üyeyi etiket veya ID ile tekrar kayıtsıza atar')
    .setDMPermission(false)
    .addUserOption((o) =>
      o
        .setName('kullanici')
        .setDescription('Kayıtsıza atılacak üyeyi etiketle')
        .setRequired(false),
    )
    .addStringOption((o) =>
      o
        .setName('id')
        .setDescription("Kayıtsıza atılacak üyenin Discord ID'si")
        .setRequired(false),
    ),

  async execute(etkilesim) {
    const altBilgiStandart = `${ui.BRAND.footer} • Kayıt Sistemi`;
    const ayar = kayitAyarGetir(etkilesim.guildId);

    if (!kayitYetkisiVarMi(etkilesim.member, ayar)) {
      const kart = modernKart({
        baslik: `${E.red} Yetki Yetersiz`,
        giris: 'Bu komutu kullanmak için **Kayıt Yetkilisi** rolüne veya **Rolleri Yönet** yetkisine sahip olmalısın.',
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    if (!ayar.unregisteredRoleId) {
      const kart = modernKart({
        baslik: `${E.uyari} Eksik Ayar`,
        giris: 'Önce `/kayıtkur` üzerinden **Kayıtsız Rolü** ayarlanmalıdır.',
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const secilenUser = etkilesim.options.getUser('kullanici');
    const girilenId = etkilesim.options.getString('id')?.trim();
    const hedefId = secilenUser?.id || girilenId;

    if (!hedefId || !/^\d{17,20}$/.test(hedefId)) {
      const kart = modernKart({
        baslik: `${E.red} Geçersiz Kullanıcı`,
        giris: "Geçerli bir kullanıcı etiketlemeli veya Discord ID'si girmelisin.",
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const hedefUye = await etkilesim.guild.members.fetch(hedefId).catch(() => null);
    if (!hedefUye) {
      const kart = modernKart({
        baslik: `${E.red} Üye Bulunamadı`,
        giris: 'Belirtilen kullanıcı sunucuda bulunamadı.',
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const botUye = etkilesim.guild.members.me;
    const kayitsizRol =
      etkilesim.guild.roles.cache.get(ayar.unregisteredRoleId) ||
      (await etkilesim.guild.roles.fetch(ayar.unregisteredRoleId).catch(() => null));

    if (!kayitsizRol || (botUye && kayitsizRol.position >= botUye.roles.highest.position)) {
      const rolHataKart = modernKart({
        baslik: `${E.red} Rol Hiyerarşisi Yetersiz`,
        giris: `<@&${ayar.unregisteredRoleId}> rolünü verebilmem için bot rolünün bu rolün üzerinde olması gerekiyor.`,
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [rolHataKart], flags: [GIZLI, V2] });
    }

    const botHighest = botUye?.roles?.highest?.position || 0;
    const korunacakRoller = hedefUye.roles.cache.filter((r) => r.managed || r.position >= botHighest);
    const yeniRoller = [...new Set([...korunacakRoller.map((r) => r.id), ayar.unregisteredRoleId])];

    const rolGuncellendi = await hedefUye.roles
      .set(yeniRoller, `[Kayıtsız] ${etkilesim.user.tag}`)
      .then(() => true)
      .catch(() => false);

    if (!rolGuncellendi) {
      const yetkiHataKart = modernKart({
        baslik: `${E.red} İşlem Başarısız`,
        giris: `<@${hedefUye.id}> kullanıcısının rolleri güncellenemedi. Rol sıramı ve **Rolleri Yönet** yetkimi kontrol et.`,
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [yetkiHataKart], flags: [GIZLI, V2] });
    }

    const kayitsizNick = kayitsizIsimHazirla(ayar.unregisteredName, hedefUye);
    if (kayitsizNick) {
      await hedefUye.setNickname(kayitsizNick, `[Kayıtsız] ${etkilesim.user.tag}`).catch(() => {});
    }

    const kart = modernKart({
      baslik: `${E.uyari} Üye Kayıtsıza Atıldı`,
      giris: `<@${hedefUye.id}> kullanıcısının yönetilebilir rolleri alınarak <@&${ayar.unregisteredRoleId}> rolü verildi.`,
      altBilgi: altBilgiStandart,
    });

    return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
  },
};
