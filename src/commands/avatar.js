// src/commands/avatar.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const MODUL = 'Avatar';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

function formatLinkleri(hedef) {
  const animasyonlu = hedef.avatar?.startsWith('a_');
  const formatlar = ['png', 'jpg', 'webp'];
  if (animasyonlu) formatlar.unshift('gif');

  return formatlar
    .map((ext) => `[${ext.toUpperCase()}](${hedef.displayAvatarURL({ extension: ext, size: 4096 })})`)
    .join(' • ');
}

function gorunumOlustur(user, member, tur = 'global', client = null, devreDisi = false) {
  const sunucuAvatariVar = Boolean(member?.avatar);
  const sunucuSecili = tur === 'server';

  let aktifHedef = user;
  let baslik = `${E.photo} ${user.username} • Ana Avatar`;
  let giris = `${E.indir} **İndirme Formatları:** ${formatLinkleri(user)}`;

  if (sunucuSecili) {
    if (sunucuAvatariVar) {
      aktifHedef = member;
      baslik = `${E.photo} ${member.displayName} • Sunucu Avatarı`;
      giris = `${E.indir} **İndirme Formatları:** ${formatLinkleri(member)}`;
    } else {
      baslik = `${E.photo} ${user.username} • Ana Avatar`;
      giris = [
        `${E.uyari} *Bu kullanıcının sunucuya özel avatarı bulunmadığı için ana profil avatarı gösteriliyor.*`,
        `${E.indir} **İndirme Formatları:** ${formatLinkleri(user)}`,
      ].join('\n');
    }
  }

  const animasyonlu = aktifHedef.avatar?.startsWith('a_');
  const tarayiciUzantisi = animasyonlu ? 'gif' : 'png';
  const tamBoyutUrl = aktifHedef.displayAvatarURL({
    extension: tarayiciUzantisi,
    size: 4096,
  });

  const menu = new StringSelectMenuBuilder()
    .setCustomId('avatar:secim')
    .setPlaceholder('Görüntülemek istediğin avatar türünü seç...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Ana Avatar (Global)',
        description: 'Kullanıcının genel Discord profil fotoğrafı',
        value: 'global',
        emoji: E.photo,
        default: !sunucuSecili || !sunucuAvatariVar,
      },
      {
        label: 'Sunucu Avatarı',
        description: sunucuAvatariVar
          ? 'Bu sunucuya özel ayarladığı profil fotoğrafı'
          : 'Bu sunucuda özel avatarı yok',
        value: 'server',
        emoji: E.discover,
        default: sunucuSecili && sunucuAvatariVar,
      },
    ]);

  const linkButonu = ui.butonOlustur({
    label: `Tarayıcıda Aç (4K ${tarayiciUzantisi.toUpperCase()})`,
    emoji: E.link,
    style: ButtonStyle.Link,
    url: tamBoyutUrl,
    disabled: devreDisi,
  });

  const kart = ui.kart({
    baslik,
    giris,
    gorselUrl: user.displayAvatarURL({ extension: 'png', size: 256 }),
    fotoUrl: tamBoyutUrl,
    client,
    renk: ui.BRAND.color,
    bolumler: [
      {
        baslik: `${E.info_2} Kullanıcı Bilgisi`,
        cizgi: true,
        maddeler: [
          `• ${E.member} **Kullanıcı:** <@${user.id}> (\`${user.tag}\`)`,
          `• ${E.kod} **ID:** \`${user.id}\``,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • ID: ${user.id}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(menu),
      new ActionRowBuilder().addComponents(linkButonu),
    ],
  });

  return {
    components: [kart],
    flags: V2,
  };
}

module.exports = {
  category: 'kullanici',
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription("Belirtilen kullanıcının veya ID'nin ana ve sunucu avatarını gösterir")
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Avatarına bakmak istediğin kullanıcıyı etiketle'),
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

    let aktifTur = 'global';
    const mesaj = await etkilesim.editReply(
      gorunumOlustur(user, member, aktifTur, etkilesim.client),
    );

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId === 'avatar:secim' && i.user.id === etkilesim.user.id,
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
