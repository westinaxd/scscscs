// src/events/welcome.js
const { Events, PermissionFlagsBits } = require('discord.js');
const { getConfig } = require('../database');
const { modLogGonder } = require('../commands/modlog');
const {
  degiskenleriUygula,
  hesapYeniMi,
  cezaliRolunuHazirlaVeKanallariKilitle,
  VARSAYILAN_AYAR,
} = require('../commands/hosgeldin');
const { welcomeCardOlustur } = require('../modules/welcomeCard');
const ui = require('../ui');

const MODUL = 'Giriş - Çıkış';
const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;

async function metinKanaliniGetir(guild, channelId, etiket) {
  if (!guild || !channelId) return null;

  const kanal =
    guild.channels.cache.get(channelId) ||
    (await guild.channels.fetch(channelId).catch((err) => {
      console.error(`[welcome:${etiket}] Kanal fetch hatası (${channelId}):`, err?.message || err);
      return null;
    }));

  if (!kanal || !kanal.isTextBased()) {
    console.warn(`[welcome:${etiket}] Kanal bulunamadı veya metin tabanlı değil (${channelId}).`);
    return null;
  }

  const me = guild.members.me;
  if (me) {
    const perms = kanal.permissionsFor(me);
    const gerekliIzinler = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
    const eksik = gerekliIzinler.filter((perm) => !perms?.has(perm));
    if (eksik.length > 0) {
      console.warn(`[welcome:${etiket}] Kanal izni eksik (${kanal.id} / ${kanal.name})`);
      return null;
    }
  }

  return kanal;
}

module.exports = function registerWelcomeEvents(client) {
  client.on(Events.GuildMemberAdd, async (uye) => {
    try {
      const guild = uye?.guild;
      if (!guild) return;

      const hamAyar = getConfig(guild.id, 'welcome', {});
      const ayar = {
        ...VARSAYILAN_AYAR,
        ...(hamAyar && typeof hamAyar === 'object' ? hamAyar : {}),
      };

      if (!ayar.enabled) return;

      const yeniHesap = ayar.newAccountJailEnabled && hesapYeniMi(uye, ayar.newAccountDays);
      let rolDurum = null;

      if (yeniHesap) {
        const cezaliRol = await cezaliRolunuHazirlaVeKanallariKilitle(guild);
        if (!cezaliRol) {
          rolDurum = `${E.red} **Cezalı** rolü oluşturulamadı/bulunamadı`;
        } else if (!cezaliRol.editable) {
          rolDurum = `${E.red} <@&${cezaliRol.id}> botun rol sırasının üstünde veya eşit`;
        } else if (!uye.manageable) {
          rolDurum = `${E.uyari} Hedef üye yönetilemiyor (Üst yetki / Sunucu sahibi)`;
        } else {
          await uye.roles
            .add(cezaliRol, `Weston: Hesap ${ayar.newAccountDays} günden genç olduğu için Cezalı rolü verildi`)
            .then(() => {
              rolDurum = `${E.uyari} **Cezalı** (<@&${cezaliRol.id}> — Yeni Hesap)`;
            })
            .catch((err) => {
              console.error('[welcome:add] Cezalı rolü verilemedi:', err?.message || err);
              rolDurum = `${E.red} **Cezalı** rolü verilemedi`;
            });
        }
      } else if (ayar.autoRoleId) {
        const rol =
          guild.roles.cache.get(ayar.autoRoleId) ||
          (await guild.roles.fetch(ayar.autoRoleId).catch(() => null));

        if (!rol) {
          rolDurum = `${E.red} Oto-rol bulunamadı (\`${ayar.autoRoleId}\`)`;
        } else if (!rol.editable) {
          rolDurum = `${E.red} <@&${rol.id}> botun rol sırasının üstünde veya eşit`;
        } else if (!uye.manageable) {
          rolDurum = `${E.uyari} Hedef üye yönetilemiyor (Üst yetki / Sunucu sahibi)`;
        } else {
          await uye.roles
            .add(rol, 'Weston: Giriş oto-rol sistemi')
            .then(() => {
              rolDurum = `<@&${rol.id}>`;
            })
            .catch((err) => {
              console.error('[welcome:add] Oto-rol verilemedi:', err?.message || err);
              rolDurum = `${E.red} Verilemedi (<@&${rol.id}>)`;
            });
        }
      }

      const girisKanali = await metinKanaliniGetir(guild, ayar.welcomeChannelId, 'add');
      if (girisKanali) {
        const gorselDahil = ayar.cardMode === 'card' || ayar.cardMode === 'both';
        const metinDahil = ayar.cardMode === 'text' || ayar.cardMode === 'both';

        let kartEki = null;
        if (gorselDahil) {
          const built = await welcomeCardOlustur({
            tur: yeniHesap ? 'quarantine' : 'welcome',
            uye,
            sunucu: guild,
            ayar,
          });
          kartEki = built;
        }

        const baslik = yeniHesap
          ? `${E.uyari} Yeni Hesap Uyarısı • ${degiskenleriUygula(ayar.welcomeTitle, uye, guild, ayar)}`
          : degiskenleriUygula(ayar.welcomeTitle, uye, guild, ayar);

        const girisKart = ui.kart({
          baslik,
          giris: metinDahil ? degiskenleriUygula(ayar.welcomeMessage, uye, guild, ayar) : undefined,
          fotoUrl: kartEki ? kartEki.attachmentUrl : undefined,
          gorselUrl: uye.user?.displayAvatarURL?.({ extension: 'png', size: 256 }) || undefined,
          client,
          renk: yeniHesap ? ui.BRAND.warn : ui.BRAND.ok,
          bolumler:
            metinDahil && yeniHesap
              ? [
                  {
                    baslik: `${E.uyari} Karantina Bilgisi:`,
                    cizgi: true,
                    maddeler: [
                      `• Hesap \`${ayar.newAccountDays}\` günden yeni olduğu için **Cezalı** rolü verildi ve kanallar gizlendi.`,
                    ],
                  },
                ]
              : [],
          altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
        });

        await girisKanali
          .send({
            components: [girisKart],
            files: kartEki ? [kartEki.eki] : [],
            flags: V2,
            allowedMentions: { users: [uye.id] },
          })
          .catch((err) => {
            console.error('[welcome:add] Giriş mesajı gönderilemedi:', err?.message || err);
          });
      }

      if (yeniHesap) {
        const cezaKart = ui.kart({
          baslik: `${E.uyari} Yeni Hesap Karantinaya Alındı`,
          giris: `${E.member} **Üye:** <@${uye.id}> (\`${uye.user?.tag || uye.id}\` • \`${uye.id}\`)`,
          gorselUrl: uye.user?.displayAvatarURL?.({ extension: 'png', size: 256 }) || undefined,
          client,
          renk: ui.BRAND.cezali,
          bolumler: [
            {
              baslik: `${E.info} Karantina Detayları:`,
              cizgi: true,
              maddeler: [
                uye.user?.createdTimestamp
                  ? `• ${E.zaman} **Hesap Kuruluşu:** <t:${Math.floor(uye.user.createdTimestamp / 1000)}:R> (\`< ${ayar.newAccountDays} gün\`)`
                  : null,
                rolDurum ? `• ${E.perm} **Uygulanan İşlem:** ${rolDurum}` : null,
              ].filter(Boolean),
            },
          ],
          altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
        });

        await modLogGonder(guild, { components: [cezaKart], flags: V2 }, 'cezaLog').catch((err) => {
          console.error('[welcome:add] CezaLog gönderilemedi:', err?.message || err);
        });
      }
    } catch (err) {
      console.error('[welcome:add] hata:', err);
    }
  });

  client.on(Events.GuildMemberRemove, async (uye) => {
    try {
      const guild = uye?.guild;
      if (!guild) return;

      const hamAyar = getConfig(guild.id, 'welcome', {});
      const ayar = {
        ...VARSAYILAN_AYAR,
        ...(hamAyar && typeof hamAyar === 'object' ? hamAyar : {}),
      };

      if (!ayar.enabled) return;

      const cikisKanali = await metinKanaliniGetir(guild, ayar.leaveChannelId, 'remove');
      if (cikisKanali) {
        const gorselDahil = ayar.cardMode === 'card' || ayar.cardMode === 'both';
        const metinDahil = ayar.cardMode === 'text' || ayar.cardMode === 'both';

        let kartEki = null;
        if (gorselDahil) {
          kartEki = await welcomeCardOlustur({
            tur: 'leave',
            uye,
            sunucu: guild,
            ayar,
          });
        }

        const cikisKart = ui.kart({
          baslik: `${E.cikis} Üye Sunucudan Ayrıldı`,
          giris: metinDahil ? degiskenleriUygula(ayar.leaveMessage, uye, guild, ayar) : undefined,
          fotoUrl: kartEki ? kartEki.attachmentUrl : undefined,
          gorselUrl: uye.user?.displayAvatarURL?.({ extension: 'png', size: 256 }) || undefined,
          client,
          renk: ui.BRAND.err,
          altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
        });

        await cikisKanali
          .send({
            components: [cikisKart],
            files: kartEki ? [kartEki.eki] : [],
            flags: V2,
            allowedMentions: { parse: [] },
          })
          .catch((err) => {
            console.error('[welcome:remove] Çıkış mesajı gönderilemedi:', err?.message || err);
          });
      }
    } catch (err) {
      console.error('[welcome:remove] hata:', err);
    }
  });
};
