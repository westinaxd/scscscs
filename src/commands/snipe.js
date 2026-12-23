// src/commands/snipe.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;
const MODUL = 'Snipe';
const KANAL_LIMITI = 15;

// channelId -> { deleted: Array<Kayit>, edited: Array<Kayit> }
const kanalKayıtları = new Map();

function guvenliMetin(metin, maxUzunluk = 900) {
  if (!metin || typeof metin !== 'string') return '*Metin içeriği yok*';
  const temiz = metin
    .replace(/@everyone/gi, '@\u200beveryone')
    .replace(/@here/gi, '@\u200bhere')
    .trim();
  if (!temiz) return '*Metin içeriği yok*';
  return temiz.length > maxUzunluk ? `${temiz.slice(0, maxUzunluk - 3)}...` : temiz;
}

function kanalDeposuGetir(channelId) {
  if (!kanalKayıtları.has(channelId)) {
    kanalKayıtları.set(channelId, { deleted: [], edited: [] });
  }
  return kanalKayıtları.get(channelId);
}

function ekBilgileriniTopla(message) {
  const ekler = [];
  if (message.attachments?.size > 0) {
    for (const [, att] of message.attachments) {
      ekler.push({
        ad: att.name || 'dosya',
        url: att.url,
        icerikTipi: att.contentType || '',
        boyutKb: att.size ? Math.round(att.size / 1024) : null,
      });
    }
  }
  if (message.stickers?.size > 0) {
    for (const [, st] of message.stickers) {
      ekler.push({
        ad: `Sticker: ${st.name}`,
        url: st.url || null,
        icerikTipi: 'image/png',
        boyutKb: null,
      });
    }
  }
  return ekler;
}

function ilkGorselBul(ekler) {
  const gorsel = ekler.find((e) => e.url && e.icerikTipi.startsWith('image/'));
  return gorsel ? gorsel.url : null;
}

/**
 * messageDelete event'inden çağrılır
 */
function snipeKaydetSilinen(message) {
  if (!message || message.partial) return;
  if (!message.guild || !message.channel) return;
  if (message.author?.bot) return;

  const icerik = message.content || '';
  const ekler = ekBilgileriniTopla(message);
  if (!icerik.trim() && ekler.length === 0) return;

  const depo = kanalDeposuGetir(message.channel.id);
  depo.deleted.unshift({
    id: message.id,
    authorId: message.author?.id || null,
    authorTag: message.author?.tag || 'Bilinmeyen Kullanıcı',
    authorAvatar: message.author?.displayAvatarURL({ extension: 'png', size: 256 }) || null,
    content: icerik,
    attachments: ekler,
    createdAt: message.createdTimestamp || Date.now(),
    deletedAt: Date.now(),
    referenceMessageId: message.reference?.messageId || null,
  });

  if (depo.deleted.length > KANAL_LIMITI) {
    depo.deleted.length = KANAL_LIMITI;
  }
}

/**
 * messageUpdate event'inden çağrılır
 */
function snipeKaydetDuzenlenen(oldMessage, newMessage) {
  const hedef = newMessage || oldMessage;
  if (!hedef || !hedef.guild || !hedef.channel) return;
  if (hedef.author?.bot) return;

  const eskiIcerik = oldMessage?.content ?? '';
  const yeniIcerik = newMessage?.content ?? '';
  if (!eskiIcerik.trim() && !yeniIcerik.trim()) return;
  if (eskiIcerik === yeniIcerik) return;

  const ekler = ekBilgileriniTopla(hedef);
  const depo = kanalDeposuGetir(hedef.channel.id);
  depo.edited.unshift({
    id: hedef.id,
    authorId: hedef.author?.id || null,
    authorTag: hedef.author?.tag || 'Bilinmeyen Kullanıcı',
    authorAvatar: hedef.author?.displayAvatarURL({ extension: 'png', size: 256 }) || null,
    oldContent: eskiIcerik,
    newContent: yeniIcerik,
    attachments: ekler,
    editedAt: Date.now(),
    url: hedef.url || null,
  });

  if (depo.edited.length > KANAL_LIMITI) {
    depo.edited.length = KANAL_LIMITI;
  }
}

function zamanEtiketi(ms, stil = 'R') {
  if (!ms) return '`Bilinmiyor`';
  return `<t:${Math.floor(ms / 1000)}:${stil}>`;
}

function snipeKartiOlustur(channel, tur = 'deleted', index = 0, client = null) {
  const depo = kanalDeposuGetir(channel.id);
  const liste = tur === 'edited' ? depo.edited : depo.deleted;
  const turEtiketi = tur === 'edited' ? 'Düzenlenen Mesajlar' : 'Silinen Mesajlar';

  if (!liste || liste.length === 0) {
    const alternatifTur = tur === 'edited' ? 'deleted' : 'edited';
    const bilesenSatirlari = [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`snipe:tur:${channel.id}:${alternatifTur}:0`)
          .setLabel(alternatifTur === 'edited' ? 'Düzenlenenlere Bak' : 'Silinenlere Bak')
          .setEmoji(E.yenile)
          .setStyle(ButtonStyle.Secondary),
      ),
    ];

    return ui.kart({
      baslik: `${E.search} Snipe • ${turEtiketi}`,
      giris: `<#${channel.id}> kanalında kayıtlı **${turEtiketi.toLowerCase()}** bulunmuyor.`,
      client,
      altBilgi: `${ui.BRAND.footer} • ${MODUL} • #${channel.name}`,
      bilesenSatirlari,
    });
  }

  const gecerliIndex = Math.min(Math.max(0, index), liste.length - 1);
  const kayit = liste[gecerliIndex];
  const yazarMetni = kayit.authorId ? `<@${kayit.authorId}> (\`${kayit.authorTag}\`)` : `\`${kayit.authorTag}\``;
  const gorselUrl = ilkGorselBul(kayit.attachments || []) || kayit.authorAvatar || undefined;

  const bolumler = [];

  if (tur === 'edited') {
    bolumler.push({
      baslik: `${E.liste} Önceki İçerik`,
      cizgi: true,
      maddeler: [guvenliMetin(kayit.oldContent, 850)],
    });
    bolumler.push({
      baslik: `${E.onay} Güncel İçerik`,
      cizgi: true,
      maddeler: [guvenliMetin(kayit.newContent, 850)],
    });
    bolumler.push({
      baslik: `${E.info} Kayıt Bilgileri`,
      cizgi: true,
      maddeler: [
        `• ${E.member} **Yazan:** ${yazarMetni}`,
        `• ${E.kanal} **Kanal:** <#${channel.id}>`,
        `• ${E.zaman} **Düzenlenme:** ${zamanEtiketi(kayit.editedAt, 'R')} (${zamanEtiketi(kayit.editedAt, 'T')})`,
        kayit.url ? `• ${E.link} **Mesaj Bağlantısı:** [Mesaja Git](${kayit.url})` : null,
      ].filter(Boolean),
    });
  } else {
    bolumler.push({
      baslik: `${E.liste} Silinen İçerik`,
      cizgi: true,
      maddeler: [guvenliMetin(kayit.content, 950)],
    });

    const bilgiMaddeleri = [
      `• ${E.member} **Yazan:** ${yazarMetni}`,
      `• ${E.kanal} **Kanal:** <#${channel.id}>`,
      `• ${E.zaman} **Silinme:** ${zamanEtiketi(kayit.deletedAt, 'R')} (${zamanEtiketi(kayit.deletedAt, 'T')})`,
      `• ${E.tarih} **Gönderim:** ${zamanEtiketi(kayit.createdAt, 'R')}`,
    ];

    if (kayit.attachments?.length > 0) {
      const ekListesi = kayit.attachments
        .slice(0, 5)
        .map((e) => {
          const boyut = e.boyutKb ? ` (\`${e.boyutKb} KB\`)` : '';
          return e.url ? `[${e.ad}](${e.url})${boyut}` : `${e.ad}${boyut}`;
        })
        .join(', ');
      bilgiMaddeleri.push(`• ${E.indir} **Ekler / Görseller:** ${ekListesi}`);
    }

    bolumler.push({
      baslik: `${E.info} Kayıt Bilgileri`,
      cizgi: true,
      maddeler: bilgiMaddeleri,
    });
  }

  const navSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`snipe:onceki:${channel.id}:${tur}:${gecerliIndex}`)
      .setLabel('Önceki')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(gecerliIndex >= liste.length - 1),
    new ButtonBuilder()
      .setCustomId(`snipe:bilgi:${channel.id}:${tur}:${gecerliIndex}`)
      .setLabel(`${gecerliIndex + 1} / ${liste.length}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`snipe:sonraki:${channel.id}:${tur}:${gecerliIndex}`)
      .setLabel('Sonraki')
      .setEmoji(E.giris)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(gecerliIndex <= 0),
  );

  const gecisSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`snipe:tur:${channel.id}:${tur === 'edited' ? 'deleted' : 'edited'}:0`)
      .setLabel(tur === 'edited' ? 'Silinen Mesajlar' : 'Düzenlenen Mesajlar')
      .setEmoji(E.liste)
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`snipe:yenile:${channel.id}:${tur}:${gecerliIndex}`)
      .setLabel('Yenile')
      .setEmoji(E.yenile)
      .setStyle(ButtonStyle.Secondary),
  );

  return ui.kart({
    baslik: `${E.search} Snipe • ${turEtiketi} (${gecerliIndex + 1}/${liste.length})`,
    giris: `<#${channel.id}> kanalındaki son kayıt detayı:`,
    gorselUrl,
    client,
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • Kayıt: ${liste.length}/${KANAL_LIMITI}`,
    bilesenSatirlari: [navSatiri, gecisSatiri],
  });
}

async function etkilesimIsle(i) {
  if (!i.isButton() || !i.customId?.startsWith('snipe:')) return false;

  const parcalar = i.customId.split(':');
  const aksiyon = parcalar[1];
  const channelId = parcalar[2];
  let tur = parcalar[3] === 'edited' ? 'edited' : 'deleted';
  let index = Number.parseInt(parcalar[4] || '0', 10) || 0;

  const kanal = i.guild?.channels?.cache?.get(channelId) || i.channel;
  if (!kanal) {
    await i.reply(ui.kartErr(MODUL, 'Kanal bilgisi bulunamadı.', true)).catch(() => {});
    return true;
  }

  const depo = kanalDeposuGetir(kanal.id);
  const liste = tur === 'edited' ? depo.edited : depo.deleted;

  if (aksiyon === 'onceki') {
    index = Math.min(Math.max(0, liste.length - 1), index + 1);
  } else if (aksiyon === 'sonraki') {
    index = Math.max(0, index - 1);
  } else if (aksiyon === 'tur') {
    // Butondaki tur zaten hedef tür olarak gönderildi
    index = 0;
  } else if (aksiyon === 'yenile') {
    index = Math.min(Math.max(0, (liste.length || 1) - 1), index);
  } else {
    return false;
  }

  const kart = snipeKartiOlustur(kanal, tur, index, i.client);
  await i.update({ components: [kart], flags: V2 }).catch(() => {});
  return true;
}

module.exports = {
  category: 'kullanici',
  etkilesimOneki: 'snipe:',
  etkilesimIsle,
  snipeKaydetSilinen,
  snipeKaydetDuzenlenen,
  data: new SlashCommandBuilder()
    .setName('snipe')
    .setDescription('Kanalda son silinen veya düzenlenen mesajları geçmişiyle gösterir')
    .setDMPermission(false)
    .addStringOption((opt) =>
      opt
        .setName('tür')
        .setDescription('Görüntülenecek kayıt türü (Varsayılan: Silinen)')
        .setRequired(false)
        .addChoices(
          { name: '🗑️ Silinen Mesajlar', value: 'deleted' },
          { name: '✏️ Düzenlenen Mesajlar', value: 'edited' },
        ),
    )
    .addIntegerOption((opt) =>
      opt
        .setName('sıra')
        .setDescription('Kaçıncı son kayıt (1 = en son silinen/düzenlenen)')
        .setRequired(false)
        .setMinValue(1)
        .setMaxValue(KANAL_LIMITI),
    ),

  async execute(etkilesim) {
    const tur = etkilesim.options.getString('tür') || 'deleted';
    const sira = etkilesim.options.getInteger('sıra') || 1;
    const index = Math.max(0, sira - 1);

    const kart = snipeKartiOlustur(etkilesim.channel, tur, index, etkilesim.client);
    return etkilesim.reply({ components: [kart], flags: V2 });
  },
};
