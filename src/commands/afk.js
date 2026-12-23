// src/commands/afk.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig, replaceConfig } = require('../database');
const ui = require('../ui');

const E = ui.EMOJIS || {};
const MODUL = 'AFK Sistemi';
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────────────';
const AFK_MESAJ_SILME_SURESI_MS = 15_000;

function mesajZamanliSil(mesaj, sureMs = AFK_MESAJ_SILME_SURESI_MS) {
  if (!mesaj) return;
  const zamanlayici = setTimeout(() => {
    mesaj.delete().catch(() => {});
  }, sureMs);
  zamanlayici.unref?.();
}

function afkVerileriniGetir(guildId) {
  const kayit = getConfig(guildId, 'afk', {});
  return kayit && typeof kayit === 'object' ? kayit : {};
}

function afkKaydet(guildId, userId, veri) {
  const tumu = { ...afkVerileriniGetir(guildId) };
  tumu[userId] = veri;
  setConfig(guildId, 'afk', tumu);
}

function afkSil(guildId, userId) {
  const tumu = { ...afkVerileriniGetir(guildId) };
  if (!Object.prototype.hasOwnProperty.call(tumu, userId)) return false;
  delete tumu[userId];
  replaceConfig(guildId, 'afk', tumu);
  return true;
}

async function afkOnEkiEkle(member) {
  if (!member || !member.manageable) return;
  const mevcutAd = member.displayName || member.user.username;
  if (/^\[AFK\]\s*/i.test(mevcutAd)) return;
  const yeniAd = `[AFK] ${mevcutAd}`.slice(0, 32);
  await member.setNickname(yeniAd, 'Weston AFK Modu').catch(() => {});
}

async function afkOnEkiKaldir(member, kayitliEskiAd = null) {
  if (!member || !member.manageable) return;
  const mevcutAd = member.displayName || member.user.username;
  if (!/^\[AFK\]\s*/i.test(mevcutAd) && !kayitliEskiAd) return;

  let temizAd = mevcutAd.replace(/^\[AFK\]\s*/i, '').trim();
  if (!temizAd && kayitliEskiAd) {
    temizAd = String(kayitliEskiAd).replace(/^\[AFK\]\s*/i, '').trim();
  }
  if (!temizAd) temizAd = member.user.username;

  await member.setNickname(temizAd.slice(0, 32), 'Weston AFK Modundan Çıkış').catch(() => {});
}

function sureOkunur(ms) {
  const toplamSn = Math.max(1, Math.floor(ms / 1000));
  const gun = Math.floor(toplamSn / 86400);
  const saat = Math.floor((toplamSn % 86400) / 3600);
  const dk = Math.floor((toplamSn % 3600) / 60);
  const sn = toplamSn % 60;

  const parcalar = [];
  if (gun > 0) parcalar.push(`${gun} gün`);
  if (saat > 0) parcalar.push(`${saat} saat`);
  if (dk > 0) parcalar.push(`${dk} dakika`);
  if (parcalar.length === 0) parcalar.push(`${sn} saniye`);
  return parcalar.join(' ');
}

function panelOlustur(etkilesim, kayit, devreDisi = false) {
  const tumAfk = afkVerileriniGetir(etkilesim.guildId);
  const aktifSayisi = Object.keys(tumAfk).length;
  const afkMi = Boolean(kayit);

  const embed = ui
    .embed(MODUL, null, null, afkMi ? ui.BRAND.warn : ui.BRAND.color)
    .setAuthor({
      name: `${etkilesim.guild.name} • AFK Yönetim Paneli`,
      iconURL: etkilesim.guild.iconURL() || undefined,
    })
    .setDescription(
      [
        `${E.member || '👤'} **Kullanıcı:** <@${etkilesim.user.id}>`,
        `${E.info || 'ℹ️'} Aşağıdaki menüden AFK durumunu yönetebilir, sebep güncelleyebilir veya sunucudaki AFK üyeleri görebilirsin.`,
        AYRAC,
      ].join('\n'),
    )
    .addFields(
      {
        name: `${E.settings || '⚙️'} Mevcut Durum`,
        value: `│ ${afkMi ? `${E.uyari || '⚠️'} \`AFK Aktif\`` : `${E.onay || '✅'} \`AFK Değil\``}`,
        inline: true,
      },
      {
        name: `${E.liste || '📋'} Sebep`,
        value: `│ ${kayit?.reason ? `\`${kayit.reason}\`` : '`Belirtilmemiş`'}`,
        inline: true,
      },
      {
        name: `${E.member || '👤'} Sunucuda AFK`,
        value: `│ \`${aktifSayisi}\` kişi`,
        inline: true,
      },
    );

  if (afkMi && kayit?.since) {
    const unix = Math.floor(kayit.since / 1000);
    embed.addFields({
      name: `${E.zaman || '⏱️'} Başlangıç Zamanı`,
      value: `│ <t:${unix}:R> (<t:${unix}:t>) • Süre: \`${sureOkunur(Date.now() - kayit.since)}\``,
      inline: false,
    });
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`afk:menu:${etkilesim.id}`)
    .setPlaceholder('Yapmak istediğin AFK işlemini seç...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'AFK Moduna Geç / Sebep Güncelle',
        description: 'Yeni bir AFK sebebi girerek AFK durumunu başlat veya güncelle',
        value: 'ayarla',
        emoji: E.zaman || '⏱️',
      },
      {
        label: 'AFK Modundan Çık',
        description: 'Aktif AFK kaydını kaldır ve ismini normale döndür',
        value: 'kaldir',
        emoji: E.cikis || '🚪',
      },
      {
        label: 'Sunucudaki AFK Üyeleri Listele',
        description: 'Şu anda sunucuda AFK olan üyeleri ve sebeplerini gösterir',
        value: 'liste',
        emoji: E.liste || '📋',
      },
    ]);

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`afk:btn:kaldir:${etkilesim.id}`)
      .setLabel('AFK Kapat')
      .setEmoji(E.red || '❌')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi || !afkMi),
    new ButtonBuilder()
      .setCustomId(`afk:btn:liste:${etkilesim.id}`)
      .setLabel(`AFK Listesi (${aktifSayisi})`)
      .setEmoji(E.liste || '📋')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(devreDisi),
  );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu), butonSatiri],
  };
}

const komut = {
  category: 'topluluk',
  AFK_MESAJ_SILME_SURESI_MS,
  mesajZamanliSil,
  afkVerileriniGetir,
  afkKaydet,
  afkSil,
  afkOnEkiEkle,
  afkOnEkiKaldir,
  sureOkunur,
  data: new SlashCommandBuilder()
    .setName('afk')
    .setDescription('AFK moduna geçer, sebep günceller veya AFK yönetim menüsünü açar')
    .setDMPermission(false)
    .addStringOption((opt) =>
      opt
        .setName('sebep')
        .setDescription('AFK olma sebebin (Boş bırakılırsa "AFK" olarak ayarlanır)')
        .setMaxLength(200),
    ),

  async execute(etkilesim) {
    if (!etkilesim.guild) {
      return etkilesim.reply({
        embeds: [ui.warn(MODUL, 'Bu komut yalnızca sunucu içinde kullanılabilir.')],
        flags: GIZLI,
      });
    }

    const girilenSebep = etkilesim.options.getString('sebep')?.trim();
    const uye = etkilesim.member;
    const eskiAd = uye?.displayName || etkilesim.user.username;

    if (girilenSebep) {
      const kayit = {
        userId: etkilesim.user.id,
        reason: girilenSebep,
        since: Date.now(),
        oldNick: eskiAd,
        justSetAt: Date.now(),
      };

      afkKaydet(etkilesim.guildId, etkilesim.user.id, kayit);
      await afkOnEkiEkle(uye);

      const bildirimMesaji = await etkilesim.channel
        ?.send({
          embeds: [
            ui.embed(
              MODUL,
              `${E.zaman || '⏱️'} AFK Moduna Geçildi`,
              [
                `│ ${E.member || '👤'} **Kullanıcı:** <@${etkilesim.user.id}>`,
                `│ ${E.info || 'ℹ️'} **Sebep:** ${girilenSebep}`,
                AYRAC,
              ].join('\n'),
              ui.BRAND.warn,
            ),
          ],
        })
        .catch(() => null);
      mesajZamanliSil(bildirimMesaji);

      await etkilesim.reply({
        ...panelOlustur(etkilesim, kayit),
        flags: GIZLI,
      });
    } else {
      const mevcutKayit = afkVerileriniGetir(etkilesim.guildId)[etkilesim.user.id] || null;
      await etkilesim.reply({
        ...panelOlustur(etkilesim, mevcutKayit),
        flags: GIZLI,
      });
    }

    const mesaj = await etkilesim.fetchReply();

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.user.id === etkilesim.user.id && i.customId.endsWith(`:${etkilesim.id}`),
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        const guncelUye = etkilesim.guild.members.cache.get(etkilesim.user.id) || etkilesim.member;

        const listeyiGoster = async (etkilesimObj) => {
          const tumAfk = afkVerileriniGetir(etkilesim.guildId);
          const kayitlar = Object.values(tumAfk).sort((a, b) => (a.since || 0) - (b.since || 0));

          const icerik =
            kayitlar.length === 0
              ? 'Şu anda sunucuda AFK olan kimse bulunmuyor.'
              : kayitlar
                  .slice(0, 15)
                  .map((k, idx) => {
                    const unix = Math.floor((k.since || Date.now()) / 1000);
                    return `**${idx + 1}.** <@${k.userId}> • ${k.reason || 'AFK'}\n│ ${E.zaman || '⏱️'} <t:${unix}:R> (\`${sureOkunur(Date.now() - (k.since || Date.now()))}\`)`;
                  })
                  .join(`\n${AYRAC}\n`);

          const geriSatiri = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`afk:btn:geri:${etkilesim.id}`)
              .setLabel('Panele Dön')
              .setEmoji(E.cikis || '🚪')
              .setStyle(ButtonStyle.Secondary),
          );

          return etkilesimObj.update({
            embeds: [
              ui.embed(
                MODUL,
                `${E.liste || '📋'} Sunucudaki AFK Üyeler (${kayitlar.length})`,
                icerik,
                ui.BRAND.color,
              ),
            ],
            components: [geriSatiri],
          });
        };

        if (i.isButton() && i.customId === `afk:btn:geri:${etkilesim.id}`) {
          const kayit = afkVerileriniGetir(etkilesim.guildId)[etkilesim.user.id] || null;
          return await i.update(panelOlustur(etkilesim, kayit));
        }

        if (i.isButton() && i.customId === `afk:btn:liste:${etkilesim.id}`) {
          return await listeyiGoster(i);
        }

        if (
          (i.isButton() && i.customId === `afk:btn:kaldir:${etkilesim.id}`) ||
          (i.isStringSelectMenu() && i.customId === `afk:menu:${etkilesim.id}` && i.values[0] === 'kaldir')
        ) {
          const onceki = afkVerileriniGetir(etkilesim.guildId)[etkilesim.user.id] || null;
          const silindi = afkSil(etkilesim.guildId, etkilesim.user.id);
          await afkOnEkiKaldir(guncelUye, onceki?.oldNick || null);

          if (!silindi) {
            return await i.reply({
              embeds: [ui.info(MODUL, 'Zaten aktif bir AFK kaydın bulunmuyor.')],
              flags: GIZLI,
            });
          }

          return await i.update(panelOlustur(etkilesim, null));
        }

        if (i.isStringSelectMenu() && i.customId === `afk:menu:${etkilesim.id}`) {
          const secim = i.values[0];

          if (secim === 'liste') {
            return await listeyiGoster(i);
          }

          if (secim === 'ayarla') {
            const mevcut = afkVerileriniGetir(etkilesim.guildId)[etkilesim.user.id];
            const modal = new ModalBuilder()
              .setCustomId(`afk:modal:${etkilesim.id}`)
              .setTitle('AFK Durumu Ayarla');

            const sebepInput = new TextInputBuilder()
              .setCustomId('sebep')
              .setLabel('AFK Sebebin')
              .setPlaceholder('Örn: Ders çalışıyorum, dışarıdayım, oyundayım...')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setMaxLength(200)
              .setValue(mevcut?.reason || 'AFK');

            modal.addComponents(new ActionRowBuilder().addComponents(sebepInput));
            await i.showModal(modal);

            const modalYanit = await i
              .awaitModalSubmit({
                filter: (m) => m.customId === `afk:modal:${etkilesim.id}` && m.user.id === i.user.id,
                time: 60_000,
              })
              .catch(() => null);

            if (!modalYanit) return;

            const yeniSebep = modalYanit.fields.getTextInputValue('sebep').trim() || 'AFK';
            const yeniKayit = {
              userId: etkilesim.user.id,
              reason: yeniSebep,
              since: Date.now(),
              oldNick: mevcut?.oldNick || guncelUye?.displayName || etkilesim.user.username,
              justSetAt: Date.now(),
            };

            afkKaydet(etkilesim.guildId, etkilesim.user.id, yeniKayit);
            await afkOnEkiEkle(guncelUye);

            const modalBildirim = await etkilesim.channel
              ?.send({
                embeds: [
                  ui.embed(
                    MODUL,
                    `${E.zaman || '⏱️'} AFK Moduna Geçildi`,
                    [
                      `│ ${E.member || '👤'} **Kullanıcı:** <@${etkilesim.user.id}>`,
                      `│ ${E.info || 'ℹ️'} **Sebep:** ${yeniSebep}`,
                      AYRAC,
                    ].join('\n'),
                    ui.BRAND.warn,
                  ),
                ],
              })
              .catch(() => null);
            mesajZamanliSil(modalBildirim);

            await modalYanit.reply({
              embeds: [ui.ok(MODUL, `AFK durumun **${yeniSebep}** sebebiyle ayarlandı.`)],
              flags: GIZLI,
            });

            await etkilesim.editReply(panelOlustur(etkilesim, yeniKayit)).catch(() => {});
          }
        }
      } catch (err) {
        console.error('[afk] etkileşim hatası:', err);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        const sonKayit = afkVerileriniGetir(etkilesim.guildId)[etkilesim.user.id] || null;
        etkilesim.editReply(panelOlustur(etkilesim, sonKayit, true)).catch(() => {});
      }
    });
  },
};

module.exports = komut;