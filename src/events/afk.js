// src/events/afk.js
const { Events } = require('discord.js');
const {
  afkVerileriniGetir,
  afkSil,
  afkOnEkiKaldir,
  sureOkunur,
  mesajZamanliSil,
} = require('../commands/afk');
const { replaceConfig } = require('../database');
const ui = require('../ui');

const E = ui.EMOJIS || {};
const MODUL = 'AFK Sistemi';
const AYRAC = '──────────────────────────────';

// Aynı kullanıcı için eşzamanlı mesajlarda çifte tetiklenmeyi önler
const islemKilidi = new Set();
// Aynı `since` zaman damgalı kaydın çıkış sonrası tekrar tetiklenmesini engeller
const temizlenenKayitDamgalari = new Map();

function aktifAfkKaydiniGetir(guildId, userId) {
  const tumAfk = afkVerileriniGetir(guildId);
  const kayit = tumAfk[userId];
  if (!kayit) return null;

  const anahtar = `${guildId}:${userId}`;
  const temizlenenSince = temizlenenKayitDamgalari.get(anahtar);

  if (temizlenenSince && kayit.since === temizlenenSince) {
    return null;
  }

  return kayit;
}

function afkKaydiniKesinSil(guildId, userId, kayit) {
  const anahtar = `${guildId}:${userId}`;
  if (kayit?.since) {
    temizlenenKayitDamgalari.set(anahtar, kayit.since);
  }

  afkSil(guildId, userId);

  const guncel = { ...afkVerileriniGetir(guildId) };
  if (Object.prototype.hasOwnProperty.call(guncel, userId)) {
    delete guncel[userId];
    replaceConfig(guildId, 'afk', guncel);
  }
}

module.exports = function registerAfkEvents(client) {
  client.on(Events.MessageCreate, async (message) => {
    const kilitAnahtari =
      message?.guild?.id && message?.author?.id
        ? `${message.guild.id}:${message.author.id}`
        : null;

    try {
      if (!message || !message.guild || message.author?.bot) return;
      if (kilitAnahtari && islemKilidi.has(kilitAnahtari)) return;

      const yazarKaydi = aktifAfkKaydiniGetir(message.guild.id, message.author.id);

      // 1) YAZAR KENDİSİ AFK İSE VE YENİ GEÇMEDİYSE AFK'DAN ÇIKAR
      if (yazarKaydi) {
        const yeniMi = yazarKaydi.justSetAt && Date.now() - yazarKaydi.justSetAt < 4000;

        if (!yeniMi) {
          if (kilitAnahtari) {
            islemKilidi.add(kilitAnahtari);
          }

          const gecenSure = sureOkunur(Date.now() - (yazarKaydi.since || Date.now()));
          afkKaydiniKesinSil(message.guild.id, message.author.id, yazarKaydi);
          await afkOnEkiKaldir(message.member, yazarKaydi.oldNick || null);

          const donusMesaji = await message
            .reply({
              embeds: [
                ui.embed(
                  MODUL,
                  `${E.onay || '✅'} Tekrar Hoş Geldin!`,
                  [
                    `│ ${E.member || '👤'} <@${message.author.id}> artık AFK değil.`,
                    `│ ${E.zaman || '⏱️'} **AFK Kalınan Süre:** \`${gecenSure}\``,
                    AYRAC,
                  ].join('\n'),
                  ui.BRAND.ok,
                ),
              ],
              allowedMentions: { repliedUser: false },
            })
            .catch(() => null);
          mesajZamanliSil(donusMesaji);
        }
      }

      // 2) ETİKETLENEN VEYA YANITLANAN KULLANICILAR AFK MI KONTROL ET
      const hedefIdler = new Set();

      if (message.mentions?.users?.size) {
        for (const [id, u] of message.mentions.users) {
          if (!u.bot && id !== message.author.id) {
            hedefIdler.add(id);
          }
        }
      }

      if (message.reference?.messageId) {
        const yanitlanan =
          message.mentions?.repliedUser ||
          (await message.channel.messages.fetch(message.reference.messageId).catch(() => null))
            ?.author;

        if (yanitlanan && !yanitlanan.bot && yanitlanan.id !== message.author.id) {
          hedefIdler.add(yanitlanan.id);
        }
      }

      if (hedefIdler.size === 0) return;

      const afkSatirlari = [];

      for (const hedefId of hedefIdler) {
        const kayit = aktifAfkKaydiniGetir(message.guild.id, hedefId);
        if (!kayit) continue;

        const unix = Math.floor((kayit.since || Date.now()) / 1000);
        afkSatirlari.push(
          `│ ${E.member || '👤'} <@${hedefId}> şu an **AFK** (<t:${unix}:R>)\n│ ${E.info || 'ℹ️'} **Sebep:** ${kayit.reason || 'AFK'}`,
        );
      }

      if (afkSatirlari.length > 0) {
        const etiketUyarisi = await message
          .reply({
            embeds: [
              ui.embed(
                MODUL,
                `${E.zaman || '⏱️'} Kullanıcı AFK`,
                [...afkSatirlari, AYRAC].join('\n'),
                ui.BRAND.warn,
              ),
            ],
            allowedMentions: { repliedUser: false },
          })
          .catch(() => null);
        mesajZamanliSil(etiketUyarisi);
      }
    } catch (err) {
      console.error('[afk:messageCreate] hata:', err);
    } finally {
      if (kilitAnahtari) {
        islemKilidi.delete(kilitAnahtari);
      }
    }
  });
};