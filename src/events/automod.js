const { Events, PermissionFlagsBits } = require('discord.js');
const { getConfig, setConfig } = require('../database');
const { modLogGonder } = require('../commands/modlog');
const { sicilEkle } = require('../modules/jailManager');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'AutoMod';
const V2 = ui.V2_FLAG;

const VARSAYILAN_AYAR = {
  enabled: false,
  inviteBlock: true,
  allLinksBlock: false,
  profanityBlock: true,
  spamBlock: true,
  capsBlock: false,
  mentionBlock: true,
  mentionLimit: 5,
  capsRatio: 70,
  warnTimeoutMinutes: 0,
  escalateAfterWarns: 3,
  exemptRoleIds: [],
  exemptChannelIds: [],
  extraBadWords: [],
  allowedDomains: [],
};

function varsayilanKapaliAutomodKaydet(guildId) {
  let cmdVarsayilan = null;
  try {
    const cmdMod = require('../commands/automod');
    if (cmdMod?.VARSAYILAN_AUTOMOD && typeof cmdMod.VARSAYILAN_AUTOMOD === 'object') {
      cmdVarsayilan = cmdMod.VARSAYILAN_AUTOMOD;
    }
  } catch {
    /* yok say */
  }

  const taban = {
    ...VARSAYILAN_AYAR,
    ...(cmdVarsayilan || {}),
    enabled: false,
  };

  const mevcut = getConfig(guildId, 'automod', null);
  if (!mevcut || typeof mevcut !== 'object') {
    setConfig(guildId, 'automod', taban);
    return;
  }

  if (mevcut.enabled === undefined) {
    setConfig(guildId, 'automod', {
      ...taban,
      ...mevcut,
      enabled: false,
    });
  }
}

function ayarOku(guildId) {
  let kayitli = null;
  try {
    const cmdMod = require('../commands/automod');
    if (typeof cmdMod?.automodAyarGetir === 'function') {
      kayitli = cmdMod.automodAyarGetir(guildId);
    }
  } catch {
    /* yok say */
  }

  if (!kayitli) {
    kayitli = getConfig(guildId, 'automod', {}) || {};
  }

  return {
    ...VARSAYILAN_AYAR,
    ...kayitli,
    enabled: Boolean(kayitli.enabled ?? false),
    exemptRoleIds: Array.isArray(kayitli.exemptRoleIds) ? kayitli.exemptRoleIds : [],
    exemptChannelIds: Array.isArray(kayitli.exemptChannelIds) ? kayitli.exemptChannelIds : [],
    extraBadWords: Array.isArray(kayitli.extraBadWords) ? kayitli.extraBadWords : [],
    allowedDomains: Array.isArray(kayitli.allowedDomains) ? kayitli.allowedDomains : [],
  };
}

const spamGecmisi = new Map();
const ihlalGecmisi = new Map();

const VARSAYILAN_MEDYA_ALANLARI = [
  'tenor.com',
  'media.tenor.com',
  'giphy.com',
  'i.giphy.com',
  'youtube.com',
  'youtu.be',
  'open.spotify.com',
  'spotify.com',
];

const VARSAYILAN_KUFURLER = [
  'amk',
  'aq',
  'orospu',
  'piç',
  'pic',
  'siktir',
  'yarrak',
  'taşak',
  'tasak',
  'ibne',
  'kahpe',
  'pezevenk',
  'sürtük',
  'surtuk',
  'puşt',
  'pust',
  'sikik',
];

function turkceKucult(metin) {
  return String(metin || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase();
}

function normalizasyonYap(metin) {
  return turkceKucult(metin)
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/[^\p{L}\p{N}\s./:-]/gu, ' ');
}

function yabanciDavetVarMi(metin, guild) {
  const regex = /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([a-zA-Z0-9-]+)/gi;
  let eslesme;

  while ((eslesme = regex.exec(metin)) !== null) {
    const kod = eslesme[1];
    if (guild?.invites?.cache?.has(kod)) continue;
    return true;
  }

  return false;
}

function disLinkVarMi(metin, ekstraIzinliAlanlar = []) {
  const urlRegex = /(?:https?:\/\/|www\.)[^\s<>()]+/gi;
  const bulunanlar = metin.match(urlRegex);
  if (!bulunanlar || bulunanlar.length === 0) return false;

  const izinliListe = [...VARSAYILAN_MEDYA_ALANLARI, ...ekstraIzinliAlanlar].map((d) =>
    String(d || '')
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .trim(),
  );

  for (const hamUrl of bulunanlar) {
    const normalizeUrl = hamUrl.startsWith('http') ? hamUrl : `https://${hamUrl}`;
    let host = '';
    try {
      host = new URL(normalizeUrl).hostname.toLowerCase();
    } catch {
      return true;
    }

    const izinliMi = izinliListe.some(
      (alan) => alan && (host === alan || host.endsWith(`.${alan}`)),
    );
    if (!izinliMi) return true;
  }

  return false;
}

function kufurVeyaYasakliKelimeVarMi(metin, ekstraKelimeler = [], kufurAktif = true) {
  const temizMetin = normalizasyonYap(metin)
    .replace(/[./:-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const bitisikMetin = temizMetin.replace(/\s+/g, '');
  if (!temizMetin) return null;

  if (kufurAktif) {
    const kelimeler = temizMetin.split(' ');
    for (const kok of VARSAYILAN_KUFURLER) {
      const eslesme =
        kelimeler.some((k) => k === kok || (kok.length >= 4 && k.startsWith(kok))) ||
        (kok.length >= 5 && bitisikMetin.includes(kok));
      if (eslesme) {
        return `Küfür / Argo (${kok})`;
      }
    }
  }

  for (const ozel of ekstraKelimeler) {
    const temizOzel = normalizasyonYap(ozel).replace(/\s+/g, ' ').trim();
    if (!temizOzel) continue;
    if (temizMetin.includes(temizOzel) || bitisikMetin.includes(temizOzel.replace(/\s+/g, ''))) {
      return `Yasaklı Kelime (${ozel})`;
    }
  }

  return null;
}

function spamMi(guildId, userId) {
  const anahtar = `${guildId}:${userId}`;
  const simdi = Date.now();
  const pencereMs = 6000;
  const limit = 5;

  const oncekiler = (spamGecmisi.get(anahtar) || []).filter((ts) => simdi - ts < pencereMs);
  oncekiler.push(simdi);
  spamGecmisi.set(anahtar, oncekiler);

  return oncekiler.length > limit;
}

function asiriBuyukHarfMi(metin, oranEsigi = 70) {
  const harfler = [...String(metin || '')].filter((ch) => /\p{L}/u.test(ch));
  if (harfler.length < 10) return false;
  const buyukler = harfler.filter((ch) => ch !== turkceKucult(ch) && ch === ch.toUpperCase());
  const yuzde = (buyukler.length / harfler.length) * 100;
  return yuzde >= oranEsigi;
}

function topluEtiketMi(message, limit = 5) {
  const uyeler = message.mentions?.users?.filter((u) => !u.bot && u.id !== message.author.id)?.size || 0;
  const roller = message.mentions?.roles?.size || 0;
  const herkes = message.mentions?.everyone ? 2 : 0;
  return uyeler + roller + herkes > limit;
}

function ihlalSayaciArtir(guildId, userId) {
  const anahtar = `${guildId}:${userId}`;
  const simdi = Date.now();
  const birSaatMs = 60 * 60 * 1000;
  const kayitlar = (ihlalGecmisi.get(anahtar) || []).filter((ts) => simdi - ts < birSaatMs);
  kayitlar.push(simdi);
  ihlalGecmisi.set(anahtar, kayitlar);
  return kayitlar.length;
}

function muafMi(message, ayar) {
  const member = message.member;
  if (!member) return false;
  if (member.permissions?.has(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions?.has(PermissionFlagsBits.ManageGuild)) return true;
  if (ayar.exemptChannelIds.includes(message.channel.id)) return true;
  if (member.roles?.cache?.some((r) => ayar.exemptRoleIds.includes(r.id))) return true;
  return false;
}

module.exports = function registerAutomodEvents(client) {
  client.on(Events.GuildCreate, (guild) => {
    try {
      if (!guild?.id) return;
      varsayilanKapaliAutomodKaydet(guild.id);
    } catch (err) {
      console.error('[automod:guildCreate] hata:', err);
    }
  });

  client.on(Events.MessageCreate, async (message) => {
    try {
      if (!message || !message.guild || message.author?.bot) return;

      const ayar = ayarOku(message.guild.id);
      if (!ayar.enabled) return;
      if (muafMi(message, ayar)) return;

      const icerik = message.content || '';
      if (!icerik && !message.mentions?.everyone && !message.mentions?.users?.size && !message.mentions?.roles?.size) {
        return;
      }

      let ihlalSebebi = null;

      if (ayar.spamBlock && spamMi(message.guild.id, message.author.id)) {
        ihlalSebebi = 'Spam / Peş Peşe Mesaj';
      } else if (ayar.mentionBlock && topluEtiketMi(message, ayar.mentionLimit)) {
        ihlalSebebi = `Toplu Etiket (Limit: ${ayar.mentionLimit})`;
      } else if (ayar.inviteBlock && yabanciDavetVarMi(icerik, message.guild)) {
        ihlalSebebi = 'Discord Davet Linki';
      } else if (ayar.allLinksBlock && disLinkVarMi(icerik, ayar.allowedDomains)) {
        ihlalSebebi = 'Dış Bağlantı (Link)';
      } else if (ayar.profanityBlock || ayar.extraBadWords.length > 0) {
        ihlalSebebi = kufurVeyaYasakliKelimeVarMi(
          icerik,
          ayar.extraBadWords,
          Boolean(ayar.profanityBlock),
        );
      }

      if (!ihlalSebebi && ayar.capsBlock && asiriBuyukHarfMi(icerik, ayar.capsRatio)) {
        ihlalSebebi = `Aşırı Büyük Harf (%${ayar.capsRatio}+)`;
      }

      if (!ihlalSebebi) return;

      const botUye = message.guild.members.me;
      const silebilirMi = Boolean(
        botUye && message.channel.permissionsFor?.(botUye)?.has(PermissionFlagsBits.ManageMessages),
      );

      if (!silebilirMi) {
        console.warn(`[automod] ${message.guild.name} (#${message.channel.name}) kanalında Mesajları Yönet izni yok!`);
      } else {
        await message.delete().catch((err) => {
          console.error('[automod] mesaj silinemedi:', err.message);
        });
      }

      const toplamIhlal = ihlalSayaciArtir(message.guild.id, message.author.id);
      const kademeliTimeoutDk =
        ayar.escalateAfterWarns > 0 && toplamIhlal >= ayar.escalateAfterWarns ? 10 : 0;
      const uygulanacakDk = Math.max(ayar.warnTimeoutMinutes || 0, kademeliTimeoutDk);

      let timeoutUygulandi = false;
      if (uygulanacakDk > 0 && message.member?.moderatable) {
        const sureMs = uygulanacakDk * 60 * 1000;
        timeoutUygulandi = Boolean(
          await message.member
            .timeout(sureMs, `Weston AutoMod: ${ihlalSebebi}`)
            .catch(() => null),
        );
      }

      try {
        sicilEkle(
          message.guild.id,
          message.author.id,
          client.user.id,
          'AUTOMOD',
          ihlalSebebi,
          timeoutUygulandi ? `${uygulanacakDk} Dakika Timeout` : 'Mesaj Silindi',
        );
      } catch (sicilErr) {
        console.error('[automod] sicil kaydı hatası:', sicilErr.message);
      }

      const uyariKart = ui.kart({
        baslik: `${E.uyari} AutoMod Uyarısı`,
        giris: `<@${message.author.id}> mesajın **AutoMod** tarafından engellendi.`,
        renk: timeoutUygulandi ? ui.BRAND.cezali : ui.BRAND.warn,
        bolumler: [
          {
            baslik: `${E.info} İhlal Detayı:`,
            cizgi: true,
            maddeler: [
              `• **Sebep:** \`${ihlalSebebi}\` • **1 Saatlik İhlal:** \`${toplamIhlal}\``,
              timeoutUygulandi
                ? `• **Ceza:** \`${uygulanacakDk} dakika zaman aşımı\``
                : `• **İşlem:** \`Mesaj silindi\``,
            ],
          },
        ],
        altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
      });

      const uyariMesaji = await message.channel
        .send({ components: [uyariKart], flags: V2, allowedMentions: { users: [message.author.id] } })
        .catch(() => null);

      if (uyariMesaji) {
        setTimeout(() => uyariMesaji.delete().catch(() => {}), 6000);
      }

      const logKart = ui.kart({
        baslik: timeoutUygulandi
          ? `${E.mute} AutoMod İhlali & Otomatik Zaman Aşımı`
          : `${E.uyari} AutoMod İhlali Engellendi`,
        renk: timeoutUygulandi ? ui.BRAND.cezali : ui.BRAND.warn,
        bolumler: [
          {
            baslik: `${E.info} Kayıt Bilgileri:`,
            cizgi: true,
            maddeler: [
              `• **Kullanıcı:** <@${message.author.id}> (\`${message.author.tag}\`)`,
              `• **Kanal:** <#${message.channel.id}> • **1s İhlal:** \`${toplamIhlal}\``,
              `• **Sebep:** \`${ihlalSebebi}\``,
              `• **İşlem:** ${
                timeoutUygulandi
                  ? `Mesaj silindi + \`${uygulanacakDk} dk\` timeout`
                  : silebilirMi
                    ? 'Mesaj silindi'
                    : 'Silinemedi (`Mesajları Yönet` yetkisi eksik)'
              }`,
            ],
          },
          {
            baslik: `${E.liste} Engellenen Mesaj:`,
            cizgi: true,
            maddeler: [
              `\`\`\`${String(icerik || 'İçerik yok').replace(/```/g, 'ˋˋˋ').slice(0, 800)}\`\`\``,
            ],
          },
        ],
        altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
      });

      const hedefLogKategorisi = timeoutUygulandi ? 'cezaLog' : 'mesajLog';
      await modLogGonder(message.guild, { components: [logKart], flags: V2 }, hedefLogKategorisi).catch(() => {});
    } catch (err) {
      console.error('[automod:messageCreate] hata:', err);
    }
  });
};
