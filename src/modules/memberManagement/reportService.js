const { EmbedBuilder } = require('discord.js');
const { db } = require('./database');
const { getSettings } = require('./settingsService');

const TIME_ZONE = 'Europe/Istanbul';
const REPORT_HOUR = 9;

let kontrolAraligi = null;
let kontrolCalisiyor = false;

function tarihParcalari(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const result = {};

  for (const part of parts) {
    if (part.type !== 'literal') {
      result[part.type] = Number(part.value);
    }
  }

  return result;
}

function tarihString(yil, ay, gun) {
  return [
    yil,
    String(ay).padStart(2, '0'),
    String(gun).padStart(2, '0'),
  ].join('-');
}

function tarihKaydir(tarih, gunSayisi) {
  const [yil, ay, gun] = tarih.split('-').map(Number);

  const date = new Date(Date.UTC(yil, ay - 1, gun));
  date.setUTCDate(date.getUTCDate() + gunSayisi);

  return tarihString(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate()
  );
}

function tarihBaslangici(tarih) {
  // Europe/Istanbul yerel saati UTC+03:00.
  return Math.floor(
    new Date(`${tarih}T00:00:00+03:00`).getTime() / 1000
  );
}

function donemOlustur(tur, baslangic, bitis) {
  return {
    type: tur,
    startDate: baslangic,
    endDate: bitis,
    start: tarihBaslangici(baslangic),
    end: tarihBaslangici(bitis),
    key: `${baslangic}_${bitis}`,
  };
}

function raporDonemleriniBul(now = new Date()) {
  const parts = tarihParcalari(now);

  if (parts.hour < REPORT_HOUR) return [];

  const bugun = tarihString(
    parts.year,
    parts.month,
    parts.day
  );

  const oncekiGun = tarihKaydir(bugun, -1);

  const periods = [
    donemOlustur('daily', oncekiGun, bugun),
  ];

  const weekday = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day)
  ).getUTCDay();

  // Pazartesi: önceki haftanın pazartesi-pazar dönemi.
  if (weekday === 1) {
    const oncekiHaftaBaslangic = tarihKaydir(bugun, -7);

    periods.push(
      donemOlustur(
        'weekly',
        oncekiHaftaBaslangic,
        bugun
      )
    );
  }

  // Ayın ilk günü: önceki ayın tamamı.
  if (parts.day === 1) {
    const oncekiAySonu = bugun;
    const oncekiAyBaslangic = tarihKaydir(bugun, -1)
      .slice(0, 7) + '-01';

    periods.push(
      donemOlustur(
        'monthly',
        oncekiAyBaslangic,
        oncekiAySonu
      )
    );
  }

  return periods;
}

function sayiFormatla(value) {
  return Number(value || 0).toLocaleString('tr-TR');
}

function sureFormatla(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));

  const saat = Math.floor(total / 3600);
  const dakika = Math.floor((total % 3600) / 60);

  if (saat > 0) {
    return `${saat.toLocaleString('tr-TR')} saat ${dakika} dakika`;
  }

  return `${dakika} dakika`;
}

function tarihFormatla(tarih) {
  const [yil, ay, gun] = tarih.split('-');
  return `${gun}.${ay}.${yil}`;
}

function raporBasligi(type) {
  const titles = {
    daily: 'Günlük İstatistik Raporu',
    weekly: 'Haftalık İstatistik Raporu',
    monthly: 'Aylık İstatistik Raporu',
  };

  return titles[type] || 'İstatistik Raporu';
}

function mesajIstatistikleriniGetir(guildId, start, end) {
  const total = db.prepare(`
    SELECT COALESCE(SUM(message_count), 0) AS total
    FROM message_stats_hourly
    WHERE guild_id = ?
      AND hour_start >= ?
      AND hour_start < ?
  `).get(guildId, start, end);

  const topUsers = db.prepare(`
    SELECT
      user_id,
      SUM(message_count) AS total
    FROM message_stats_hourly
    WHERE guild_id = ?
      AND hour_start >= ?
      AND hour_start < ?
    GROUP BY user_id
    ORDER BY total DESC
    LIMIT 5
  `).all(guildId, start, end);

  return {
    total: Number(total?.total || 0),
    topUsers,
  };
}

function sesIstatistikleriniGetir(guildId, start, end) {
  const sessions = db.prepare(`
    SELECT user_id, joined_at, left_at
    FROM voice_sessions
    WHERE guild_id = ?
      AND joined_at < ?
      AND (left_at IS NULL OR left_at > ?)
  `).all(guildId, end, start);

  const users = new Map();
  let totalSeconds = 0;

  for (const session of sessions) {
    const joinedAt = Number(session.joined_at);
    const leftAt = session.left_at === null
      ? end
      : Number(session.left_at);

    const overlapStart = Math.max(joinedAt, start);
    const overlapEnd = Math.min(leftAt, end);

    const duration = Math.max(
      0,
      overlapEnd - overlapStart
    );

    if (duration <= 0) continue;

    totalSeconds += duration;

    users.set(
      session.user_id,
      (users.get(session.user_id) || 0) + duration
    );
  }

  const topUsers = [...users.entries()]
    .map(([user_id, total_seconds]) => ({
      user_id,
      total_seconds,
    }))
    .sort((a, b) => b.total_seconds - a.total_seconds)
    .slice(0, 5);

  return {
    totalSeconds,
    topUsers,
  };
}

function listeOlustur(users, valueKey, formatter) {
  if (!users.length) return 'Henüz veri bulunmuyor.';

  return users
    .map((user, index) => {
      const value = formatter(user[valueKey]);

      return `**${index + 1}.** <@${user.user_id}> — ${value}`;
    })
    .join('\n');
}

function embedOlustur(guild, period, messages, voice) {
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle(raporBasligi(period.type))
    .setDescription(
      `**Dönem:** ${tarihFormatla(period.startDate)} – ${tarihFormatla(
        tarihKaydir(period.endDate, -1)
      )}`
    )
    .addFields(
      {
        name: 'Mesaj İstatistikleri',
        value: [
          `Toplam mesaj: **${sayiFormatla(messages.total)}**`,
          '',
          '**En aktif 5 üye**',
          listeOlustur(
            messages.topUsers,
            'total',
            sayiFormatla
          ),
        ].join('\n'),
        inline: false,
      },
      {
        name: 'Ses İstatistikleri',
        value: [
          `Toplam ses süresi: **${sureFormatla(voice.totalSeconds)}**`,
          '',
          '**En aktif 5 üye**',
          listeOlustur(
            voice.topUsers,
            'total_seconds',
            sureFormatla
          ),
        ].join('\n'),
        inline: false,
      }
    )
    .setFooter({
      text: `${guild.name} • Westina İstatistik Sistemi`,
    })
    .setTimestamp(new Date());

  return embed;
}

function raporGonderimHakkinıAl(guildId, type, periodKey) {
  const now = Math.floor(Date.now() / 1000);

  const insert = db.prepare(`
    INSERT OR IGNORE INTO member_management_report_runs (
      guild_id,
      report_type,
      period_key,
      status,
      claimed_at
    )
    VALUES (?, ?, ?, 'sending', ?)
  `).run(guildId, type, periodKey, now);

  if (insert.changes > 0) return true;

  // Bot gönderim sırasında kapanmışsa 10 dakika sonra yeniden deneyebilir.
  const recover = db.prepare(`
    UPDATE member_management_report_runs
    SET
      status = 'sending',
      claimed_at = ?,
      sent_at = NULL
    WHERE guild_id = ?
      AND report_type = ?
      AND period_key = ?
      AND status = 'sending'
      AND claimed_at < ?
  `).run(
    now,
    guildId,
    type,
    periodKey,
    now - 600
  );

  return recover.changes > 0;
}

function raporGonderildi(guildId, type, periodKey) {
  db.prepare(`
    UPDATE member_management_report_runs
    SET
      status = 'sent',
      sent_at = ?
    WHERE guild_id = ?
      AND report_type = ?
      AND period_key = ?
  `).run(
    Math.floor(Date.now() / 1000),
    guildId,
    type,
    periodKey
  );
}

function raporHakkinıBirak(guildId, type, periodKey) {
  db.prepare(`
    DELETE FROM member_management_report_runs
    WHERE guild_id = ?
      AND report_type = ?
      AND period_key = ?
      AND status = 'sending'
  `).run(guildId, type, periodKey);
}

async function tekRaporGonder(client, guild, settings, period) {
  const reportSettings = settings.reports || {};

  if (
    !settings.enabled ||
    !reportSettings.enabled ||
    !reportSettings.channelId ||
    !reportSettings[period.type]
  ) {
    return;
  }

  const claimed = raporGonderimHakkinıAl(
    guild.id,
    period.type,
    period.key
  );

  if (!claimed) return;

  try {
    const channel = await client.channels.fetch(
      reportSettings.channelId
    );

    if (
      !channel ||
      !channel.isTextBased() ||
      typeof channel.send !== 'function'
    ) {
      throw new Error('Rapor kanalı bulunamadı veya mesaj gönderilemiyor.');
    }

    const messages = mesajIstatistikleriniGetir(
      guild.id,
      period.start,
      period.end
    );

    const voice = sesIstatistikleriniGetir(
      guild.id,
      period.start,
      period.end
    );

    const embed = embedOlustur(
      guild,
      period,
      messages,
      voice
    );

    await channel.send({ embeds: [embed] });

    raporGonderildi(
      guild.id,
      period.type,
      period.key
    );

    console.log(
      `[İSTATİSTİK RAPORU] ${guild.name} • ${period.type} raporu gönderildi.`
    );
  } catch (error) {
    raporHakkinıBirak(
      guild.id,
      period.type,
      period.key
    );

    console.error(
      `[İSTATİSTİK RAPORU] ${guild.name} • ${period.type} raporu gönderilemedi:`,
      error
    );
  }
}

async function raporlariKontrolEt(client) {
  if (kontrolCalisiyor) return;

  kontrolCalisiyor = true;

  try {
    const periods = raporDonemleriniBul();

    if (!periods.length) return;

    for (const guild of client.guilds.cache.values()) {
      const settings = getSettings(guild.id);

      for (const period of periods) {
        await tekRaporGonder(
          client,
          guild,
          settings,
          period
        );
      }
    }
  } catch (error) {
    console.error('[İSTATİSTİK RAPORU] Kontrol hatası:', error);
  } finally {
    kontrolCalisiyor = false;
  }
}

async function testRaporGonder(client, guild, type) {
  const settings = getSettings(guild.id);
  const reportSettings = settings.reports || {};

  if (!reportSettings.channelId) {
    throw new Error('Önce /istatistikayar üzerinden rapor kanalını seçmelisin.');
  }

  const parts = tarihParcalari();
  const bugun = tarihString(
    parts.year,
    parts.month,
    parts.day
  );

  let period;

  if (type === 'daily') {
    const dun = tarihKaydir(bugun, -1);
    period = donemOlustur('daily', dun, bugun);
  } else if (type === 'weekly') {
    const weekday = new Date(
      Date.UTC(parts.year, parts.month - 1, parts.day)
    ).getUTCDay();

    const pazartesiyeKalan = weekday === 0
      ? 6
      : weekday - 1;

    const buHaftaBaslangic = tarihKaydir(
      bugun,
      -pazartesiyeKalan
    );

    const oncekiHaftaBaslangic = tarihKaydir(
      buHaftaBaslangic,
      -7
    );

    period = donemOlustur(
      'weekly',
      oncekiHaftaBaslangic,
      buHaftaBaslangic
    );
  } else if (type === 'monthly') {
    const buAyBaslangic = `${parts.year}-${String(parts.month).padStart(2, '0')}-01`;

    const oncekiAyBaslangic = tarihKaydir(
      buAyBaslangic,
      -1
    );

    period = donemOlustur(
      'monthly',
      oncekiAyBaslangic,
      buAyBaslangic
    );
  } else {
    throw new Error('Geçersiz rapor türü.');
  }

  const channel = await client.channels.fetch(
    reportSettings.channelId
  );

  if (
    !channel ||
    !channel.isTextBased() ||
    typeof channel.send !== 'function'
  ) {
    throw new Error('Rapor kanalı bulunamadı veya mesaj gönderilemiyor.');
  }

  const messages = mesajIstatistikleriniGetir(
    guild.id,
    period.start,
    period.end
  );

  const voice = sesIstatistikleriniGetir(
    guild.id,
    period.start,
    period.end
  );

  const embed = embedOlustur(
    guild,
    period,
    messages,
    voice
  );

  embed.setFooter({
    text: `${guild.name} • Westina İstatistik Sistemi • TEST`,
  });

  await channel.send({
    embeds: [embed],
    allowedMentions: { parse: [] },
  });

  return period;
}

function baslatOtomatikRaporlama(client) {
  if (kontrolAraligi) return;

  console.log(
    '📊 Otomatik istatistik raporlama sistemi başlatıldı.'
  );

  // Bot 09.00'dan sonra açılırsa o günün raporunu da kontrol eder.
  raporlariKontrolEt(client);

  kontrolAraligi = setInterval(() => {
    raporlariKontrolEt(client);
  }, 60_000);
}

module.exports = {
  baslatOtomatikRaporlama,
  testRaporGonder,
};