// src/modules/settingsRegistry.js
const { MessageFlags } = require('discord.js');
const { setConfig } = require('../database');
const { durumRolAyarGetir, durumRolAyarKaydet } = require('./statusRole');
const statusRoleCmd = require('../commands/durumrol');
const automodCmd = require('../commands/automod');
const modlogCmd = require('../commands/modlog');
const hosgeldinCmd = require('../commands/hosgeldin');
const ticketMod = require('./ticket');
const ui = require('../ui');

const KATEGORILER = ['Tümü', 'Topluluk', 'Güvenlik', 'Karşılama', 'Destek'];

const SISTEM_KAYITLARI = [
  {
    id: 'statusRole',
    ad: 'Durum Rol',
    kategori: 'Topluluk',
    komut: '/durumrol',
    toggleDestekli: true,
    panelDestekli: true,
    durumOku(guildId) {
      const ayar = durumRolAyarGetir(guildId);
      return {
        aktif: Boolean(ayar.enabled),
        kanalId: ayar.logChannelId || null,
        ozet: `${ayar.rules.length} kural`,
      };
    },
    durumYaz(guildId, aktif) {
      const ayar = durumRolAyarGetir(guildId);
      ayar.enabled = Boolean(aktif);
      durumRolAyarKaydet(guildId, ayar);
    },
    async panelAc(interaction, mod = 'update') {
      if (typeof statusRoleCmd.panelGoster === 'function') {
        return statusRoleCmd.panelGoster(interaction, mod);
      }
      return statusRoleCmd.execute(interaction);
    },
  },
  {
    id: 'automod',
    ad: 'AutoMod',
    kategori: 'Güvenlik',
    komut: '/automod',
    toggleDestekli: true,
    panelDestekli: true,
    durumOku(guildId) {
      const ayar = automodCmd.automodAyarGetir(guildId);
      const aktifKurallar = [
        ayar.inviteBlock ? 'Davet' : null,
        ayar.allLinksBlock ? 'Link' : null,
        ayar.profanityBlock ? 'Küfür' : null,
        ayar.spamBlock ? 'Spam' : null,
        ayar.capsBlock ? 'Caps' : null,
        ayar.mentionBlock ? 'Etiket' : null,
      ].filter(Boolean);
      return {
        aktif: Boolean(ayar.enabled),
        kanalId: null,
        ozet: aktifKurallar.length > 0 ? aktifKurallar.join(' • ') : 'Filtre yok',
      };
    },
    durumYaz(guildId, aktif) {
      const ayar = automodCmd.automodAyarGetir(guildId);
      ayar.enabled = Boolean(aktif);
      setConfig(guildId, 'automod', ayar);
    },
    async panelAc(interaction, mod = 'update') {
      if (typeof automodCmd.panelGoster === 'function') {
        return automodCmd.panelGoster(interaction, mod);
      }
      return automodCmd.execute(interaction);
    },
  },
  {
    id: 'modlog',
    ad: 'ModLog',
    kategori: 'Güvenlik',
    komut: '/modlog',
    toggleDestekli: true,
    panelDestekli: true,
    durumOku(guildId) {
      const ayar = modlogCmd.modLogAyarGetir(guildId);
      const acikSayi = Object.values(ayar.durumlar || {}).filter(Boolean).length;
      return {
        aktif: Boolean(ayar.enabled),
        kanalId: ayar.kanallar?.sunucuLog || ayar.channelId || null,
        ozet: `${acikSayi}/6 kategori açık`,
      };
    },
    durumYaz(guildId, aktif) {
      const ayar = modlogCmd.modLogAyarGetir(guildId);
      ayar.enabled = Boolean(aktif);
      setConfig(guildId, 'modlog', ayar);
    },
    async panelAc(interaction, mod = 'update') {
      if (typeof modlogCmd.panelGoster === 'function') {
        return modlogCmd.panelGoster(interaction, mod);
      }
      return modlogCmd.execute(interaction);
    },
  },
  {
    id: 'welcome',
    ad: 'Giriş - Çıkış',
    kategori: 'Karşılama',
    komut: '/giriş-çıkış',
    toggleDestekli: true,
    panelDestekli: true,
    durumOku(guildId) {
      const ayar = hosgeldinCmd.ayarGetir(guildId);
      return {
        aktif: Boolean(ayar.enabled),
        kanalId: ayar.welcomeChannelId || null,
        ozet: ayar.autoRoleId ? 'Oto-rol açık' : 'Oto-rol yok',
      };
    },
    durumYaz(guildId, aktif) {
      const ayar = hosgeldinCmd.ayarGetir(guildId);
      ayar.enabled = Boolean(aktif);
      setConfig(guildId, 'welcome', ayar);
    },
    async panelAc(interaction, mod = 'update') {
      if (typeof hosgeldinCmd.panelGoster === 'function') {
        return hosgeldinCmd.panelGoster(interaction, mod);
      }
      return hosgeldinCmd.execute(interaction);
    },
  },
  {
    id: 'ticket',
    ad: 'Ticket',
    kategori: 'Destek',
    komut: '/ticket kurulum',
    toggleDestekli: true,
    panelDestekli: true,
    durumOku(guildId) {
      const ayar = ticketMod.ayarlariGetir(guildId);
      return {
        aktif: Boolean(ayar.enabled),
        kanalId: ayar.log_channel || null,
        ozet: ayar.auto_close_hours ? `Oto-kapat: ${ayar.auto_close_hours}s` : `Limit: ${ayar.max_open}`,
      };
    },
    durumYaz(guildId, aktif) {
      ticketMod.ayarlariGuncelle(guildId, { enabled: Boolean(aktif) });
    },
    async panelAc(interaction, mod = 'update') {
      const gorunum = ticketMod.kurulumGorunumuOlustur(interaction.guild);
      const payload = { ...gorunum, flags: [MessageFlags.Ephemeral, ui.V2_FLAG] };
      if (mod === 'update') {
        return interaction.update(payload).catch(() => interaction.reply(payload));
      }
      return interaction.reply(payload);
    },
  },
];

function kategoriyeGoreSistemleriGetir(kategori = 'Tümü') {
  if (!kategori || kategori === 'Tümü') return SISTEM_KAYITLARI;
  return SISTEM_KAYITLARI.filter((s) => s.kategori === kategori);
}

function sistemGetir(id) {
  return SISTEM_KAYITLARI.find((s) => s.id === id) || SISTEM_KAYITLARI[0];
}

module.exports = {
  KATEGORILER,
  SISTEM_KAYITLARI,
  kategoriyeGoreSistemleriGetir,
  sistemGetir,
};
