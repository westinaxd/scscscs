// src/commands/hosgeldin.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  OverwriteType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../database');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Giriş - Çıkış';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;
const GUN_MS = 24 * 60 * 60 * 1000;

const VARSAYILAN_AYAR = {
  enabled: true,
  cardMode: 'both', // 'both' | 'card' | 'text'
  cardBgUrl: null,
  welcomeChannelId: null,
  leaveChannelId: null,
  autoRoleId: null,
  newAccountDays: 7,
  newAccountJailEnabled: true,
  welcomeTitle: `${E.giris} Sunucumuza Hoş Geldin!`,
  welcomeMessage: [
    `• **Hoş Geldin:** {user} (\`{tag}\`)`,
    `• **Üye Sayısı:** \`{memberCount}\` • **Kuruluş:** {createdAt}`,
  ].join('\n'),
  leaveMessage: [
    `• **Ayrılan Üye:** **{username}** (\`{id}\`)`,
    `• **Kalan Üye:** \`{memberCount}\``,
  ].join('\n'),
};

const KART_MODLARI = {
  both: 'Görselli + Metin',
  card: 'Sadece Görselli Kart',
  text: 'Görselsiz (Sadece Metin)',
};

const islenenEtkilesimler = new WeakSet();

function ayarGetir(guildId) {
  const kayitli = getConfig(guildId, 'welcome', {});
  const merged = {
    ...VARSAYILAN_AYAR,
    ...(kayitli && typeof kayitli === 'object' ? kayitli : {}),
  };
  const gun = Number(merged.newAccountDays);
  merged.newAccountDays = Number.isFinite(gun) && gun >= 1 && gun <= 365 ? gun : 7;
  merged.cardMode = KART_MODLARI[merged.cardMode] ? merged.cardMode : 'both';
  return merged;
}

function hesapYeniMi(uye, gunEsigi = 7) {
  const olusturmaZamani = uye?.user?.createdTimestamp;
  if (!olusturmaZamani) return false;
  const yasGun = (Date.now() - olusturmaZamani) / GUN_MS;
  return yasGun < gunEsigi;
}

function degiskenleriUygula(metin, uye, sunucu, ayar = VARSAYILAN_AYAR) {
  if (!metin) return '';
  const olusturmaTarihi = uye?.user?.createdTimestamp
    ? `<t:${Math.floor(uye.user.createdTimestamp / 1000)}:R>`
    : 'Bilinmiyor';

  const yeniMi = hesapYeniMi(uye, ayar.newAccountDays);
  const yeniRozet = yeniMi
    ? `\n• ${E.uyari} **Yeni Hesap Uyarısı:** Hesap \`${ayar.newAccountDays}\` günden genç!`
    : '';

  return (
    String(metin)
      .replaceAll('{user}', `<@${uye.id}>`)
      .replaceAll('{username}', uye?.user?.username || 'Üye')
      .replaceAll('{tag}', uye?.user?.tag || uye?.user?.username || 'Üye')
      .replaceAll('{id}', uye.id)
      .replaceAll('{guild}', sunucu?.name || 'Sunucu')
      .replaceAll('{memberCount}', String(sunucu?.memberCount ?? '?'))
      .replaceAll('{createdAt}', olusturmaTarihi) + yeniRozet
  );
}

async function cezaliRolunuHazirlaVeKanallariKilitle(sunucu) {
  let cezaliRol = sunucu.roles.cache.find((r) => r.name.toLowerCase() === 'cezalı');

  if (!cezaliRol) {
    cezaliRol = await sunucu.roles.create({
      name: 'Cezalı',
      color: ui.BRAND.cezali,
      permissions: [],
      reason: 'Weston: Yeni hesap karantina rolü oluşturuldu',
    });
  }

  for (const [, kanal] of sunucu.channels.cache) {
    if (!kanal.permissionOverwrites) continue;
    const mevcut = kanal.permissionOverwrites.cache.get(cezaliRol.id);
    const zatenKapali =
      mevcut &&
      mevcut.deny.has(PermissionFlagsBits.ViewChannel) &&
      mevcut.deny.has(PermissionFlagsBits.SendMessages) &&
      mevcut.deny.has(PermissionFlagsBits.Connect);

    if (!zatenKapali) {
      await kanal.permissionOverwrites
        .edit(
          cezaliRol.id,
          {
            ViewChannel: false,
            SendMessages: false,
            Connect: false,
            Speak: false,
            AddReactions: false,
            CreatePublicThreads: false,
            CreatePrivateThreads: false,
          },
          { type: OverwriteType.Role, reason: 'Weston: Cezalı rolü hiçbir kanalı göremesin' },
        )
        .catch(() => {});
    }
  }

  return cezaliRol;
}

function panelGorunumuOlustur(guild, userId, ayar, client = null, devreDisi = false) {
  const genelAktif = Boolean(ayar.enabled);

  const genelSatir = {
    metin:
      `${E.settings} **Genel Giriş - Çıkış Sistemi**\n` +
      `${genelAktif ? E.greendot : E.reddot} ${genelAktif ? `${E.onay} Aktif` : `${E.red} Pasif`}`,
    buton: {
      customId: 'hosgeldin:durum_degis',
      label: genelAktif ? 'Kapat' : 'Aç',
      emoji: genelAktif ? E.kapali : E.acik,
      style: genelAktif ? ButtonStyle.Secondary : ButtonStyle.Success,
      disabled: devreDisi,
    },
  };

  const yeniHesapSatir = {
    metin:
      `${E.uyari} **Yeni Hesap Koruması**\n` +
      `${ayar.newAccountJailEnabled ? E.greendot : E.reddot} ` +
      (ayar.newAccountJailEnabled
        ? `${E.onay} \`Açık\` (\`< ${ayar.newAccountDays} gün\` → **Cezalı**)`
        : `${E.red} \`Kapalı\``),
    buton: {
      customId: 'hosgeldin:yeni_hesap_degis',
      label: ayar.newAccountJailEnabled ? 'Kapat' : 'Aç',
      emoji: ayar.newAccountJailEnabled ? E.kapali : E.acik,
      style: ayar.newAccountJailEnabled ? ButtonStyle.Danger : ButtonStyle.Success,
      disabled: devreDisi,
    },
  };

  const kart = ui.kart({
    baslik: `${E.settings} ${guild.name} • Giriş & Çıkış Kontrol Merkezi`,
    giris:
      `${E.developer} **Yetkili:** <@${userId}>\n` +
      `${E.info} Görsel modunu (**${KART_MODLARI[ayar.cardMode]}**), kanalları, oto-rolü ve mesajları buradan yönetebilirsin.\n` +
      `Değişkenler: \`{user}\`, \`{username}\`, \`{tag}\`, \`{id}\`, \`{guild}\`, \`{memberCount}\`, \`{createdAt}\``,
    gorselUrl: guild.iconURL({ extension: 'png', size: 256 }) || undefined,
    client,
    renk: genelAktif ? ui.BRAND.ok : ui.BRAND.err,
    bolumler: [
      {
        baslik: `${E.liste} Sistem Anahtarları`,
        cizgi: true,
        maddeler: [genelSatir, yeniHesapSatir],
      },
      {
        baslik: `${E.info_2} Mevcut Yapılandırma:`,
        cizgi: true,
        maddeler: [
          `• ${E.photo} **Görsel Modu:** \`${KART_MODLARI[ayar.cardMode]}\` • **Arka Plan:** ${ayar.cardBgUrl ? '`Özel URL`' : '`Varsayılan Weston`'}`,
          `• ${E.giris} **Giriş Kanalı:** ${ayar.welcomeChannelId ? `<#${ayar.welcomeChannelId}>` : '`Ayarlanmadı`'} • ${E.cikis} **Çıkış Kanalı:** ${ayar.leaveChannelId ? `<#${ayar.leaveChannelId}>` : '`Ayarlanmadı`'}`,
          `• ${E.roleadd} **Oto-Rol:** ${ayar.autoRoleId ? `<@&${ayar.autoRoleId}>` : '`Kapalı`'}`,
          `• ${E.kalem} **Giriş Başlığı:** \`${(ayar.welcomeTitle || '').slice(0, 60)}\``,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('hosgeldin:kart_modu')
          .setPlaceholder('Görsel / metin modunu seç...')
          .setDisabled(devreDisi)
          .addOptions([
            {
              label: 'Görselli + Metin',
              value: 'both',
              default: ayar.cardMode === 'both',
              description: 'Weston kartı ve V2 metin kartını birlikte gönderir',
            },
            {
              label: 'Sadece Görselli Kart',
              value: 'card',
              default: ayar.cardMode === 'card',
              description: 'Yalnızca özel görselli kart gönderir',
            },
            {
              label: 'Görselsiz (Sadece Metin)',
              value: 'text',
              default: ayar.cardMode === 'text',
              description: 'Görsel üretmeden sadece V2 metin kartı gönderir',
            },
          ]),
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId('hosgeldin:giris_kanal')
          .setPlaceholder('Giriş (Hoş Geldin) kanalını seç...')
          .setDisabled(devreDisi)
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId('hosgeldin:cikis_kanal')
          .setPlaceholder('Çıkış (Ayrılış) kanalını seç...')
          .setDisabled(devreDisi)
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
      ),
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId('hosgeldin:oto_rol')
          .setPlaceholder('Yeni üyelere verilecek oto-rolü seç...')
          .setDisabled(devreDisi),
      ),
      new ActionRowBuilder().addComponents(
        ui.butonOlustur({
          customId: 'hosgeldin:mesaj_duzenle',
          label: 'Mesaj & Arka Plan',
          emoji: E.kalem,
          style: ButtonStyle.Primary,
          disabled: devreDisi,
        }),
        ui.butonOlustur({
          customId: 'hosgeldin:test_et',
          label: 'Giriş Kartını Test Et',
          emoji: E.send,
          style: ButtonStyle.Secondary,
          disabled: devreDisi || !ayar.welcomeChannelId,
        }),
        ui.butonOlustur({
          customId: 'hosgeldin:otorol_temizle',
          label: 'Oto-Rolü Kaldır',
          emoji: E.trash,
          style: ButtonStyle.Secondary,
          disabled: devreDisi || !ayar.autoRoleId,
        }),
        ui.butonOlustur({
          customId: 'hosgeldin:varsayilan',
          label: 'Varsayılana Dön',
          emoji: E.yenile,
          style: ButtonStyle.Secondary,
          disabled: devreDisi,
        }),
      ),
    ],
  });

  return {
    components: [kart],
  };
}

async function guvenliGuncelle(etkilesim, payload) {
  if (islenenEtkilesimler.has(etkilesim) || etkilesim.replied || etkilesim.deferred) return;
  islenenEtkilesimler.add(etkilesim);
  await etkilesim.update(payload).catch((err) => {
    if (err?.code !== 10062 && err?.code !== 40060) throw err;
  });
}

async function guvenliYanit(etkilesim, payload) {
  if (islenenEtkilesimler.has(etkilesim) || etkilesim.replied || etkilesim.deferred) return;
  islenenEtkilesimler.add(etkilesim);
  await etkilesim.reply(payload).catch((err) => {
    if (err?.code !== 10062 && err?.code !== 40060) throw err;
  });
}

async function hosgeldinEtkilesimIsle(etkilesim) {
  if (!etkilesim.inGuild()) return false;
  const id = etkilesim.customId || '';
  if (!id.startsWith('hosgeldin:')) return false;

  if (islenenEtkilesimler.has(etkilesim) || etkilesim.replied || etkilesim.deferred) {
    return true;
  }

  if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    await guvenliYanit(etkilesim, {
      ...ui.kartErr(MODUL, 'Bu ayarları değiştirmek için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
      flags: [GIZLI, V2],
    });
    return true;
  }

  const parcalar = id.split(':');
  const aksiyon = parcalar[1];
  let ayar = ayarGetir(etkilesim.guildId);

  if (aksiyon === 'kart_modu') {
    const secim = etkilesim.values?.[0];
    ayar.cardMode = KART_MODLARI[secim] ? secim : 'both';
    setConfig(etkilesim.guildId, 'welcome', ayar);
    await guvenliGuncelle(etkilesim, {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'giris_kanal') {
    ayar.welcomeChannelId = etkilesim.values[0];
    setConfig(etkilesim.guildId, 'welcome', ayar);
    await guvenliGuncelle(etkilesim, {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'cikis_kanal') {
    ayar.leaveChannelId = etkilesim.values[0];
    setConfig(etkilesim.guildId, 'welcome', ayar);
    await guvenliGuncelle(etkilesim, {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'oto_rol') {
    const rol = etkilesim.guild.roles.cache.get(etkilesim.values[0]);
    const botRol = etkilesim.guild.members.me?.roles.highest;

    if (!rol || rol.managed || rol.id === etkilesim.guild.roles.everyone.id) {
      await guvenliYanit(etkilesim, {
        ...ui.kartErr(MODUL, 'Bu rol oto-rol olarak atanamaz.'),
        flags: [GIZLI, V2],
      });
      return true;
    }

    if (botRol && rol.position >= botRol.position) {
      await guvenliYanit(etkilesim, {
        ...ui.kartErr(
          MODUL,
          `<@&${rol.id}> rolü botun en yüksek rolünden yukarıda veya eşit; rol verilebilmesi için bot rolünü üste taşı.`,
        ),
        flags: [GIZLI, V2],
      });
      return true;
    }

    ayar.autoRoleId = rol.id;
    setConfig(etkilesim.guildId, 'welcome', ayar);
    await guvenliGuncelle(etkilesim, {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'yeni_hesap_degis') {
    ayar.newAccountJailEnabled = !ayar.newAccountJailEnabled;
    if (ayar.newAccountJailEnabled) {
      await cezaliRolunuHazirlaVeKanallariKilitle(etkilesim.guild);
    }
    setConfig(etkilesim.guildId, 'welcome', ayar);
    await guvenliGuncelle(etkilesim, {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'otorol_temizle') {
    ayar.autoRoleId = null;
    setConfig(etkilesim.guildId, 'welcome', ayar);
    await guvenliGuncelle(etkilesim, {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'durum_degis') {
    ayar.enabled = !ayar.enabled;
    setConfig(etkilesim.guildId, 'welcome', ayar);
    await guvenliGuncelle(etkilesim, {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'varsayilan') {
    ayar = {
      ...VARSAYILAN_AYAR,
      welcomeChannelId: ayar.welcomeChannelId,
      leaveChannelId: ayar.leaveChannelId,
    };
    setConfig(etkilesim.guildId, 'welcome', ayar);
    await guvenliGuncelle(etkilesim, {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'test_et') {
    const kanal =
      etkilesim.guild.channels.cache.get(ayar.welcomeChannelId) ||
      (await etkilesim.guild.channels.fetch(ayar.welcomeChannelId).catch(() => null));

    if (!kanal || !kanal.isTextBased()) {
      await guvenliYanit(etkilesim, {
        ...ui.kartErr(MODUL, 'Giriş kanalı bulunamadı veya metin tabanlı değil.'),
        flags: [GIZLI, V2],
      });
      return true;
    }

    const { welcomeCardOlustur } = require('../modules/welcomeCard');
    const gorselDahil = ayar.cardMode === 'card' || ayar.cardMode === 'both';
    const metinDahil = ayar.cardMode === 'text' || ayar.cardMode === 'both';

    const kartEki = gorselDahil
      ? await welcomeCardOlustur({
          tur: 'welcome',
          uye: etkilesim.member,
          sunucu: etkilesim.guild,
          ayar,
        })
      : null;

    const testKart = ui.kart({
      baslik: degiskenleriUygula(ayar.welcomeTitle, etkilesim.member, etkilesim.guild, ayar),
      giris: metinDahil
        ? degiskenleriUygula(ayar.welcomeMessage, etkilesim.member, etkilesim.guild, ayar)
        : undefined,
      fotoUrl: kartEki ? kartEki.attachmentUrl : undefined,
      gorselUrl: etkilesim.user.displayAvatarURL({ extension: 'png', size: 256 }),
      client: etkilesim.client,
      renk: ui.BRAND.ok,
      altBilgi: `${ui.BRAND.footer} • ${MODUL} (Test)`,
    });

    await kanal.send({
      components: [testKart],
      files: kartEki ? [kartEki.eki] : [],
      flags: V2,
      allowedMentions: { users: [etkilesim.user.id] },
    });

    await guvenliYanit(etkilesim, {
      ...ui.kartOk(
        MODUL,
        `Test giriş çıktısı (**${KART_MODLARI[ayar.cardMode]}**) <#${kanal.id}> kanalına gönderildi.`,
      ),
      flags: [GIZLI, V2],
    });
    return true;
  }

  if (aksiyon === 'mesaj_duzenle') {
    const kaynakMesajId = etkilesim.message?.id || '0';
    const modal = new ModalBuilder()
      .setCustomId(`hosgeldin:modal:${kaynakMesajId}`)
      .setTitle('Giriş, Çıkış ve Görsel Ayarları');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('welcomeTitle')
          .setLabel('Giriş Kartı Başlığı')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(120)
          .setValue((ayar.welcomeTitle || VARSAYILAN_AYAR.welcomeTitle).slice(0, 120)),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('newAccountDays')
          .setLabel('Yeni Hesap Eşiği (Gün) & Arka Plan URL (opsiyonel)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(300)
          .setValue(
            ayar.cardBgUrl
              ? `${ayar.newAccountDays || 7} | ${ayar.cardBgUrl}`
              : String(ayar.newAccountDays || 7),
          ),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('welcomeMessage')
          .setLabel('Giriş Mesajı ({user}, {memberCount})')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1200)
          .setValue((ayar.welcomeMessage || VARSAYILAN_AYAR.welcomeMessage).slice(0, 1200)),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('leaveMessage')
          .setLabel('Çıkış Mesajı ({username}, {memberCount})')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1200)
          .setValue((ayar.leaveMessage || VARSAYILAN_AYAR.leaveMessage).slice(0, 1200)),
      ),
    );

    if (!islenenEtkilesimler.has(etkilesim) && !etkilesim.replied && !etkilesim.deferred) {
      islenenEtkilesimler.add(etkilesim);
      await etkilesim.showModal(modal).catch((err) => {
        if (err?.code !== 10062 && err?.code !== 40060) throw err;
      });
    }
    return true;
  }

  if (aksiyon === 'modal') {
    const kaynakMesajId = parcalar[2];
    const hamGunBg = etkilesim.fields.getTextInputValue('newAccountDays').trim();
    const [gunKismi, bgKismi] = hamGunBg.split('|').map((s) => s.trim());
    const gunDeger = Number.parseInt(gunKismi, 10);

    ayar.newAccountDays = Number.isFinite(gunDeger) && gunDeger >= 1 && gunDeger <= 365 ? gunDeger : 7;
    ayar.cardBgUrl = bgKismi && /^https?:\/\//i.test(bgKismi) ? bgKismi : null;
    ayar.welcomeTitle = etkilesim.fields.getTextInputValue('welcomeTitle').trim();
    ayar.welcomeMessage = etkilesim.fields.getTextInputValue('welcomeMessage').trim();
    ayar.leaveMessage = etkilesim.fields.getTextInputValue('leaveMessage').trim();
    setConfig(etkilesim.guildId, 'welcome', ayar);

    const guncelGorunum = {
      ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
      flags: [GIZLI, V2],
    };

    if (etkilesim.message) {
      await guvenliGuncelle(etkilesim, guncelGorunum);
    } else {
      if (kaynakMesajId && kaynakMesajId !== '0' && etkilesim.channel) {
        await etkilesim.channel.messages.edit(kaynakMesajId, guncelGorunum).catch(() => {});
      }
      await guvenliYanit(etkilesim, {
        ...ui.kartOk(MODUL, `Ayarlar güncellendi (Yeni hesap sınırı: **${ayar.newAccountDays} gün**).`),
        flags: [GIZLI, V2],
      });
    }
    return true;
  }

  return false;
}

async function panelGoster(etkilesim, mod = 'reply') {
  if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    const err = {
      ...ui.kartErr(MODUL, 'Bu komutu kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
      flags: [GIZLI, V2],
    };
    return mod === 'update' ? etkilesim.update(err) : etkilesim.reply(err);
  }

  const ayar = ayarGetir(etkilesim.guildId);
  const payload = {
    ...panelGorunumuOlustur(etkilesim.guild, etkilesim.user.id, ayar, etkilesim.client),
    flags: [GIZLI, V2],
  };

  if (mod === 'update') {
    return etkilesim.update(payload).catch(() => etkilesim.reply(payload));
  }
  return etkilesim.reply(payload);
}

module.exports = {
  category: 'sistem',
  etkilesimOneki: 'hosgeldin:',
  degiskenleriUygula,
  ayarGetir,
  hesapYeniMi,
  cezaliRolunuHazirlaVeKanallariKilitle,
  hosgeldinEtkilesimIsle,
  panelGoster,
  VARSAYILAN_AYAR,
  data: new SlashCommandBuilder()
    .setName('giriş-çıkış')
    .setDescription('Giriş-çıkış sistemini ayarlar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(etkilesim) {
    return panelGoster(etkilesim, 'reply');
  },
};
