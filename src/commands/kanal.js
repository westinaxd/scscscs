const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../database');
const { modLogGonder } = require('./modlog');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Kanal Yönetimi';
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = E.cizgi;

const VARSAYILAN_KILIT_MESAJI = 'Bu kanal geçici olarak üyelerin mesaj gönderimine kapatılmıştır.';
const VARSAYILAN_ACMA_MESAJI = 'Kanal tekrar üyelerin mesaj gönderimine açılmıştır.';

function saniyeFormatla(sn) {
  if (!sn || sn <= 0) return 'Kapalı (0 sn)';
  if (sn < 60) return `${sn} saniye`;
  if (sn < 3600) {
    const dk = Math.floor(sn / 60);
    const kalanSn = sn % 60;
    return kalanSn > 0 ? `${dk} dakika ${kalanSn} saniye` : `${dk} dakika`;
  }
  const saat = Math.floor(sn / 3600);
  const kalanDk = Math.floor((sn % 3600) / 60);
  return kalanDk > 0 ? `${saat} saat ${kalanDk} dakika` : `${saat} saat`;
}

function kanalKilitliMi(kanal) {
  const everyoneId = kanal.guild.roles.everyone.id;
  const izin = kanal.permissionOverwrites.cache.get(everyoneId);
  return Boolean(
    izin?.deny.has(PermissionFlagsBits.SendMessages) ||
    izin?.deny.has(PermissionFlagsBits.SendMessagesInThreads),
  );
}

function panelOlustur(etkilesim, kanal, devreDisi = false) {
  const kilitli = kanalKilitliMi(kanal);
  const yavasMod = kanal.rateLimitPerUser || 0;

  const embed = ui
    .embed(MODUL, null, null, kilitli ? ui.BRAND.warn : ui.BRAND.color)
    .setAuthor({
      name: `${etkilesim.guild.name} • Kanal Kontrol Paneli`,
      iconURL: etkilesim.guild.iconURL() || undefined,
    })
    .setDescription(
      [
        `${E.developer} **Yetkili:** <@${etkilesim.user.id}>`,
        `${E.kanal} **Seçili Kanal:** <#${kanal.id}> (\`#${kanal.name}\`)`,
        AYRAC,
      ].join('\n'),
    )
    .addFields(
      {
        name: `${E.settings} Kilit Durumu`,
        value: `│ ${kilitli ? `${E.red} \`Kilitli (@everyone Kapalı)\`` : `${E.onay} \`Açık\``}`,
        inline: true,
      },
      {
        name: `${E.zaman} Yavaş Mod`,
        value: `│ \`${saniyeFormatla(yavasMod)}\``,
        inline: true,
      },
      {
        name: `${E.liste} Kategori`,
        value: `│ ${kanal.parent ? `\`${kanal.parent.name}\`` : '`Kategorisiz`'}`,
        inline: true,
      },
    );

  const kanalSecici = new ChannelSelectMenuBuilder()
    .setCustomId(`kanal:hedef_sec:${etkilesim.id}`)
    .setPlaceholder('İşlem yapılacak kanalı buradan seç...')
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setDisabled(devreDisi);

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`kanal:islem:${etkilesim.id}`)
    .setPlaceholder('Yapmak istediğin kanal işlemini seç...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Kanalı Kilitle',
        description: '@everyone üyelerinin bu kanala mesaj yazmasını kapatır',
        value: 'kilitle',
        emoji: E.red,
      },
      {
        label: 'Kanal Kilidini Aç',
        description: '@everyone üyelerinin mesaj yazma iznini geri açar',
        value: 'ac',
        emoji: E.onay,
      },
      {
        label: 'Yavaş Mod Ayarla',
        description: 'Saniye bazlı slowmode süresi belirle veya kapat (0)',
        value: 'yavasmod',
        emoji: E.zaman,
      },
      {
        label: 'Kanalı Sıfırla (Nuke)',
        description: 'Kanalı aynı izinlerle klonlar ve eski mesaj geçmişini temizler',
        value: 'sifirla',
        emoji: E.yenile,
      },
    ]);

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(kanalSecici),
      new ActionRowBuilder().addComponents(menu),
    ],
  };
}

module.exports = {
  category: 'moderasyon',
  data: new SlashCommandBuilder()
    .setName('kanal')
    .setDescription('Menüden seçilen kanal için kilitleme, açma, yavaş mod ve sıfırlama panelini açar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .setDMPermission(false)
    .addChannelOption((opt) =>
      opt
        .setName('kanal')
        .setDescription('Başlangıç kanalı (İsteğe bağlı; menüden her an değiştirebilirsin)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageChannels)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Kanalları Yönet** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    const botUye = etkilesim.guild.members.me;
    if (!botUye) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bot sunucu üye bilgisine erişilemedi.')],
        flags: GIZLI,
      });
    }

    const baslangicKanal =
      etkilesim.options.getChannel('kanal') ||
      etkilesim.channel ||
      etkilesim.guild.channels.cache.find(
        (c) => c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement,
      );

    let hedefKanal = etkilesim.guild.channels.cache.get(baslangicKanal?.id) || baslangicKanal;

    if (!hedefKanal || !hedefKanal.guild) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Sunucuda yönetilebilir bir metin kanalı bulunamadı.')],
        flags: GIZLI,
      });
    }

    await etkilesim.reply({
      ...panelOlustur(etkilesim, hedefKanal),
      flags: GIZLI,
    });

    const mesaj = await etkilesim.fetchReply();
    const everyoneId = etkilesim.guild.roles.everyone.id;

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.user.id === etkilesim.user.id && i.customId.endsWith(`:${etkilesim.id}`),
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        hedefKanal = etkilesim.guild.channels.cache.get(hedefKanal.id) || hedefKanal;

        // 0) MENÜDEN HEDEF KANAL SEÇİMİ
        if (i.isChannelSelectMenu() && i.customId === `kanal:hedef_sec:${etkilesim.id}`) {
          const secilen = i.channels.first();
          const yeniKanal =
            (secilen && etkilesim.guild.channels.cache.get(secilen.id)) ||
            secilen ||
            (secilen && (await etkilesim.guild.channels.fetch(secilen.id).catch(() => null)));

          if (!yeniKanal || !yeniKanal.guild) {
            return await i.reply({
              embeds: [ui.err(MODUL, 'Seçilen kanal bulunamadı.')],
              flags: GIZLI,
            });
          }

          hedefKanal = yeniKanal;
          return await i.update(panelOlustur(etkilesim, hedefKanal));
        }

        // 1) ANA MENÜ SEÇİMLERİ
        if (i.isStringSelectMenu() && i.customId === `kanal:islem:${etkilesim.id}`) {
          if (!hedefKanal.permissionsFor(botUye)?.has(PermissionFlagsBits.ManageChannels)) {
            return await i.reply({
              embeds: [
                ui.err(
                  MODUL,
                  `<#${hedefKanal.id}> kanalını yönetmek için botun **Kanalları Yönet** izni bulunmuyor. Menüden başka bir kanal seçebilirsin.`,
                ),
              ],
              flags: GIZLI,
            });
          }

          const secim = i.values[0];

          if (secim === 'kilitle' || secim === 'ac') {
            const kilitlemeMi = secim === 'kilitle';

            if (kilitlemeMi && kanalKilitliMi(hedefKanal)) {
              return await i.reply({
                embeds: [ui.warn(MODUL, `<#${hedefKanal.id}> kanalı zaten kilitli durumda.`)],
                flags: GIZLI,
              });
            }

            if (!kilitlemeMi && !kanalKilitliMi(hedefKanal)) {
              return await i.reply({
                embeds: [ui.warn(MODUL, `<#${hedefKanal.id}> kanalı zaten açık durumda.`)],
                flags: GIZLI,
              });
            }

            const kayitliMesajlar = getConfig(etkilesim.guildId, 'kanal_mesajlari', {
              kilitMesaji: VARSAYILAN_KILIT_MESAJI,
              acmaMesaji: VARSAYILAN_ACMA_MESAJI,
            });

            const varsayilanMetin = kilitlemeMi
              ? kayitliMesajlar.kilitMesaji || VARSAYILAN_KILIT_MESAJI
              : kayitliMesajlar.acmaMesaji || VARSAYILAN_ACMA_MESAJI;

            const modalId = `kanal:durum_modal:${secim}:${etkilesim.id}`;
            const modal = new ModalBuilder()
              .setCustomId(modalId)
              .setTitle(kilitlemeMi ? 'Kanal Kilitleme Mesajı' : 'Kanal Açma Mesajı');

            const mesajInput = new TextInputBuilder()
              .setCustomId('mesaj')
              .setLabel(kilitlemeMi ? 'Kilitleme Mesajı' : 'Kilidi Açma Mesajı')
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1000)
              .setValue(varsayilanMetin.slice(0, 1000));

            modal.addComponents(new ActionRowBuilder().addComponents(mesajInput));
            await i.showModal(modal);

            const modalYanit = await i
              .awaitModalSubmit({
                filter: (m) => m.customId === modalId && m.user.id === i.user.id,
                time: 60_000,
              })
              .catch(() => null);

            if (!modalYanit) return;

            const ozelMesaj = modalYanit.fields.getTextInputValue('mesaj').trim();
            if (!ozelMesaj) {
              return await modalYanit.reply({
                embeds: [ui.err(MODUL, 'Mesaj metni boş bırakılamaz.')],
                flags: GIZLI,
              });
            }

            setConfig(etkilesim.guildId, 'kanal_mesajlari', {
              kilitMesaji: kilitlemeMi
                ? ozelMesaj
                : kayitliMesajlar.kilitMesaji || VARSAYILAN_KILIT_MESAJI,
              acmaMesaji: !kilitlemeMi
                ? ozelMesaj
                : kayitliMesajlar.acmaMesaji || VARSAYILAN_ACMA_MESAJI,
            });

            const evetBtnId = `kanal:everyone_evet:${secim}:${etkilesim.id}`;
            const hayirBtnId = `kanal:everyone_hayir:${secim}:${etkilesim.id}`;

            const sorguEmbed = ui.embed(
              MODUL,
              `${E.info} @everyone Bahsetme Sorgusu`,
              [
                `│ ${E.kanal} **Hedef Kanal:** <#${hedefKanal.id}>`,
                `│ ${E.liste} **İşlem:** \`${kilitlemeMi ? 'Kanalı Kilitle' : 'Kanal Kilidini Aç'}\``,
                `│ ${E.settings} **Mesaj:** \`${ozelMesaj.slice(0, 180)}\``,
                AYRAC,
                `Bildirim gönderilirken **@everyone** etiketlensin mi?`,
              ].join('\n'),
              ui.BRAND.color,
            );

            const sorguSatiri = new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId(evetBtnId)
                .setLabel('Evet, @everyone Etiketle')
                .setStyle(ButtonStyle.Danger),
              new ButtonBuilder()
                .setCustomId(hayirBtnId)
                .setLabel('Hayır, Etiketleme')
                .setStyle(ButtonStyle.Secondary),
            );

            await modalYanit.reply({
              embeds: [sorguEmbed],
              components: [sorguSatiri],
              flags: GIZLI,
            });

            const sorguMesaji = await modalYanit.fetchReply();
            const secimSonucu = await sorguMesaji
              .awaitMessageComponent({
                filter: (b) => b.user.id === i.user.id && [evetBtnId, hayirBtnId].includes(b.customId),
                time: 60_000,
              })
              .catch(() => null);

            if (!secimSonucu) return;

            const everyoneEtiketle = secimSonucu.customId === evetBtnId;

            if (kilitlemeMi) {
              hedefKanal = await hedefKanal.permissionOverwrites.edit(
                everyoneId,
                {
                  SendMessages: false,
                  SendMessagesInThreads: false,
                  CreatePublicThreads: false,
                  CreatePrivateThreads: false,
                  AddReactions: false,
                },
                { reason: `Weston Kanal Kilitleme (${etkilesim.user.tag})` },
              );
            } else {
              hedefKanal = await hedefKanal.permissionOverwrites.edit(
                everyoneId,
                {
                  SendMessages: null,
                  SendMessagesInThreads: null,
                  CreatePublicThreads: null,
                  CreatePrivateThreads: null,
                  AddReactions: null,
                },
                { reason: `Weston Kanal Kilidi Açma (${etkilesim.user.tag})` },
              );
            }

            const bildirim = ui.embed(
              MODUL,
              kilitlemeMi ? `${E.uyari} Kanal Kilitlendi` : `${E.onay} Kanal Kilidi Açıldı`,
              [
             //   `│ ${E.kanal} **Kanal:** <#${hedefKanal.id}>`,
            //    `│ ${E.developer} **Yetkili:** <@${etkilesim.user.id}>`,
              //  AYRAC,
                ozelMesaj,
              ].join('\n'),
              kilitlemeMi ? ui.BRAND.warn : ui.BRAND.ok,
            );

            await hedefKanal
              .send({
                content: everyoneEtiketle ? '@everyone' : undefined,
                embeds: [bildirim],
                allowedMentions: everyoneEtiketle ? { parse: ['everyone'] } : { parse: [] },
              })
              .catch(() => {});

            await modLogGonder(etkilesim.guild, bildirim).catch(() => {});

            await secimSonucu.update({
              embeds: [
                ui.ok(
                  MODUL,
                  `<#${hedefKanal.id}> ${kilitlemeMi ? 'kilitlendi' : 'kilidi açıldı'} (@everyone: **${everyoneEtiketle ? 'Evet' : 'Hayır'}**).`,
                ),
              ],
              components: [],
            });

            await etkilesim.editReply(panelOlustur(etkilesim, hedefKanal)).catch(() => {});
            return;
          }

          if (secim === 'yavasmod') {
            const modal = new ModalBuilder()
              .setCustomId(`kanal:yavasmod_modal:${etkilesim.id}`)
              .setTitle('Yavaş Mod (Slowmode) Ayarla');

            const sureInput = new TextInputBuilder()
              .setCustomId('saniye')
              .setLabel('Süre (Saniye - 0 = Kapat, Max: 21600)')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setMaxLength(5)
              .setValue(String(hedefKanal.rateLimitPerUser || 0));

            modal.addComponents(new ActionRowBuilder().addComponents(sureInput));
            await i.showModal(modal);

            const modalYanit = await i
              .awaitModalSubmit({
                filter: (m) => m.customId === `kanal:yavasmod_modal:${etkilesim.id}` && m.user.id === i.user.id,
                time: 60_000,
              })
              .catch(() => null);

            if (!modalYanit) return;

            const saniye = Number.parseInt(modalYanit.fields.getTextInputValue('saniye').trim(), 10);
            if (!Number.isFinite(saniye) || saniye < 0 || saniye > 21600) {
              return await modalYanit.reply({
                embeds: [ui.err(MODUL, 'Geçerli bir değer gir (`0` ile `21600` saniye arası).')],
                flags: GIZLI,
              });
            }

            const okunurSure = saniyeFormatla(saniye);
            hedefKanal = await hedefKanal.setRateLimitPerUser(
              saniye,
              `Weston Yavaş Mod (${etkilesim.user.tag}): ${okunurSure}`,
            );

            const logEmbed = ui.embed(
              MODUL,
              `${E.zaman} Yavaş Mod Güncellendi`,
              [
                `│ ${E.kanal} **Kanal:** <#${hedefKanal.id}>`,
                `│ ${E.developer} **Yetkili:** <@${etkilesim.user.id}>`,
                `│ ${E.settings} **Yeni Süre:** \`${okunurSure}\``,
                AYRAC,
              ].join('\n'),
              saniye > 0 ? ui.BRAND.color : ui.BRAND.ok,
            );

            await modLogGonder(etkilesim.guild, logEmbed).catch(() => {});

            await modalYanit.reply({
              embeds: [
                ui.ok(
                  MODUL,
                  saniye > 0
                    ? `<#${hedefKanal.id}> için yavaş mod **${okunurSure}** olarak ayarlandı.`
                    : `<#${hedefKanal.id}> kanalındaki yavaş mod kapatıldı.`,
                ),
              ],
              flags: GIZLI,
            });

            await etkilesim.editReply(panelOlustur(etkilesim, hedefKanal)).catch(() => {});
            return;
          }

          if (secim === 'sifirla') {
            const onayEmbed = ui.warn(
              MODUL,
              [
                `<#${hedefKanal.id}> (**#${hedefKanal.name}**) kanalını sıfırlamak istediğine emin misin?`,
                AYRAC,
                `│ ${E.uyari} Mevcut kanal tamamen silinir ve tüm izin/kategori ayarlarıyla **yeni bir kopyası** oluşturulur.`,
                `│ ${E.info} Kanaldaki eski mesaj geçmişi geri getirilemez.`,
              ].join('\n'),
            );

            const onaySatiri = new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId(`kanal:nuke_onay:${etkilesim.id}`)
                .setLabel('Evet, Kanalı Sıfırla')
                .setEmoji(E.onay)
                .setStyle(ButtonStyle.Danger),
              new ButtonBuilder()
                .setCustomId(`kanal:nuke_iptal:${etkilesim.id}`)
                .setLabel('İptal')
                .setEmoji(E.red)
                .setStyle(ButtonStyle.Secondary),
            );

            return await i.update({
              embeds: [onayEmbed],
              components: [onaySatiri],
            });
          }
        }

        // 2) NUKE ONAY / İPTAL BUTONLARI
        if (i.isButton()) {
          if (i.customId === `kanal:nuke_iptal:${etkilesim.id}`) {
            return await i.update(panelOlustur(etkilesim, hedefKanal));
          }

          if (i.customId === `kanal:nuke_onay:${etkilesim.id}`) {
            const sira = hedefKanal.position;
            const ayniKanalMi = hedefKanal.id === etkilesim.channelId;

            const klonKanal = await hedefKanal.clone({
              reason: `Weston Kanal Sıfırlama (${etkilesim.user.tag})`,
            });

            await klonKanal.setPosition(sira).catch(() => {});

            if (!ayniKanalMi) {
              await i.update({
                embeds: [ui.ok(MODUL, `Kanal sıfırlandı! Yeni kanal: <#${klonKanal.id}>`)],
                components: [],
              });
            }

            await hedefKanal.delete(`Weston Kanal Sıfırlama (${etkilesim.user.tag})`).catch(() => {});
            hedefKanal = klonKanal;
            toplayici.stop('nuked');

            const nukeBildirimi = ui.embed(
              MODUL,
              `${E.yenile} Kanal Sıfırlandı`,
              [
                `│ ${E.kanal} **Kanal:** <#${klonKanal.id}> (\`#${klonKanal.name}\`)`,
                `│ ${E.developer} **Yetkili:** <@${etkilesim.user.id}>`,
                AYRAC,
                `Kanal temiz bir başlangıç için yeniden oluşturuldu.`,
              ].join('\n'),
              ui.BRAND.ok,
            );

            await klonKanal.send({ embeds: [nukeBildirimi] }).catch(() => {});
            await modLogGonder(etkilesim.guild, nukeBildirimi).catch(() => {});
          }
        }
      } catch (err) {
        console.error('[kanal] etkileşim hatası:', err);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim.editReply(panelOlustur(etkilesim, hedefKanal, true)).catch(() => {});
      }
    });
  },
};