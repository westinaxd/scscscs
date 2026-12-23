// src/modules/statusRole.js
const { Events, ActivityType, PermissionFlagsBits } = require('discord.js');
const { getConfig, setConfig } = require('../database');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const MODUL = 'Durum Rol';

const VARSAYILAN_AYAR = {
  enabled: false,
  logChannelId: null,
  rules: [],
};

const VARSAYILAN_DM_MESAJI =
  'Tebrikler {user}! **{guild}** sunucusunda özel durumuna **`{text}`** eklediğin için {role} rolünü kazandın.';

const islemKilitleri = new Set();

function durumRolAyarGetir(guildId) {
  const kayitli = getConfig(guildId, 'statusRole', {});
  return {
    ...VARSAYILAN_AYAR,
    ...(kayitli && typeof kayitli === 'object' ? kayitli : {}),
    rules: Array.isArray(kayitli?.rules)
      ? kayitli.rules.map((r) => ({
          dmEnabled: false,
          dmMessage: VARSAYILAN_DM_MESAJI,
          ...r,
        }))
      : [],
  };
}

function durumRolAyarKaydet(guildId, ayar) {
  const temiz = {
    enabled: Boolean(ayar.enabled),
    logChannelId: ayar.logChannelId || null,
    rules: Array.isArray(ayar.rules)
      ? ayar.rules.map((r) => ({
          dmEnabled: Boolean(r.dmEnabled),
          dmMessage:
            typeof r.dmMessage === 'string' && r.dmMessage.trim()
              ? r.dmMessage.trim()
              : VARSAYILAN_DM_MESAJI,
          ...r,
        }))
      : [],
  };
  setConfig(guildId, 'statusRole', temiz);
  return temiz;
}

function ozelDurumMetniAl(presence) {
  const aktiviteler = presence?.activities;
  if (!Array.isArray(aktiviteler) || aktiviteler.length === 0) return '';

  const ozel = aktiviteler.find((a) => a && a.type === ActivityType.Custom);
  if (!ozel) return '';
  return String(ozel.state || ozel.name || '').trim();
}

function kuralEslesiyorMu(durumMetni, kural) {
  if (!kural?.text || !kural?.roleId) return false;
  if (kural.enabled === false) return false;

  if (kural.caseSensitive) {
    return durumMetni.includes(kural.text);
  }
  return durumMetni.toLowerCase().includes(kural.text.toLowerCase());
}

function dmDegiskenleriniUygula(sablon, member, guild, kural, durumMetni, rolAdi) {
  const guvenliRol = rolAdi ? `**@${rolAdi}**` : `\`${kural.roleId}\``;
  return String(sablon || VARSAYILAN_DM_MESAJI)
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{username}', member.user?.username || member.id)
    .replaceAll('{guild}', guild.name)
    .replaceAll('{role}', guvenliRol)
    .replaceAll('{text}', kural.text)
    .replaceAll('{status}', durumMetni || 'Boş');
}

async function tebrikDmGonder(member, guild, kural, durumMetni, rol) {
  if (!kural?.dmEnabled) return false;

  const rolAdi = rol?.name || '';
  const metin = dmDegiskenleriniUygula(kural.dmMessage, member, guild, kural, durumMetni, rolAdi);
  const dmKart = ui.kart({
    client: guild.client,
    renk: ui.BRAND.ok,
    baslik: `${E.onay} Tebrikler, Durum Rolü Kazandın!`,
    giris: metin,
    gorselUrl: guild.iconURL({ extension: 'png', size: 256 }) || undefined,
    bolumler: [
      {
        baslik: `${E.info_2} Kural Detayları`,
        cizgi: true,
        maddeler: [
          `• ${E.server} **Sunucu:** \`${guild.name}\``,
          `• ${E.roleadd} **Kazanılan Rol:** \`@${rolAdi || 'Rol'}\``,
          `• ${E.etiket} **Aranan Metin:** \`${kural.text}\``,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  return member
    .send({
      components: [dmKart],
      flags: V2,
      allowedMentions: { parse: [] },
    })
    .then(() => true)
    .catch(() => false);
}

async function durumRolLogGonder(guild, logChannelId, secenekler) {
  if (!guild || !logChannelId) return;
  const kanal =
    guild.channels.cache.get(logChannelId) ||
    (await guild.channels.fetch(logChannelId).catch(() => null));
  if (!kanal || !kanal.isTextBased()) return;

  const kart = ui.kart({
    client: guild.client,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    ...secenekler,
  });

  await kanal
    .send({
      components: [kart],
      flags: V2,
      allowedMentions: { parse: [] },
    })
    .catch(() => {});
}

async function uyeDurumRolSenkronizeEt(member, kaynak = 'presence', ozelPresence = null) {
  if (!member?.guild || member.user?.bot) return;

  const kilitAnahtari = `${member.guild.id}:${member.id}`;
  if (islemKilitleri.has(kilitAnahtari)) return;
  islemKilitleri.add(kilitAnahtari);

  try {
    const guild = member.guild;
    const ayar = durumRolAyarGetir(guild.id);
    if (!ayar.enabled || ayar.rules.length === 0) return;

    const botUye = guild.members.me || (await guild.members.fetchMe().catch(() => null));
    if (!botUye?.permissions?.has(PermissionFlagsBits.ManageRoles)) {
      console.warn(`[statusRole] ManageRoles yetkisi yok (${guild.id})`);
      return;
    }

    const durumMetni = ozelDurumMetniAl(ozelPresence || member.presence);

    for (const kural of ayar.rules) {
      const rol =
        guild.roles.cache.get(kural.roleId) ||
        (await guild.roles.fetch(kural.roleId).catch(() => null));
      if (!rol) continue;

      if (!rol.editable) {
        console.warn(`[statusRole] Rol bot hiyerarşisinin üstünde: ${rol.id} (${guild.id})`);
        continue;
      }

      const eslesti = kuralEslesiyorMu(durumMetni, kural);
      const roldeVar = member.roles.cache.has(rol.id);

      if (eslesti && !roldeVar) {
        const eklendi = await member.roles
          .add(rol, `Weston Durum Rol: "${kural.text}" algılandı`)
          .then(() => true)
          .catch((err) => {
            console.error('[statusRole:roleAdd]', err);
            return false;
          });

        if (eklendi) {
          const dmGitti = await tebrikDmGonder(member, guild, kural, durumMetni, rol);

          await durumRolLogGonder(guild, ayar.logChannelId, {
            renk: ui.BRAND.ok,
            baslik: `${E.onay} Durum Rolü Verildi`,
            giris: `<@${member.id}> özel durumuna **\`${kural.text}\`** eklediği için rol kazandı.`,
            gorselUrl: member.user.displayAvatarURL({ extension: 'png', size: 256 }),
            bolumler: [
              {
                baslik: `${E.info_2} Detaylar`,
                cizgi: true,
                maddeler: [
                  `• ${E.member} **Üye:** <@${member.id}> (\`${member.id}\`)`,
                  `• ${E.roleadd} **Rol:** <@&${rol.id}>`,
                  `• ${E.etiket} **Durum:** \`${durumMetni || 'Boş'}\``,
                  `• ${E.kod} **Kaynak:** \`${kaynak}\``,
                  kural.dmEnabled
                    ? `• ${E.send} **Tebrik DM:** ${dmGitti ? '`Gönderildi`' : '`Kapalı / Engelli`'}`
                    : null,
                ].filter(Boolean),
              },
            ],
          });
        }
      } else if (!eslesti && roldeVar && kural.removeOnLeave !== false) {
        const alindi = await member.roles
          .remove(rol, `Weston Durum Rol: "${kural.text}" kaldırıldı`)
          .then(() => true)
          .catch((err) => {
            console.error('[statusRole:roleRemove]', err);
            return false;
          });

        if (alindi) {
          await durumRolLogGonder(guild, ayar.logChannelId, {
            renk: ui.BRAND.warn,
            baslik: `${E.uyari} Durum Rolü Alındı`,
            giris: `<@${member.id}> özel durumundan **\`${kural.text}\`** kaldırdığı için rol alındı.`,
            gorselUrl: member.user.displayAvatarURL({ extension: 'png', size: 256 }),
            bolumler: [
              {
                baslik: `${E.info_2} Detaylar`,
                cizgi: true,
                maddeler: [
                  `• ${E.member} **Üye:** <@${member.id}> (\`${member.id}\`)`,
                  `• ${E.roledelete} **Rol:** <@&${rol.id}>`,
                  `• ${E.etiket} **Yeni Durum:** \`${durumMetni || 'Yok'}\``,
                  `• ${E.kod} **Kaynak:** \`${kaynak}\``,
                ],
              },
            ],
          });
        }
      }
    }
  } finally {
    islemKilitleri.delete(kilitAnahtari);
  }
}

async function sunucuTopluTara(guild) {
  const ayar = durumRolAyarGetir(guild.id);
  if (!ayar.enabled || ayar.rules.length === 0) {
    return { taranan: 0 };
  }

  await guild.members.fetch().catch(() => null);
  let taranan = 0;

  for (const [, member] of guild.members.cache) {
    if (member.user?.bot) continue;
    taranan++;
    await uyeDurumRolSenkronizeEt(member, 'toplu-tarama').catch(() => {});
  }

  return { taranan };
}

function registerStatusRoleEvents(client) {
  client.on(Events.PresenceUpdate, async (_oldPresence, newPresence) => {
    try {
      const guild = newPresence?.guild;
      if (!guild) return;

      const ayar = durumRolAyarGetir(guild.id);
      if (!ayar.enabled || ayar.rules.length === 0) return;

      const userId = newPresence.userId || newPresence.user?.id;
      if (!userId) return;

      const member =
        newPresence.member ||
        guild.members.cache.get(userId) ||
        (await guild.members.fetch(userId).catch(() => null));
      if (!member) return;

      await uyeDurumRolSenkronizeEt(member, 'anlik-durum', newPresence);
    } catch (err) {
      console.error('[statusRole:presence]', err);
    }
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    const ayar = durumRolAyarGetir(member.guild.id);
    if (!ayar.enabled || ayar.rules.length === 0) return;
    await uyeDurumRolSenkronizeEt(member, 'giris').catch(() => {});
  });

  client.once(Events.ClientReady, async () => {
    console.log('[statusRole] PresenceUpdate ve giriş senkronizasyonu aktif.');
    for (const [, guild] of client.guilds.cache) {
      const ayar = durumRolAyarGetir(guild.id);
      if (!ayar.enabled || ayar.rules.length === 0) continue;
      await sunucuTopluTara(guild).catch(() => {});
    }
  });
}

module.exports = {
  VARSAYILAN_AYAR,
  VARSAYILAN_DM_MESAJI,
  durumRolAyarGetir,
  durumRolAyarKaydet,
  uyeDurumRolSenkronizeEt,
  sunucuTopluTara,
  registerStatusRoleEvents,
};
