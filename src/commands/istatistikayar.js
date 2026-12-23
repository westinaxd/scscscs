
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelType,
} = require('discord.js');

const {
  getSettings,
  updateSettings,
  resetSettings,
} = require('../modules/memberManagement/settingsService');

const {
  hasManagerPermission,
} = require('../modules/memberManagement/visibilityService');

const ui = require('../ui');

const MODUL = 'İstatistik Ayarları';
const E = ui.EMOJIS || {};

const EMOJI = {
  settings: E.settings || '⚙️',
  member: E.member || '👥',
  message: E.send || '💬',
  voice: E.ses || '🔊',
  info: E.info || 'ℹ️',
  channel: E.kanal || '📢',
  role: E.member || '🎭',
  report: E.list || '📊',
  time: E.zaman || '⏱️',
};

const PREFIX = 'istatistikayar:';

function durum(value) {
  return value ? '🟢 Açık' : '🔴 Kapalı';
}

function embedOlustur(baslik, aciklama, alanlar = []) {
  const embed = ui.embed(MODUL, baslik, aciklama);

  if (alanlar.length) {
    embed.addFields(alanlar);
  }

  return embed;
}

function buton(id, label, style = ButtonStyle.Secondary, disabled = false) {
  return new ButtonBuilder()
    .setCustomId(`${PREFIX}${id}`)
    .setLabel(label)
    .setStyle(style)
    .setDisabled(disabled);
}

function butonSatiri(...buttons) {
  return new ActionRowBuilder().addComponents(...buttons);
}

function geriButonu() {
  return buton('page:main', 'Ana Menü', ButtonStyle.Secondary);
}

function anaPanel(settings, guild) {
  const embed = embedOlustur(
    `${EMOJI.settings} İstatistik Sistem Ayarları`,
    `**${guild.name}** sunucusunun üye yönetimi ve istatistik ayarları.\n\nAşağıdaki butonlarla sistemleri açıp kapatabilir, diğer menülerden ayrıntılı ayarları düzenleyebilirsin.`,
    [
      {
        name: `${EMOJI.info} Genel Sistem`,
        value: durum(settings.enabled),
        inline: true,
      },
      {
        name: `${EMOJI.message} Mesaj Takibi`,
        value: durum(settings.messageTracking.enabled),
        inline: true,
      },
      {
        name: `${EMOJI.voice} Ses Takibi`,
        value: durum(settings.voiceTracking.enabled),
        inline: true,
      },
      {
        name: `${EMOJI.report} Raporlama`,
        value: durum(settings.reports.enabled),
        inline: true,
      },
      {
        name: `${EMOJI.time} Veri Saklama`,
        value: settings.retentionDays === 0
          ? 'Sınırsız'
          : `${settings.retentionDays} gün`,
        inline: true,
      },
    ]
  );

  const rows = [
    butonSatiri(
      buton('toggle:enabled', 'Genel Sistem', settings.enabled ? ButtonStyle.Success : ButtonStyle.Danger),
      buton('toggle:message', 'Mesaj Takibi', settings.messageTracking.enabled ? ButtonStyle.Success : ButtonStyle.Danger),
      buton('toggle:voice', 'Ses Takibi', settings.voiceTracking.enabled ? ButtonStyle.Success : ButtonStyle.Danger)
    ),
    butonSatiri(
      buton('toggle:reports', 'Raporlama', settings.reports.enabled ? ButtonStyle.Success : ButtonStyle.Danger)
    ),
    butonSatiri(
      buton('page:channels', 'Kanal Ayarları'),
      buton('page:roles', 'Rol Ayarları'),
      buton('page:visibility', 'Görünürlük')
    ),
    butonSatiri(
      buton('page:reports', 'Rapor Ayarları'),
      buton('page:advanced', 'Gelişmiş Ayarlar'),
      buton('page:reset', 'Sıfırla', ButtonStyle.Danger)
    ),
  ];

  return { embeds: [embed], components: rows };
}

function kanalPanel(settings) {
  const messageChannels = settings.messageTracking.excludedChannels || [];
  const voiceChannels = settings.voiceTracking.excludedChannels || [];

  const embed = embedOlustur(
    `${EMOJI.channel} Kanal Ayarları`,
    'Mesaj ve ses takibinin yapılmayacağı kanalları buradan belirleyebilirsin.',
    [
      {
        name: 'Mesaj Takibinden Hariç Tutulan Kanallar',
        value: messageChannels.length
          ? messageChannels.map(id => `<#${id}>`).join(', ')
          : 'Hariç tutulan kanal yok.',
        inline: false,
      },
      {
        name: 'Ses Takibinden Hariç Tutulan Kanallar',
        value: voiceChannels.length
          ? voiceChannels.map(id => `<#${id}>`).join(', ')
          : 'Hariç tutulan kanal yok.',
        inline: false,
      },
    ]
  );

  const messageSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}channels:message`)
    .setPlaceholder('Mesaj takibinden hariç tutulacak kanallar')
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(25);

  const voiceSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}channels:voice`)
    .setPlaceholder('Ses takibinden hariç tutulacak kanallar')
    .setChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
    .setMinValues(0)
    .setMaxValues(25);

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(messageSelect),
      new ActionRowBuilder().addComponents(voiceSelect),
      butonSatiri(geriButonu()),
    ],
  };
}

function rolPanel(settings) {
  const messageRoles = settings.messageTracking.excludedRoles || [];
  const voiceRoles = settings.voiceTracking.excludedRoles || [];

  const embed = embedOlustur(
    `${EMOJI.role} Rol Ayarları`,
    'Seçtiğin rollere sahip üyeler mesaj veya ses istatistiklerine dahil edilmez.',
    [
      {
        name: 'Mesaj Takibinden Hariç Tutulan Roller',
        value: messageRoles.length
          ? messageRoles.map(id => `<@&${id}>`).join(', ')
          : 'Hariç tutulan rol yok.',
        inline: false,
      },
      {
        name: 'Ses Takibinden Hariç Tutulan Roller',
        value: voiceRoles.length
          ? voiceRoles.map(id => `<@&${id}>`).join(', ')
          : 'Hariç tutulan rol yok.',
        inline: false,
      },
    ]
  );

  const messageSelect = new RoleSelectMenuBuilder()
    .setCustomId(`${PREFIX}roles:message`)
    .setPlaceholder('Mesaj takibinden hariç tutulacak roller')
    .setMinValues(0)
    .setMaxValues(25);

  const voiceSelect = new RoleSelectMenuBuilder()
    .setCustomId(`${PREFIX}roles:voice`)
    .setPlaceholder('Ses takibinden hariç tutulacak roller')
    .setMinValues(0)
    .setMaxValues(25);

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(messageSelect),
      new ActionRowBuilder().addComponents(voiceSelect),
      butonSatiri(geriButonu()),
    ],
  };
}

function gorunurlukPanel(settings) {
  const visibility = settings.visibility || {};
  const mode = visibility.mode || 'managers';
  const roles = visibility.allowedRoles || [];

  const embed = embedOlustur(
    `${EMOJI.info} İstatistik Görünürlüğü`,
    'İstatistik komutlarının kimler tarafından kullanılabileceğini belirle.',
    [
      {
        name: 'Mevcut Görünürlük Modu',
        value:
          mode === 'everyone' ? 'Herkes' :
          mode === 'selected_roles' ? 'Seçili Roller' :
          'Yönetim Ekibi',
        inline: true,
      },
      {
        name: 'İzin Verilen Roller',
        value: roles.length
          ? roles.map(id => `<@&${id}>`).join(', ')
          : 'Henüz rol seçilmedi.',
        inline: false,
      },
    ]
  );

  const modeSelect = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}visibility:mode`)
    .setPlaceholder('Görünürlük modunu seç')
    .addOptions(
      {
        label: 'Herkes',
        description: 'İstatistik komutlarını herkes kullanabilir.',
        value: 'everyone',
        default: mode === 'everyone',
      },
      {
        label: 'Yönetim Ekibi',
        description: 'Yalnızca yönetim yetkisi olanlar kullanabilir.',
        value: 'managers',
        default: mode === 'managers',
      },
      {
        label: 'Seçili Roller',
        description: 'Yönetim ekibi ve belirlenen roller kullanabilir.',
        value: 'selected_roles',
        default: mode === 'selected_roles',
      }
    );

  const roleSelect = new RoleSelectMenuBuilder()
    .setCustomId(`${PREFIX}visibility:roles`)
    .setPlaceholder('İzin verilecek rolleri seç')
    .setMinValues(0)
    .setMaxValues(25);

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(modeSelect),
      new ActionRowBuilder().addComponents(roleSelect),
      butonSatiri(geriButonu()),
    ],
  };
}

function raporPanel(settings) {
  const reports = settings.reports || {};

  const embed = embedOlustur(
    `${EMOJI.report} Raporlama Ayarları`,
    'Otomatik istatistik raporlarının gönderileceği kanalı ve rapor sıklığını belirle.',
    [
      {
        name: 'Raporlama Sistemi',
        value: durum(reports.enabled),
        inline: true,
      },
      {
        name: 'Rapor Kanalı',
        value: reports.channelId
          ? `<#${reports.channelId}>`
          : 'Henüz seçilmedi.',
        inline: true,
      },
      {
        name: 'Günlük Rapor',
        value: durum(reports.daily),
        inline: true,
      },
      {
        name: 'Haftalık Rapor',
        value: durum(reports.weekly),
        inline: true,
      },
      {
        name: 'Aylık Rapor',
        value: durum(reports.monthly),
        inline: true,
      },
    ]
  );

  const channelSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PREFIX}reports:channel`)
    .setPlaceholder('Raporların gönderileceği kanalı seç')
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(0)
    .setMaxValues(1);

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(channelSelect),
      butonSatiri(
        buton('reports:daily', 'Günlük', reports.daily ? ButtonStyle.Success : ButtonStyle.Secondary),
        buton('reports:weekly', 'Haftalık', reports.weekly ? ButtonStyle.Success : ButtonStyle.Secondary),
        buton('reports:monthly', 'Aylık', reports.monthly ? ButtonStyle.Success : ButtonStyle.Secondary)
      ),
      butonSatiri(geriButonu()),
    ],
  };
}

function gelismisPanel(settings) {
  const retention = settings.retentionDays ?? 0;

  const embed = embedOlustur(
    `${EMOJI.settings} Gelişmiş Ayarlar`,
    'İstatistik verilerinin veritabanında ne kadar süre saklanacağını belirle.',
    [
      {
        name: 'Veri Saklama Süresi',
        value: retention === 0 ? 'Sınırsız' : `${retention} gün`,
        inline: true,
      },
    ]
  );

  const retentionSelect = new StringSelectMenuBuilder()
    .setCustomId(`${PREFIX}advanced:retention`)
    .setPlaceholder('Veri saklama süresini seç')
    .addOptions(
      { label: 'Sınırsız', value: '0', default: retention === 0 },
      { label: '7 Gün', value: '7', default: retention === 7 },
      { label: '30 Gün', value: '30', default: retention === 30 },
      { label: '90 Gün', value: '90', default: retention === 90 },
      { label: '180 Gün', value: '180', default: retention === 180 },
      { label: '365 Gün', value: '365', default: retention === 365 }
    );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(retentionSelect),
      butonSatiri(geriButonu()),
    ],
  };
}

function sifirlamaPanel() {
  const embed = embedOlustur(
    `${EMOJI.settings} Ayarları Sıfırla`,
    'Bütün istatistik ayarları varsayılan değerlere döndürülecek.\n\n**Bu işlem kayıtlı istatistik verilerini silmez.**'
  );

  return {
    embeds: [embed],
    components: [
      butonSatiri(
        buton('reset:confirm', 'Evet, Sıfırla', ButtonStyle.Danger),
        buton('page:main', 'Vazgeç', ButtonStyle.Secondary)
      ),
    ],
  };
}

function panelOlustur(page, settings, guild) {
  switch (page) {
    case 'channels':
      return kanalPanel(settings);
    case 'roles':
      return rolPanel(settings);
    case 'visibility':
      return gorunurlukPanel(settings);
    case 'reports':
      return raporPanel(settings);
    case 'advanced':
      return gelismisPanel(settings);
    case 'reset':
      return sifirlamaPanel();
    default:
      return anaPanel(settings, guild);
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('istatistikayar')
    .setDescription('Üye istatistik ve takip sisteminin ayarlarını yönetir.')
    .setDMPermission(false),

  async execute(interaction) {
    if (!interaction.guild) return;

    if (!hasManagerPermission(interaction)) {
      return interaction.reply({
        content: 'Bu paneli kullanmak için Sunucuyu Yönet veya Yönetici yetkisine sahip olmalısın.',
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      let page = 'main';
      const guild = interaction.guild;

      const ilkAyarlar = getSettings(guild.id);
      const message = await interaction.editReply(
        panelOlustur(page, ilkAyarlar, guild)
      );

      const collector = message.createMessageComponentCollector({
        time: 300000,
        filter: i => i.user.id === interaction.user.id,
      });

      collector.on('collect', async i => {
        try {
          const id = i.customId.startsWith(PREFIX)
            ? i.customId.slice(PREFIX.length)
            : '';

          const settings = getSettings(guild.id);

          if (id.startsWith('page:')) {
            page = id.split(':')[1];
            return i.update(panelOlustur(page, getSettings(guild.id), guild));
          }

          if (id.startsWith('toggle:')) {
            const target = id.split(':')[1];

            if (target === 'enabled') {
              updateSettings(guild.id, {
                enabled: !settings.enabled,
              });
            } else if (target === 'message') {
              updateSettings(guild.id, {
                messageTracking: {
                  enabled: !settings.messageTracking.enabled,
                },
              });
            } else if (target === 'voice') {
              updateSettings(guild.id, {
                voiceTracking: {
                  enabled: !settings.voiceTracking.enabled,
                },
              });
            } else if (target === 'reports') {
              updateSettings(guild.id, {
                reports: {
                  enabled: !settings.reports.enabled,
                },
              });
            }

            return i.update(panelOlustur(page, getSettings(guild.id), guild));
          }

          if (id === 'channels:message') {
            updateSettings(guild.id, {
              messageTracking: {
                excludedChannels: i.values,
              },
            });

            return i.update(panelOlustur('channels', getSettings(guild.id), guild));
          }

          if (id === 'channels:voice') {
            updateSettings(guild.id, {
              voiceTracking: {
                excludedChannels: i.values,
              },
            });

            return i.update(panelOlustur('channels', getSettings(guild.id), guild));
          }

          if (id === 'roles:message') {
            updateSettings(guild.id, {
              messageTracking: {
                excludedRoles: i.values,
              },
            });

            return i.update(panelOlustur('roles', getSettings(guild.id), guild));
          }

          if (id === 'roles:voice') {
            updateSettings(guild.id, {
              voiceTracking: {
                excludedRoles: i.values,
              },
            });

            return i.update(panelOlustur('roles', getSettings(guild.id), guild));
          }

          if (id === 'visibility:mode') {
            updateSettings(guild.id, {
              visibility: {
                mode: i.values[0],
              },
            });

            return i.update(panelOlustur('visibility', getSettings(guild.id), guild));
          }

          if (id === 'visibility:roles') {
            updateSettings(guild.id, {
              visibility: {
                allowedRoles: i.values,
              },
            });

            return i.update(panelOlustur('visibility', getSettings(guild.id), guild));
          }

          if (id === 'reports:channel') {
            updateSettings(guild.id, {
              reports: {
                channelId: i.values[0] || null,
              },
            });

            return i.update(panelOlustur('reports', getSettings(guild.id), guild));
          }

          if (id.startsWith('reports:')) {
            const target = id.split(':')[1];

            updateSettings(guild.id, {
              reports: {
                [target]: !settings.reports[target],
              },
            });

            return i.update(panelOlustur('reports', getSettings(guild.id), guild));
          }

          if (id === 'advanced:retention') {
            updateSettings(guild.id, {
              retentionDays: Number(i.values[0]),
            });

            return i.update(panelOlustur('advanced', getSettings(guild.id), guild));
          }

          if (id === 'reset:confirm') {
            resetSettings(guild.id);
            page = 'main';

            return i.update({
              ...panelOlustur(page, getSettings(guild.id), guild),
              content: '✅ İstatistik ayarları varsayılan değerlere döndürüldü.',
            });
          }

          return i.deferUpdate();
        } catch (error) {
          console.error('[İstatistik Ayarları - Etkileşim]', error);

          if (!i.replied && !i.deferred) {
            return i.reply({
              content: 'Ayar güncellenirken bir hata oluştu.',
              ephemeral: true,
            }).catch(() => {});
          }
        }
      });

      collector.on('end', () => {
        interaction.editReply({
          components: [],
        }).catch(() => {});
      });
    } catch (error) {
      console.error('[İstatistik Ayarları]', error);

      return interaction.editReply({
        content: 'İstatistik ayar paneli oluşturulurken bir hata oluştu.',
        embeds: [],
        components: [],
      });
    }
  },
};
