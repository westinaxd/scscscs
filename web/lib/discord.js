// web/lib/discord.js
// Discord REST yardımcıları: bot bilgisi, sunucu listesi, kanal/rol kaynakları.

const API_BASE = 'https://discord.com/api/v10';
const cache = new Map();

class DiscordApiError extends Error {
  constructor(message, status = 502, code = null) {
    super(message);
    this.name = 'DiscordApiError';
    this.status = status;
    this.code = code;
  }
}

function snowflakeGecerliMi(id) {
  return typeof id === 'string' && /^\d{17,20}$/.test(id);
}

function avatarUrl(user) {
  if (!user?.id) return null;
  if (user.avatar) {
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${user.avatar.startsWith('a_') ? 'gif' : 'png'}?size=256`;
  }
  let index = 0;
  try {
    index = Number((BigInt(user.id) >> 22n) % 6n);
  } catch {
    index = 0;
  }
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

function guildIconUrl(guildId, icon) {
  if (!guildId || !icon) return null;
  return `https://cdn.discordapp.com/icons/${guildId}/${icon}.${icon.startsWith('a_') ? 'gif' : 'png'}?size=128`;
}

function bekle(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function discordIstek(yol, { method = 'GET', body, deneme = 0 } = {}) {
  const token = String(process.env.TOKEN || '').trim();
  if (!token) {
    throw new DiscordApiError('Bot tokeni tanımlı değil. .env içindeki TOKEN alanını kontrol edin.', 503);
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${yol}`, {
      method,
      headers: {
        Authorization: `Bot ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    throw new DiscordApiError('Discord API sunucusuna ulaşılamadı. Lütfen daha sonra tekrar deneyin.', 502);
  }

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (res.status === 429 && deneme < 1) {
    const bekleSn = Math.min(5, Math.max(0.5, Number(json?.retry_after ?? res.headers.get('retry-after')) || 1));
    await bekle(bekleSn * 1000);
    return discordIstek(yol, { method, body, deneme: deneme + 1 });
  }

  if (!res.ok) {
    const kod = json?.code ?? null;
    let mesaj = 'Discord API isteği başarısız oldu.';
    if (res.status === 401) mesaj = 'Bot tokeni geçersiz veya süresi dolmuş.';
    else if (res.status === 403) mesaj = 'Botun bu işlem için Discord üzerinde yetkisi bulunmuyor.';
    else if (res.status === 404) mesaj = 'İstenen Discord kaynağı bulunamadı.';
    else if (res.status === 400) mesaj = 'Discord isteği geçersiz. Lütfen seçimlerinizi kontrol edin.';
    else if (res.status >= 500) mesaj = 'Discord API şu anda yanıt vermiyor.';
    throw new DiscordApiError(mesaj, res.status, kod);
  }

  return json;
}

async function onbellekli(anahtar, sureMs, uretici) {
  const simdi = Date.now();
  const mevcut = cache.get(anahtar);
  if (mevcut && mevcut.expires > simdi) return mevcut.data;

  const veri = await uretici();
  cache.set(anahtar, { data: veri, expires: simdi + sureMs });
  return veri;
}

async function botKullanicisiGetir() {
  return onbellekli('bot:user', 10 * 60_000, async () => {
    const user = await discordIstek('/users/@me');
    return {
      id: user.id,
      username: user.username,
      globalName: user.global_name || null,
      discriminator: user.discriminator || '0',
      bot: Boolean(user.bot),
      avatarUrl: avatarUrl(user),
      createdAt: user.id ? Number((BigInt(user.id) >> 22n) + 1420070400000n) : null,
    };
  });
}

async function botUygulamasiGetir() {
  return onbellekli('bot:application', 10 * 60_000, async () => {
    const app = await discordIstek('/applications/@me');
    return {
      id: app.id,
      name: app.name,
      description: app.description || '',
      ownerId: app.owner?.id || (app.team?.owner_id ?? null),
      botPublic: app.bot_public !== false,
      botRequireCodeGrant: Boolean(app.bot_require_code_grant),
      tags: Array.isArray(app.tags) ? app.tags : [],
      iconUrl: app.icon ? `https://cdn.discordapp.com/app-icons/${app.id}/${app.icon}.png?size=256` : null,
    };
  });
}

async function botProfiliGetir() {
  const [user, app] = await Promise.all([botKullanicisiGetir(), botUygulamasiGetir()]);
  return {
    ...user,
    name: app.name || user.username,
    tag: user.discriminator && user.discriminator !== '0' ? `${user.username}#${user.discriminator}` : user.username,
    description: app.description || '',
    ownerId: app.ownerId,
    botPublic: app.botPublic,
  };
}

async function sunuculariGetir() {
  const birincilId = String(process.env.GUILD_ID || '').trim();
  return onbellekli('bot:guilds', 2 * 60_000, async () => {
    let liste = [];
    try {
      const guilds = await discordIstek('/users/@me/guilds');
      liste = (Array.isArray(guilds) ? guilds : []).map((g) => ({
        id: g.id,
        name: g.name || 'İsimsiz Sunucu',
        iconUrl: guildIconUrl(g.id, g.icon),
      }));
    } catch (err) {
      if (!birincilId) throw err;
      liste = [{ id: birincilId, name: 'Weston Sunucusu', iconUrl: null }];
    }

    if (birincilId && !liste.some((g) => g.id === birincilId)) {
      liste.unshift({ id: birincilId, name: 'Weston Sunucusu', iconUrl: null });
    }

    liste = liste.map((g) => ({ ...g, isPrimary: g.id === birincilId }));
    liste.sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return a.name.localeCompare(b.name, 'tr');
    });
    return liste;
  });
}

const KANAL_TURLERI = {
  0: { label: 'Metin', group: 'text' },
  2: { label: 'Ses', group: 'voice' },
  4: { label: 'Kategori', group: 'category' },
  5: { label: 'Duyuru', group: 'text' },
  13: { label: 'Sahne', group: 'voice' },
  15: { label: 'Forum', group: 'text' },
  16: { label: 'Medya', group: 'text' },
};

async function sunucuKaynaklariniGetir(guildId) {
  if (!snowflakeGecerliMi(guildId)) {
    throw new DiscordApiError('Geçersiz sunucu kimliği.', 400);
  }

  return onbellekli(`guild:resources:${guildId}`, 45_000, async () => {
    const [guildSonuc, kanalSonuc, rolSonuc] = await Promise.allSettled([
      discordIstek(`/guilds/${guildId}?with_counts=true`),
      discordIstek(`/guilds/${guildId}/channels`),
      discordIstek(`/guilds/${guildId}/roles`),
    ]);

    if (guildSonuc.status === 'rejected') {
      const err = guildSonuc.reason;
      throw new DiscordApiError(
        err instanceof DiscordApiError ? err.message : 'Sunucu bilgisi alınamadı.',
        err?.status || 502,
      );
    }

    const guild = guildSonuc.value;
    const hamKanallar = kanalSonuc.status === 'fulfilled' && Array.isArray(kanalSonuc.value) ? kanalSonuc.value : [];
    const hamRoller = rolSonuc.status === 'fulfilled' && Array.isArray(rolSonuc.value) ? rolSonuc.value : [];

    const kanallar = hamKanallar
      .filter((c) => KANAL_TURLERI[c.type])
      .map((c) => ({
        id: c.id,
        name: c.name || 'isimsiz',
        type: c.type,
        typeLabel: KANAL_TURLERI[c.type].label,
        group: KANAL_TURLERI[c.type].group,
        parentId: c.parent_id || null,
        position: c.position ?? 0,
      }))
      .sort((a, b) => {
        const sira = { category: 0, text: 1, voice: 2 };
        const fark = (sira[a.group] ?? 9) - (sira[b.group] ?? 9);
        return fark !== 0 ? fark : a.position - b.position || a.name.localeCompare(b.name, 'tr');
      });

    const roller = hamRoller
      .map((r) => ({
        id: r.id,
        name: r.name || 'rol',
        color: r.color ? `#${Number(r.color).toString(16).padStart(6, '0')}` : null,
        position: r.position ?? 0,
        managed: Boolean(r.managed),
        isEveryone: r.id === guildId,
        assignable: !r.managed && r.id !== guildId,
      }))
      .sort((a, b) => b.position - a.position || a.name.localeCompare(b.name, 'tr'));

    return {
      guild: {
        id: guild.id,
        name: guild.name || 'Sunucu',
        iconUrl: guildIconUrl(guild.id, guild.icon),
        ownerId: guild.owner_id || null,
        memberCount: guild.approximate_member_count ?? null,
        onlineCount: guild.approximate_presence_count ?? null,
        createdAt: guild.id ? Number((BigInt(guild.id) >> 22n) + 1420070400000n) : null,
      },
      channels: kanallar,
      roles: roller.filter((r) => r.assignable),
      everyoneRole: roller.find((r) => r.isEveryone) || null,
      counts: {
        channels: kanallar.filter((c) => c.group !== 'category').length,
        categories: kanallar.filter((c) => c.group === 'category').length,
        roles: roller.filter((r) => r.assignable).length,
        totalRoles: roller.length,
      },
      partial: kanalSonuc.status === 'rejected' || rolSonuc.status === 'rejected',
      fetchedAt: Date.now(),
    };
  });
}

function onbellekTenizle(onek) {
  if (!onek) {
    cache.clear();
    return;
  }
  for (const anahtar of [...cache.keys()]) {
    if (anahtar.startsWith(onek)) cache.delete(anahtar);
  }
}

module.exports = {
  DiscordApiError,
  snowflakeGecerliMi,
  avatarUrl,
  guildIconUrl,
  discordIstek,
  botKullanicisiGetir,
  botUygulamasiGetir,
  botProfiliGetir,
  sunuculariGetir,
  sunucuKaynaklariniGetir,
  onbellekTenizle,
};
