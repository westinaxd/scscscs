// src/commands/banner.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const MODUL = 'Banner';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

function formatLinkleri(hedef) {
  const animasyonlu = hedef.banner?.startsWith('a_');
  const formatlar = ['png', 'jpg', 'webp'];
  if (animasyonlu) formatlar.unshift('gif');

  return formatlar
    .map((ext) => `[${ext.toUpperCase()}](${hedef.bannerURL({ extension: ext, size: 4096 })})`)
    .join(' • ');
}

function gorunumOlustur(user, member, tur = 'global', client = null, devreDisi = false) {
  const anaBannerVar = Boolean(user.banner);
  const sunucuBannerVar = Boolean(member?.banner);
  const sunucuSecili = tur === 'server';

  let aktifHedef = null;
  let baslik = `${E.photo} ${user.username} • Ana Banner`;
  let giris = '';

  if (sunucuSecili) {
    if (sunucuBannerVar) {
      aktifHedef = member;
      baslik = `${E.discover} ${member.displayName} • Sunucu Bannerı`;
      giris = `${E.indir} **İndirme Formatları:** ${formatLinkleri(member)}`;
    } else if (anaBannerVar) {
      aktifHedef = user;
      baslik = `${E.photo} ${user.username} • Ana Banner`;
      giris = [
        `${E.uyari} *Bu kullanıcının sunucuya özel bannerı bulunmadığı için ana profil bannerı gösteriliyor.*`,
        `${E.indir} **İndirme Formatları:** ${formatLinkleri(user)}`,
      ].join('\n');
    } else {
      giris = `${E.uyari} Bu kullanıcının ne sunucuya özel ne de genel profil bannerı bulunuyor.`;
      if (user.hexAccentColor) {
        giris += `\n${E.info_2} **Profil Vurgu Rengi:** \`${user.hexAccentColor.toUpperCase()}\``;
      }
    }
  } else if (anaBannerVar) {
    aktifHedef = user;
    baslik = `${E.photo} ${user.username} • Ana Banner`;
    giris = `${E.indir} **İndirme Formatları:** ${formatLinkleri(user)}`;
  } else if (sunucuBannerVar) {
    aktifHedef = member;
    baslik = `${E.discover} ${member.displayName} • Sunucu Bannerı`;
    giris = [
      `${E.uyari} *Bu kullanıcının genel bannerı bulunmadığı için sunucuya özel bannerı gösteriliyor.*`,
      `${E.indir} **İndirme Formatları:** ${formatLinkleri(member)}`,
    ].join('\n');
  } else {
    giris = `${E.uyari} Bu kullanıcının profilinde ayarlı bir banner bulunmuyor.`;
    if (user.hexAccentColor) {
      giris += `\n${E.info} **Profil Vurgu Rengi:** \`${user.hexAccentColor.toUpperCase()}\``;
    }
  }

  const kartRenk = aktifHedef ? ui.BRAND.color : user.accentColor || ui.BRAND.color;
  const bilesenSatirlari = [];
  let tamBoyutUrl = null;
  let tarayiciUzantisi = 'png';

  if (anaBannerVar || sunucuBannerVar) {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('banner:secim')
      .setPlaceholder('Görüntülemek istediğin banner türünü seç...')
      .setDisabled(devreDisi)
      .addOptions([
        {
          label: 'Ana Banner (Global)',
          description: anaBannerVar
            ? 'Kullanıcının genel Discord profil bannerı'
            : 'Genel profil bannerı ayarlanmamış',
          value: 'global',
          emoji: E.photo,
          default: (!sunucuSecili && anaBannerVar) || (!sunucuBannerVar && anaBannerVar),
        },
        {
          label: 'Sunucu Bannerı',
          description: sunucuBannerVar
            ? 'Bu sunucuya özel ayarladığı profil bannerı'
            : 'Bu sunucuda özel bannerı yok',
          value: 'server',
          emoji: E.discover,
          default: (sunucuSecili && sunucuBannerVar) || (!anaBannerVar && sunucuBannerVar),
        },
      ]);

    bilesenSatirlari.push(new ActionRowBuilder().addComponents(menu));

    if (aktifHedef) {
      const animasyonlu = aktifHedef.banner?.startsWith('a_');
      tarayiciUzantisi = animasyonlu ? 'gif' : 'png';
      tamBoyutUrl = aktifHedef.bannerURL({
        extension: tarayiciUzantisi,
        size: 4096,
      });

      const linkButonu = ui.butonOlustur({
        label: `Tarayıcıda Aç (4K ${tarayiciUzantisi.toUpperCase()})`,
        emoji: E.linkk || E.link,
        style: ButtonStyle.Link,
        url: tamBoyutUrl,
        disabled: devreDisi,
      });

      bilesenSatirlari.push(new ActionRowBuilder().addComponents(linkButonu));
    }
  }

  const kart = ui.kart({
    baslik,
    giris,
    gorselUrl: user.displayAvatarURL({ extension: 'png', size: 256 }),
    fotoUrl: tamBoyutUrl || undefined,
    client,
    renk: kartRenk,
    bolumler: [
      {
        baslik: `${E.info_2 || E.info} Kullanıcı Bilgisi`,
        cizgi: true,
        maddeler: [
          `• ${E.member} **Kullanıcı:** <@${user.id}> (\`${user.tag}\`)`,
          `• ${E.kod} **ID:** \`${user.id}\``,
          !aktifHedef && user.hexAccentColor
            ? `• ${E.stil || E.settings} **Vurgu Rengi:** \`${user.hexAccentColor.toUpperCase()}\``
            : null,
        ].filter(Boolean),
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • ID: ${user.id}`,
    bilesenSatirlari,
  });

  return {
    components: [kart],
    flags: V2,
  };
}

module.exports = {
  category: 'kullanici',
  data: new SlashCommandBuilder()
    .setName('banner')
    .setDescription("Belirtilen kullanıcının veya ID'nin ana ve sunucu bannerını gösterir")
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Bannerına bakmak istediğin kullanıcıyı etiketle'),
    )
    .addStringOption((o) =>
      o.setName('id').setDescription("Sunucuda olmayan veya ID'si bilinen kullanıcının Discord ID'si"),
    ),

  async execute(etkilesim) {
    const secilenKullanici = etkilesim.options.getUser('kullanici');
    const girilenId = etkilesim.options.getString('id')?.trim();
    const hedefId = secilenKullanici?.id || girilenId || etkilesim.user.id;

    if (!/^\d{17,20}$/.test(hedefId)) {
      return etkilesim.reply({
        ...ui.kartErr(MODUL, "Geçerli bir Discord kullanıcı ID'si girmelisin (17-20 haneli sayı).", true),
      });
    }

    await etkilesim.deferReply();

    let user;
    try {
      user = await etkilesim.client.users.fetch(hedefId, { force: true });
    } catch {
      return etkilesim.editReply({
        ...ui.kartErr(MODUL, "Bu ID'ye sahip bir Discord kullanıcısı bulunamadı.", false),
        flags: V2,
      });
    }

    const member = etkilesim.guild
      ? await etkilesim.guild.members.fetch(hedefId).catch(() => null)
      : null;

    let aktifTur = user.banner ? 'global' : 'server';
    const mesaj = await etkilesim.editReply(
      gorunumOlustur(user, member, aktifTur, etkilesim.client),
    );

    if (!user.banner && !member?.banner) return;

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId === 'banner:secim' && i.user.id === etkilesim.user.id,
      time: 120_000,
    });

    toplayici.on('collect', async (i) => {
      aktifTur = i.values[0];
      await i.update(gorunumOlustur(user, member, aktifTur, etkilesim.client));
    });

    toplayici.on('end', () => {
      etkilesim
        .editReply(gorunumOlustur(user, member, aktifTur, etkilesim.client, true))
        .catch(() => {});
    });
  },
};
