// src/modules/tempvoice.js
// Weston - Yeni Nesil Components v2 Geçici Ses Odası (TempVoice) Sistemi

const {
  ChannelType,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  UserSelectMenuBuilder,
  MessageFlags,
} = require('discord.js');
const { db, getConfig, setConfig } = require('../database');
const ui = require('../ui');

const MOD = 'TempVoice';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

db.exec(`
  CREATE TABLE IF NOT EXISTS temp_channels (
    channel_id TEXT PRIMARY KEY,
    guild_id   TEXT NOT NULL,
    owner_id   TEXT NOT NULL
  );
`);
try {
  db.exec('ALTER TABLE temp_channels ADD COLUMN panel_msg TEXT');
} catch {
  /* sütun zaten var */
}

const DEFAULTS = {
  enabled: true,
  creatorChannelId: null,
  categoryId: null,
  nameTemplate: '{user} Odası',
  defaultLimit: 0,
  panel: true,
};

const getTemp = db.prepare('SELECT * FROM temp_channels WHERE channel_id = ?');
const addTemp = db.prepare('INSERT INTO temp_channels (channel_id, guild_id, owner_id) VALUES (?, ?, ?)');
const delTemp = db.prepare('DELETE FROM temp_channels WHERE channel_id = ?');
const setOwner = db.prepare('UPDATE temp_channels SET owner_id = ? WHERE channel_id = ?');
const setPanelMsg = db.prepare('UPDATE temp_channels SET panel_msg = ? WHERE channel_id = ?');
const allTemp = db.prepare('SELECT * FROM temp_channels');

const cooldowns = new Map();

function getTvConfig(guildId) {
  return getConfig(guildId, 'tempvoice', DEFAULTS);
}

/* ------------------------------------------------------------------ */
/*  KURULUM VE YÖNETİM MENÜSÜ (COMPONENTS V2)                          */
/* ------------------------------------------------------------------ */
function kurulumGorunumuOlustur(sunucu) {
  const cfg = getTvConfig(sunucu.id);

  let aktifOdaSayisi = 0;
  try {
    aktifOdaSayisi = db.prepare('SELECT COUNT(*) AS c FROM temp_channels WHERE guild_id = ?').get(sunucu.id).c;
  } catch {
    /* yok say */
  }

  const ayarMenusu = new StringSelectMenuBuilder()
    .setCustomId('tv:kurulum_menu')
    .setPlaceholder('Düzenlemek istediğin ayarı seç...')
    .addOptions([
      {
        label: 'Oluşturma Kanalını Seç',
        description: 'Kullanıcıların girince özel oda açacağı ses kanalını seç',
        value: 'kanal_sec',
        emoji: E.ses,
      },
      {
        label: 'Oda Kategorisini Seç',
        description: 'Yeni özel odaların açılacağı Discord kategorisini seç',
        value: 'kategori_sec',
        emoji: E.kanal,
      },
      {
        label: 'Oda İsim Şablonu & Varsayılan Limit',
        description: '{user} şablonunu ve başlangıç kişi limitini düzenle',
        value: 'sablon_limit',
        emoji: E.info,
      },
      {
        label: `Oda İçi Kontrol Paneli: ${cfg.panel ? 'Açık (Kapat)' : 'Kapalı (Aç)'}`,
        description: 'Oda açıldığında içine yönetim kartı gönderilsin mi?',
        value: 'panel_degistir',
        emoji: E.bot,
      },
    ]);

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('tv:kurulum_otomatik')
      .setLabel('Otomatik Kur (Kategori + Kanal)')
      .setEmoji(E.arti)
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('tv:kurulum_sifirla')
      .setLabel('Ayarları Sıfırla')
      .setEmoji(E.trash)
      .setStyle(ButtonStyle.Secondary),
  );

  const kart = ui.kart({
    baslik: `${E.settings} ${sunucu.name} • TempVoice Kontrol Merkezi`,
    giris: 'Geçici ses odası sistemini, isim şablonunu ve otomatik kurulum ayarlarını buradan yönetebilirsin.',
    bolumler: [
      {
        baslik: `${E.info} Sistem Yapılandırması:`,
        cizgi: true,
        maddeler: [
          `• **Oluşturma Kanalı:** ${cfg.creatorChannelId ? `<#${cfg.creatorChannelId}>` : '`Ayarlanmamış`'}`,
          `• **Oda Kategorisi:** ${cfg.categoryId ? `<#${cfg.categoryId}>` : '`Oluşturma Kanalıyla Aynı`'}`,
          `• **İsim Şablonu:** \`${cfg.nameTemplate}\` • **Varsayılan Limit:** \`${cfg.defaultLimit === 0 ? 'Sınırsız' : `${cfg.defaultLimit} Kişi`}\``,
          `• **Oda İçi Kart:** ${cfg.panel ? `${E.onay} \`Açık\`` : `${E.red} \`Kapalı\``} • **Şu An Aktif Oda:** \`${aktifOdaSayisi} Oda\``,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MOD}`,
    bilesenSatirlari: [new ActionRowBuilder().addComponents(ayarMenusu), butonSatiri],
  });

  return {
    components: [kart],
  };
}

/* ------------------------------------------------------------------ */
/*  ODA OLUŞTURMA / SİLME                                              */
/* ------------------------------------------------------------------ */
async function createTempChannel(member) {
  const guild = member.guild;
  const cfg = getTvConfig(guild.id);
  if (cfg.enabled === false) return;
  const creator = guild.channels.cache.get(cfg.creatorChannelId);

  const last = cooldowns.get(member.id) ?? 0;
  if (Date.now() - last < 5000) {
    return member.voice.disconnect().catch(() => {});
  }
  cooldowns.set(member.id, Date.now());

  const name = cfg.nameTemplate.replace('{user}', member.displayName).slice(0, 100);

  const channel = await guild.channels.create({
    name,
    type: ChannelType.GuildVoice,
    parent: cfg.categoryId || creator?.parentId || null,
    userLimit: cfg.defaultLimit,
    permissionOverwrites: [
      {
        id: member.id,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak],
      },
    ],
  });

  addTemp.run(channel.id, guild.id, member.id);
  await member.voice.setChannel(channel).catch(async () => {
    delTemp.run(channel.id);
    await channel.delete().catch(() => {});
  });

  if (cfg.panel) await sendPanel(channel, member.id);
}

async function deleteIfEmpty(channel) {
  if (!channel || !getTemp.get(channel.id)) return;
  if (channel.members.size > 0) {
    await refreshPanel(channel);
    return;
  }
  delTemp.run(channel.id);
  await channel.delete().catch(() => {});
}

async function cleanupOnStart(client) {
  for (const row of allTemp.all()) {
    const guild = client.guilds.cache.get(row.guild_id);
    const channel = guild?.channels.cache.get(row.channel_id);
    if (!channel) {
      delTemp.run(row.channel_id);
      continue;
    }
    await deleteIfEmpty(channel);
  }
}

/* ------------------------------------------------------------------ */
/*  ODA KONTROL PANELİ (COMPONENTS V2)                                 */
/* ------------------------------------------------------------------ */
function panelKartOlustur(channel, ownerId) {
  const everyone = channel.guild.roles.everyone.id;
  const ow = channel.permissionOverwrites.cache.get(everyone);
  const locked = Boolean(ow?.deny.has(PermissionFlagsBits.Connect));
  const hidden = Boolean(ow?.deny.has(PermissionFlagsBits.ViewChannel));
  const limit = channel.userLimit === 0 ? 'Sınırsız' : `${channel.userLimit} kişi`;

  const uyeler = [...channel.members.values()];
  const uyeListesi = uyeler.length
    ? uyeler
        .slice(0, 10)
        .map((m) => (m.id === ownerId ? `👑 <@${m.id}>` : `<@${m.id}>`))
        .join(', ') + (uyeler.length > 10 ? ` *+${uyeler.length - 10} kişi*` : '')
    : '*Henüz kimse yok*';

  const satirlar = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('tv:lock')
        .setLabel(locked ? 'Kilidi Aç' : 'Kilitle')
        .setEmoji(locked ? E.unlock : E.lock)
        .setStyle(locked ? ButtonStyle.Primary : ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('tv:hide')
        .setLabel(hidden ? 'Görünür Yap' : 'Gizle')
        .setEmoji(E.search)
        .setStyle(hidden ? ButtonStyle.Primary : ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('tv:rename')
        .setLabel('İsim Değiştir')
        .setEmoji(E.info)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('tv:limit')
        .setLabel('Limit')
        .setEmoji(E.member)
        .setStyle(ButtonStyle.Secondary),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('tv:permit')
        .setLabel('İzin Ver')
        .setEmoji(E.key)
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId('tv:kick')
        .setLabel('Odadan At')
        .setEmoji(E.kick)
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId('tv:unpermit')
        .setLabel('İzin Sıfırla')
        .setEmoji(E.yenile)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('tv:bitrate')
        .setLabel('Ses Kalitesi')
        .setEmoji(E.kulaklik)
        .setStyle(ButtonStyle.Secondary),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('tv:transfer')
        .setLabel('Sahipliği Devret')
        .setEmoji(E.westonOnay)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('tv:claim')
        .setLabel('Odayı Sahiplen')
        .setEmoji(E.mabetoldtac)
        .setStyle(ButtonStyle.Secondary),
    ),
  ];

  return ui.kart({
    baslik: `${E.ses} Özel Oda Yönetim Paneli • ${channel.name}`,
    giris: `Merhaba <@${ownerId}>, aşağıdaki butonları kullanarak özel ses odanı anında yönetebilirsin.`,
    bolumler: [
      {
        baslik: `${E.info} Oda Durumu:`,
        cizgi: true,
        maddeler: [
          `• **Oda Sahibi:** <@${ownerId}>`,
          `• **Erişim:** ${locked ? `${E.red} \`Kilitli\`` : `${E.onay} \`Herkese Açık\``} • **Görünürlük:** ${hidden ? `${E.uyari} \`Gizli\`` : `${E.onay} \`Görünür\``}`,
          `• **Kişi Limiti:** \`${limit}\` • **Ses Kalitesi:** \`${Math.round(channel.bitrate / 1000)} kbps\``,
          `• **Odadaki Üyeler (${uyeler.length}):** ${uyeListesi}`,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MOD}`,
    bilesenSatirlari: satirlar,
  });
}

async function sendPanel(channel, ownerId) {
  const msg = await channel
    .send({
      components: [panelKartOlustur(channel, ownerId)],
      flags: V2,
      allowedMentions: { users: [ownerId] },
    })
    .catch(() => null);
  if (msg) setPanelMsg.run(msg.id, channel.id);
}

async function refreshPanel(channel) {
  const temp = getTemp.get(channel.id);
  if (!temp?.panel_msg) return;
  const msg = await channel.messages.fetch(temp.panel_msg).catch(() => null);
  if (msg) {
    await msg
      .edit({
        components: [panelKartOlustur(channel, temp.owner_id)],
        flags: V2,
        allowedMentions: { parse: [] },
      })
      .catch(() => {});
  }
}

/* ------------------------------------------------------------------ */
/*  ETKİLEŞİM YÖNLENDİRİCİSİ                                           */
/* ------------------------------------------------------------------ */
async function handleInteraction(interaction) {
  if (!interaction.inGuild()) return false;
  const id = interaction.customId;
  if (!id || !id.startsWith('tv:')) return false;

  const action = id.split(':')[1];

  /* ---------------- KURULUM SİHİRBAZI ETKİLEŞİMLERİ ---------------- */
  if (action.startsWith('kurulum_')) {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return (
        interaction.reply(
          ui.kartErr(MOD, 'Bu ayar menüsünü kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
        ),
        true
      );
    }

    const geriSatiri = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('tv:kurulum_ana')
        .setLabel('İptal / Geri Dön')
        .setEmoji(E.cikis)
        .setStyle(ButtonStyle.Secondary),
    );

    switch (action) {
      case 'kurulum_ana':
        await interaction.update({ ...kurulumGorunumuOlustur(interaction.guild), flags: V2 });
        return true;

      case 'kurulum_menu': {
        const secim = interaction.values[0];
        const cfg = getTvConfig(interaction.guildId);

        if (secim === 'kanal_sec') {
          const menu = new ChannelSelectMenuBuilder()
            .setCustomId('tv:kurulum_kanal_kaydet')
            .setPlaceholder('Oda oluşturma ses kanalını seç...')
            .addChannelTypes(ChannelType.GuildVoice);
          await interaction.update({
            components: [
              ui.kart({
                baslik: `${E.ses} Oluşturma Kanalı Seçimi`,
                giris: 'Kullanıcıların katıldığında otomatik özel oda açılacağı **Ses Kanalını** seç:',
                altBilgi: `${ui.BRAND.footer} • ${MOD}`,
                bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), geriSatiri],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'kategori_sec') {
          const menu = new ChannelSelectMenuBuilder()
            .setCustomId('tv:kurulum_kategori_kaydet')
            .setPlaceholder('Odaların açılacağı kategoriyi seç...')
            .addChannelTypes(ChannelType.GuildCategory);
          await interaction.update({
            components: [
              ui.kart({
                baslik: `${E.kanal} Hedef Kategori Seçimi`,
                giris: 'Özel ses odalarının oluşturulacağı **Discord Kategorisini** seç:',
                altBilgi: `${ui.BRAND.footer} • ${MOD}`,
                bilesenSatirlari: [new ActionRowBuilder().addComponents(menu), geriSatiri],
              }),
            ],
            flags: V2,
          });
        } else if (secim === 'sablon_limit') {
          const modal = new ModalBuilder().setCustomId('tv:kurulum_sablon_modal').setTitle('Oda Şablonu ve Limit');
          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('sablon')
                .setLabel('Oda İsim Şablonu ({user} = kullanıcı adı)')
                .setStyle(TextInputStyle.Short)
                .setValue(cfg.nameTemplate || '{user} Odası')
                .setMaxLength(90)
                .setRequired(true),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('limit')
                .setLabel('Varsayılan Kişi Limiti (0 = sınırsız, maks 99)')
                .setStyle(TextInputStyle.Short)
                .setValue(String(cfg.defaultLimit ?? 0))
                .setMaxLength(2)
                .setRequired(true),
            ),
          );
          await interaction.showModal(modal);
        } else if (secim === 'panel_degistir') {
          setConfig(interaction.guildId, 'tempvoice', { panel: !cfg.panel });
          await interaction.update({ ...kurulumGorunumuOlustur(interaction.guild), flags: V2 });
        }
        return true;
      }

      case 'kurulum_kanal_kaydet':
        setConfig(interaction.guildId, 'tempvoice', { creatorChannelId: interaction.values[0] });
        await interaction.update({ ...kurulumGorunumuOlustur(interaction.guild), flags: V2 });
        return true;

      case 'kurulum_kategori_kaydet':
        setConfig(interaction.guildId, 'tempvoice', { categoryId: interaction.values[0] });
        await interaction.update({ ...kurulumGorunumuOlustur(interaction.guild), flags: V2 });
        return true;

      case 'kurulum_sablon_modal': {
        const sablon = interaction.fields.getTextInputValue('sablon').trim();
        const limitHam = Number(interaction.fields.getTextInputValue('limit').trim());
        const limit = Number.isInteger(limitHam) && limitHam >= 0 && limitHam <= 99 ? limitHam : 0;
        setConfig(interaction.guildId, 'tempvoice', { nameTemplate: sablon || '{user} Odası', defaultLimit: limit });
        await interaction.update({ ...kurulumGorunumuOlustur(interaction.guild), flags: V2 });
        return true;
      }

      case 'kurulum_otomatik': {
        await interaction.deferUpdate();
        const category = await interaction.guild.channels.create({
          name: 'Özel Odalar',
          type: ChannelType.GuildCategory,
        });
        const creator = await interaction.guild.channels.create({
          name: '➕ Oda Oluştur',
          type: ChannelType.GuildVoice,
          parent: category.id,
        });
        setConfig(interaction.guildId, 'tempvoice', {
          creatorChannelId: creator.id,
          categoryId: category.id,
        });
        await interaction.editReply({ ...kurulumGorunumuOlustur(interaction.guild), flags: V2 });
        await interaction.followUp(
          ui.kartOk(
            MOD,
            `Otomatik kurulum tamamlandı! <#${creator.id}> kanalına giren kullanıcılara özel oda açılacak.`,
          ),
        );
        return true;
      }

      case 'kurulum_sifirla':
        setConfig(interaction.guildId, 'tempvoice', DEFAULTS);
        await interaction.update({ ...kurulumGorunumuOlustur(interaction.guild), flags: V2 });
        return true;
    }
  }

  /* ---------------- ODA İÇİ KONTROL PANELİ ETKİLEŞİMLERİ ---------------- */
  const channel = interaction.channel;
  const temp = channel ? getTemp.get(channel.id) : null;
  if (!temp) return interaction.reply(ui.kartErr(MOD, 'Bu kanal geçici bir özel oda değil.')), true;

  const isOwner = temp.owner_id === interaction.user.id;

  if (action === 'claim') {
    if (isOwner) return interaction.reply(ui.kartInfo(MOD, 'Zaten bu odanın sahibisin.')), true;
    if (interaction.member.voice.channelId !== channel.id) {
      return interaction.reply(ui.kartErr(MOD, 'Odayı sahiplenmek için ses kanalının içinde olmalısın.')), true;
    }
    if (channel.members.has(temp.owner_id)) {
      return interaction.reply(ui.kartErr(MOD, 'Oda sahibi hâlâ ses kanalında bulunuyor.')), true;
    }
    setOwner.run(interaction.user.id, channel.id);
    await channel.permissionOverwrites.edit(interaction.user.id, {
      ViewChannel: true,
      Connect: true,
      Speak: true,
    });
    await refreshPanel(channel);
    await interaction.reply(
      ui.kartYanit(
        {
          baslik: `${E.westonOnay} Oda Sahiplenildi`,
          giris: `<@${interaction.user.id}> odanın yeni sahibi oldu!`,
          altBilgi: `${ui.BRAND.footer} • ${MOD}`,
        },
        false,
      ),
    );
    return true;
  }

  if (!isOwner) {
    return interaction.reply(ui.kartErr(MOD, 'Bu işlemi sadece odanın sahibi yapabilir.')), true;
  }

  const everyone = interaction.guild.roles.everyone;

  if (interaction.isButton()) {
    switch (action) {
      case 'lock': {
        const locked = channel.permissionOverwrites.cache.get(everyone.id)?.deny.has(PermissionFlagsBits.Connect);
        await channel.permissionOverwrites.edit(everyone, { Connect: locked ? null : false });
        await refreshPanel(channel);
        return interaction.reply(
          ui.kartOk(MOD, locked ? 'Oda kilidi **açıldı**, artık herkes katılabilir.' : 'Oda **kilitlendi**.'),
        );
      }

      case 'hide': {
        const hidden = channel.permissionOverwrites.cache.get(everyone.id)?.deny.has(PermissionFlagsBits.ViewChannel);
        await channel.permissionOverwrites.edit(everyone, { ViewChannel: hidden ? null : false });
        await refreshPanel(channel);
        return interaction.reply(
          ui.kartOk(MOD, hidden ? 'Oda artık sunucuda **görünür**.' : 'Oda sunucu üyelerinden **gizlendi**.'),
        );
      }

      case 'rename': {
        const modal = new ModalBuilder()
          .setCustomId('tv:rename_modal')
          .setTitle('Oda İsmini Değiştir')
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('value')
                .setLabel('Yeni oda ismi')
                .setStyle(TextInputStyle.Short)
                .setValue(channel.name)
                .setMaxLength(100)
                .setRequired(true),
            ),
          );
        return interaction.showModal(modal);
      }

      case 'limit': {
        const modal = new ModalBuilder()
          .setCustomId('tv:limit_modal')
          .setTitle('Kullanıcı Limiti Belirle')
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('value')
                .setLabel('Limit (0 = sınırsız, en fazla 99)')
                .setStyle(TextInputStyle.Short)
                .setMaxLength(2)
                .setRequired(true)
                .setValue(String(channel.userLimit)),
            ),
          );
        return interaction.showModal(modal);
      }

      case 'bitrate': {
        const maxKbps = Math.floor(interaction.guild.maximumBitrate / 1000);
        const secenekler = [
          { label: '64 kbps (Standart)', value: '64000', emoji: E.kulaklik },
          { label: '96 kbps (Yüksek - Önerilen)', value: '96000', emoji: E.kulaklik },
        ];
        if (maxKbps >= 128) secenekler.push({ label: '128 kbps (Boost Lv.1)', value: '128000', emoji: E.kulaklik });
        if (maxKbps >= 256) secenekler.push({ label: '256 kbps (Boost Lv.2)', value: '256000', emoji: E.kulaklik });
        if (maxKbps >= 384) secenekler.push({ label: '384 kbps (Boost Lv.3)', value: '384000', emoji: E.kulaklik });

        const menu = new StringSelectMenuBuilder()
          .setCustomId('tv:bitrate_select')
          .setPlaceholder('Ses kalitesi (bitrate) seç...')
          .addOptions(secenekler);

        return interaction.reply(
          ui.kartYanit(
            {
              baslik: `${E.kulaklik} Ses Kalitesi Ayarı`,
              giris: `Odanın ses bit hızını seç (Sunucu maks. kapasitesi: **${maxKbps} kbps**):`,
              altBilgi: `${ui.BRAND.footer} • ${MOD}`,
              bilesenSatirlari: [new ActionRowBuilder().addComponents(menu)],
            },
            true,
          ),
        );
      }

      case 'kick':
      case 'permit':
      case 'unpermit':
      case 'transfer': {
        const basliklar = {
          kick: `${E.cikis} Odadan At & Engelle`,
          permit: `${E.giris} Odaya Giriş İzni Ver`,
          unpermit: `${E.yenile} Kullanıcı İznini Sıfırla`,
          transfer: `${E.westonOnay} Oda Sahipliğini Devret`,
        };
        const aciklamalar = {
          kick: 'Odadan çıkarılacak ve tekrar bağlanması engellenecek kullanıcıyı seç:',
          permit: 'Kilitli/gizli olsa bile odaya girebilecek kullanıcıyı seç:',
          unpermit: 'Üzerindeki özel izin/engel kaldırılacak kullanıcıyı seç:',
          transfer: 'Odanın yönetimini devredeceğin kullanıcıyı seç:',
        };
        const menu = new UserSelectMenuBuilder()
          .setCustomId(`tv:${action}_select`)
          .setPlaceholder('Bir kullanıcı seç...')
          .setMinValues(1)
          .setMaxValues(1);

        return interaction.reply(
          ui.kartYanit(
            {
              baslik: basliklar[action],
              giris: aciklamalar[action],
              altBilgi: `${ui.BRAND.footer} • ${MOD}`,
              bilesenSatirlari: [new ActionRowBuilder().addComponents(menu)],
            },
            true,
          ),
        );
      }
    }
  }

  if (interaction.isStringSelectMenu() && action === 'bitrate_select') {
    const bitrate = Number(interaction.values[0]);
    await channel.setBitrate(bitrate).catch(() => {});
    await refreshPanel(channel);
    return interaction.update(
      ui.kartOk(MOD, `Oda ses kalitesi **${Math.round(bitrate / 1000)} kbps** olarak güncellendi.`),
    );
  }

  if (interaction.isModalSubmit()) {
    const value = interaction.fields.getTextInputValue('value').trim();

    if (action === 'rename_modal') {
      await interaction.deferReply({ flags: GIZLI });
      try {
        await channel.setName(value.slice(0, 100));
        await refreshPanel(channel);
        return interaction.editReply(ui.kartOk(MOD, `Oda ismi **${channel.name}** olarak değiştirildi.`));
      } catch (err) {
        console.error('[TempVoice] rename', err);
        return interaction.editReply(
          ui.kartErr(MOD, 'İsim değiştirilemedi. Discord kanal isim değişikliğini 10 dakikada 2 ile sınırlar.'),
        );
      }
    }

    if (action === 'limit_modal') {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 0 || n > 99) {
        return interaction.reply(ui.kartErr(MOD, '0 ile 99 arasında bir sayı girmelisin.'));
      }
      await interaction.deferReply({ flags: GIZLI });
      try {
        const updated = await channel.setUserLimit(n);
        await refreshPanel(updated);
        const real = updated.userLimit;
        return interaction.editReply(
          ui.kartOk(MOD, `Kullanıcı limiti **${real === 0 ? 'sınırsız' : `${real} kişi`}** olarak ayarlandı.`),
        );
      } catch (err) {
        console.error('[TempVoice] limit', err);
        return interaction.editReply(ui.kartErr(MOD, `Limit değiştirilemedi: \`${err.message}\``));
      }
    }
  }

  if (interaction.isUserSelectMenu()) {
    const targetId = interaction.values[0];
    if (targetId === interaction.user.id) {
      return interaction.update(ui.kartErr(MOD, 'Kendini seçemezsin.'));
    }

    const target = await interaction.guild.members.fetch(targetId).catch(() => null);
    if (!target || target.user.bot) {
      return interaction.update(ui.kartErr(MOD, 'Geçerli bir kullanıcı seç.'));
    }

    if (action === 'kick_select') {
      await channel.permissionOverwrites.edit(targetId, { Connect: false, ViewChannel: false });
      if (target.voice.channelId === channel.id) await target.voice.disconnect().catch(() => {});
      await refreshPanel(channel);
      return interaction.update(
        ui.kartOk(MOD, `<@${targetId}> odadan atıldı ve tekrar odaya erişimi engellendi.`),
      );
    }

    if (action === 'permit_select') {
      await channel.permissionOverwrites.edit(targetId, {
        ViewChannel: true,
        Connect: true,
        Speak: true,
      });
      return interaction.update(ui.kartOk(MOD, `<@${targetId}> artık odaya girebilir ve konuşabilir.`));
    }

    if (action === 'unpermit_select') {
      await channel.permissionOverwrites.delete(targetId).catch(() => {});
      return interaction.update(
        ui.kartOk(MOD, `<@${targetId}> kullanıcısının oda üzerindeki özel izinleri sıfırlandı.`),
      );
    }

    if (action === 'transfer_select') {
      setOwner.run(targetId, channel.id);
      await channel.permissionOverwrites.edit(targetId, {
        ViewChannel: true,
        Connect: true,
        Speak: true,
      });
      await refreshPanel(channel);
      await interaction.update(ui.kartOk(MOD, `Oda sahipliği <@${targetId}> kullanıcısına devredildi.`));
      return channel
        .send({
          components: [
            ui.kart({
              baslik: `${E.westonOnay} Oda Sahipliği Devredildi`,
              giris: `Odanın yeni sahibi: <@${targetId}>`,
              altBilgi: `${ui.BRAND.footer} • ${MOD}`,
            }),
          ],
          flags: V2,
          allowedMentions: { users: [targetId] },
        })
        .catch(() => {});
    }
  }

  return true;
}

module.exports = {
  DEFAULTS,
  kurulumGorunumuOlustur,
  getTvConfig,
  createTempChannel,
  deleteIfEmpty,
  cleanupOnStart,
  refreshPanel,
  handleInteraction,
};