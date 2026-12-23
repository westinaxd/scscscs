// src/commands/botprofil.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  Team,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../database');
const ui = require('../ui');

const MODUL = 'Bot Sunucu Görseli';
const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const GIZLI = MessageFlags.Ephemeral;

const aktifPanelOturumlari = new Map();

async function botSahibiMi(etkilesim) {
  const userId = etkilesim.user?.id;
  if (!userId) return false;

  if (process.env.OWNER_ID) {
    const sahipIdler = process.env.OWNER_ID
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (sahipIdler.includes(userId)) return true;
  }

  try {
    const client = etkilesim.client;
    if (!client.application?.owner) {
      await client.application?.fetch();
    }
    const sahip = client.application?.owner;
    if (sahip instanceof Team) {
      return sahip.ownerId === userId || sahip.members?.has(userId);
    }
    if (sahip?.id) {
      return sahip.id === userId;
    }
  } catch {
    // owner fetch başarısızsa false
  }

  return false;
}

function sunucuKaydiniGetir(guildId) {
  return getConfig(guildId, 'bot_server_visuals', {
    avatarUrl: null,
    bannerUrl: null,
  });
}

function sunucuKaydiniYaz(guildId, veri) {
  setConfig(guildId, 'bot_server_visuals', veri);
}

function panelGorunumunuOlustur(etkilesim, oturumKey, devreDisi = false) {
  const guild = etkilesim.guild;
  const kayit = sunucuKaydiniGetir(guild.id);
  const varsayilanPp = etkilesim.client.user.displayAvatarURL({ extension: 'png', size: 256 });

  const aktifPp = kayit.avatarUrl || varsayilanPp;
  const aktifBanner = kayit.bannerUrl || null;

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`botprofil:menu:${oturumKey}`)
    .setPlaceholder('PP / Banner ayarla veya sıfırla...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Sunucu PP Ayarla',
        description: 'Fotoğraf linki girerek bu sunucudaki bot PP’sini değiştir',
        value: 'set_avatar',
        emoji: E.westonAvatar,
      },
      {
        label: 'Sunucu Banner Ayarla',
        description: 'Fotoğraf linki girerek bu sunucudaki bot banner’ını değiştir',
        value: 'set_banner',
        emoji: E.server,
      },
      {
        label: 'PP ve Banner İkisini Ayarla',
        description: 'Aynı anda hem sunucu PP hem banner linki gir',
        value: 'set_both',
        emoji: E.arti,
      },
      {
        label: 'PP Sıfırla',
        description: 'Sunucuya özel bot PP’sini kaldırıp varsayılana dön',
        value: 'reset_avatar',
        emoji: E.yenile,
      },
      {
        label: 'Banner Sıfırla',
        description: 'Sunucuya özel bot banner’ını kaldır',
        value: 'reset_banner',
        emoji: E.trash,
      },
      {
        label: 'İkisini de Sıfırla',
        description: 'Bu sunucudaki özel PP ve banner ayarlarını sıfırla',
        value: 'reset_both',
        emoji: E.red,
      },
    ]);

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`botprofil:sifirla_hepsi:${oturumKey}`)
      .setLabel('İkisini Sıfırla')
      .setEmoji(E.yenile)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`botprofil:kapat:${oturumKey}`)
      .setLabel('Kapat')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi),
  );

  const kart = ui.kart({
    baslik: `${E.weston} ${guild.name} • Sunucu Görsel Kontrol Paneli`,
    giris: `${E.developer} **Sahip Paneli:** <@${etkilesim.user.id}> • Menüden **PP / Banner** seçip fotoğraf linki girebilir veya sıfırlayabilirsin.`,
    gorselUrl: aktifPp,
    fotoUrl: aktifBanner || undefined,
    bolumler: [
      {
        baslik: `${E.settings} Aktif Sunucu Görsel Durumu`,
        cizgi: true,
        maddeler: [
          `• ${E.westonAvatar} **Sunucu PP:** ${kayit.avatarUrl ? `[Özel Link](${kayit.avatarUrl})` : '`Varsayılan Bot PP’si`'}`,
          `• ${E.server} **Sunucu Banner:** ${kayit.bannerUrl ? `[Özel Link](${kayit.bannerUrl})` : '`Ayarlanmamış / Yok`'}`,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • Sahip Özel`,
    client: etkilesim.client,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(menu),
      butonSatiri,
    ],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

function gorselModaliOlustur(modalId, mod) {
  const modal = new ModalBuilder()
    .setCustomId(modalId)
    .setTitle(
      mod === 'set_avatar'
        ? 'Sunucu Bot PP Ayarla'
        : mod === 'set_banner'
          ? 'Sunucu Bot Banner Ayarla'
          : 'Sunucu PP & Banner Ayarla',
    );

  const satirlar = [];

  if (mod === 'set_avatar' || mod === 'set_both') {
    satirlar.push(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('avatar_link')
          .setLabel('PP Fotoğraf Linki (PNG / JPG / WEBP / GIF)')
          .setStyle(TextInputStyle.Short)
          .setPlaceholder('https://.../pp.png')
          .setRequired(mod === 'set_avatar'),
      ),
    );
  }

  if (mod === 'set_banner' || mod === 'set_both') {
    satirlar.push(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('banner_link')
          .setLabel('Banner Fotoğraf Linki (PNG / JPG / WEBP / GIF)')
          .setStyle(TextInputStyle.Short)
          .setPlaceholder('https://.../banner.png')
          .setRequired(mod === 'set_banner'),
      ),
    );
  }

  modal.addComponents(...satirlar);
  return modal;
}

async function sifirlamaIslemi(etkilesim, tur) {
  const guildId = etkilesim.guildId;
  const mevcut = sunucuKaydiniGetir(guildId);

  await ui.sunucuBotGorseliAyarla(etkilesim.client, guildId, { sifirlaTur: tur });

  const yeniKayit = {
    avatarUrl: tur === 'avatar' || tur === 'ikisi' ? null : mevcut.avatarUrl,
    bannerUrl: tur === 'banner' || tur === 'ikisi' ? null : mevcut.bannerUrl,
  };
  sunucuKaydiniYaz(guildId, yeniKayit);
}

async function botprofilEtkilesimIsle(etkilesim) {
  const id = etkilesim.customId || '';
  if (!id.startsWith('botprofil:')) return false;

  if (!etkilesim.inGuild()) {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .reply(ui.kartWarn(MODUL, 'Bu panel yalnızca sunucu içinde kullanılabilir.', true))
        .catch(() => {});
    }
    return true;
  }

  if (!(await botSahibiMi(etkilesim))) {
    if (!etkilesim.replied && !etkilesim.deferred) {
      await etkilesim
        .reply(ui.kartErr(MODUL, 'Bu menüyü yalnızca **bot sahibi** kullanabilir.', true))
        .catch(() => {});
    }
    return true;
  }

  const parcalar = id.split(':');
  const aksiyon = parcalar[1];
  const oturumKey = parcalar[2];

  if (aksiyon === 'menu' && etkilesim.isStringSelectMenu()) {
    const secim = etkilesim.values[0];

    if (secim === 'set_avatar' || secim === 'set_banner' || secim === 'set_both') {
      const modalId = `botprofil:modal:${secim}:${oturumKey}:${Date.now()}`;
      await etkilesim.showModal(gorselModaliOlustur(modalId, secim));

      const yanit = await etkilesim
        .awaitModalSubmit({
          filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
          time: 120_000,
        })
        .catch(() => null);

      if (!yanit) return true;

      await yanit.deferUpdate().catch(() => {});

      try {
        const mevcut = sunucuKaydiniGetir(etkilesim.guildId);
        const girilenAvatar =
          secim === 'set_avatar' || secim === 'set_both'
            ? yanit.fields.getTextInputValue('avatar_link')?.trim() || null
            : null;
        const girilenBanner =
          secim === 'set_banner' || secim === 'set_both'
            ? yanit.fields.getTextInputValue('banner_link')?.trim() || null
            : null;

        await ui.sunucuBotGorseliAyarla(etkilesim.client, etkilesim.guildId, {
          avatarUrl: girilenAvatar,
          bannerUrl: girilenBanner,
        });

        sunucuKaydiniYaz(etkilesim.guildId, {
          avatarUrl: girilenAvatar ?? mevcut.avatarUrl,
          bannerUrl: girilenBanner ?? mevcut.bannerUrl,
        });

        await yanit
          .editReply(panelGorunumunuOlustur(etkilesim, oturumKey, false))
          .catch(() => {});
      } catch (err) {
        await yanit
          .followUp(ui.kartErr(MODUL, err.message || 'Görsel güncellenemedi.', true))
          .catch(() => {});
      }
      return true;
    }

    await etkilesim.deferUpdate().catch(() => {});
    try {
      if (secim === 'reset_avatar') await sifirlamaIslemi(etkilesim, 'avatar');
      else if (secim === 'reset_banner') await sifirlamaIslemi(etkilesim, 'banner');
      else if (secim === 'reset_both') await sifirlamaIslemi(etkilesim, 'ikisi');

      await etkilesim
        .editReply(panelGorunumunuOlustur(etkilesim, oturumKey, false))
        .catch(() => {});
    } catch (err) {
      await etkilesim
        .followUp(ui.kartErr(MODUL, err.message || 'Sıfırlama sırasında hata oluştu.', true))
        .catch(() => {});
    }
    return true;
  }

  if (aksiyon === 'sifirla_hepsi' && etkilesim.isButton()) {
    await etkilesim.deferUpdate().catch(() => {});
    try {
      await sifirlamaIslemi(etkilesim, 'ikisi');
      await etkilesim
        .editReply(panelGorunumunuOlustur(etkilesim, oturumKey, false))
        .catch(() => {});
    } catch (err) {
      await etkilesim
        .followUp(ui.kartErr(MODUL, err.message || 'Sıfırlama sırasında hata oluştu.', true))
        .catch(() => {});
    }
    return true;
  }

  if (aksiyon === 'kapat' && etkilesim.isButton()) {
    aktifPanelOturumlari.delete(oturumKey);
    await etkilesim
      .update(ui.kartInfo(MODUL, 'Sunucu görsel kontrol paneli kapatıldı.', true))
      .catch(() => {});
    return true;
  }

  return false;
}

module.exports = {
  category: 'sahip',
  etkilesimOneki: 'botprofil:',
  etkilesimIsle: botprofilEtkilesimIsle,
  data: new SlashCommandBuilder()
    .setName('botprofil')
    .setDescription('Bot sahibine özel sunucu PP ve banner ayarlama/sıfırlama menüsünü açar')
    .setDMPermission(false),

  async execute(etkilesim) {
    if (!etkilesim.inGuild()) {
      return etkilesim.reply(ui.kartWarn(MODUL, 'Bu komut yalnızca sunucu içinde kullanılabilir.', true));
    }

    if (!(await botSahibiMi(etkilesim))) {
      return etkilesim.reply(ui.kartErr(MODUL, 'Bu komutu yalnızca **bot sahibi** kullanabilir.', true));
    }

    const oturumKey = `${etkilesim.guildId}_${etkilesim.user.id}_${Date.now()}`;
    aktifPanelOturumlari.set(oturumKey, {
      sahipId: etkilesim.user.id,
      guildId: etkilesim.guildId,
    });

    setTimeout(() => {
      aktifPanelOturumlari.delete(oturumKey);
    }, 300_000);

    return etkilesim.reply(panelGorunumunuOlustur(etkilesim, oturumKey, false));
  },
};