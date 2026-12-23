// src/commands/ticket.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');
const ticket = require('../modules/ticket');
const ui = require('../ui');

const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;
const MODUL = 'Ticket';
const E = ui.EMOJIS;

const data = new SlashCommandBuilder()
  .setName('ticket')
  .setDescription(`${ui.BRAND.name} Yeni Nesil Ticket & Destek Sistemi`)
  .setDMPermission(false)

  .addSubcommand((s) =>
    s
      .setName('kurulum')
      .setDescription('Tüm ticket ayarlarını ve kategorileri yönetebileceğin kontrol panelini açar'),
  )

  .addSubcommand((s) =>
    s
      .setName('kullanici-ekle')
      .setDescription('Bulunduğun ticket kanalına kullanıcı ekler')
      .addUserOption((o) => o.setName('kullanici').setDescription('Eklenecek kullanıcı').setRequired(true)),
  )

  .addSubcommand((s) =>
    s
      .setName('kullanici-cikar')
      .setDescription('Bulunduğun ticket kanalından kullanıcı çıkarır')
      .addUserOption((o) => o.setName('kullanici').setDescription('Çıkarılacak kullanıcı').setRequired(true)),
  )

  .addSubcommand((s) =>
    s
      .setName('kapat')
      .setDescription("Bulunduğun ticket'ı kapatır ve dökümünü kaydeder")
      .addStringOption((o) => o.setName('sebep').setDescription('Kapatma sebebi').setMaxLength(500)),
  )

  .addSubcommand((s) =>
    s
      .setName('istatistik')
      .setDescription('Sunucudaki ticket istatistiklerini ve yetkili sıralamasını gösterir'),
  );

module.exports = {
  category: 'ticket',
  data,

  async execute(etkilesim) {
    if (!etkilesim.isChatInputCommand()) return;

    const altKomut = etkilesim.options.getSubcommand(false);

    if (altKomut === 'kurulum') {
      if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
        return etkilesim.reply(
          ui.kartErr(MODUL, 'Bu paneli açmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
        );
      }
      const gorunum = ticket.kurulumGorunumuOlustur(etkilesim.guild);
      return etkilesim.reply({ ...gorunum, flags: [GIZLI, V2] });
    }

    if (altKomut === 'kullanici-ekle') {
      const t = ticket.kanaldanTicketGetir(etkilesim.channelId);
      if (!t || t.status !== 'open') {
        return etkilesim.reply(ui.kartErr(MODUL, 'Bu komut sadece açık ticket kanallarında kullanılabilir.'));
      }
      const tur = ticket.turGetir(t.type_id);
      if (!ticket.yetkiliMi(etkilesim.member, tur)) {
        return etkilesim.reply(ui.kartErr(MODUL, 'Bu komutu sadece ticket yetkilileri kullanabilir.'));
      }

      const kullanici = etkilesim.options.getUser('kullanici');
      await etkilesim.channel.permissionOverwrites.edit(kullanici.id, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
        AttachFiles: true,
        EmbedLinks: true,
      });

      return etkilesim.reply(
        ui.kartYanit(
          {
            baslik: `${E.giris} Üye Ticket'a Eklendi`,
            giris: `<@${kullanici.id}> yetkililer tarafından bu destek talebine dahil edildi.`,
            altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
          },
          false,
        ),
      );
    }

    if (altKomut === 'kullanici-cikar') {
      const t = ticket.kanaldanTicketGetir(etkilesim.channelId);
      if (!t || t.status !== 'open') {
        return etkilesim.reply(ui.kartErr(MODUL, 'Bu komut sadece açık ticket kanallarında kullanılabilir.'));
      }
      const tur = ticket.turGetir(t.type_id);
      if (!ticket.yetkiliMi(etkilesim.member, tur)) {
        return etkilesim.reply(ui.kartErr(MODUL, 'Bu komutu sadece ticket yetkilileri kullanabilir.'));
      }

      const kullanici = etkilesim.options.getUser('kullanici');
      if (kullanici.id === t.user_id || kullanici.id === etkilesim.client.user.id) {
        return etkilesim.reply(ui.kartErr(MODUL, 'Ticket sahibini veya botu kanaldan çıkaramazsın.'));
      }
      await etkilesim.channel.permissionOverwrites.delete(kullanici.id).catch(() => {});

      return etkilesim.reply(
        ui.kartYanit(
          {
            baslik: `${E.cikis} Üye Ticket'tan Çıkarıldı`,
            giris: `<@${kullanici.id}> bu destek talebinden çıkarıldı.`,
            altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
          },
          false,
        ),
      );
    }

    if (altKomut === 'kapat') {
      return ticket.ticketKapat(etkilesim, etkilesim.options.getString('sebep'));
    }

    if (altKomut === 'istatistik') {
      if (!ticket.yetkiliMi(etkilesim.member, null)) {
        return etkilesim.reply(ui.kartErr(MODUL, 'İstatistikleri görüntülemek için yetkili olmalısın.'));
      }
      const gorunum = ticket.istatistikGorunumuOlustur(etkilesim.guild);
      return etkilesim.reply({ ...gorunum, flags: [GIZLI, V2] });
    }

    return etkilesim.reply(ui.kartOk(MODUL, 'Komut işlendi.'));
  },
};
