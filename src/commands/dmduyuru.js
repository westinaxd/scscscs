const {
  SlashCommandBuilder,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../database');
const { modLogGonder } = require('./modlog');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Duyuru';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

const AKTIF_DURUMLAR = new Set(['online', 'idle', 'dnd']);

const bekle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rastgeleGecikme = (minMs = 1500, maxMs = 3000) =>
  Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;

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

function gecerliGorselUrlMi(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function duyuruEmbedOlustur(guild, { baslik, mesaj, gorselUrl, thumbnailUrl }) {
  const embed = new EmbedBuilder()
    .setColor(ui.BRAND.color)
    .setTitle(baslik)
    .setDescription(mesaj)
    .setAuthor({
      name: guild.name,
      iconURL: guild.iconURL({ size: 256 }) || undefined,
    })
    .setFooter({ text: `${ui.BRAND.footer} • ${MODUL}` })
    .setTimestamp();

  if (gecerliGorselUrlMi(thumbnailUrl)) {
    embed.setThumbnail(thumbnailUrl.trim());
  }

  if (gecerliGorselUrlMi(gorselUrl)) {
    embed.setImage(gorselUrl.trim());
  }

  return embed;
}

async function duyuruLogKaydet(
  guild,
  yetkili,
  istatistik,
  zamanMs = Date.now(),
  ozelLogKanalId = null,
  durduruldu = false,
) {
  const tarihTr = new Date(zamanMs).toLocaleString('tr-TR', {
    timeZone: 'Europe/Istanbul',
  });
  const durumEtiketi = durduruldu ? 'Durduruldu' : 'Tamamlandı';

  // 1) Konsola kayıt
  console.log(
    `[dmduyuru] Sunucu: ${guild.name} (${guild.id}) | Sahip: ${yetkili.tag} (${yetkili.id}) | Durum: ${durumEtiketi} | Zaman: ${tarihTr} | Aktif Hedef: ${istatistik.hedefSayisi} | Gönderilen: ${istatistik.basarili} | Kapalı/Hata: ${istatistik.kapaliOrHata}`,
  );

  const unixZaman = Math.floor(zamanMs / 1000);
  const logEmbed = ui
    .embed(
      MODUL,
      durduruldu
        ? `${E.uyari} Aktif Üyelere Embed DM Duyurusu Durduruldu`
        : `${E.send} Aktif Üyelere Embed DM Duyurusu Tamamlandı`,
      [
        `│ ${E.westonOnay} **Sahip:** <@${yetkili.id}> (\`${yetkili.tag}\` • \`${yetkili.id}\`)`,
        `│ ${E.tarih} **Zaman:** <t:${unixZaman}:F> (\`${tarihTr}\`)`,
        `│ ${E.info} **Durum:** \`${durumEtiketi}\``,
        `│ ${E.onay} **Gönderilen Kişi:** \`${istatistik.basarili}\` / \`${istatistik.hedefSayisi}\` aktif üye`,
        `│ ${E.uyari} **DM Kapalı / Hata:** \`${istatistik.kapaliOrHata}\``,
      ].join('\n'),
      durduruldu ? ui.BRAND.warn : ui.BRAND.color,
    )
    .setFooter({ text: `${ui.BRAND.footer} • ${MODUL}` });

  // 2) Seçili özel kanal varsa yalnızca oraya, yoksa modloga gönder (ayarlı değilse sadece konsolda kalır)
  if (ozelLogKanalId) {
    const ozelKanal =
      guild.channels.cache.get(ozelLogKanalId) ||
      (await guild.channels.fetch(ozelLogKanalId).catch(() => null));
    if (ozelKanal?.isTextBased()) {
      await ozelKanal.send({ embeds: [logEmbed] }).catch(() => {});
    }
    return;
  }

  await modLogGonder(guild, logEmbed).catch(() => {});
}

module.exports = {
  category: 'sahip',
  data: new SlashCommandBuilder()
    .setName('dmduyuru')
    .setDescription('Yalnızca bot sahibine özel, o an aktif olan üyelere Embed DM duyurusu gönderir')
    .setDefaultMemberPermissions('0')
    .setDMPermission(false),

  async execute(etkilesim) {
    const sahipMi = await botSahibiMi(etkilesim.client, etkilesim.user.id);
    if (!sahipMi) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu yalnızca **bot sahibi** kullanabilir.'),
      );
    }

    const mevcutAyar = getConfig(etkilesim.guildId, 'dmduyuru', { logKanalId: null });
    let seciliLogKanalId = mevcutAyar.logKanalId || null;

    const modalId = `dmduyuru_modal:${etkilesim.id}`;
    const modal = new ModalBuilder()
      .setCustomId(modalId)
      .setTitle('Aktif Üyelere Embed DM Duyurusu');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('baslik')
          .setLabel('Embed Başlığı')
          .setPlaceholder('Örn: Sunucu Etkinlik Duyurusu')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(256),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('mesaj')
          .setLabel('Embed Mesaj Metni')
          .setPlaceholder('Aktif üyelere gönderilecek duyuru metnini yaz...')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(2000),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('gorsel')
          .setLabel('Alt Fotoğraf / Görsel URL (İsteğe Bağlı)')
          .setPlaceholder('https://... (Embed altında büyük görünür)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(500),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('thumbnail')
          .setLabel('Thumbnail URL (İsteğe Bağlı)')
          .setPlaceholder('https://... (Embed sağ üst küçük görsel)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(500),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('limit')
          .setLabel('Maksimum Aktif Kişi Limiti (Boş = Tümü)')
          .setPlaceholder('Örn: 50 veya boş bırakıp tüm aktiflere gönder')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(6),
      ),
    );

    await etkilesim.showModal(modal);

    const modalYanit = await etkilesim
      .awaitModalSubmit({
        filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
        time: 120_000,
      })
      .catch(() => null);

    if (!modalYanit) return;

    const baslik = modalYanit.fields.getTextInputValue('baslik').trim();
    const duyuruMetni = modalYanit.fields.getTextInputValue('mesaj').trim();
    const gorselUrl = modalYanit.fields.getTextInputValue('gorsel')?.trim() || '';
    const thumbnailUrl = modalYanit.fields.getTextInputValue('thumbnail')?.trim() || '';
    const hamLimit = modalYanit.fields.getTextInputValue('limit')?.trim() || '';

    let limit = null;
    if (hamLimit) {
      const parsedLimit = Number.parseInt(hamLimit, 10);
      if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
        return modalYanit.reply(
          ui.kartErr(MODUL, 'Kişi limiti boş bırakılmalı ya da `0`dan büyük geçerli bir sayı olmalıdır.'),
        );
      }
      limit = parsedLimit;
    }

    if (gorselUrl && !gecerliGorselUrlMi(gorselUrl)) {
      return modalYanit.reply(
        ui.kartErr(MODUL, 'Alt fotoğraf bağlantısı geçerli bir `http://` veya `https://` adresi olmalıdır.'),
      );
    }

    if (thumbnailUrl && !gecerliGorselUrlMi(thumbnailUrl)) {
      return modalYanit.reply(
        ui.kartErr(MODUL, 'Thumbnail bağlantısı geçerli bir `http://` veya `https://` adresi olmalıdır.'),
      );
    }

    const onayId = `dmduyuru_onay:${etkilesim.id}`;
    const iptalId = `dmduyuru_iptal:${etkilesim.id}`;
    const durdurId = `dmduyuru_durdur:${etkilesim.id}`;
    const kanalMenuId = `dmduyuru_logkanal:${etkilesim.id}`;

    const kanalSatiri = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(kanalMenuId)
        .setPlaceholder('Opsiyonel: Özel DM log kanalı seç (Boşsa modlog, yoksa konsol)')
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    );

    const onaySatiri = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(onayId)
        .setLabel('Aktiflere Gönderimi Başlat')
        .setEmoji(E.send)
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(iptalId)
        .setLabel('İptal')
        .setEmoji(E.red)
        .setStyle(ButtonStyle.Secondary),
    );

    const durdurSatiriOlustur = (devreDisi = false) =>
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(durdurId)
          .setLabel(devreDisi ? 'Durduruldu' : 'Durdur')
          .setEmoji(E.red)
          .setStyle(ButtonStyle.Danger)
          .setDisabled(devreDisi),
      );

    const onizlemeKartOlustur = () =>
      ui.kart({
        baslik: `${E.uyari} Aktif Üyelere Embed DM Onayı`,
        giris: 'Mesaj yalnızca o an aktif (`online` / `idle` / `dnd`) olan üyelere gönderilir. Çevrimdışı üyelere atılmaz.',
        gorselUrl: gecerliGorselUrlMi(thumbnailUrl) ? thumbnailUrl : undefined,
        fotoUrl: gecerliGorselUrlMi(gorselUrl) ? gorselUrl : undefined,
        bolumler: [
          {
            baslik: `${E.liste} Gönderim Detayları:`,
            cizgi: true,
            maddeler: [
              `• **Hedef Kitle:** Yalnızca o an aktif üyeler (botlar hariç)`,
              `• **Kişi Limiti:** ${limit ? `En fazla \`${limit}\` aktif üye` : '`Sınırsız (Tüm aktif üyeler)`'}`,
              `• **Embed Başlığı:** \`${baslik}\``,
              `• **Thumbnail:** ${gecerliGorselUrlMi(thumbnailUrl) ? '`Ayarlandı`' : '`Yok`'} • **Alt Görsel:** ${gecerliGorselUrlMi(gorselUrl) ? '`Ayarlandı`' : '`Yok`'}`,
              `• **Log Hedefi:** ${seciliLogKanalId ? `<#${seciliLogKanalId}>` : '`ModLog (Yoksa Konsol)`'}`,
              `• **Metin:** \`${duyuruMetni.slice(0, 180)}\``,
            ],
          },
        ],
        altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
        bilesenSatirlari: [kanalSatiri, onaySatiri],
      });

    const yanit = await modalYanit.reply({
      components: [onizlemeKartOlustur()],
      flags: [GIZLI, V2],
      withResponse: true,
    });

    const mesajObj = yanit.resource?.message || (await modalYanit.fetchReply());
    let gonderimAktif = false;
    let durdurIstendi = false;

    const toplayici = mesajObj.createMessageComponentCollector({
      filter: (i) =>
        i.user.id === etkilesim.user.id &&
        [onayId, iptalId, durdurId, kanalMenuId].includes(i.customId),
      time: 10 * 60 * 1000,
    });

    toplayici.on('collect', async (i) => {
      if (i.customId === kanalMenuId && !gonderimAktif) {
        const secilen = i.channels.first();
        seciliLogKanalId = secilen?.id || null;
        setConfig(etkilesim.guildId, 'dmduyuru', { logKanalId: seciliLogKanalId });
        return await i.update({
          components: [onizlemeKartOlustur()],
          flags: [GIZLI, V2],
        });
      }

      if (i.customId === durdurId) {
        durdurIstendi = true;
        return await i.update({
          components: [
            ui.kart({
              baslik: `${E.uyari} Durdurma İsteği Alındı`,
              giris: 'Mevcut işlem tamamlandıktan sonra gönderim durdurulacak ve özet kaydedilecek...',
              altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
              bilesenSatirlari: [durdurSatiriOlustur(true)],
            }),
          ],
          flags: [GIZLI, V2],
        });
      }

      if (i.customId === iptalId && !gonderimAktif) {
        toplayici.stop('iptal');
        return await i.update(ui.kartInfo(MODUL, 'DM duyuru gönderimi iptal edildi.', true));
      }

      if (i.customId === onayId && !gonderimAktif) {
        gonderimAktif = true;
        durdurIstendi = false;

        await i.update({
          components: [
            ui.kart({
              baslik: `${E.send} Aktif Üyelere Gönderim Sürüyor`,
              giris: 'Aktif üyeler taranıyor ve Embed DM mesajları sırayla gönderiliyor. İstediğin an **Durdur** butonuna basabilirsin.',
              altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
              bilesenSatirlari: [durdurSatiriOlustur(false)],
            }),
          ],
          flags: [GIZLI, V2],
        });

        await etkilesim.guild.members.fetch({ withPresences: true }).catch(() => null);
        let aktifUyeler = [...etkilesim.guild.members.cache.values()].filter(
          (m) => !m.user.bot && m.id !== etkilesim.user.id && AKTIF_DURUMLAR.has(m.presence?.status),
        );

        if (limit) {
          aktifUyeler = aktifUyeler.slice(0, limit);
        }

        const gonderilecekEmbed = duyuruEmbedOlustur(etkilesim.guild, {
          baslik,
          mesaj: duyuruMetni,
          gorselUrl,
          thumbnailUrl,
        });

        let basarili = 0;
        let kapaliOrHata = 0;
        const hedefSayisi = aktifUyeler.length;
        const baslangicZamani = Date.now();

        for (let idx = 0; idx < aktifUyeler.length; idx++) {
          if (durdurIstendi) break;

          const uye = aktifUyeler[idx];
          try {
            await uye.send({ embeds: [gonderilecekEmbed] });
            basarili++;
          } catch {
            kapaliOrHata++;
          }

          if (durdurIstendi) break;

          if (idx < aktifUyeler.length - 1) {
            await bekle(rastgeleGecikme(1500, 3000));
            if (durdurIstendi) break;
            if ((idx + 1) % 10 === 0) {
              await bekle(5000);
            }
          }
        }

        gonderimAktif = false;
        toplayici.stop(durdurIstendi ? 'durduruldu' : 'tamamlandi');

        const istatistik = { basarili, kapaliOrHata, hedefSayisi };

        await duyuruLogKaydet(
          etkilesim.guild,
          etkilesim.user,
          istatistik,
          baslangicZamani,
          seciliLogKanalId,
          durdurIstendi,
        );

        const sonucMetni = [
          durdurIstendi
            ? 'Embed DM gönderimi **senin tarafında durduruldu**.'
            : 'Aktif üyelere Embed DM gönderimi **tamamlandı**.',
          `• **Aktif Hedef:** \`${hedefSayisi}\``,
          `• **Gönderilen:** \`${basarili}\``,
          `• **DM Kapalı / Hata:** \`${kapaliOrHata}\``,
        ].join('\n');

        await etkilesim
          .followUp(
            durdurIstendi
              ? ui.kartWarn(MODUL, sonucMetni, true)
              : ui.kartOk(MODUL, sonucMetni, true),
          )
          .catch(() => {});
      }
    });
  },
};