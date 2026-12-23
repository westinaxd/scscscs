const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  StringSelectMenuBuilder,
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
const MODUL = 'Oto-Cevap';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

const ESLESME_ETIKETLERI = {
  tam: 'Tam Eşleşme',
  icerir: 'Mesaj İçinde Geçerse',
  baslar: 'Kelimeyle Başlarsa',
};

const aktifOturumlar = new Map();

function otoCevaplariGetir(guildId) {
  const veri = getConfig(guildId, 'auto_replies', { items: [] });
  return Array.isArray(veri?.items) ? veri.items : [];
}

function otoCevaplariKaydet(guildId, liste) {
  const mevcut = getConfig(guildId, 'auto_replies', {});
  setConfig(guildId, 'auto_replies', {
    ...mevcut,
    enabled: mevcut.enabled !== false,
    items: Array.isArray(liste) ? liste : [],
  });
}

function panelOlustur(guild, oturumId, durum, devreDisi = false) {
  const liste = otoCevaplariGetir(guild.id);

  const onizlemeMaddeleri =
    liste.length === 0
      ? ['• *Henüz eklenmiş bir oto-cevap veya özel komut bulunmuyor.*']
      : liste.slice(0, 12).map((k, idx) => {
          const tip = k.asCard ? 'V2 Kart' : 'Düz Metin';
          const mod = ESLESME_ETIKETLERI[k.matchType] || 'Tam Eşleşme';
          return `• \`${idx + 1}.\` **\`${k.trigger}\`** (${mod} • ${tip}) → ${k.response.slice(0, 45)}${k.response.length > 45 ? '...' : ''}`;
        });

  const modButonlari = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`otocevap:mod_degis:${oturumId}`)
      .setLabel(`Eşleşme: ${ESLESME_ETIKETLERI[durum.matchType]}`)
      .setEmoji(E.settings)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId(`otocevap:kart_toggle:${oturumId}`)
      .setLabel(durum.asCard ? 'Görünüm: V2 Kart' : 'Görünüm: Düz Metin')
      .setEmoji(E.info)
      .setStyle(durum.asCard ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  const islemMenu = new StringSelectMenuBuilder()
    .setCustomId(`otocevap:islem:${oturumId}`)
    .setPlaceholder('Yapmak istediğin oto-cevap işlemini seç...')
    .setDisabled(devreDisi)
    .addOptions([
      {
        label: 'Yeni Oto-Cevap / Özel Komut Ekle',
        description: 'Örn: sa -> as veya !site -> site linki',
        value: 'ekle',
        emoji: E.arti,
      },
      {
        label: 'Kayıtlı Oto-Cevap Sil',
        description: 'Mevcut tetikleyicilerden birini kaldırır',
        value: 'sil',
        emoji: E.trash,
      },
      {
        label: 'Tüm Listeyi Görüntüle',
        description: 'Sunucudaki tüm oto-cevap ve özel komutları detaylı gösterir',
        value: 'liste',
        emoji: E.liste,
      },
    ]);

  const kart = ui.kart({
    baslik: `${E.settings} ${guild.name} • Oto-Cevap & Özel Komut Sihirbazı`,
    giris:
      'Üyeler belirli kelimeler (`sa`, `ip ne`) veya özel komutlar (`!site`, `!dc`) yazdığında botun otomatik yanıt vermesini sağlar.\n**Değişkenler:** `{user}` • `{username}` • `{server}` • `{memberCount}`',
    bolumler: [
      {
        baslik: `${E.info} Yeni Eklenecek Kural Ayarı:`,
        cizgi: true,
        maddeler: [
          `• **Eşleşme Modu:** \`${ESLESME_ETIKETLERI[durum.matchType]}\` • **Cevap Türü:** \`${durum.asCard ? 'V2 Kart' : 'Düz Metin'}\``,
          `• **Kayıtlı Kural Sayısı:** \`${liste.length}\` / \`50\``,
        ],
      },
      {
        baslik: `${E.liste} Aktif Oto-Cevaplar:`,
        cizgi: true,
        maddeler: onizlemeMaddeleri,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    bilesenSatirlari: [modButonlari, new ActionRowBuilder().addComponents(islemMenu)],
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

async function etkilesimIsle(i) {
  if (!i.customId || !i.customId.startsWith('otocevap:')) return false;

  const parcalar = i.customId.split(':');
  const aksiyon = parcalar[1];
  const oturumId = parcalar[2];
  const oturum = aktifOturumlar.get(oturumId);

  if (!oturum || oturum.userId !== i.user.id) {
    if (i.isRepliable() && !i.replied && !i.deferred) {
      await i.reply(ui.kartErr(MODUL, 'Bu panelin süresi dolmuş. Lütfen `/otocevap` komutunu tekrar kullan.')).catch(() => {});
    }
    return true;
  }

  const { durum, anaEtkilesim } = oturum;

  if (i.isButton() && aksiyon === 'geri') {
    await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
    return true;
  }

  if (i.isButton() && aksiyon === 'mod_degis') {
    const sira = ['tam', 'icerir', 'baslar'];
    durum.matchType = sira[(sira.indexOf(durum.matchType) + 1) % sira.length];
    await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
    return true;
  }

  if (i.isButton() && aksiyon === 'kart_toggle') {
    durum.asCard = !durum.asCard;
    await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
    return true;
  }

  if (i.isStringSelectMenu() && aksiyon === 'islem') {
    const secim = i.values[0];

    if (secim === 'ekle') {
      const mevcut = otoCevaplariGetir(i.guildId);
      if (mevcut.length >= 50) {
        await i.reply(ui.kartErr(MODUL, 'Maksimum `50` adet oto-cevap ekleyebilirsin.')).catch(() => {});
        return true;
      }

      const modal = new ModalBuilder()
        .setCustomId(`otocevap:modal:${oturumId}`)
        .setTitle('Yeni Oto-Cevap / Özel Komut');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('tetikleyici')
            .setLabel('Tetikleyici Kelime veya Komut')
            .setPlaceholder('Örn: sa  veya  !site')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(60),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('cevap')
            .setLabel('Botun Vereceği Cevap')
            .setPlaceholder('Örn: Aleyküm selam {user}, hoş geldin!')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(1500),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('baslik')
            .setLabel('Kart Başlığı (Sadece V2 Kart Modunda)')
            .setPlaceholder('Örn: Resmi Web Sitemiz')
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setMaxLength(80),
        ),
      );

      await i.showModal(modal);
      return true;
    }

    if (secim === 'sil') {
      const liste = otoCevaplariGetir(i.guildId).slice(0, 25);
      if (liste.length === 0) {
        await i.reply(ui.kartInfo(MODUL, 'Silinecek herhangi bir oto-cevap kaydı bulunmuyor.')).catch(() => {});
        return true;
      }

      const silMenu = new StringSelectMenuBuilder()
        .setCustomId(`otocevap:sil_sec:${oturumId}`)
        .setPlaceholder('Silmek istediğin tetikleyiciyi seç...')
        .addOptions(
          liste.map((k) => ({
            label: k.trigger.slice(0, 100),
            description: `${ESLESME_ETIKETLERI[k.matchType] || 'Tam'} • ${k.response.slice(0, 60)}`.slice(0, 100),
            value: k.id,
            emoji: E.trash,
          })),
        );

      const geri = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`otocevap:geri:${oturumId}`)
          .setLabel('Ana Menüye Dön')
          .setEmoji(E.cikis)
          .setStyle(ButtonStyle.Secondary),
      );

      await i.update({
        components: [
          ui.kart({
            baslik: `${E.trash} Oto-Cevap Sil`,
            giris: 'Kaldırmak istediğin tetikleyiciyi aşağıdan seç.',
            altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
            bilesenSatirlari: [new ActionRowBuilder().addComponents(silMenu), geri],
          }),
        ],
        flags: V2,
      }).catch(() => {});
      return true;
    }

    if (secim === 'liste') {
      const liste = otoCevaplariGetir(i.guildId);
      const maddeler =
        liste.length === 0
          ? ['• *Kayıtlı kural yok.*']
          : liste.slice(0, 25).map(
              (k, idx) =>
                `• \`${idx + 1}.\` **\`${k.trigger}\`** [${ESLESME_ETIKETLERI[k.matchType] || 'Tam'} | ${k.asCard ? 'V2 Kart' : 'Metin'}] → ${k.response.slice(0, 80)}`,
            );

      const geri = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`otocevap:geri:${oturumId}`)
          .setLabel('Ana Menüye Dön')
          .setEmoji(E.cikis)
          .setStyle(ButtonStyle.Secondary),
      );

      await i.update({
        components: [
          ui.kart({
            baslik: `${E.liste} Tüm Oto-Cevap & Özel Komutlar (${liste.length})`,
            giris: 'Sunucuda tanımlı tüm tetikleyicilerin listesi:',
            bolumler: [
              {
                baslik: `${E.info} Kayıtlar:`,
                cizgi: true,
                maddeler,
              },
            ],
            altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
            bilesenSatirlari: [geri],
          }),
        ],
        flags: V2,
      }).catch(() => {});
      return true;
    }
  }

  if (i.isStringSelectMenu() && aksiyon === 'sil_sec') {
    const id = i.values[0];
    const kalan = otoCevaplariGetir(i.guildId).filter((k) => k.id !== id);
    otoCevaplariKaydet(i.guildId, kalan);
    await i.update(panelOlustur(i.guild, oturumId, durum)).catch(() => {});
    return true;
  }

  if (i.isModalSubmit() && aksiyon === 'modal') {
    const tetikleyici = i.fields.getTextInputValue('tetikleyici').trim().toLowerCase();
    const cevap = i.fields.getTextInputValue('cevap').trim();
    const baslik = i.fields.getTextInputValue('baslik')?.trim() || null;

    const guncel = otoCevaplariGetir(i.guildId).filter((k) => k.trigger !== tetikleyici);
    guncel.push({
      id: Date.now().toString(36),
      trigger: tetikleyici,
      response: cevap,
      title: baslik,
      matchType: durum.matchType,
      asCard: durum.asCard,
      createdBy: i.user.id,
    });

    otoCevaplariKaydet(i.guildId, guncel);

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
  etkilesimOneki: 'otocevap:',
  etkilesimIsle,
  otoCevaplariGetir,
  data: new SlashCommandBuilder()
    .setName('otocevap')
    .setDescription('Oto-cevap (sa -> as) ve özel komut (!site vb.) yönetim panelini açar')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(etkilesim) {
    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu kullanmak için **Sunucuyu Yönet** yetkisine sahip olmalısın.'),
      );
    }

    const durum = {
      matchType: 'tam',
      asCard: false,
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
