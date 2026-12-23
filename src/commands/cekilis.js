const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  TextDisplayBuilder,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../database');
const { db: statDb } = require('../modules/memberManagement/database');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Çekiliş';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

function sureCozumle(metin) {
  if (!metin) return null;
  const temiz = metin.trim().toLowerCase();
  const eslesme = temiz.match(/^(\d+)\s*(s|sn|saniye|m|dk|dakika|h|sa|saat|d|g|gun|gün)$/);
  if (!eslesme) return null;

  const miktar = Number.parseInt(eslesme[1], 10);
  const birim = eslesme[2];
  if (!Number.isFinite(miktar) || miktar <= 0) return null;

  if (['s', 'sn', 'saniye'].includes(birim)) return miktar * 1000;
  if (['m', 'dk', 'dakika'].includes(birim)) return miktar * 60 * 1000;
  if (['h', 'sa', 'saat'].includes(birim)) return miktar * 60 * 60 * 1000;
  if (['d', 'g', 'gun', 'gün'].includes(birim)) return miktar * 24 * 60 * 60 * 1000;
  return null;
}

function cekilisleriGetir(guildId) {
  const kayitli = getConfig(guildId, 'giveaways', {});
  return kayitli && typeof kayitli === 'object' ? kayitli : {};
}

function cekilisKaydet(guildId, cekilis) {
  const tumu = cekilisleriGetir(guildId);
  tumu[cekilis.messageId] = cekilis;
  setConfig(guildId, 'giveaways', tumu);
}

function cekilisSil(guildId, messageId) {
  const tumu = cekilisleriGetir(guildId);
  delete tumu[messageId];
  setConfig(guildId, 'giveaways', tumu);
}

// topstats veritabanından üyenin toplam mesaj ve ses dakikasını (aktif oturum dahil) okur
function uyeAktiflikGetir(guildId, userId) {
  let toplamMesaj = 0;
  let toplamSesSaniye = 0;

  try {
    const sutunlar = statDb
      .prepare("PRAGMA table_info('message_stats')")
      .all()
      .map((s) => s.name);
    const mesajSutunu = ['message_count', 'total_messages', 'messages', 'count'].find((isim) =>
      sutunlar.includes(isim),
    );

    if (mesajSutunu) {
      const satir = statDb
        .prepare(
          `SELECT COALESCE(SUM("${mesajSutunu}"), 0) AS toplam FROM message_stats WHERE guild_id = ? AND user_id = ?`,
        )
        .get(guildId, userId);
      toplamMesaj = Number(satir?.toplam || 0);
    }
  } catch {
    toplamMesaj = 0;
  }

  try {
    const sesSatir = statDb
      .prepare(
        `SELECT COALESCE(total_seconds, 0) AS toplam FROM voice_stats WHERE guild_id = ? AND user_id = ?`,
      )
      .get(guildId, userId);
    toplamSesSaniye = Number(sesSatir?.toplam || 0);

    const aktifOturum = statDb
      .prepare(
        `SELECT joined_at FROM voice_sessions WHERE guild_id = ? AND user_id = ? AND left_at IS NULL`,
      )
      .get(guildId, userId);

    if (aktifOturum?.joined_at) {
      const simdiUnix = Math.floor(Date.now() / 1000);
      const joinHam = Number(aktifOturum.joined_at || 0);
      const joinUnix = joinHam > 100000000000 ? Math.floor(joinHam / 1000) : Math.floor(joinHam);
      if (joinUnix > 0) {
        toplamSesSaniye += Math.max(0, simdiUnix - joinUnix);
      }
    }
  } catch {
    toplamSesSaniye = 0;
  }

  return {
    mesaj: Math.floor(toplamMesaj),
    sesDakika: Math.floor(toplamSesSaniye / 60),
  };
}

function kazananlariSec(katilimcilar, adet) {
  const havuz = [...new Set(katilimcilar)];
  for (let i = havuz.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [havuz[i], havuz[j]] = [havuz[j], havuz[i]];
  }
  return havuz.slice(0, Math.min(adet, havuz.length));
}

function sartMetinleriOlustur(cekilis) {
  const sartlar = [];
  if (cekilis.requiredRoleId) sartlar.push(`<@&${cekilis.requiredRoleId}> rolü`);
  if (Number(cekilis.minMessages) > 0) {
    sartlar.push(`en az \`${Number(cekilis.minMessages).toLocaleString('tr-TR')} mesaj\``);
  }
  if (Number(cekilis.minVoiceMinutes) > 0) {
    sartlar.push(`en az \`${Number(cekilis.minVoiceMinutes).toLocaleString('tr-TR')} dk\` ses`);
  }
  if (Number(cekilis.minServerDays) > 0) {
    sartlar.push(`en az \`${cekilis.minServerDays} gün\` üyelik`);
  }
  return sartlar;
}

function cekilisKartOlustur(cekilis, bittiMi = false) {
  const bitisUnix = Math.floor(cekilis.endAt / 1000);
  const katilimSayisi = Array.isArray(cekilis.participants) ? cekilis.participants.length : 0;
  const sartlar = sartMetinleriOlustur(cekilis);

  const detayMaddeleri = [
    `• ${E.hediyegif || E.cekilis} **Ödül:** **${cekilis.prize}**`,
    `• ${E.developer} **Başlatan:** <@${cekilis.hostId}>`,
    `• ${E.member} **Kazanan Sayısı:** \`${cekilis.winnerCount}\``,
    `• ${E.liste2} **Toplam Katılım:** \`${katilimSayisi}\``,
    sartlar.length > 0 ? `• ${E.perm} **Katılım Şartları:** ${sartlar.join(' • ')}` : null,
    bittiMi
      ? `• ${E.zaman} **Durum:** \`Sona Erdi\` (<t:${bitisUnix}:R>)`
      : `• ${E.zaman} **Bitiş Zamanı:** <t:${bitisUnix}:R> (<t:${bitisUnix}:f>)`,
  ].filter(Boolean);

  const bolumler = [
    {
      baslik: `${E.info_2 || E.info} Çekiliş Bilgileri:`,
      cizgi: true,
      maddeler: detayMaddeleri,
    },
  ];

  if (bittiMi) {
    const kazananMetni =
      Array.isArray(cekilis.winners) && cekilis.winners.length > 0
        ? cekilis.winners.map((id) => `<@${id}>`).join(', ')
        : '*Yeterli katılım olmadığı için kazanan belirlenemedi.*';

    bolumler.push({
      baslik: `${E.onay} Kazananlar:`,
      cizgi: true,
      maddeler: [`• ${kazananMetni}`],
    });
  }

  const butonlar = bittiMi
    ? [
        ui.butonOlustur({
          customId: `cekilis:katil:${cekilis.messageId}`,
          label: `Çekiliş Bitti (${katilimSayisi})`,
          emoji: E.no,
          style: ButtonStyle.Secondary,
          disabled: true,
        }),
        ui.butonOlustur({
          customId: `cekilis:katilimcilar:${cekilis.messageId}`,
          label: 'Katılımcılar',
          emoji: E.member,
          style: ButtonStyle.Secondary,
        }),
        ui.butonOlustur({
          customId: `cekilis:reroll:${cekilis.messageId}`,
          label: 'Yeniden Çek',
          emoji: E.yenile,
          style: ButtonStyle.Primary,
        }),
      ]
    : [
        ui.butonOlustur({
          customId: `cekilis:katil:${cekilis.messageId}`,
          label: `Çekilişe Katıl (${katilimSayisi})`,
          emoji: E.cekilisgif || E.cekilis,
          style: ButtonStyle.Success,
        }),
        ui.butonOlustur({
          customId: `cekilis:katilimcilar:${cekilis.messageId}`,
          label: 'Katılımcılar',
          emoji: E.member,
          style: ButtonStyle.Secondary,
        }),
      ];

  const kart = ui.kart({
    renk: bittiMi ? ui.BRAND.neutral : ui.BRAND.color,
    baslik: bittiMi
      ? `${E.red} Çekiliş Sona Erdi • ${cekilis.prize}`
      : `${E.cekilisgif || E.cekilis} Çekiliş Başladı • ${cekilis.prize}`,
    giris: cekilis.description || 'Katılmak için aşağıdaki **Çekilişe Katıl** butonuna tıklayabilirsin!',
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [new ActionRowBuilder().addComponents(butonlar)],
  });

  if (cekilis.mentionEveryone) {
    return [new TextDisplayBuilder().setContent('@everyone'), kart];
  }

  return [kart];
}

async function kazananlaraDmGonder(guild, cekilis, kazananlar, zorlaYenile = false) {
  if (!guild || !Array.isArray(kazananlar) || kazananlar.length === 0) return;

  const mesajBaglantisi = `https://discord.com/channels/${guild.id}/${cekilis.channelId}/${cekilis.messageId}`;

  const dmKart = ui.kart({
    client: guild.client,
    renk: ui.BRAND.ok,
    baslik: `${E.cekilisgif || E.cekilis} Tebrikler, Çekilişi Kazandın!`,
    giris: `**${guild.name}** sunucusunda düzenlenen çekilişin kazananı oldun!`,
    bolumler: [
      {
        baslik: `${E.info_2 || E.info} Ödül ve Çekiliş Detayları:`,
        cizgi: true,
        maddeler: [
          `• ${E.server} **Sunucu:** \`${guild.name}\``,
          `• ${E.hediyegif || E.cekilis} **Kazanılan Ödül:** **${cekilis.prize}**`,
          `• ${E.developer} **Çekiliş Sorumlusu:** <@${cekilis.hostId}>`,
          `• ${E.kanal} **Çekiliş Kanalı:** <#${cekilis.channelId}>`,
          zorlaYenile ? `• ${E.yenile} **Not:** \`Yeniden çekiliş (Reroll) sonucunda belirlendin.\`` : null,
        ].filter(Boolean),
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(
        ui.butonOlustur({
          label: 'Çekiliş Mesajına Git',
          emoji: E.linkk || E.link,
          style: ButtonStyle.Link,
          url: mesajBaglantisi,
        }),
      ),
    ],
  });

  for (const userId of kazananlar) {
    try {
      const kullanici = await guild.client.users.fetch(userId).catch(() => null);
      if (kullanici) {
        await kullanici.send({
          components: [dmKart],
          flags: V2,
        });
      }
    } catch {
      // Kullanıcının DM kutusu kapalıysa sessizce geç
    }
  }
}

async function cekilisiSonuclandir(guild, cekilis, zorlaYenile = false) {
  if (!guild || !cekilis) return null;
  if (cekilis.ended && !zorlaYenile) return cekilis;

  const kazananlar = kazananlariSec(cekilis.participants || [], cekilis.winnerCount || 1);
  cekilis.ended = true;
  cekilis.winners = kazananlar;
  cekilisKaydet(guild.id, cekilis);

  const kanal =
    guild.channels.cache.get(cekilis.channelId) ||
    (await guild.channels.fetch(cekilis.channelId).catch(() => null));

  if (kanal && kanal.isTextBased()) {
    const mesaj = await kanal.messages.fetch(cekilis.messageId).catch(() => null);
    if (mesaj) {
      await mesaj
        .edit({
          components: cekilisKartOlustur(cekilis, true),
          flags: V2,
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
    }

    const duyuruKart = ui.kart({
      client: guild.client,
      renk: zorlaYenile ? ui.BRAND.warn : ui.BRAND.ok,
      baslik: zorlaYenile
        ? `${E.yenile} Çekiliş Yeniden Çekildi`
        : `${E.cekilisgif || E.cekilis} Çekiliş Sonuçlandı`,
      giris:
        kazananlar.length > 0
          ? `Tebrikler ${kazananlar.map((id) => `<@${id}>`).join(', ')}! **${cekilis.prize}** çekilişini kazandınız!`
          : `**${cekilis.prize}** çekilişi sona erdi ancak yeterli katılım olmadığı için kazanan belirlenemedi.`,
      altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    });

    await kanal
      .send({
        components: [duyuruKart],
        flags: V2,
        reply: mesaj ? { messageReference: mesaj.id, failIfNotExists: false } : undefined,
      })
      .catch(() => {});
  }

  if (kazananlar.length > 0) {
    await kazananlaraDmGonder(guild, cekilis, kazananlar, zorlaYenile);
  }

  return cekilis;
}

function geriButonSatiri(etkilesimId) {
  return new ActionRowBuilder().addComponents(
    ui.butonOlustur({
      customId: `cekilis_panel:geri:${etkilesimId}`,
      label: 'Ana Menüye Dön',
      emoji: E.cikis,
      style: ButtonStyle.Secondary,
    }),
  );
}

function anaPanelOlustur(etkilesim, durum, devreDisi = false) {
  const tumu = Object.values(cekilisleriGetir(etkilesim.guildId));
  const aktifSayisi = tumu.filter((c) => c && !c.ended).length;
  const bitenSayisi = tumu.filter((c) => c && c.ended).length;

  const aktifSartlar = [];
  if (durum.requiredRoleId) aktifSartlar.push(`<@&${durum.requiredRoleId}>`);
  if (durum.minMessages > 0) aktifSartlar.push(`\`${durum.minMessages} mesaj\``);
  if (durum.minVoiceMinutes > 0) aktifSartlar.push(`\`${durum.minVoiceMinutes} dk ses\``);
  if (durum.minServerDays > 0) aktifSartlar.push(`\`${durum.minServerDays} gün üyelik\``);

  const kanalSecici = new ChannelSelectMenuBuilder()
    .setCustomId(`cekilis_panel:kanal_sec:${etkilesim.id}`)
    .setPlaceholder(`Hedef kanal: #${durum.hedefKanal.name} (Değiştirmek için seç)...`)
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setDisabled(devreDisi);

  const rolSecici = new RoleSelectMenuBuilder()
    .setCustomId(`cekilis_panel:sart_rol:${etkilesim.id}`)
    .setPlaceholder(
      durum.requiredRoleId
        ? 'Zorunlu rol seçili (Değiştirmek/Kaldırmak için tıkla)...'
        : 'Opsiyonel: Yeni çekiliş için zorunlu rol seç...',
    )
    .setMinValues(0)
    .setMaxValues(1)
    .setDisabled(devreDisi);

  const hizliButonlar = new ActionRowBuilder().addComponents(
    ui.butonOlustur({
      customId: `cekilis_panel:everyone_toggle:${etkilesim.id}`,
      label: durum.mentionEveryone ? 'Everyone: At' : 'Everyone: Atma',
      emoji: E.bell,
      style: durum.mentionEveryone ? ButtonStyle.Success : ButtonStyle.Secondary,
      disabled: devreDisi,
    }),
    ui.butonOlustur({
      customId: `cekilis_panel:sart_modal:${etkilesim.id}`,
      label: 'Aktiflik / Üyelik Şartları',
      emoji: E.settings,
      style: ButtonStyle.Primary,
      disabled: devreDisi,
    }),
    ui.butonOlustur({
      customId: `cekilis_panel:sart_sifirla:${etkilesim.id}`,
      label: 'Şartları Sıfırla',
      emoji: E.trash,
      style: ButtonStyle.Secondary,
      disabled: devreDisi || aktifSartlar.length === 0,
    }),
  );

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`cekilis_panel:islem:${etkilesim.id}`)
    .setPlaceholder('Yapmak istediğin çekiliş işlemini seç...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Yeni Çekiliş Başlat',
        description: 'Ödül, süre ve kazanan sayısını girerek çekiliş başlatır',
        value: 'baslat',
        emoji: E.cekilis,
      },
      {
        label: 'Aktif Çekilişi Bitir',
        description: 'Devam eden bir çekilişi listeden seçip hemen sonuçlandırır',
        value: 'bitir',
        emoji: E.yes,
      },
      {
        label: 'Bitmiş Çekilişi Yenile (Reroll)',
        description: 'Sona ermiş bir çekiliş için yeni kazanan belirler',
        value: 'yenile',
        emoji: E.yenile,
      },
      {
        label: 'Çekiliş İptal Et / Sil',
        description: 'Seçilen çekilişi veritabanından ve kanaldan kaldırır',
        value: 'iptal',
        emoji: E.trash,
      },
      {
        label: 'Aktif Çekilişleri Listele',
        description: 'Sunucudaki tüm aktif çekilişleri ve bitiş sürelerini gösterir',
        value: 'liste',
        emoji: E.liste2,
      },
    ]);

  const kart = ui.kart({
    client: etkilesim.client,
    renk: ui.BRAND.color,
    baslik: `${E.cekilisgif || E.cekilis} ${etkilesim.guild.name} • Çekiliş Yönetim Paneli`,
    giris:
      'Aşağıdaki menülerden çekiliş kanalını, @everyone bildirimini ve katılım şartlarını ayarlayıp çekiliş başlatabilirsin.',
    bolumler: [
      {
        baslik: `${E.settings} Sunucu Çekiliş Özeti:`,
        cizgi: true,
        maddeler: [
          `• ${E.kanal} **Hedef Kanal:** <#${durum.hedefKanal.id}> • ${E.bell} **Everyone:** ${durum.mentionEveryone ? `${E.onay} \`At\`` : `${E.red} \`Atma\``}`,
          `• ${E.perm} **Katılım Şartları:** ${aktifSartlar.length > 0 ? aktifSartlar.join(' • ') : '`Herkes Katılabilir`'}`,
          `• ${E.liste2} **Aktif Çekiliş:** \`${aktifSayisi}\` adet • **Tamamlanan:** \`${bitenSayisi}\` adet`,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(kanalSecici),
      new ActionRowBuilder().addComponents(rolSecici),
      hizliButonlar,
      new ActionRowBuilder().addComponents(menu),
    ],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

module.exports = {
  category: 'topluluk',
  cekilisleriGetir,
  cekilisKaydet,
  cekilisKartOlustur,
  cekilisiSonuclandir,
  uyeAktiflikGetir,
  data: new SlashCommandBuilder()
    .setName('çekiliş')
    .setDescription('Şartlı katılım destekli çekiliş başlatma, bitirme, yenileme ve yönetim panelini açar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addChannelOption((opt) =>
      opt
        .setName('kanal')
        .setDescription('Yeni çekilişin gönderileceği kanal (Boşsa panelden seçilebilir veya mevcut kanal)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.', true),
      );
    }

    const hedefKanal = etkilesim.options.getChannel('kanal') || etkilesim.channel;
    if (!hedefKanal || !hedefKanal.isTextBased()) {
      return etkilesim.reply(ui.kartErr(MODUL, 'Geçerli bir metin kanalı seçmelisin.', true));
    }

    const durum = {
      hedefKanal,
      mentionEveryone: false,
      requiredRoleId: null,
      minMessages: 0,
      minVoiceMinutes: 0,
      minServerDays: 0,
    };

    const mesaj = await etkilesim.reply({
      ...anaPanelOlustur(etkilesim, durum),
      withResponse: true,
    });

    const yanitMesaj = mesaj.resource?.message || (await etkilesim.fetchReply());

    const toplayici = yanitMesaj.createMessageComponentCollector({
      filter: (i) => i.user.id === etkilesim.user.id && i.customId.endsWith(`:${etkilesim.id}`),
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.isButton() && i.customId === `cekilis_panel:geri:${etkilesim.id}`) {
          return await i.update(anaPanelOlustur(etkilesim, durum));
        }

        // KANAL SEÇİMİ
        if (i.isChannelSelectMenu() && i.customId === `cekilis_panel:kanal_sec:${etkilesim.id}`) {
          const secilenKanal = i.channels.first();
          if (!secilenKanal || !secilenKanal.isTextBased()) {
            return await i.reply(ui.kartErr(MODUL, 'Lütfen geçerli bir metin veya duyuru kanalı seç.', true));
          }
          durum.hedefKanal = secilenKanal;
          return await i.update(anaPanelOlustur(etkilesim, durum));
        }

        // EVERYONE TOGGLE (AT / ATMA)
        if (i.isButton() && i.customId === `cekilis_panel:everyone_toggle:${etkilesim.id}`) {
          durum.mentionEveryone = !durum.mentionEveryone;
          return await i.update(anaPanelOlustur(etkilesim, durum));
        }

        // ZORUNLU ROL SEÇİMİ
        if (i.isRoleSelectMenu() && i.customId === `cekilis_panel:sart_rol:${etkilesim.id}`) {
          durum.requiredRoleId = i.values[0] || null;
          return await i.update(anaPanelOlustur(etkilesim, durum));
        }

        // ŞARTLARI SIFIRLA
        if (i.isButton() && i.customId === `cekilis_panel:sart_sifirla:${etkilesim.id}`) {
          durum.requiredRoleId = null;
          durum.minMessages = 0;
          durum.minVoiceMinutes = 0;
          durum.minServerDays = 0;
          return await i.update(anaPanelOlustur(etkilesim, durum));
        }

        // AKTİFLİK & ÜYELİK ŞARTLARI MODALI
        if (i.isButton() && i.customId === `cekilis_panel:sart_modal:${etkilesim.id}`) {
          const modal = new ModalBuilder()
            .setCustomId(`cekilis_panel:sart_kaydet:${etkilesim.id}`)
            .setTitle('Çekiliş Katılım Şartları');

          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('minMessages')
                .setLabel('Minimum Mesaj Sayısı (0 = Şartsız)')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(7)
                .setValue(String(durum.minMessages)),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('minVoiceMinutes')
                .setLabel('Minimum Ses Süresi (Dakika, 0 = Yok)')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(7)
                .setValue(String(durum.minVoiceMinutes)),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('minServerDays')
                .setLabel('Minimum Sunucu Üyeliği (Gün, 0 = Yok)')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(4)
                .setValue(String(durum.minServerDays)),
            ),
          );

          await i.showModal(modal);

          const yanit = await i
            .awaitModalSubmit({
              filter: (m) =>
                m.customId === `cekilis_panel:sart_kaydet:${etkilesim.id}` && m.user.id === i.user.id,
              time: 120_000,
            })
            .catch(() => null);

          if (!yanit) return;

          const mesajMin = Number.parseInt(yanit.fields.getTextInputValue('minMessages').trim(), 10);
          const sesMin = Number.parseInt(yanit.fields.getTextInputValue('minVoiceMinutes').trim(), 10);
          const gunMin = Number.parseInt(yanit.fields.getTextInputValue('minServerDays').trim(), 10);

          durum.minMessages = Number.isFinite(mesajMin) && mesajMin > 0 ? mesajMin : 0;
          durum.minVoiceMinutes = Number.isFinite(sesMin) && sesMin > 0 ? sesMin : 0;
          durum.minServerDays = Number.isFinite(gunMin) && gunMin > 0 ? gunMin : 0;

          return await yanit.update(anaPanelOlustur(etkilesim, durum));
        }

        // ALT MENÜ SEÇİMLERİ: BİTİR / YENİLE / SİL
        if (i.isStringSelectMenu() && i.customId === `cekilis_panel:bitir_sec:${etkilesim.id}`) {
          const secilen = cekilisleriGetir(etkilesim.guildId)[i.values[0]];
          if (!secilen) return await i.reply(ui.kartErr(MODUL, 'Çekiliş bulunamadı.', true));
          await cekilisiSonuclandir(etkilesim.guild, secilen, false);
          return await i.update(anaPanelOlustur(etkilesim, durum));
        }

        if (i.isStringSelectMenu() && i.customId === `cekilis_panel:yenile_sec:${etkilesim.id}`) {
          const secilen = cekilisleriGetir(etkilesim.guildId)[i.values[0]];
          if (!secilen) return await i.reply(ui.kartErr(MODUL, 'Çekiliş bulunamadı.', true));
          await cekilisiSonuclandir(etkilesim.guild, secilen, true);
          return await i.update(anaPanelOlustur(etkilesim, durum));
        }

        if (i.isStringSelectMenu() && i.customId === `cekilis_panel:sil_sec:${etkilesim.id}`) {
          const mesajId = i.values[0];
          const secilen = cekilisleriGetir(etkilesim.guildId)[mesajId];
          if (secilen) {
            const kanal = await etkilesim.guild.channels.fetch(secilen.channelId).catch(() => null);
            const mesaj = kanal ? await kanal.messages.fetch(mesajId).catch(() => null) : null;
            if (mesaj) await mesaj.delete().catch(() => {});
          }
          cekilisSil(etkilesim.guildId, mesajId);
          return await i.update(anaPanelOlustur(etkilesim, durum));
        }

        // ANA MENÜ İŞLEMLERİ
        if (i.isStringSelectMenu() && i.customId === `cekilis_panel:islem:${etkilesim.id}`) {
          const secim = i.values[0];

          // 1) YENİ ÇEKİLİŞ BAŞLAT
          if (secim === 'baslat') {
            const modal = new ModalBuilder()
              .setCustomId(`cekilis_panel:modal:${etkilesim.id}`)
              .setTitle('Yeni Çekiliş Başlat');

            modal.addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('odul')
                  .setLabel('Çekiliş Ödülü')
                  .setPlaceholder('Örn: 1 Aylık Discord Nitro')
                  .setStyle(TextInputStyle.Short)
                  .setRequired(true)
                  .setMaxLength(100),
              ),
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sure')
                  .setLabel('Süre (10s, 15m, 2h, 3d)')
                  .setPlaceholder('Örn: 2h')
                  .setStyle(TextInputStyle.Short)
                  .setRequired(true)
                  .setMaxLength(10),
              ),
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('kazanan')
                  .setLabel('Kazanan Sayısı (1 - 20)')
                  .setStyle(TextInputStyle.Short)
                  .setRequired(true)
                  .setMaxLength(2)
                  .setValue('1'),
              ),
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('aciklama')
                  .setLabel('Açıklama / Not (İsteğe Bağlı)')
                  .setPlaceholder('Katılmak için aşağıdaki butona tıklayın!')
                  .setStyle(TextInputStyle.Paragraph)
                  .setRequired(false)
                  .setMaxLength(300),
              ),
            );

            await i.showModal(modal);

            const yanit = await i
              .awaitModalSubmit({
                filter: (m) => m.customId === `cekilis_panel:modal:${etkilesim.id}` && m.user.id === i.user.id,
                time: 120_000,
              })
              .catch(() => null);

            if (!yanit) return;

            const odul = yanit.fields.getTextInputValue('odul').trim();
            const sureMetni = yanit.fields.getTextInputValue('sure').trim();
            const kazananSayisi = Number.parseInt(yanit.fields.getTextInputValue('kazanan').trim(), 10);
            const aciklama = yanit.fields.getTextInputValue('aciklama')?.trim() || null;

            const sureMs = sureCozumle(sureMetni);
            if (!sureMs || sureMs < 10_000 || sureMs > 30 * 24 * 60 * 60 * 1000) {
              return await yanit.reply(
                ui.kartErr(
                  MODUL,
                  'Geçersiz süre formatı! En az `10s`, en fazla `30d` olacak şekilde gir (Örnek: `15m`, `2h`, `3d`).',
                  true,
                ),
              );
            }

            if (!Number.isFinite(kazananSayisi) || kazananSayisi < 1 || kazananSayisi > 20) {
              return await yanit.reply(
                ui.kartErr(MODUL, 'Kazanan sayısı `1` ile `20` arasında olmalıdır.', true),
              );
            }

            const botUye = etkilesim.guild.members.me;
            const everyoneIzinVar = durum.hedefKanal
              .permissionsFor(botUye)
              ?.has(PermissionFlagsBits.MentionEveryone);

            const taslak = {
              messageId: 'temp',
              channelId: durum.hedefKanal.id,
              guildId: etkilesim.guildId,
              hostId: etkilesim.user.id,
              prize: odul,
              description: aciklama,
              winnerCount: kazananSayisi,
              mentionEveryone: Boolean(durum.mentionEveryone),
              requiredRoleId: durum.requiredRoleId,
              minMessages: durum.minMessages,
              minVoiceMinutes: durum.minVoiceMinutes,
              minServerDays: durum.minServerDays,
              endAt: Date.now() + sureMs,
              participants: [],
              winners: [],
              ended: false,
            };

            const gonderilen = await durum.hedefKanal
              .send({
                components: cekilisKartOlustur(taslak, false),
                flags: V2,
                allowedMentions: durum.mentionEveryone ? { parse: ['everyone'] } : { parse: [] },
              })
              .catch(() => null);

            if (!gonderilen) {
              return await yanit.reply(
                ui.kartErr(
                  MODUL,
                  `<#${durum.hedefKanal.id}> kanalına mesaj gönderilemedi. Bot izinlerini kontrol et.`,
                  true,
                ),
              );
            }

            taslak.messageId = gonderilen.id;
            await gonderilen
              .edit({
                components: cekilisKartOlustur(taslak, false),
                flags: V2,
                allowedMentions: { parse: [] },
              })
              .catch(() => {});

            cekilisKaydet(etkilesim.guildId, taslak);

            const everyoneBilgi = !durum.mentionEveryone
              ? 'Atılmadı'
              : everyoneIzinVar
                ? 'Atıldı'
                : 'Yetki Yok (Etiket Gitmedi)';

            await yanit.reply(
              ui.kartOk(
                MODUL,
                `**${odul}** çekilişi <#${durum.hedefKanal.id}> kanalında başlatıldı! (Kazanan: \`${kazananSayisi}\` • Everyone: \`${everyoneBilgi}\` • Bitiş: <t:${Math.floor(taslak.endAt / 1000)}:R>)`,
                true,
              ),
            );

            await etkilesim.editReply(anaPanelOlustur(etkilesim, durum)).catch(() => {});
            return;
          }

          // 2) AKTİF ÇEKİLİŞİ BİTİR
          if (secim === 'bitir') {
            const aktifler = Object.values(cekilisleriGetir(etkilesim.guildId))
              .filter((c) => c && !c.ended)
              .slice(0, 25);

            if (aktifler.length === 0) {
              return await i.reply(
                ui.kartInfo(MODUL, 'Şu anda bitirilecek aktif bir çekiliş bulunmuyor.', true),
              );
            }

            const bitirMenu = new StringSelectMenuBuilder()
              .setCustomId(`cekilis_panel:bitir_sec:${etkilesim.id}`)
              .setPlaceholder('Hemen sonlandırılacak çekilişi seç...')
              .addOptions(
                aktifler.map((c) => ({
                  label: c.prize.slice(0, 100),
                  description: `Katılım: ${c.participants?.length || 0} kişi • Kazanan: ${c.winnerCount}`.slice(
                    0,
                    100,
                  ),
                  value: c.messageId,
                  emoji: E.cekilis,
                })),
              );

            return await i.update({
              components: [
                ui.kart({
                  client: etkilesim.client,
                  renk: ui.BRAND.ok,
                  baslik: `${E.onay} Çekiliş Sonlandır`,
                  giris: 'Aşağıdaki menüden erken bitirmek istediğin çekilişi seç.',
                  altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                  bilesenSatirlari: [new ActionRowBuilder().addComponents(bitirMenu), geriButonSatiri(etkilesim.id)],
                }),
              ],
              flags: [GIZLI, V2],
            });
          }

          // 3) BİTMİŞ ÇEKİLİŞİ YENİLE (REROLL)
          if (secim === 'yenile') {
            const bitenler = Object.values(cekilisleriGetir(etkilesim.guildId))
              .filter((c) => c && c.ended)
              .sort((a, b) => (b.endAt || 0) - (a.endAt || 0))
              .slice(0, 25);

            if (bitenler.length === 0) {
              return await i.reply(
                ui.kartInfo(MODUL, 'Yeniden çekilebilecek tamamlanmış bir çekiliş bulunmuyor.', true),
              );
            }

            const yenileMenu = new StringSelectMenuBuilder()
              .setCustomId(`cekilis_panel:yenile_sec:${etkilesim.id}`)
              .setPlaceholder('Yeniden çekilecek çekilişi seç...')
              .addOptions(
                bitenler.map((c) => ({
                  label: c.prize.slice(0, 100),
                  description: `Katılım: ${c.participants?.length || 0} kişi • Kazanan: ${c.winnerCount}`.slice(
                    0,
                    100,
                  ),
                  value: c.messageId,
                  emoji: E.yenile,
                })),
              );

            return await i.update({
              components: [
                ui.kart({
                  client: etkilesim.client,
                  renk: ui.BRAND.warn,
                  baslik: `${E.yenile} Çekiliş Yenile (Reroll)`,
                  giris: 'Aşağıdaki menüden yeni kazanan çekmek istediğin çekilişi seç.',
                  altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                  bilesenSatirlari: [
                    new ActionRowBuilder().addComponents(yenileMenu),
                    geriButonSatiri(etkilesim.id),
                  ],
                }),
              ],
              flags: [GIZLI, V2],
            });
          }

          // 4) ÇEKİLİŞ İPTAL ET / SİL
          if (secim === 'iptal') {
            const hepsi = Object.values(cekilisleriGetir(etkilesim.guildId))
              .filter(Boolean)
              .slice(0, 25);

            if (hepsi.length === 0) {
              return await i.reply(
                ui.kartInfo(MODUL, 'Silinecek herhangi bir çekiliş kaydı bulunmuyor.', true),
              );
            }

            const silMenu = new StringSelectMenuBuilder()
              .setCustomId(`cekilis_panel:sil_sec:${etkilesim.id}`)
              .setPlaceholder('İptal edilip silinecek çekilişi seç...')
              .addOptions(
                hepsi.map((c) => ({
                  label: c.prize.slice(0, 100),
                  description: `${c.ended ? 'Bitti' : 'Aktif'} • Katılım: ${c.participants?.length || 0} kişi`.slice(
                    0,
                    100,
                  ),
                  value: c.messageId,
                  emoji: E.trash,
                })),
              );

            return await i.update({
              components: [
                ui.kart({
                  client: etkilesim.client,
                  renk: ui.BRAND.err,
                  baslik: `${E.trash} Çekiliş İptal Et / Sil`,
                  giris: 'Seçtiğin çekiliş hem veritabanından hem de kanaldan tamamen silinecektir.',
                  altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                  bilesenSatirlari: [new ActionRowBuilder().addComponents(silMenu), geriButonSatiri(etkilesim.id)],
                }),
              ],
              flags: [GIZLI, V2],
            });
          }

          // 5) AKTİF ÇEKİLİŞ LİSTESİ
          if (secim === 'liste') {
            const aktifler = Object.values(cekilisleriGetir(etkilesim.guildId)).filter(
              (c) => c && !c.ended,
            );

            const maddeler =
              aktifler.length === 0
                ? ['• *Şu anda aktif devam eden bir çekiliş bulunmuyor.*']
                : aktifler.slice(0, 15).map((c, idx) => {
                    const bitisUnix = Math.floor((c.endAt || Date.now()) / 1000);
                    const katilim = Array.isArray(c.participants) ? c.participants.length : 0;
                    return `• \`${idx + 1}.\` **${c.prize}** (<#${c.channelId}>) • Katılım: \`${katilim}\` • Bitiş: <t:${bitisUnix}:R>`;
                  });

            return await i.update({
              components: [
                ui.kart({
                  client: etkilesim.client,
                  renk: ui.BRAND.color,
                  baslik: `${E.liste2} Aktif Çekilişler (${aktifler.length})`,
                  giris: 'Sunucuda devam eden çekilişlerin özeti aşağıda listeleniyor.',
                  bolumler: [
                    {
                      baslik: `${E.cekilisgif || E.cekilis} Devam Edenler:`,
                      cizgi: true,
                      maddeler,
                    },
                  ],
                  altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                  bilesenSatirlari: [geriButonSatiri(etkilesim.id)],
                }),
              ],
              flags: [GIZLI, V2],
            });
          }
        }
      } catch (err) {
        console.error('[cekilis_panel] etkileşim hatası:', err);
      }
    });

    toplayici.on('end', () => {
      etkilesim.editReply(anaPanelOlustur(etkilesim, durum, true)).catch(() => {});
    });
  },
};
