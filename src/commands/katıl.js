const {
  SlashCommandBuilder,
  ChannelType,
  ActionRowBuilder,
  ChannelSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  PermissionFlagsBits,
} = require('discord.js');
const {
  joinVoiceChannel,
  getVoiceConnection,
  VoiceConnectionStatus,
  entersState,
} = require('@discordjs/voice');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Ses Kontrol';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

// Sunucu bazlı anlık mikrofon/sağırlaştırma tercihleri
const sesDurumlari = new Map();

function varsayilanDurumGetir(guildId) {
  if (!sesDurumlari.has(guildId)) {
    sesDurumlari.set(guildId, { selfMute: false, selfDeaf: true });
  }
  return sesDurumlari.get(guildId);
}

async function botSahibiMi(client, userId) {
  if (process.env.OWNER_ID) {
    return userId === String(process.env.OWNER_ID).trim();
  }

  try {
    if (!client.application?.owner) {
      await client.application?.fetch().catch(() => null);
    }
    const owner = client.application?.owner;
    if (!owner) return false;
    if (owner.members) {
      return owner.members.has(userId);
    }
    return owner.id === userId;
  } catch {
    return false;
  }
}

async function sesKanalinaBaglan(guild, kanal) {
  const botUye = guild.members.me || (await guild.members.fetchMe().catch(() => null));
  if (!botUye) {
    throw new Error('Bot sunucu üye bilgisine erişilemedi.');
  }

  const izinler = kanal.permissionsFor(botUye);
  if (!izinler?.has(PermissionFlagsBits.Connect)) {
    throw new Error(`<#${kanal.id}> kanalına bağlanmak için botun **Bağlan** izni bulunmuyor.`);
  }

  const durum = varsayilanDurumGetir(guild.id);
  const mevcutBaglanti = getVoiceConnection(guild.id);

  if (mevcutBaglanti) {
    try {
      mevcutBaglanti.destroy();
    } catch {}
  }

  const baglanti = joinVoiceChannel({
    channelId: kanal.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfMute: durum.selfMute,
    selfDeaf: durum.selfDeaf,
  });

  await entersState(baglanti, VoiceConnectionStatus.Ready, 15_000).catch(() => {
    try {
      baglanti.destroy();
    } catch {}
    throw new Error(`<#${kanal.id}> ses kanalına bağlantı zaman aşımına uğradı.`);
  });

  return baglanti;
}

function panelOlustur(etkilesim, devreDisi = false) {
  const guild = etkilesim.guild;
  const baglanti = getVoiceConnection(guild.id);
  const aktifKanalId = baglanti?.joinConfig?.channelId || guild.members.me?.voice?.channelId || null;
  const aktifKanal = aktifKanalId ? guild.channels.cache.get(aktifKanalId) : null;
  const durum = varsayilanDurumGetir(guild.id);

  const kanalMenu = new ChannelSelectMenuBuilder()
    .setCustomId(`katil:kanal_sec:${etkilesim.id}`)
    .setPlaceholder('Katılınacak ses kanalını menüden seç...')
    .setChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
    .setDisabled(devreDisi);

  const kontrolButonlari = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`katil:id_gir:${etkilesim.id}`)
      .setLabel('ID ile Bağlan')
      .setEmoji(E.kod)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`katil:mute:${etkilesim.id}`)
      .setLabel(durum.selfMute ? 'Mikrofonu Aç' : 'Sustur')
      .setEmoji(durum.selfMute ? E.microphone : E.mute)
      .setStyle(durum.selfMute ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(devreDisi || !aktifKanalId),
    new ButtonBuilder()
      .setCustomId(`katil:deaf:${etkilesim.id}`)
      .setLabel(durum.selfDeaf ? 'Sağırlaştırmayı Aç' : 'Sağırlaştır')
      .setEmoji(E.kulaklik)
      .setStyle(durum.selfDeaf ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(devreDisi || !aktifKanalId),
    new ButtonBuilder()
      .setCustomId(`katil:yenile:${etkilesim.id}`)
      .setLabel('Yenile')
      .setEmoji(E.yenile)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`katil:ayril:${etkilesim.id}`)
      .setLabel('Ayrıl')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi || !aktifKanalId),
  );

  const kart = ui.kart({
    baslik: `${E.ses} Ses Kanalı Kontrol Paneli`,
    giris: `${E.developer} **Sahip:** <@${etkilesim.user.id}> • ${E.server} **Sunucu:** \`${guild.name}\``,
    client: etkilesim.client,
    bolumler: [
      {
        baslik: `${E.sound} Bağlantı Durumu`,
        cizgi: true,
        maddeler: [
          `• ${E.giris} **Durum:** ${
            aktifKanalId ? `${E.onay} \`Bağlı\`` : `${E.red} \`Bağlı Değil\``
          }`,
          `• ${E.kanal} **Aktif Kanal:** ${
            aktifKanal ? `<#${aktifKanal.id}> (\`${aktifKanal.id}\`)` : aktifKanalId ? `<#${aktifKanalId}>` : '`Henüz kanal seçilmedi`'
          }`,
          `• ${E.settings} **Ses Ayarı:** Mikrofon ${
            durum.selfMute ? '`Kapalı`' : '`Açık`'
          } • Kulaklık ${durum.selfDeaf ? '`Sağırlaştırılmış`' : '`Açık`'}`,
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(kanalMenu),
      kontrolButonlari,
    ],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

module.exports = {
  category: 'yonetim',
  data: new SlashCommandBuilder()
    .setName('katıl')
    .setDescription('Yalnızca bot sahibine özel ses kanalına katılma ve kontrol paneli')
    .setDefaultMemberPermissions('0')
    .setDMPermission(false)
    .addChannelOption((opt) =>
      opt
        .setName('kanal')
        .setDescription('Doğrudan katılınacak ses kanalı (İsteğe bağlı)')
        .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
        .setRequired(false),
    )
    .addStringOption((opt) =>
      opt
        .setName('kanal_id')
        .setDescription('Doğrudan katılınacak ses kanalının ID numarası (İsteğe bağlı)')
        .setRequired(false),
    ),

  async execute(etkilesim) {
    const sahipMi = await botSahibiMi(etkilesim.client, etkilesim.user.id);
    if (!sahipMi) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu yalnızca **bot sahibi** kullanabilir.', true),
      );
    }

    const secilenKanal = etkilesim.options.getChannel('kanal');
    const girilenId = etkilesim.options.getString('kanal_id')?.trim() || null;

    let hedefKanal = secilenKanal || null;

    if (!hedefKanal && girilenId) {
      if (!/^\d{17,20}$/.test(girilenId)) {
        return etkilesim.reply(
          ui.kartErr(MODUL, 'Geçerli bir Discord **Ses Kanalı ID** girmelisin.', true),
        );
      }

      const bulunan =
        etkilesim.guild.channels.cache.get(girilenId) ||
        (await etkilesim.guild.channels.fetch(girilenId).catch(() => null));

      if (!bulunan || !bulunan.isVoiceBased()) {
        return etkilesim.reply(
          ui.kartErr(MODUL, `\`${girilenId}\` ID'sine sahip geçerli bir **ses kanalı** bulunamadı.`, true),
        );
      }

      hedefKanal = bulunan;
    }

    if (hedefKanal) {
      try {
        await sesKanalinaBaglan(etkilesim.guild, hedefKanal);
      } catch (err) {
        return etkilesim.reply(
          ui.kartErr(MODUL, err.message || 'Ses kanalına bağlanırken bir hata oluştu.', true),
        );
      }
    }

    const yanit = await etkilesim.reply({
      ...panelOlustur(etkilesim, false),
      withResponse: true,
    });

    const mesajObj = yanit.resource?.message || (await etkilesim.fetchReply());
    const toplayici = mesajObj.createMessageComponentCollector({
      filter: (i) => i.user.id === etkilesim.user.id && i.customId.endsWith(`:${etkilesim.id}`),
      time: 10 * 60 * 1000,
    });

    toplayici.on('collect', async (i) => {
      try {
        // 1) MENÜDEN KANAL SEÇİMİ
        if (i.isChannelSelectMenu() && i.customId === `katil:kanal_sec:${etkilesim.id}`) {
          const secilen = i.channels.first();
          const kanalObj =
            (secilen && etkilesim.guild.channels.cache.get(secilen.id)) ||
            secilen ||
            (secilen && (await etkilesim.guild.channels.fetch(secilen.id).catch(() => null)));

          if (!kanalObj || !kanalObj.isVoiceBased()) {
            return await i.reply(
              ui.kartErr(MODUL, 'Seçilen ses kanalı bulunamadı.', true),
            );
          }

          try {
            await sesKanalinaBaglan(etkilesim.guild, kanalObj);
            return await i.update(panelOlustur(etkilesim, false));
          } catch (err) {
            return await i.reply(
              ui.kartErr(MODUL, err.message || 'Ses kanalına bağlanılamadı.', true),
            );
          }
        }

        // 2) ID İLE BAĞLAN MODALI
        if (i.isButton() && i.customId === `katil:id_gir:${etkilesim.id}`) {
          const modalId = `katil:id_modal:${etkilesim.id}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Ses Kanalı ID ile Bağlan');

          modal.addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('kanal_id')
                .setLabel('Ses Kanalı ID')
                .setPlaceholder('Örn: 1234567890123456789')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMinLength(17)
                .setMaxLength(20),
            ),
          );

          await i.showModal(modal);

          const modalYanit = await i
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === i.user.id,
              time: 60_000,
            })
            .catch(() => null);

          if (!modalYanit) return;

          const idDegeri = modalYanit.fields.getTextInputValue('kanal_id').trim();
          if (!/^\d{17,20}$/.test(idDegeri)) {
            return await modalYanit.reply(
              ui.kartErr(MODUL, 'Geçerli bir Discord **Ses Kanalı ID** girmelisin.', true),
            );
          }

          const hedef =
            etkilesim.guild.channels.cache.get(idDegeri) ||
            (await etkilesim.guild.channels.fetch(idDegeri).catch(() => null));

          if (!hedef || !hedef.isVoiceBased()) {
            return await modalYanit.reply(
              ui.kartErr(MODUL, `\`${idDegeri}\` ID'sine sahip bir ses kanalı bulunamadı.`, true),
            );
          }

          try {
            await sesKanalinaBaglan(etkilesim.guild, hedef);
            return await modalYanit.update(panelOlustur(etkilesim, false));
          } catch (err) {
            return await modalYanit.reply(
              ui.kartErr(MODUL, err.message || 'Ses kanalına bağlanılamadı.', true),
            );
          }
        }

        // 3) SUSTUR / SAĞIRLAŞTIR / YENİLE / AYRIL BUTONLARI
        if (i.isButton()) {
          const baglanti = getVoiceConnection(etkilesim.guild.id);
          const durum = varsayilanDurumGetir(etkilesim.guild.id);

          if (i.customId === `katil:mute:${etkilesim.id}`) {
            if (!baglanti) {
              return await i.reply(
                ui.kartWarn(MODUL, 'Bot şu anda herhangi bir ses kanalında değil.', true),
              );
            }
            durum.selfMute = !durum.selfMute;
            baglanti.rejoin({
              channelId: baglanti.joinConfig.channelId,
              selfMute: durum.selfMute,
              selfDeaf: durum.selfDeaf,
            });
            return await i.update(panelOlustur(etkilesim, false));
          }

          if (i.customId === `katil:deaf:${etkilesim.id}`) {
            if (!baglanti) {
              return await i.reply(
                ui.kartWarn(MODUL, 'Bot şu anda herhangi bir ses kanalında değil.', true),
              );
            }
            durum.selfDeaf = !durum.selfDeaf;
            baglanti.rejoin({
              channelId: baglanti.joinConfig.channelId,
              selfMute: durum.selfMute,
              selfDeaf: durum.selfDeaf,
            });
            return await i.update(panelOlustur(etkilesim, false));
          }

          if (i.customId === `katil:yenile:${etkilesim.id}`) {
            return await i.update(panelOlustur(etkilesim, false));
          }

          if (i.customId === `katil:ayril:${etkilesim.id}`) {
            if (baglanti) {
              try {
                baglanti.destroy();
              } catch {}
            }
            return await i.update(panelOlustur(etkilesim, false));
          }
        }
      } catch (err) {
        console.error('[katıl] etkileşim hatası:', err);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim.editReply(panelOlustur(etkilesim, true)).catch(() => {});
      }
    });
  },
};