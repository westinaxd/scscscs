// src/commands/rolbilgi.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS || {};
const MODUL = 'Rol Bilgi';
const V2 = ui.V2_FLAG;
const GIZLI = MessageFlags.Ephemeral;

const IZIN_HARITASI = [
  [PermissionFlagsBits.Administrator, 'Yönetici (Administrator)'],
  [PermissionFlagsBits.ManageGuild, 'Sunucuyu Yönet'],
  [PermissionFlagsBits.ManageRoles, 'Rolleri Yönet'],
  [PermissionFlagsBits.ManageChannels, 'Kanalları Yönet'],
  [PermissionFlagsBits.BanMembers, 'Üyeleri Yasakla'],
  [PermissionFlagsBits.KickMembers, 'Üyeleri At'],
  [PermissionFlagsBits.ModerateMembers, 'Zaman Aşımı Uygula (Timeout)'],
  [PermissionFlagsBits.ViewAuditLog, 'Denetim Kaydını Görüntüle'],
  [PermissionFlagsBits.ManageWebhooks, 'Webhookları Yönet'],
  [PermissionFlagsBits.ManageGuildExpressions, 'Emoji ve Çıkartmaları Yönet'],
  [PermissionFlagsBits.ManageMessages, 'Mesajları Yönet'],
  [PermissionFlagsBits.ManageThreads, 'Konuları Yönet'],
  [PermissionFlagsBits.MentionEveryone, '@everyone / @here Bahset'],
  [PermissionFlagsBits.MuteMembers, 'Seste Sustur'],
  [PermissionFlagsBits.DeafenMembers, 'Seste Sağırlaştır'],
  [PermissionFlagsBits.MoveMembers, 'Seste Üye Taşı'],
  [PermissionFlagsBits.PrioritySpeaker, 'Öncelikli Konuşmacı'],
  [PermissionFlagsBits.CreateInstantInvite, 'Davet Oluştur'],
  [PermissionFlagsBits.ChangeNickname, 'Kendi Takma Adını Değiştir'],
  [PermissionFlagsBits.ManageNicknames, 'Takma Adları Yönet'],
  [PermissionFlagsBits.AttachFiles, 'Dosya Ekle'],
  [PermissionFlagsBits.EmbedLinks, 'Bağlantı Yerleştir'],
  [PermissionFlagsBits.UseExternalEmojis, 'Harici Emoji Kullan'],
];

function hexToRgb(hex) {
  const temiz = String(hex || '').replace('#', '');
  if (temiz.length !== 6) return '0, 0, 0';
  const r = parseInt(temiz.slice(0, 2), 16);
  const g = parseInt(temiz.slice(2, 4), 16);
  const b = parseInt(temiz.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

function rolIzinleriniCoz(role) {
  const perms = role?.permissions;
  if (!perms) return [];
  if (perms.has(PermissionFlagsBits.Administrator)) {
    return ['Yönetici (Tüm sunucu izinlerine tam erişim)'];
  }
  return IZIN_HARITASI
    .filter(([bit]) => perms.has(bit))
    .map(([, etiket]) => etiket);
}

module.exports = {
  category: 'bilgi',
  data: new SlashCommandBuilder()
    .setName('rolbilgi')
    .setDescription('Seçilen rolün tüm teknik, görsel, hiyerarşi, üye ve yetki bilgilerini gösterir.')
    .addRoleOption((opt) =>
      opt
        .setName('rol')
        .setDescription('Bilgileri görüntülenecek rol')
        .setRequired(true),
    ),

  async execute(interaction) {
    try {
      const guild = interaction.guild;
      if (!guild) {
        return await interaction.reply({
          ...ui.kartWarn(MODUL, 'Bu komut yalnızca sunucu içinde kullanılabilir.', true),
          flags: [GIZLI, V2],
        });
      }

      await interaction.deferReply();

      const secilenRol = interaction.options.getRole('rol', true);
      const role = (await guild.roles.fetch(secilenRol.id).catch(() => null)) || secilenRol;

      if (!guild.members.cache.size && guild.memberCount <= 250) {
        await guild.members.fetch({ time: 1500 }).catch(() => null);
      }

      const toplamRolSayisi = guild.roles.cache.size;
      const siraNumarasi = Math.max(1, toplamRolSayisi - role.position);

      const rolUyeleri = role.members;
      const toplamUye = rolUyeleri.size;
      const botSayisi = rolUyeleri.filter((m) => m.user.bot).size;
      const insanSayisi = Math.max(0, toplamUye - botSayisi);
      const aktifSayisi = rolUyeleri.filter(
        (m) => !m.user.bot && m.presence && m.presence.status !== 'offline',
      ).size;

      const uyeEtiketleri = rolUyeleri
        .map((m) => `<@${m.id}>`)
        .slice(0, 15);
      const uyeListesiMetni = uyeEtiketleri.length
        ? uyeEtiketleri.join(', ') + (toplamUye > 15 ? ` *+${toplamUye - 15} üye daha*` : '')
        : '`Bu role sahip üye bulunmuyor.`';

      const hexRenk = role.hexColor && role.hexColor !== '#000000'
        ? role.hexColor.toUpperCase()
        : '#000000 (Varsayılan)';
      const rgbRenk = role.hexColor && role.hexColor !== '#000000'
        ? hexToRgb(role.hexColor)
        : 'Varsayılan';

      const iconUrl = role.iconURL({ size: 512, extension: 'png' });
      const createdUnix = Math.floor(role.createdTimestamp / 1000);
      const izinler = rolIzinleriniCoz(role);

      let yonetimDurumu = `${E.onay || '✅'} Bot bu rolü verebilir / alabilir`;
      if (role.id === guild.id) {
        yonetimDurumu = `${E.info || 'ℹ️'} Varsayılan @everyone rolü`;
      } else if (role.managed) {
        yonetimDurumu = `${E.uyari || '⚠️'} Entegrasyon / Bot rolü (Manuel verilemez)`;
      } else if (!role.editable) {
        yonetimDurumu = `${E.red || '❌'} Botun rol sırası bu rolün altında (Yönetilemez)`;
      }

      const ikonSatiri = iconUrl
        ? `• **Rol İkonu:** [İkonu Aç](${iconUrl})`
        : role.unicodeEmoji
          ? `• **Rol İkonu:** \`${role.unicodeEmoji}\``
          : '• **Rol İkonu:** `Yok`';

      const yetkiSatiri = izinler.length
        ? `• ${izinler.map((x) => `\`${x}\``).join(' • ').slice(0, 950)}`
        : '• `Özel yetki tanımlanmamış (Standart üye izinleri).`';

      const kart = ui.kart({
        baslik: `${E.info || 'ℹ️'} ${role.name} • Detaylı Rol Bilgileri`,
        giris: `${role} (\`${role.name}\`) • **ID:** \`${role.id}\` • **Üye:** \`${toplamUye}\``,
        bolumler: [
          {
            baslik: `${E.info || 'ℹ️'} Kimlik & Görünüm`,
            cizgi: true,
            maddeler: [
              `• **Rol:** ${role} (\`${role.name}\`) • **Rol ID:** \`${role.id}\``,
              `• **Renk (HEX / RGB):** \`${hexRenk}\` • \`(${rgbRenk})\``,
              ikonSatiri,
              `• **Oluşturulma:** <t:${createdUnix}:D> (<t:${createdUnix}:R>)`,
            ],
          },
          {
            baslik: `${E.settings || '⚙️'} Yapı & Hiyerarşi`,
            cizgi: true,
            maddeler: [
              `• **Sıralama:** \`${siraNumarasi} / ${toplamRolSayisi}\` *(Pozisyon: ${role.position})*`,
              `• **Ayrı Gösterim (Hoist):** ${role.hoist ? `${E.onay || '✅'} \`Açık\`` : `${E.red || '❌'} \`Kapalı\``} • **Bahsedilebilir (Mentionable):** ${role.mentionable ? `${E.onay || '✅'} \`Evet\`` : `${E.red || '❌'} \`Hayır\``}`,
              `• **Entegrasyon Rolü (Managed):** ${role.managed ? '`Evet (Bot / Boost / Entegrasyon)`' : '`Hayır`'}`,
              `• **Bot Erişimi:** ${yonetimDurumu}`,
            ],
          },
          {
            baslik: `${E.member || '👤'} Üye Dağılımı (${toplamUye})`,
            cizgi: true,
            maddeler: [
              `• **Toplam Üye:** \`${toplamUye}\` (\`${insanSayisi}\` üye • \`${botSayisi}\` bot) • **Çevrimiçi (Cache):** \`${aktifSayisi}\` aktif üye`,
              `• **Üyeler:** ${uyeListesiMetni}`,
            ],
          },
          {
            baslik: `${E.list || '📋'} Rol Yetkileri (${izinler.length})`,
            cizgi: true,
            maddeler: [yetkiSatiri],
          },
        ],
        altBilgi: `${ui.BRAND.footer} • ${MODUL} • İsteyen: ${interaction.user.tag}`,
      });

      return await interaction.editReply({
        components: [kart],
        flags: V2,
      });
    } catch (err) {
      if (err?.code === 10062 || err?.code === 40060) return;
      console.error('[rolbilgi] hata:', err);
      const hataKart = ui.kartErr(MODUL, 'Rol bilgileri alınırken bir hata oluştu.', true);
      if (interaction.deferred || interaction.replied) {
        return await interaction.editReply(hataKart).catch(() => {});
      }
      return await interaction.reply(hataKart).catch(() => {});
    }
  },
};