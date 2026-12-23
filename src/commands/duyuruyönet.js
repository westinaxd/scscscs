const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
} = require('discord.js');
const { modLogGonder } = require('./modlog');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Duyuru';

function gecerliGorselUrlMi(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

module.exports = {
  category: 'yonetim',
  data: new SlashCommandBuilder()
    .setName('duyuruyönet')
    .setDescription('Gönderilmiş bir duyuru mesajını mesaj ID ile düzenler veya siler')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('duzenle')
        .setDescription('Belirtilen kanaldaki duyuru mesajını mesaj ID ile düzenler')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Mesajın bulunduğu kanal')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName('mesaj_id')
            .setDescription('Düzenlenecek mesajın ID değeri')
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('sil')
        .setDescription('Belirtilen kanaldaki duyuru mesajını mesaj ID ile siler')
        .addChannelOption((opt) =>
          opt
            .setName('kanal')
            .setDescription('Mesajın bulunduğu kanal')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName('mesaj_id')
            .setDescription('Silinecek mesajın ID değeri')
            .setRequired(true),
        ),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.Administrator)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu yalnızca **Yönetici** yetkisine sahip kişiler kullanabilir.'),
      );
    }

    const altKomut = etkilesim.options.getSubcommand(true);
    const kanal = etkilesim.options.getChannel('kanal', true);
    const mesajId = etkilesim.options.getString('mesaj_id', true).trim();

    if (!/^\d{17,20}$/.test(mesajId)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Geçerli bir Discord **Mesaj ID** girilmelidir.'),
      );
    }

    const hedefMesaj = await kanal.messages.fetch(mesajId).catch(() => null);
    if (!hedefMesaj) {
      return etkilesim.reply(
        ui.kartErr(MODUL, `<#${kanal.id}> kanalında \`${mesajId}\` ID'sine sahip mesaj bulunamadı.`),
      );
    }

    if (hedefMesaj.author?.id !== etkilesim.client.user.id) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Yalnızca **Weston** botu tarafından gönderilmiş mesajlar düzenlenebilir veya silinebilir.'),
      );
    }

    const simdi = Date.now();
    const tarihTr = new Date(simdi).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });

    if (altKomut === 'sil') {
      await hedefMesaj.delete().catch(() => null);

      console.log(
        `[duyuruyonet:sil] Sunucu: ${etkilesim.guild.name} (${etkilesim.guildId}) | Yetkili: ${etkilesim.user.tag} (${etkilesim.user.id}) | Kanal: #${kanal.name} (${kanal.id}) | MesajID: ${mesajId} | Zaman: ${tarihTr}`,
      );

      const logEmbed = ui
        .embed(
          MODUL,
          `${E.red} Duyuru Mesajı Silindi`,
          [
            `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
            `│ ${E.kanal} **Kanal:** <#${kanal.id}> (\`${kanal.id}\`)`,
            `│ ${E.liste} **Mesaj ID:** \`${mesajId}\``,
            `│ ${E.tarih} **Zaman:** <t:${Math.floor(simdi / 1000)}:F>`,
          ].join('\n'),
          ui.BRAND.warn || ui.BRAND.color,
        )
        .setFooter({ text: `${ui.BRAND.footer} • ${MODUL}` });

      await modLogGonder(etkilesim.guild, logEmbed).catch(() => {});

      return etkilesim.reply(
        ui.kartOk(MODUL, `<#${kanal.id}> kanalındaki \`${mesajId}\` ID'li duyuru mesajı silindi.`, true),
      );
    }

    // altKomut === 'duzenle'
    const mevcutEmbed = hedefMesaj.embeds?.[0] || null;
    const embedMesajMi = Boolean(mevcutEmbed);

    const modalId = `duyuruyonet_duzenle_modal:${etkilesim.id}`;
    const modal = new ModalBuilder()
      .setCustomId(modalId)
      .setTitle(embedMesajMi ? 'Embed Duyuruyu Düzenle' : 'Düz Mesaj Duyuruyu Düzenle');

    if (embedMesajMi) {
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('baslik')
            .setLabel('Yeni Embed Başlığı')
            .setValue((mevcutEmbed.title || '').slice(0, 256))
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(256),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('mesaj')
            .setLabel('Yeni Duyuru Metni')
            .setValue((mevcutEmbed.description || '').slice(0, 2000))
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(2000),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('gorsel')
            .setLabel('Yeni Görsel URL (Boş = Kaldır)')
            .setValue((mevcutEmbed.image?.url || '').slice(0, 500))
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setMaxLength(500),
        ),
      );
    } else {
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('mesaj')
            .setLabel('Yeni Mesaj Metni')
            .setValue((hedefMesaj.content || '').slice(0, 2000))
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(2000),
        ),
      );
    }

    await etkilesim.showModal(modal);

    const modalYanit = await etkilesim
      .awaitModalSubmit({
        filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
        time: 120_000,
      })
      .catch(() => null);

    if (!modalYanit) return;

    const yeniMetin = modalYanit.fields.getTextInputValue('mesaj').trim();

    if (embedMesajMi) {
      const yeniBaslik = modalYanit.fields.getTextInputValue('baslik').trim();
      const yeniGorsel = modalYanit.fields.getTextInputValue('gorsel')?.trim() || '';

      if (yeniGorsel && !gecerliGorselUrlMi(yeniGorsel)) {
        return modalYanit.reply(
          ui.kartErr(MODUL, 'Görsel bağlantısı geçerli bir `http://` veya `https://` adresi olmalıdır.'),
        );
      }

      const guncelEmbed = EmbedBuilder.from(mevcutEmbed)
        .setTitle(yeniBaslik)
        .setDescription(yeniMetin)
        .setImage(gecerliGorselUrlMi(yeniGorsel) ? yeniGorsel : null);

      await hedefMesaj.edit({ embeds: [guncelEmbed] });
    } else {
      await hedefMesaj.edit({ content: yeniMetin });
    }

    console.log(
      `[duyuruyonet:duzenle] Sunucu: ${etkilesim.guild.name} (${etkilesim.guildId}) | Yetkili: ${etkilesim.user.tag} (${etkilesim.user.id}) | Kanal: #${kanal.name} (${kanal.id}) | MesajID: ${mesajId} | Zaman: ${tarihTr}`,
    );

    const logEmbed = ui
      .embed(
        MODUL,
        `${E.liste} Duyuru Mesajı Düzenlendi`,
        [
          `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
          `│ ${E.kanal} **Kanal:** <#${kanal.id}> (\`${kanal.id}\`)`,
          `│ ${E.liste} **Mesaj ID:** \`${mesajId}\``,
          `│ ${E.tarih} **Zaman:** <t:${Math.floor(simdi / 1000)}:F>`,
        ].join('\n'),
        ui.BRAND.color,
      )
      .setFooter({ text: `${ui.BRAND.footer} • ${MODUL}` });

    await modLogGonder(etkilesim.guild, logEmbed).catch(() => {});

    return modalYanit.reply(
      ui.kartOk(MODUL, `<#${kanal.id}> kanalındaki \`${mesajId}\` ID'li duyuru mesajı güncellendi.`, true),
    );
  },
};