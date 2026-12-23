const { Events } = require('discord.js');
const { getConfig } = require('../database');
const { otoCevaplariGetir } = require('../commands/otocevap');
const { otoMesajlariGetir, otoMesajlariKaydet, zamanliMesajGonder } = require('../commands/otomesaj');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const beklemeSureleri = new Map();

function degiskenleriDoldur(metin, message) {
  return metin
    .replace(/\{user\}/gi, `<@${message.author.id}>`)
    .replace(/\{username\}/gi, message.author.username)
    .replace(/\{server\}/gi, message.guild.name)
    .replace(/\{memberCount\}/gi, String(message.guild.memberCount));
}

async function zamanliGorevleriKontrolEt(client) {
  const simdi = Date.now();

  for (const [, guild] of client.guilds.cache) {
    if (getConfig(guild.id, 'scheduled_messages', {}).enabled === false) continue;
    const gorevler = otoMesajlariGetir(guild.id);
    if (gorevler.length === 0) continue;

    let degisti = false;

    for (const gorev of gorevler) {
      if (!gorev.active) continue;
      if (simdi >= Number(gorev.nextRunAt || 0)) {
        gorev.nextRunAt = simdi + Number(gorev.intervalMs || 600_000);
        degisti = true;

        await zamanliMesajGonder(guild, gorev).catch((err) => {
          console.error('[otomesaj:timer] Gönderim hatası:', err);
        });
      }
    }

    if (degisti) {
      otoMesajlariKaydet(guild.id, gorevler);
    }
  }
}

module.exports = function registerOtoSistemler(client) {
  setInterval(() => {
    zamanliGorevleriKontrolEt(client).catch(() => {});
  }, 15_000);

  client.on(Events.MessageCreate, async (message) => {
    try {
      if (!message.guild || message.author.bot || !message.content) return;
      if (getConfig(message.guild.id, 'auto_replies', {}).enabled === false) return;

      const kurallar = otoCevaplariGetir(message.guild.id);
      if (kurallar.length === 0) return;

      const icerik = message.content.trim().toLowerCase();
      if (!icerik) return;

      const eslesen = kurallar.find((k) => {
        const tetik = k.trigger.toLowerCase();
        if (k.matchType === 'icerir') return icerik.includes(tetik);
        if (k.matchType === 'baslar') return icerik.startsWith(tetik);
        return icerik === tetik; // varsayılan: tam eşleşme
      });

      if (!eslesen) return;

      // Aynı kanalda spam engeli (3 saniye)
      const anahtar = `${message.guild.id}:${message.channel.id}:${eslesen.id}`;
      const sonKullanim = beklemeSureleri.get(anahtar) || 0;
      if (Date.now() - sonKullanim < 3000) return;
      beklemeSureleri.set(anahtar, Date.now());

      const hazirMetin = degiskenleriDoldur(eslesen.response, message);

      if (eslesen.asCard) {
        const kart = ui.kart({
          baslik: eslesen.title ? `${E.info} ${eslesen.title}` : `${E.info} ${message.guild.name}`,
          giris: hazirMetin,
          altBilgi: `${ui.BRAND.footer} • Oto-Cevap`,
        });

        await message
          .reply({
            components: [kart],
            flags: V2,
            allowedMentions: { repliedUser: false },
          })
          .catch(() => {});
      } else {
        await message
          .reply({
            content: hazirMetin,
            allowedMentions: { repliedUser: false },
          })
          .catch(() => {});
      }
    } catch (err) {
      console.error('[otocevap:message] hata:', err);
    }
  });
};
