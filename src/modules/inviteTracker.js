const { EmbedBuilder } = require('discord.js');
const { db, getConfig, setConfig } = require('../database');
const ui = require('../ui');

const MODUL = 'Davet';
const VARSAYILAN_AYARLAR = {
  enabled: true,
  girisKanalId: null,
  cikisKanalId: null,
  girisMesajTuru: 'embed', // 'embed' | 'duz'
  cikisMesajTuru: 'embed', // 'embed' | 'duz'
  girisMesaji:
    '{user} aramıza katıldı! **{inviter.tag}** tarafından davet edildi. (Toplam: **{invites}** davet)',
  cikisMesaji:
    '**{user.tag}** sunucudan ayrıldı. (Davet eden: **{inviter.tag}** • Güncel davet: **{invites}**)',
  sahteGunSiniri: 7,
};

const davetOnbellegi = new Map();

function davetAyarlariniGetir(guildId) {
  return getConfig(guildId, 'invites', VARSAYILAN_AYARLAR);
}

function davetAyarlariniKaydet(guildId, patch) {
  setConfig(guildId, 'invites', patch);
  return davetAyarlariniGetir(guildId);
}

function donemBaslangici(periyot = 'all') {
  const simdi = Date.now();
  if (periyot === 'daily' || periyot === 'gunluk') return simdi - 24 * 60 * 60 * 1000;
  if (periyot === 'weekly' || periyot === 'haftalik') return simdi - 7 * 24 * 60 * 60 * 1000;
  if (periyot === 'monthly' || periyot === 'aylik') return simdi - 30 * 24 * 60 * 60 * 1000;
  return 0;
}

function kullaniciBonusGetir(guildId, userId) {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(bonus_delta), 0) AS toplam_bonus
       FROM davet_duzeltmeleri
       WHERE guild_id = ? AND user_id = ?`,
    )
    .get(guildId, userId);

  return Number(row?.toplam_bonus) || 0;
}

function bonusDavetAyarla(guildId, userId, moderatorId, miktar, reason = null) {
  const delta = Number.parseInt(miktar, 10);
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('Geçerli bir sıfırdan farklı tam sayı girmelisin.');
  }

  const actionType = delta > 0 ? 'bonus_add' : 'bonus_sub';
  db.prepare(
    `INSERT INTO davet_duzeltmeleri (guild_id, user_id, moderator_id, action_type, bonus_delta, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(guildId, userId, moderatorId, actionType, delta, reason || null, Date.now());

  return kullaniciDavetIstatistigi(guildId, userId, 'all');
}

function kullaniciDavetleriniSifirla(guildId, userId, moderatorId, reason = null) {
  const tx = db.transaction(() => {
    db.prepare(
      `DELETE FROM davet_kayitlari
       WHERE guild_id = ? AND inviter_id = ?`,
    ).run(guildId, userId);

    db.prepare(
      `DELETE FROM davet_duzeltmeleri
       WHERE guild_id = ? AND user_id = ?`,
    ).run(guildId, userId);

    db.prepare(
      `INSERT INTO davet_duzeltmeleri (guild_id, user_id, moderator_id, action_type, bonus_delta, reason, created_at)
       VALUES (?, ?, ?, 'reset', 0, ?, ?)`,
    ).run(guildId, userId, moderatorId, reason || null, Date.now());
  });

  tx();
  return kullaniciDavetIstatistigi(guildId, userId, 'all');
}

function kullaniciDavetIstatistigi(guildId, userId, periyot = 'all') {
  const baslangic = donemBaslangici(periyot);

  const satirlar = db
    .prepare(
      `SELECT status, is_fake
       FROM davet_kayitlari
       WHERE guild_id = ? AND inviter_id = ? AND joined_at >= ?`,
    )
    .all(guildId, userId, baslangic);

  let gecerli = 0;
  let ayrilan = 0;
  let sahte = 0;

  for (const s of satirlar) {
    if (s.status === 'left') {
      ayrilan++;
      if (s.is_fake) sahte++;
    } else if (s.status === 'fake' || s.is_fake) {
      sahte++;
    } else {
      gecerli++;
    }
  }

  const bonus = kullaniciBonusGetir(guildId, userId);
  const toplam = gecerli + ayrilan + sahte;
  const net = Math.max(0, gecerli - ayrilan - sahte + bonus);

  return {
    net,
    gecerli,
    ayrilan,
    sahte,
    bonus,
    toplam,
  };
}

function siralamaGetir(guildId, periyot = 'all') {
  const baslangic = donemBaslangici(periyot);

  const satirlar = db
    .prepare(
      `SELECT inviter_id, status, is_fake
       FROM davet_kayitlari
       WHERE guild_id = ? AND inviter_id IS NOT NULL AND joined_at >= ?`,
    )
    .all(guildId, baslangic);

  const bonusSatirlari = db
    .prepare(
      `SELECT user_id, COALESCE(SUM(bonus_delta), 0) AS toplam_bonus
       FROM davet_duzeltmeleri
       WHERE guild_id = ?
       GROUP BY user_id`,
    )
    .all(guildId);

  const bonusHarita = new Map();
  for (const b of bonusSatirlari) {
    bonusHarita.set(b.user_id, Number(b.toplam_bonus) || 0);
  }

  const harita = new Map();

  for (const s of satirlar) {
    if (!s.inviter_id) continue;
    if (!harita.has(s.inviter_id)) {
      harita.set(s.inviter_id, {
        userId: s.inviter_id,
        net: 0,
        gecerli: 0,
        ayrilan: 0,
        sahte: 0,
        bonus: bonusHarita.get(s.inviter_id) || 0,
        toplam: 0,
      });
    }

    const kayit = harita.get(s.inviter_id);
    kayit.toplam++;

    if (s.status === 'left') {
      kayit.ayrilan++;
      if (s.is_fake) kayit.sahte++;
    } else if (s.status === 'fake' || s.is_fake) {
      kayit.sahte++;
    } else {
      kayit.gecerli++;
    }
  }

  // Sadece bonus daveti olan kullanıcıları da dahil et
  for (const [userId, bonusDeger] of bonusHarita.entries()) {
    if (!harita.has(userId) && bonusDeger > 0) {
      harita.set(userId, {
        userId,
        net: 0,
        gecerli: 0,
        ayrilan: 0,
        sahte: 0,
        bonus: bonusDeger,
        toplam: 0,
      });
    }
  }

  // 0 daveti olanları listeye hiç alma
  const liste = [];
  for (const kayit of harita.values()) {
    kayit.bonus = bonusHarita.get(kayit.userId) || 0;
    kayit.net = Math.max(0, kayit.gecerli - kayit.ayrilan - kayit.sahte + kayit.bonus);
    if (kayit.net > 0) {
      liste.push(kayit);
    }
  }

  liste.sort((a, b) => {
    if (b.net !== a.net) return b.net - a.net;
    if (b.gecerli !== a.gecerli) return b.gecerli - a.gecerli;
    return a.userId.localeCompare(b.userId);
  });

  return liste;
}

async function sunucuDavetleriniYukle(guild) {
  if (!guild) return new Map();

  try {
    const davetler = await guild.invites.fetch();
    const yeniHarita = new Map();

    for (const [code, inv] of davetler) {
      yeniHarita.set(code, {
        uses: inv.uses ?? 0,
        inviterId: inv.inviter?.id ?? null,
      });
    }

    davetOnbellegi.set(guild.id, yeniHarita);
    return yeniHarita;
  } catch {
    return davetOnbellegi.get(guild.id) || new Map();
  }
}

async function tumDavetleriHazirla(client) {
  if (!client?.guilds?.cache) return;
  for (const [, guild] of client.guilds.cache) {
    await sunucuDavetleriniYukle(guild);
  }
}

function davetOlusturuldu(invite) {
  if (!invite?.guild?.id || !invite?.code) return;
  const harita = davetOnbellegi.get(invite.guild.id) || new Map();
  harita.set(invite.code, {
    uses: invite.uses ?? 0,
    inviterId: invite.inviter?.id ?? null,
  });
  davetOnbellegi.set(invite.guild.id, harita);
}

function davetSilindi(invite) {
  if (!invite?.guild?.id || !invite?.code) return;
  const harita = davetOnbellegi.get(invite.guild.id);
  if (harita) {
    harita.delete(invite.code);
  }
}

function metinDegiskenleriUygula(sablon, veri) {
  return String(sablon || '')
    .replaceAll('{user}', veri.userMention)
    .replaceAll('{user.tag}', veri.userTag)
    .replaceAll('{user.id}', veri.userId)
    .replaceAll('{inviter}', veri.inviterMention)
    .replaceAll('{inviter.tag}', veri.inviterTag)
    .replaceAll('{inviter.id}', veri.inviterId || 'bilinmiyor')
    .replaceAll('{invites}', String(veri.netInvites))
    .replaceAll('{total}', String(veri.totalInvites))
    .replaceAll('{leaves}', String(veri.leftInvites))
    .replaceAll('{fake}', String(veri.fakeInvites))
    .replaceAll('{code}', veri.code || 'Bilinmiyor')
    .replaceAll('{guild}', veri.guildName)
    .replaceAll('{memberCount}', String(veri.memberCount));
}

async function mesajGonder(kanal, tur, baslik, metin, renk, thumbnailUrl) {
  if (!kanal || !kanal.isTextBased()) return;

  if (tur === 'duz') {
    await kanal.send({ content: metin }).catch(() => {});
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(renk)
    .setTitle(baslik)
    .setDescription(metin)
    .setFooter({ text: `${ui.BRAND.footer} • ${MODUL}` })
    .setTimestamp();

  if (thumbnailUrl) {
    embed.setThumbnail(thumbnailUrl);
  }

  await kanal.send({ embeds: [embed] }).catch(() => {});
}

async function uyeGirdi(member) {
  if (!member?.guild || member.user?.bot) return;

  const guild = member.guild;
  const ayarlar = davetAyarlariniGetir(guild.id);
  const oncekiHarita = davetOnbellegi.get(guild.id) || new Map();

  let yeniHarita = oncekiHarita;
  let bulunanKod = null;
  let davetEdenId = null;

  try {
    const guncelDavetler = await guild.invites.fetch();
    yeniHarita = new Map();

    for (const [code, inv] of guncelDavetler) {
      const mevcutKullanim = inv.uses ?? 0;
      const eskiKayit = oncekiHarita.get(code);
      const eskiKullanim = eskiKayit?.uses ?? 0;

      if (!bulunanKod && mevcutKullanim > eskiKullanim) {
        bulunanKod = code;
        davetEdenId = inv.inviter?.id ?? eskiKayit?.inviterId ?? null;
      }

      yeniHarita.set(code, {
        uses: mevcutKullanim,
        inviterId: inv.inviter?.id ?? eskiKayit?.inviterId ?? null,
      });
    }

    if (!bulunanKod) {
      for (const [code, eskiKayit] of oncekiHarita.entries()) {
        if (!yeniHarita.has(code)) {
          bulunanKod = code;
          davetEdenId = eskiKayit.inviterId ?? null;
          break;
        }
      }
    }

    davetOnbellegi.set(guild.id, yeniHarita);
  } catch {
    // İzin yoksa devam et
  }

  const hesapYasiGun = (Date.now() - member.user.createdTimestamp) / (1000 * 60 * 60 * 24);
  const kendiDaveti = davetEdenId && davetEdenId === member.id;
  const sahteMi = Boolean(kendiDaveti || hesapYasiGun < (ayarlar.sahteGunSiniri || 7));
  const durum = sahteMi ? 'fake' : 'valid';

  db.prepare(
    `INSERT INTO davet_kayitlari (guild_id, member_id, inviter_id, invite_code, status, is_fake, joined_at, left_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
  ).run(
    guild.id,
    member.id,
    davetEdenId,
    bulunanKod,
    durum,
    sahteMi ? 1 : 0,
    Date.now(),
  );

  if (ayarlar.enabled === false) return;
  if (!ayarlar.girisKanalId) return;

  const kanal =
    guild.channels.cache.get(ayarlar.girisKanalId) ||
    (await guild.channels.fetch(ayarlar.girisKanalId).catch(() => null));
  if (!kanal) return;

  const davetEdenUye = davetEdenId
    ? guild.members.cache.get(davetEdenId) || (await guild.members.fetch(davetEdenId).catch(() => null))
    : null;
  const davetEdenKullanici = davetEdenUye?.user || (davetEdenId ? await member.client.users.fetch(davetEdenId).catch(() => null) : null);

  const istatistik = davetEdenId
    ? kullaniciDavetIstatistigi(guild.id, davetEdenId, 'all')
    : { net: 0, toplam: 0, ayrilan: 0, sahte: 0 };

  const metin = metinDegiskenleriUygula(ayarlar.girisMesaji, {
    userMention: `<@${member.id}>`,
    userTag: member.user.tag,
    userId: member.id,
    inviterMention: davetEdenId ? `<@${davetEdenId}>` : 'Bilinmiyor',
    inviterTag: davetEdenKullanici?.tag || (davetEdenId ? davetEdenId : 'Bilinmiyor'),
    inviterId: davetEdenId,
    netInvites: istatistik.net,
    totalInvites: istatistik.toplam,
    leftInvites: istatistik.ayrilan,
    fakeInvites: istatistik.sahte,
    code: bulunanKod,
    guildName: guild.name,
    memberCount: guild.memberCount,
  });

  await mesajGonder(
    kanal,
    ayarlar.girisMesajTuru,
    `${ui.EMOJIS.giris} Sunucuya Katılım`,
    metin,
    sahteMi ? ui.BRAND.warn : ui.BRAND.ok,
    member.user.displayAvatarURL({ size: 256 }),
  );
}

async function uyeAyrildi(member) {
  if (!member?.guild || member.user?.bot) return;

  const guild = member.guild;
  const ayarlar = davetAyarlariniGetir(guild.id);

  const sonKayit = db
    .prepare(
      `SELECT id, inviter_id, invite_code, is_fake
       FROM davet_kayitlari
       WHERE guild_id = ? AND member_id = ? AND status != 'left'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(guild.id, member.id);

  if (sonKayit) {
    db.prepare(
      `UPDATE davet_kayitlari
       SET status = 'left', left_at = ?
       WHERE id = ?`,
    ).run(Date.now(), sonKayit.id);
  }

  await sunucuDavetleriniYukle(guild);

  if (ayarlar.enabled === false) return;
  if (!ayarlar.cikisKanalId) return;

  const kanal =
    guild.channels.cache.get(ayarlar.cikisKanalId) ||
    (await guild.channels.fetch(ayarlar.cikisKanalId).catch(() => null));
  if (!kanal) return;

  const davetEdenId = sonKayit?.inviter_id || null;
  const davetEdenKullanici = davetEdenId
    ? await member.client.users.fetch(davetEdenId).catch(() => null)
    : null;

  const istatistik = davetEdenId
    ? kullaniciDavetIstatistigi(guild.id, davetEdenId, 'all')
    : { net: 0, toplam: 0, ayrilan: 0, sahte: 0 };

  const metin = metinDegiskenleriUygula(ayarlar.cikisMesaji, {
    userMention: `<@${member.id}>`,
    userTag: member.user.tag,
    userId: member.id,
    inviterMention: davetEdenId ? `<@${davetEdenId}>` : 'Bilinmiyor',
    inviterTag: davetEdenKullanici?.tag || (davetEdenId ? davetEdenId : 'Bilinmiyor'),
    inviterId: davetEdenId,
    netInvites: istatistik.net,
    totalInvites: istatistik.toplam,
    leftInvites: istatistik.ayrilan,
    fakeInvites: istatistik.sahte,
    code: sonKayit?.invite_code || 'Bilinmiyor',
    guildName: guild.name,
    memberCount: guild.memberCount,
  });

  await mesajGonder(
    kanal,
    ayarlar.cikisMesajTuru,
    `${ui.EMOJIS.cikis} Sunucudan Ayrılış`,
    metin,
    ui.BRAND.err,
    member.user.displayAvatarURL({ size: 256 }),
  );
}

module.exports = {
  VARSAYILAN_AYARLAR,
  davetAyarlariniGetir,
  davetAyarlariniKaydet,
  kullaniciBonusGetir,
  bonusDavetAyarla,
  kullaniciDavetleriniSifirla,
  kullaniciDavetIstatistigi,
  siralamaGetir,
  sunucuDavetleriniYukle,
  tumDavetleriHazirla,
  davetOlusturuldu,
  davetSilindi,
  uyeGirdi,
  uyeAyrildi,
};