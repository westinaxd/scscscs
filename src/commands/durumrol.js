// src/commands/durumrol.js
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
  MessageFlags,
} = require('discord.js');
const {
  VARSAYILAN_DM_MESAJI,
  durumRolAyarGetir,
  durumRolAyarKaydet,
  sunucuTopluTara,
} = require('../modules/statusRole');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const GIZLI = MessageFlags.Ephemeral;
const MODUL = 'Durum Rol';

function panelOlustur(interaction, taslakRolId = null, seciliKuralId = null, devreDisi = false) {
  const ayar = durumRolAyarGetir(interaction.guildId);
  const seciliKural = ayar.rules.find((r) => r.id === seciliKuralId) || ayar.rules[0] || null;

  const kuralSatirlari =
    ayar.rules.length === 0
      ? ['• *Henüz kural eklenmemiş. Önce bir rol seçip **Kural Ekle** butonuna bas.*']
      : ayar.rules.map((r, i) => {
          const durumIkon = r.enabled === false ? E.kapali : E.acik;
          const geriAl = r.removeOnLeave !== false ? 'Geri Alınır' : 'Kalıcı';
          const buyukKucuk = r.caseSensitive ? 'Büyük/Küçük Duyarlı' : 'Esnek';
          const dmEtiket = r.dmEnabled ? `${E.send} DM Açık` : 'DM Kapalı';
          const isaret = seciliKural && r.id === seciliKural.id ? ' **[Seçili]**' : '';
          return `• \`${i + 1}.\` ${durumIkon} **\`${r.text}\`** → <@&${r.roleId}> *(${buyukKucuk} • ${geriAl} • ${dmEtiket})*${isaret}`;
        });

  const rolSecici = new RoleSelectMenuBuilder()
    .setCustomId(`drol:rol:${interaction.id}`)
    .setPlaceholder(
      taslakRolId
        ? 'Seçili rol hazır — şimdi Kural Ekle butonuna bas'
        : 'Kural için verilecek rolü seç...',
    )
    .setMinValues(1)
    .setMaxValues(1)
    .setDisabled(devreDisi);

  const logKanalSecici = new ChannelSelectMenuBuilder()
    .setCustomId(`drol:log:${interaction.id}`)
    .setPlaceholder(
      ayar.logChannelId
        ? 'Log kanalını değiştirmek için seç...'
        : 'Durum rol log kanalı seç (opsiyonel)...',
    )
    .setChannelTypes(ChannelType.GuildText)
    .setMinValues(0)
    .setMaxValues(1)
    .setDisabled(devreDisi);

  const sistemDurumButonu = ui.butonOlustur({
    customId: `drol:toggle:${interaction.id}`,
    label: ayar.enabled ? 'Sistemi Kapat' : 'Sistemi Aç',
    emoji: ayar.enabled ? E.kapali : E.acik,
    style: ayar.enabled ? ButtonStyle.Danger : ButtonStyle.Success,
    disabled: devreDisi,
  });

  const kuralDurumButonu = seciliKural
    ? ui.butonOlustur({
        customId: `drol:kural_toggle:${interaction.id}`,
        label: seciliKural.enabled === false ? 'Kuralı Aç' : 'Kuralı Kapat',
        emoji: seciliKural.enabled === false ? E.acik : E.kapali,
        style: seciliKural.enabled === false ? ButtonStyle.Success : ButtonStyle.Danger,
        disabled: devreDisi,
      })
    : null;

  const butonSatiri = new ActionRowBuilder().addComponents(
    ui.butonOlustur({
      customId: `drol:ekle:${interaction.id}`,
      label: 'Kural Ekle',
      emoji: E.arti,
      style: ButtonStyle.Primary,
      disabled: devreDisi || !taslakRolId,
    }),
    ui.butonOlustur({
      customId: `drol:tara:${interaction.id}`,
      label: 'Şimdi Tara',
      emoji: E.yenile,
      style: ButtonStyle.Secondary,
      disabled: devreDisi || ayar.rules.length === 0,
    }),
    ui.butonOlustur({
      customId: `drol:ayarlar_don:${interaction.id}`,
      label: "Ayarlar'a Dön",
      emoji: E.settings,
      style: ButtonStyle.Secondary,
      disabled: devreDisi,
    }),
  );

  const dmButonSatiri = new ActionRowBuilder().addComponents(
    ui.butonOlustur({
      customId: `drol:dm_toggle:${interaction.id}`,
      label: seciliKural?.dmEnabled ? 'DM Tebrik: Açık' : 'DM Tebrik: Kapalı',
      emoji: E.send,
      style: seciliKural?.dmEnabled ? ButtonStyle.Success : ButtonStyle.Secondary,
      disabled: devreDisi || !seciliKural,
    }),
    ui.butonOlustur({
      customId: `drol:dm_duzenle:${interaction.id}`,
      label: 'DM Mesajını Düzenle',
      emoji: E.kalem,
      style: ButtonStyle.Primary,
      disabled: devreDisi || !seciliKural,
    }),
  );

  const bilesenSatirlari = [
    new ActionRowBuilder().addComponents(rolSecici),
    new ActionRowBuilder().addComponents(logKanalSecici),
    butonSatiri,
  ];

  if (ayar.rules.length > 0) {
    const kuralSecMenu = new StringSelectMenuBuilder()
      .setCustomId(`drol:sec:${interaction.id}`)
      .setPlaceholder('Yöneteceğin / DM ayarlayacağın kuralı seç...')
      .setDisabled(devreDisi)
      .addOptions(
        ayar.rules.slice(0, 25).map((r, idx) => ({
          label: `${idx + 1}. ${r.text}`.slice(0, 100),
          description: `${r.enabled === false ? 'Pasif' : 'Aktif'} • ${r.dmEnabled ? 'DM Açık' : 'DM Kapalı'}`,
          value: r.id,
          emoji: r.enabled === false ? E.kapali : E.acik,
          default: Boolean(seciliKural && r.id === seciliKural.id),
        })),
      );

    const silMenu = new StringSelectMenuBuilder()
      .setCustomId(`drol:sil:${interaction.id}`)
      .setPlaceholder('Silmek istediğin kuralı seç...')
      .setDisabled(devreDisi)
      .addOptions(
        ayar.rules.slice(0, 25).map((r, idx) => ({
          label: `${idx + 1}. ${r.text}`.slice(0, 100),
          description: `Rol ID: ${r.roleId}`.slice(0, 100),
          value: r.id,
          emoji: E.trash,
        })),
      );

    bilesenSatirlari.push(
      new ActionRowBuilder().addComponents(kuralSecMenu),
      dmButonSatiri,
      new ActionRowBuilder().addComponents(silMenu),
    );
  }

  const sistemDurumMaddeleri = [
    {
      metin: `• **Sistem:** ${ayar.enabled ? `${E.greendot} \`Aktif\`` : `${E.reddot} \`Kapalı\``}`,
      buton: sistemDurumButonu,
    },
    `• ${E.kanal} **Log Kanalı:** ${ayar.logChannelId ? `<#${ayar.logChannelId}>` : '`Ayarlanmadı`'}`,
    `• ${E.roleadd} **Taslak Rol:** ${taslakRolId ? `<@&${taslakRolId}>` : '`Seçilmedi`'}`,
  ];

  if (seciliKural) {
    sistemDurumMaddeleri.push({
      metin: `• ${E.send} **Seçili Kural:** \`${seciliKural.text}\` (${seciliKural.enabled === false ? `${E.kapali} \`Pasif\`` : `${E.acik} \`Aktif\``} • DM: ${seciliKural.dmEnabled ? '`Açık`' : '`Kapalı`'})`,
      buton: kuralDurumButonu,
    });
  }

  const kart = ui.kart({
    client: interaction.client,
    renk: ayar.enabled ? ui.BRAND.ok : ui.BRAND.warn,
    baslik: `${E.settings} ${interaction.guild.name} • Durum Rol Paneli`,
    giris: 'Üyelerin Discord özel durumuna yazdığı metin veya linke göre anlık otomatik rol ve isteğe bağlı DM tebrik mesajı verir.',
    bolumler: [
      {
        baslik: `${E.info_2} Sistem Durumu`,
        cizgi: true,
        maddeler: sistemDurumMaddeleri,
      },
      {
        baslik: `${E.liste2} Tanımlı Kurallar (${ayar.rules.length})`,
        cizgi: true,
        maddeler: kuralSatirlari,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • Değişkenler: {user} {guild} {role} {text}`,
    bilesenSatirlari,
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

async function panelGoster(interaction, mod = 'reply') {
  if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    const err = ui.kartErr(
      MODUL,
      'Bu paneli açmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
      true,
    );
    return mod === 'update' ? interaction.update(err) : interaction.reply(err);
  }

  let taslakRolId = null;
  let seciliKuralId = durumRolAyarGetir(interaction.guildId).rules[0]?.id || null;
  const payload = panelOlustur(interaction, taslakRolId, seciliKuralId, false);

  const mesaj =
    mod === 'update'
      ? await interaction.update({ ...payload, fetchReply: true }).catch(async () => {
          const r = await interaction.reply({ ...payload, withResponse: true });
          return r.resource?.message || (await interaction.fetchReply());
        })
      : await (async () => {
          const r = await interaction.reply({ ...payload, withResponse: true });
          return r.resource?.message || (await interaction.fetchReply());
        })();

  const toplayici = mesaj.createMessageComponentCollector({
    filter: (i) => i.user.id === interaction.user.id && i.customId.endsWith(`:${interaction.id}`),
    time: 180_000,
  });

  toplayici.on('collect', async (i) => {
    try {
      if (i.isButton() && i.customId === `drol:ayarlar_don:${interaction.id}`) {
        toplayici.stop('ayarlar_don');
        const { ayarlarPanelGoster } = require('./ayarlar');
        return await ayarlarPanelGoster(i, 'update');
      }

      if (i.isRoleSelectMenu() && i.customId === `drol:rol:${interaction.id}`) {
        taslakRolId = i.values[0] || null;
        return await i.update(panelOlustur(interaction, taslakRolId, seciliKuralId, false));
      }

      if (i.isChannelSelectMenu() && i.customId === `drol:log:${interaction.id}`) {
        const ayar = durumRolAyarGetir(interaction.guildId);
        ayar.logChannelId = i.values[0] || null;
        durumRolAyarKaydet(interaction.guildId, ayar);
        return await i.update(panelOlustur(interaction, taslakRolId, seciliKuralId, false));
      }

      if (i.isStringSelectMenu() && i.customId === `drol:sec:${interaction.id}`) {
        seciliKuralId = i.values[0] || null;
        return await i.update(panelOlustur(interaction, taslakRolId, seciliKuralId, false));
      }

      if (i.isButton() && i.customId === `drol:toggle:${interaction.id}`) {
        const ayar = durumRolAyarGetir(interaction.guildId);
        ayar.enabled = !ayar.enabled;
        durumRolAyarKaydet(interaction.guildId, ayar);
        return await i.update(panelOlustur(interaction, taslakRolId, seciliKuralId, false));
      }

      if (i.isButton() && i.customId === `drol:kural_toggle:${interaction.id}`) {
        const ayar = durumRolAyarGetir(interaction.guildId);
        const hedef = ayar.rules.find((r) => r.id === seciliKuralId) || ayar.rules[0];
        if (!hedef) {
          return await i.reply(ui.kartWarn(MODUL, 'Önce bir kural seçmelisin.', true));
        }
        hedef.enabled = hedef.enabled === false ? true : false;
        durumRolAyarKaydet(interaction.guildId, ayar);
        return await i.update(panelOlustur(interaction, taslakRolId, hedef.id, false));
      }

      if (i.isButton() && i.customId === `drol:dm_toggle:${interaction.id}`) {
        const ayar = durumRolAyarGetir(interaction.guildId);
        const hedef = ayar.rules.find((r) => r.id === seciliKuralId) || ayar.rules[0];
        if (!hedef) {
          return await i.reply(ui.kartWarn(MODUL, 'Önce bir kural seçmelisin.', true));
        }
        hedef.dmEnabled = !hedef.dmEnabled;
        durumRolAyarKaydet(interaction.guildId, ayar);
        return await i.update(panelOlustur(interaction, taslakRolId, hedef.id, false));
      }

      if (i.isButton() && i.customId === `drol:dm_duzenle:${interaction.id}`) {
        const ayar = durumRolAyarGetir(interaction.guildId);
        const hedef = ayar.rules.find((r) => r.id === seciliKuralId) || ayar.rules[0];
        if (!hedef) {
          return await i.reply(ui.kartWarn(MODUL, 'Önce bir kural seçmelisin.', true));
        }

        const modal = new ModalBuilder()
          .setCustomId(`drol:dm_modal:${interaction.id}`)
          .setTitle('DM Tebrik Mesajını Düzenle');

        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('dmMessage')
              .setLabel('DM Mesajı ({user}, {guild}, {role}, {text})')
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(500)
              .setValue(hedef.dmMessage || VARSAYILAN_DM_MESAJI),
          ),
        );

        await i.showModal(modal);
        const submit = await i
          .awaitModalSubmit({
            filter: (m) => m.customId === `drol:dm_modal:${interaction.id}` && m.user.id === i.user.id,
            time: 120_000,
          })
          .catch(() => null);
        if (!submit) return;

        const guncelAyar = durumRolAyarGetir(interaction.guildId);
        const guncelKural = guncelAyar.rules.find((r) => r.id === hedef.id);
        if (guncelKural) {
          guncelKural.dmMessage =
            submit.fields.getTextInputValue('dmMessage').trim() || VARSAYILAN_DM_MESAJI;
          guncelKural.dmEnabled = true;
          durumRolAyarKaydet(interaction.guildId, guncelAyar);
        }

        return await submit.update(panelOlustur(interaction, taslakRolId, hedef.id, false));
      }

      if (i.isButton() && i.customId === `drol:tara:${interaction.id}`) {
        await i.deferReply({ flags: GIZLI });
        const sonuc = await sunucuTopluTara(interaction.guild);
        return await i.editReply({
          components: [
            ui.kart({
              client: interaction.client,
              renk: ui.BRAND.ok,
              baslik: `${E.yenile} Toplu Tarama Tamamlandı`,
              giris: `\`${sonuc.taranan}\` üye anlık olarak senkronize edildi.`,
              altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
            }),
          ],
          flags: V2,
        });
      }

      if (i.isButton() && i.customId === `drol:ekle:${interaction.id}`) {
        if (!taslakRolId) {
          return await i.reply(ui.kartWarn(MODUL, 'Önce menüden bir rol seçmelisin.', true));
        }

        const modal = new ModalBuilder()
          .setCustomId(`drol:modal:${interaction.id}`)
          .setTitle('Yeni Durum Rol Kuralı');

        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('metin')
              .setLabel('Aranacak Metin veya Link')
              .setPlaceholder('Örn: discord.gg/weston veya westina')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setMaxLength(120),
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('geriAl')
              .setLabel('Durum Silinince Rol Alınsın mı? (evet/hayir)')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setValue('evet'),
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('duyarli')
              .setLabel('Büyük/Küçük Harf Duyarlı? (evet/hayir)')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setValue('hayir'),
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('dmAcik')
              .setLabel('DM Tebrik Gönderilsin mi? (evet/hayir)')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
              .setValue('hayir'),
          ),
        );

        await i.showModal(modal);
        const submit = await i
          .awaitModalSubmit({
            filter: (m) => m.customId === `drol:modal:${interaction.id}` && m.user.id === i.user.id,
            time: 120_000,
          })
          .catch(() => null);
        if (!submit) return;

        const metin = submit.fields.getTextInputValue('metin').trim();
        const evetDegerleri = ['evet', 'e', 'true', '1'];
        const geriAl = evetDegerleri.includes(
          submit.fields.getTextInputValue('geriAl').trim().toLowerCase(),
        );
        const duyarli = evetDegerleri.includes(
          submit.fields.getTextInputValue('duyarli').trim().toLowerCase(),
        );
        const dmAcik = evetDegerleri.includes(
          submit.fields.getTextInputValue('dmAcik').trim().toLowerCase(),
        );

        const ayar = durumRolAyarGetir(interaction.guildId);
        const yeniKural = {
          id: `${Date.now().toString(36)}`,
          text: metin,
          roleId: taslakRolId,
          removeOnLeave: geriAl,
          caseSensitive: duyarli,
          enabled: true,
          dmEnabled: dmAcik,
          dmMessage: VARSAYILAN_DM_MESAJI,
        };
        ayar.rules.push(yeniKural);
        durumRolAyarKaydet(interaction.guildId, ayar);
        taslakRolId = null;
        seciliKuralId = yeniKural.id;

        return await submit.update(panelOlustur(interaction, taslakRolId, seciliKuralId, false));
      }

      if (i.isStringSelectMenu() && i.customId === `drol:sil:${interaction.id}`) {
        const silinecekId = i.values[0];
        const ayar = durumRolAyarGetir(interaction.guildId);
        ayar.rules = ayar.rules.filter((r) => r.id !== silinecekId);
        durumRolAyarKaydet(interaction.guildId, ayar);
        if (seciliKuralId === silinecekId) {
          seciliKuralId = ayar.rules[0]?.id || null;
        }
        return await i.update(panelOlustur(interaction, taslakRolId, seciliKuralId, false));
      }
    } catch (err) {
      console.error('[durumrol] etkileşim hatası:', err);
    }
  });

  toplayici.on('end', (_collected, reason) => {
    if (reason === 'ayarlar_don') return;
    interaction
      .editReply(panelOlustur(interaction, taslakRolId, seciliKuralId, true))
      .catch(() => {});
  });
}

module.exports = {
  category: 'yonetim',
  panelGoster,
  data: new SlashCommandBuilder()
    .setName('durumrol')
    .setDescription('Özel durum (Vanity/Status) rol kurallarını ve DM tebrik ayarlarını yönetir.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(interaction) {
    return panelGoster(interaction, 'reply');
  },
};
