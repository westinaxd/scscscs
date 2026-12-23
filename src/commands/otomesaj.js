const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { getConfig, setConfig } = require('../database');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Oto-Mesaj';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

const aktifOturumlar = new Map();

function sureCozumle(metin) {
  if (!metin) return null;
  const temiz = metin.trim().toLowerCase();
  const eslesme = temiz.match(/^(\d+)\s*(m|dk|dakika|h|sa|saat|d|g|gun|gün)$/);
  if (!eslesme) return null;

  const miktar = Number.parseInt(eslesme[1], 10);
  const birim = eslesme[2];
  if (!Number.isFinite(miktar) || miktar <= 0) return null;

  if (['m', 'dk', 'dakika'].includes(birim)) return miktar * 60 * 1000;
  if (['h', 'sa', 'saat'].includes(birim)) return miktar * 60 * 60 * 1000;
  if (['d', 'g', 'gun', 'gün'].includes(birim)) return miktar * 24 * 60 * 60 * 1000;
  return null;
}

function otoMesajlariGetir(guildId) {
  const veri = getConfig(guildId, 'scheduled_messages', { items: [] });
  return Array.isArray(veri?.items) ? veri.items : [];
}

function otoMesajlariKaydet(guildId, liste) {
  const mevcut = getConfig(guildId, 'scheduled_messages', {});
  setConfig(guildId, 'scheduled_messages', {
    ...mevcut,
    enabled: mevcut.enabled !== false,
    items: Array.isArray(liste) ? liste : [],
  });
}

async function zamanliMesajGonder(guild, gorev) {
  if (!guild || !gorev) return false;
  const kanal =
    guild.channels.cache.get(gorev.channelId) ||
    (await guild.channels.fetch(gorev.channelId).catch(() => null));

  if (!kanal || !kanal.isTextBased()) return false;

  if (gorev.skipIfLastBot && kanal.lastMessageId) {
    const sonMesaj = await kanal.messages.fetch(kanal.lastMessageId).catch(() => null);
    if (sonMesaj && sonMesaj.author?.id === guild.client.user.id) {
      return false;
    }
  }

  if (gorev.asCard) {
    const kart = ui.kart({
      baslik: gorev.title ? `${E.bell} ${gorev.title}` : `${E.bell} Otomatik Hatırlatma`,
      giris: gorev.content,
      altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    });

    await kanal.send({
      components: [kart],
      flags: V2,
      allowedMentions: { parse: [] },
    });
  } else {
    await kanal.send({
      content: gorev.content,
      allowedMentions: { parse: [] },
    });
  }

  return true;
}

function panelOlustur(guild, oturumId, durum, devreDisi = false) {
  const gorevler = otoMesajlariGetir(guild.id);

  const gorevMaddeleri =
    gorevler.length === 0
      ? ['• *Henüz kurulmuş bir zamanlı oto-mesaj görevi bulunmuyor.*']
      : gorevler.slice(0, 10).map((g, idx) => {
          const ikon = g.active ? E.onay : E.red;
          const sonraki = g.active ? `<t:${Math.floor(g.nextRunAt / 1000)}:R>` : '`Duraklatıldı`';
          return `• \`${idx + 1}.\` ${ikon} <#${g.channelId}> • Her **\`${g.intervalText}\`** • Sonraki: ${sonraki}`;
        });

  const kanalSecici = new ChannelSelectMenuBuilder()
    .setCustomId(`otomesaj:kanal_sec:${oturumId}`)
    .setPlaceholder(`Hedef kanal: #${durum.hedefKanal.name} (Değiştirmek için seç)...`)
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setDisabled(devreDisi);

  const ayarButonlari = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`otomesaj:kart_toggle:${oturumId}`)
      .setLabel(durum.asCard ? 'Görünüm: V2 Kart' : 'Görünüm: Düz Metin')
      .setEmoji(E.info)
      .setStyle(durum.asCard ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`otomesaj:spam_toggle:${oturumId}`)
      .setLabel(durum.skipIfLastBot ? 'Anti-Spam: Açık' : 'Anti-Spam: Kapalı')
      .setEmoji(E.settings)
      .setStyle(durum.skipIfLastBot ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  const islemMenu = new StringSelectMenuBuilder()
    .setCustomId(`otomesaj:islem:${oturumId}`)
    .setPlaceholder('Yapmak istediğin oto-mesaj işlemini seç...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Yeni Zamanlı Oto-Mesaj Ekle',
        description: 'Seçili kanala belirli aralıkla atılacak mesajı ayarlar',
        value: 'ekle',
        emoji: E.arti,
      },
      {
        label: 'Görevi Duraklat / Devam Ettir',
        description: 'Seçilen zamanlı mesajı durdurur veya yeniden başlatır',
        value: 'durum',
        emoji: E.yenile,
      },
      {
        label: 'Şimdi Test Gönder',
        description: 'Seçilen görevin mesajını beklemeden hemen kanala atar',
        value: 'test',
        emoji: E.bell,
      },
      {
        label: 'Oto-Mesaj Görevi Sil',
        description: 'Zamanlanmış mesaj görevini kalıcı olarak kaldırır',
        value: 'sil',
        emoji: E.trash,
      },
    ]);

  const kart = ui.kart({
    baslik: `${E.zaman} ${guild.name} • Zamanlı Oto-Mesaj Paneli`,
    giris:
      'Belirlediğin kanala seçtiğin süre aralığıyla otomatik hatırlatma, duyuru veya reklam mesajı gönderebilirsin.',
    bolumler: [
      {
        baslik: `${E.settings} Yeni Görev Ayarları:`,
        cizgi: true,
        maddeler: [
          `• **Hedef Kanal:** <#${durum.hedefKanal.id}> • **Görünüm:** \`${durum.asCard ? 'V2 Kart' : 'Düz Metin'}\``,
          `• **Anti-Spam Koruması:** \`${durum.skipIfLastBot ? 'Açık (Son mesaj botsa atlar)' : 'Kapalı'}\``,
        ],
      },
      {
        baslik: `${E.liste} Aktif Zamanlı Mesajlar (${gorevler.length}/15):`,
        cizgi: true,
        maddeler: gorevMaddeleri,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [
      new ActionRowBuilder().addComponents(kanalSecici),
      ayarButonlari,
      new ActionRowBuilder().addComponents(islemMenu),
    ],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

async function etkilesimIsle(i) {
  if (!i.customId || !i.customId.startsWith('otomesaj:')) return false;

  const parcalar = i.customId.split(':');
  const aksiyon = parcalar[1];
  const oturumId = aksiyon === 'gorev_sec' ? parcalar[3] : parcalar[2];
  const oturum = aktifOturumlar.get(oturumId);

  if (!oturum || oturum.userId !== i.user.id) {
    if (i.isRepliable() && !i.replied && !i.deferred) {
      await i.reply(ui.kartErr(MODUL, 'Bu panelin süresi dolmuş. Lütfen `/otomesaj` komutunu tekrar kullan.')).catch(() => {});
    }
    return true;
  }

  const { durum, anaEtkilesim } = oturum;

  if (i.isButton() && aksiyon === 'geri') {
    await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
    return true;
  }

  if (i.isChannelSelectMenu() && aksiyon === 'kanal_sec') {
    const secilen = i.channels.first();
    if (secilen?.isTextBased()) durum.hedefKanal = secilen;
    await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
    return true;
  }

  if (i.isButton() && aksiyon === 'kart_toggle') {
    durum.asCard = !durum.asCard;
    await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
    return true;
  }

  if (i.isButton() && aksiyon === 'spam_toggle') {
    durum.skipIfLastBot = !durum.skipIfLastBot;
    await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
    return true;
  }

  if (i.isStringSelectMenu() && aksiyon === 'islem') {
    const secim = i.values[0];

    if (secim === 'ekle') {
      const mevcut = otoMesajlariGetir(i.guildId);
      if (mevcut.length >= 15) {
        await i.reply(ui.kartErr(MODUL, 'Maksimum `15` adet zamanlı oto-mesaj oluşturabilirsin.')).catch(() => {});
        return true;
      }

      const modal = new ModalBuilder()
        .setCustomId(`otomesaj:modal:${oturumId}`)
        .setTitle('Zamanlı Oto-Mesaj Oluştur');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('aralik')
            .setLabel('Gönderim Aralığı (Örn: 15m, 1h, 6h, 1d)')
            .setPlaceholder('Örn: 2h')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(10),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('baslik')
            .setLabel('Kart Başlığı (Sadece V2 Kart Modunda)')
            .setPlaceholder('Örn: Sunucu Hatırlatması')
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setMaxLength(80),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('icerik')
            .setLabel('Gönderilecek Mesaj İçeriği')
            .setPlaceholder('Kurallara uymayı ve destek için ticket açmayı unutmayın!')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(1800),
        ),
      );

      await i.showModal(modal);
      return true;
    }

    if (['durum', 'test', 'sil'].includes(secim)) {
      const liste = otoMesajlariGetir(i.guildId).slice(0, 25);
      if (liste.length === 0) {
        await i.reply(ui.kartInfo(MODUL, 'İşlem yapılacak kayıtlı zamanlı oto-mesaj bulunmuyor.')).catch(() => {});
        return true;
      }

      const basliklar = {
        durum: `${E.yenile} Görev Duraklat / Başlat`,
        test: `${E.bell} Test Gönderimi Yap`,
        sil: `${E.trash} Oto-Mesaj Görevi Sil`,
      };

      const secimMenu = new StringSelectMenuBuilder()
        .setCustomId(`otomesaj:gorev_sec:${secim}:${oturumId}`)
        .setPlaceholder('İşlem yapılacak görevi seç...')
        .addOptions(
          liste.map((g) => ({
            label: `${g.title || g.content.slice(0, 40)} (${g.intervalText})`.slice(0, 100),
            description: `${g.active ? 'Aktif' : 'Duraklatıldı'} • ${g.content.slice(0, 60)}`.slice(0, 100),
            value: g.id,
            emoji: g.active ? E.onay : E.red,
          })),
        );

      const geri = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`otomesaj:geri:${oturumId}`)
          .setLabel('Ana Menüye Dön')
          .setEmoji(E.cikis)
          .setStyle(ButtonStyle.Secondary),
      );

      await i.update({
        components: [
          ui.kart({
            baslik: basliklar[secim],
            giris: 'Aşağıdaki listeden ilgili zamanlı mesaj görevini seç.',
            altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
            bilesenSatirlari: [new ActionRowBuilder().addComponents(secimMenu), geri],
          }),
        ],
        flags: V2,
      }).catch(() => {});
      return true;
    }
  }

  if (i.isStringSelectMenu() && aksiyon === 'gorev_sec') {
    const altIslem = parcalar[2];
    const gorevId = i.values[0];
    const liste = otoMesajlariGetir(i.guildId);
    const gorev = liste.find((g) => g.id === gorevId);

    if (!gorev) {
      await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
      return true;
    }

    if (altIslem === 'durum') {
      gorev.active = !gorev.active;
      if (gorev.active) gorev.nextRunAt = Date.now() + gorev.intervalMs;
      otoMesajlariKaydet(i.guildId, liste);
      await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
      return true;
    }

    if (altIslem === 'test') {
      await i.deferUpdate().catch(() => {});
      await zamanliMesajGonder(i.guild, { ...gorev, skipIfLastBot: false }).catch(() => {});
      await anaEtkilesim.editReply(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
      return true;
    }

    if (altIslem === 'sil') {
      const kalan = liste.filter((g) => g.id !== gorevId);
      otoMesajlariKaydet(i.guildId, kalan);
      await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
      return true;
    }
  }

  if (i.isModalSubmit() && aksiyon === 'modal') {
    const aralikMetni = i.fields.getTextInputValue('aralik').trim();
    const baslik = i.fields.getTextInputValue('baslik')?.trim() || null;
    const icerik = i.fields.getTextInputValue('icerik').trim();

    const aralikMs = sureCozumle(aralikMetni);
    if (!aralikMs || aralikMs < 5 * 60 * 1000 || aralikMs > 30 * 24 * 60 * 60 * 1000) {
      await i.reply(
        ui.kartErr(
          MODUL,
          'Geçersiz süre aralığı! En az `5m` (5 dakika), en fazla `30d` olacak şekilde gir (Örnek: `30m`, `2h`, `1d`).',
        ),
      ).catch(() => {});
      return true;
    }

    const yeniGorev = {
      id: Date.now().toString(36),
      channelId: durum.hedefKanal.id,
      intervalMs: aralikMs,
      intervalText: aralikMetni,
      title: baslik,
      content: icerik,
      asCard: durum.asCard,
      skipIfLastBot: durum.skipIfLastBot,
      active: true,
      nextRunAt: Date.now() + aralikMs,
      createdBy: i.user.id,
    };

    const liste = otoMesajlariGetir(i.guildId);
    liste.push(yeniGorev);
    otoMesajlariKaydet(i.guildId, liste);

    if (!i.deferred && !i.replied) {
      await i.deferUpdate().catch(() => {});
    }
    await anaEtkilesim.editReply(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
    return true;
  }

  return false;
}

module.exports = {
  category: 'yonetim',
  etkilesimOneki: 'otomesaj:',
  etkilesimIsle,
  otoMesajlariGetir,
  otoMesajlariKaydet,
  zamanliMesajGonder,
  data: new SlashCommandBuilder()
    .setName('otomesaj')
    .setDescription('Belirli kanala süreli otomatik mesaj gönderme panelini açar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addChannelOption((opt) =>
      opt
        .setName('kanal')
        .setDescription('Otomatik mesajın gönderileceği kanal')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
      );
    }

    const hedefKanal = etkilesim.options.getChannel('kanal') || etkilesim.channel;
    if (!hedefKanal || !hedefKanal.isTextBased()) {
      return etkilesim.reply(ui.kartErr(MODUL, 'Geçerli bir metin kanalı seçmelisin.'));
    }

    const durum = {
      hedefKanal,
      asCard: true,
      skipIfLastBot: true,
    };

    const oturumId = etkilesim.id;
    aktifOturumlar.set(oturumId, {
      userId: etkilesim.user.id,
      durum,
      anaEtkilesim: etkilesim,
    });

    setTimeout(() => {
      aktifOturumlar.delete(oturumId);
    }, 300_000);

    await etkilesim.reply(panelOlustur(etkilesim.guild, oturumId, durum));
  },
};
