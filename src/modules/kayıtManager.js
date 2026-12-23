// src/modules/kayıtManager.js
const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  PermissionFlagsBits,
} = require('discord.js');
const { db, getConfig, setConfig } = require('../database');

const VARSAYILAN_AYARLAR = {
  enabled: false,
  mode: 'cinsiyetli', // 'cinsiyetli' | 'cinsiyetsiz'
  ageRequired: true, // true: İsim + Yaş | false: Sadece İsim
  separator: '|', // İsim ve yaş arasındaki sembol
  tag: '', // İsim başına eklenecek tag
  unregisteredName: 'Kayıtsız', // Yeni girenin oto-ismi
  yasakliTagOtoJail: false, // Yasaklı tag tespitinde oto-jail
  bannedTags: [],
  unregisteredRoleId: null,
  staffRoleId: null,
  erkekRoleId: null,
  kizRoleId: null,
  uyeRoleId: null,
  kayitChannelId: null,
  sohbetChannelId: null,
};

function kayitAyarGetir(guildId) {
  const kayitli = getConfig(guildId, 'kayit', VARSAYILAN_AYARLAR) || {};
  const bannedTags = Array.isArray(kayitli.bannedTags)
    ? [...new Set(kayitli.bannedTags.map((t) => String(t).trim()).filter(Boolean))]
    : [];

  return {
    ...VARSAYILAN_AYARLAR,
    ...kayitli,
    enabled: Boolean(kayitli.enabled ?? VARSAYILAN_AYARLAR.enabled),
    ageRequired: Boolean(kayitli.ageRequired ?? VARSAYILAN_AYARLAR.ageRequired),
    yasakliTagOtoJail: Boolean(kayitli.yasakliTagOtoJail ?? VARSAYILAN_AYARLAR.yasakliTagOtoJail),
    separator: String(kayitli.separator ?? VARSAYILAN_AYARLAR.separator).trim() || '|',
    tag: String(kayitli.tag ?? VARSAYILAN_AYARLAR.tag).trim(),
    unregisteredName:
      kayitli.unregisteredName !== undefined
        ? String(kayitli.unregisteredName).trim()
        : VARSAYILAN_AYARLAR.unregisteredName,
    bannedTags,
  };
}

function kayitAyarGuncelle(guildId, patch) {
  const mevcut = kayitAyarGetir(guildId);
  const yeniAyar = {
    ...mevcut,
    ...(patch || {}),
  };
  setConfig(guildId, 'kayit', yeniAyar);
  return kayitAyarGetir(guildId);
}

// Renksiz modern kart oluşturucu (Components v2)
function modernKart({ baslik, giris, bolumler = [], kapanis, altBilgi, bilesenSatirlari = [] }) {
  const container = new ContainerBuilder();

  if (baslik) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${baslik}`));
  }

  if (giris) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(giris));
  }

  for (const bolum of bolumler) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(bolum.cizgi ?? false),
    );
    const icerik = [bolum.baslik ? `**${bolum.baslik}**` : null, ...(bolum.maddeler || [])]
      .filter(Boolean)
      .join('\n');
    if (icerik) {
      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(icerik));
    }
  }

  if (kapanis) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(false),
    );
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(kapanis));
  }

  if (altBilgi) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${altBilgi}`));
  }

  for (const satir of bilesenSatirlari) {
    container.addActionRowComponents(satir);
  }

  return container;
}

// Kayıtsız rolünün kayıt kanalı dışındaki tüm kanallarda okuma iznini kapatır
async function kayitsizKanalIzinleriniAyarla(guild, unregisteredRoleId, kayitChannelId) {
  if (!guild || !unregisteredRoleId) return 0;

  const rol =
    guild.roles.cache.get(unregisteredRoleId) ||
    (await guild.roles.fetch(unregisteredRoleId).catch(() => null));
  if (!rol) return 0;

  const kanallar =
    guild.channels.cache.size > 0
      ? guild.channels.cache
      : await guild.channels.fetch().catch(() => new Map());

  let islenen = 0;
  for (const [, kanal] of kanallar) {
    if (!kanal?.permissionOverwrites?.edit) continue;
    try {
      if (kayitChannelId && kanal.id === kayitChannelId) {
        await kanal.permissionOverwrites.edit(rol.id, {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true,
        });
      } else {
        await kanal.permissionOverwrites.edit(rol.id, {
          ViewChannel: false,
        });
      }
      islenen++;
    } catch {
      // Botun yetkisinin yetmediği özel kanallar atlanır
    }
  }
  return islenen;
}

function kayitYetkisiVarMi(member, ayar) {
  if (!member) return false;
  if (member.permissions?.has?.(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions?.has?.(PermissionFlagsBits.ManageRoles)) return true;
  if (ayar?.staffRoleId && member.roles?.cache?.has?.(ayar.staffRoleId)) return true;
  return false;
}

function isimFormatla(ayar, hamIsim, yas = null) {
  const temelIsim = String(hamIsim || 'Üye').trim() || 'Üye';
  const duzgunIsim = temelIsim
    .split(/\s+/)
    .map(
      (k) =>
        k.charAt(0).toLocaleUpperCase('tr-TR') + k.slice(1).toLocaleLowerCase('tr-TR'),
    )
    .join(' ');

  const tagOnEk = ayar?.tag?.trim() ? `${ayar.tag.trim()} ` : '';
  const ayirici = ayar?.separator?.trim() || '|';
  const yasEk = ayar?.ageRequired && yas ? ` ${ayirici} ${yas}` : '';

  return `${tagOnEk}${duzgunIsim}${yasEk}`.slice(0, 32);
}

function yasakliTagBul(ayar, member, girilenIsim = '') {
  const liste = Array.isArray(ayar?.bannedTags) ? ayar.bannedTags : [];
  if (liste.length === 0) return null;

  const kontrolMetinleri = [
    member?.user?.username,
    member?.user?.globalName,
    member?.displayName,
    girilenIsim,
  ]
    .filter(Boolean)
    .map((m) => String(m).toLocaleLowerCase('tr-TR'));

  for (const yasakli of liste) {
    const temiz = String(yasakli).trim().toLocaleLowerCase('tr-TR');
    if (!temiz) continue;
    if (kontrolMetinleri.some((m) => m.includes(temiz))) {
      return yasakli;
    }
  }
  return null;
}

function isimGecmisiEkle(guildId, userId, moderatorId, oldName, newName, gender) {
  db.prepare(`
    INSERT INTO isim_gecmisi (guild_id, user_id, moderator_id, old_name, new_name, gender, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(guildId, userId, moderatorId, oldName, newName, gender, Date.now());
}

function isimGecmisiGetir(guildId, userId, limit = 15) {
  const guvenliLimit = Math.max(1, Math.min(Number(limit) || 15, 50));
  return db
    .prepare(
      'SELECT * FROM isim_gecmisi WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?',
    )
    .all(guildId, userId, guvenliLimit);
}

function yetkiliKayitArtir(guildId, moderatorId, tur = 'UYE') {
  const normalizeTur = String(tur || 'UYE').toUpperCase();
  const erkekArtis = normalizeTur === 'ERKEK' ? 1 : 0;
  const kizArtis = normalizeTur === 'KIZ' ? 1 : 0;

  db.prepare(`
    INSERT INTO kayit_sayaci (guild_id, moderator_id, erkek, kiz, toplam)
    VALUES (?, ?, ?, ?, 1)
    ON CONFLICT(guild_id, moderator_id) DO UPDATE SET
      erkek = erkek + excluded.erkek,
      kiz = kiz + excluded.kiz,
      toplam = toplam + 1
  `).run(guildId, moderatorId, erkekArtis, kizArtis);
}

function yetkiliIstatistikGetir(guildId, moderatorId = null, limit = 15) {
  if (moderatorId) {
    return (
      db
        .prepare('SELECT * FROM kayit_sayaci WHERE guild_id = ? AND moderator_id = ?')
        .get(guildId, moderatorId) || {
        moderator_id: moderatorId,
        erkek: 0,
        kiz: 0,
        toplam: 0,
      }
    );
  }
  const guvenliLimit = Math.max(1, Math.min(Number(limit) || 15, 50));
  return db
    .prepare('SELECT * FROM kayit_sayaci WHERE guild_id = ? ORDER BY toplam DESC LIMIT ?')
    .all(guildId, guvenliLimit);
}

module.exports = {
  VARSAYILAN_AYARLAR,
  kayitAyarGetir,
  kayitAyarGuncelle,
  modernKart,
  kayitsizKanalIzinleriniAyarla,
  kayitYetkisiVarMi,
  isimFormatla,
  yasakliTagBul,
  isimGecmisiEkle,
  isimGecmisiGetir,
  yetkiliKayitArtir,
  yetkiliIstatistikGetir,
};
