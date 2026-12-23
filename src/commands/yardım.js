// src/commands/yardım.js
const fs = require('node:fs');
const path = require('node:path');
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ApplicationCommandOptionType,
  Team,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = ui.V2_FLAG || MessageFlags.IsComponentsV2;
const SAYFA_KARAKTER_LIMITI = 1950;
const SAYFA_KOMUT_LIMITI = 20;
const VARSAYILAN_BOT_ID = '1577444896443334736';

const KATEGORI_SIRASI = [
  'kayit',
  'moderasyon',
  'ticket',
  'tempvoice',
  'kullanici',
  'topluluk',
  'sistem',
  'sahip',
];

const KATEGORI_META = {
  kayit: {
    etiket: 'Kayıt',
    aciklama: 'Kayıt kurulumu, üye kayıt, isim geçmişi ve yetkili istatistikleri',
    emoji: E.modFormat,
  },
  moderasyon: {
    etiket: 'Moderasyon & Yönetim',
    aciklama: 'Ban, Mute, Jail, Uyarı, Sicil, AutoMod ve sunucu yönetimi',
    emoji: E.destekrol,
  },
  ticket: {
    etiket: 'Ticket & Destek Sistemi',
    aciklama: 'Destek talebi kurulumu ve kanal yönetimi',
    emoji: E.ticket,
  },
  tempvoice: {
    etiket: 'Özel Ses Odaları (TempVoice)',
    aciklama: 'Geçici ses odaları ve canlı kontrol paneli',
    emoji: E.ses,
  },
  kullanici: {
    etiket: 'Kullanıcı & Profil Araçları',
    aciklama: 'Avatar, banner ve üye bilgi komutları',
    emoji: E.member,
  },
  topluluk: {
    etiket: 'Topluluk & Etkinlik',
    aciklama: 'Çekiliş ve sunucu etkileşim sistemleri',
    emoji: E.cekilis,
  },
  sistem: {
    etiket: 'Sistem & Genel Komutlar',
    aciklama: 'Bot durumu, emoji, gecikme, davet ve genel araçlar',
    emoji: E.botserver,
  },
  sahip: {
    etiket: 'Sahip Komutları',
    aciklama: 'Yalnızca bot sahibine özel yönetim ve bakım komutları',
    emoji: E.key,
  },
};

const komutCache = {
  normal: null,
  sahip: null,
};

function davetUrlOlustur(client) {
  const botId = client?.user?.id || VARSAYILAN_BOT_ID;
  return `https://discord.com/oauth2/authorize?client_id=${botId}&permissions=8&integration_type=0&scope=bot+applications.commands`;
}

function sahipKategorisiMi(komut) {
  const kat = String(komut?.category || '').trim().toLowerCase();
  return kat === 'sahip' || kat === 'owner' || komut?.ownerOnly === true;
}

async function botSahibiMi(client, userId) {
  if (!userId) return false;

  const ownerIds = [process.env.OWNER_ID, process.env.BOT_OWNER_ID]
    .filter(Boolean)
    .flatMap((v) => v.split(',').map((s) => s.trim()))
    .filter(Boolean);

  if (ownerIds.includes(String(userId))) return true;

  try {
    if (!client?.application?.owner) {
      await client?.application?.fetch();
    }
    const sahip = client?.application?.owner;
    if (sahip instanceof Team) {
      return sahip.ownerId === userId || sahip.members?.has(userId);
    }
    if (sahip?.id) {
      return sahip.id === userId;
    }
  } catch {
    // owner bilgisi alınamazsa false
  }

  return false;
}

function komutIdHaritasiGetir(client, guild) {
  const harita = new Map();

  if (client?.application?.commands?.cache) {
    for (const cmd of client.application.commands.cache.values()) {
      if (cmd?.name && cmd?.id) harita.set(cmd.name, cmd.id);
    }
  }

  if (guild?.commands?.cache) {
    for (const cmd of guild.commands.cache.values()) {
      if (cmd?.name && cmd?.id) harita.set(cmd.name, cmd.id);
    }
  }

  return harita;
}

function komutEtiketi(kayit, idHarita, parametreGoster = false) {
  const id = idHarita.get(kayit.anaAd);
  const param = parametreGoster && kayit.paramMetni ? ` \`${kayit.paramMetni}\`` : '';
  if (id) {
    return `</${kayit.tamYol}:${id}>${param}`;
  }
  return `\`/${kayit.tamYol}${parametreGoster && kayit.paramMetni ? ` ${kayit.paramMetni}` : ''}\``;
}

function kategoriBelirle(komutAdi, ozelKategori) {
  const norm = String(ozelKategori || '').trim().toLowerCase();
  if (norm === 'sahip' || norm === 'owner') return 'sahip';
  if (norm && KATEGORI_META[norm]) return norm;

  const ad = komutAdi.toLocaleLowerCase('tr');
  if (['kayıt', 'kayit', 'isimler'].some((k) => ad.includes(k))) return 'kayit';
  if (ad.includes('ticket')) return 'ticket';
  if (ad.includes('voice') || ad.includes('ses')) return 'tempvoice';
  if (ad.includes('cekilis')) return 'topluluk';
  if (['avatar', 'banner', 'profil', 'userinfo', 'kullanici', 'rolbilgi'].some((k) => ad.includes(k))) {
    return 'kullanici';
  }
  if (
    ['temizle', 'sil', 'ban', 'kick', 'mute', 'jail', 'sicil', 'uyar', 'mod', 'kanal', 'automod', 'hosgeldin'].some((k) =>
      ad.includes(k),
    )
  ) {
    return 'moderasyon';
  }
  return 'sistem';
}

function komutlariOtomatikCek(sahipGorunumu = false) {
  const cacheKey = sahipGorunumu ? 'sahip' : 'normal';
  if (komutCache[cacheKey]) return komutCache[cacheKey];

  const klasor = __dirname;
  const dosyalar = fs.readdirSync(klasor).filter((f) => f.endsWith('.js'));

  const gruplar = {};
  const tumListe = [];
  let toplamGiris = 0;
  let gorunenDosyaSayisi = 0;

  for (const dosya of dosyalar) {
    let komut;
    try {
      komut = require(path.join(klasor, dosya));
    } catch {
      continue;
    }

    if (!komut?.data?.toJSON) continue;
    if (komut.hidden === true) continue;
    const json = komut.data.toJSON();
    const sahipKomutu = sahipKategorisiMi(komut);

    if (sahipKomutu && !sahipGorunumu) continue;

    gorunenDosyaSayisi++;
    const katAnahtar = kategoriBelirle(json.name, komut.category);
    const meta = KATEGORI_META[katAnahtar] || KATEGORI_META.sistem;

    if (!gruplar[katAnahtar]) {
      gruplar[katAnahtar] = {
        ...meta,
        anahtar: katAnahtar,
        komutlar: [],
      };
    }

    const secenekler = json.options || [];
    const altKomutlar = secenekler.filter((o) => o.type === ApplicationCommandOptionType.Subcommand);
    const altGruplar = secenekler.filter((o) => o.type === ApplicationCommandOptionType.SubcommandGroup);

    const ekle = (anaAd, tamYol, paramMetni, bilgi) => {
      const kisaAd = `/${tamYol}`;
      const ad = `${kisaAd}${paramMetni ? ` ${paramMetni}` : ''}`;
      const kayit = { anaAd, tamYol, paramMetni, ad, kisaAd, bilgi, kategori: meta.etiket, emoji: meta.emoji };
      gruplar[katAnahtar].komutlar.push(kayit);
      tumListe.push(kayit);
      toplamGiris++;
    };

    if (altKomutlar.length || altGruplar.length) {
      for (const alt of altKomutlar) {
        const paramMetni = (alt.options || [])
          .map((p) => (p.required ? `<${p.name}>` : `[${p.name}]`))
          .join(' ');
        ekle(json.name, `${json.name} ${alt.name}`, paramMetni, alt.description || json.description || 'Açıklama yok.');
      }

      for (const grup of altGruplar) {
        for (const alt of grup.options || []) {
          ekle(json.name, `${json.name} ${grup.name} ${alt.name}`, '', alt.description || json.description || 'Açıklama yok.');
        }
      }
    } else {
      const paramMetni = secenekler
        .map((p) => (p.required ? `<${p.name}>` : `[${p.name}]`))
        .join(' ');
      ekle(json.name, json.name, paramMetni, json.description || 'Açıklama yok.');
    }
  }

  const siraliKategoriler = Object.values(gruplar).sort((a, b) => {
    const idxA = KATEGORI_SIRASI.indexOf(a.anahtar);
    const idxB = KATEGORI_SIRASI.indexOf(b.anahtar);
    return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
  });

  const sonuc = {
    gruplar,
    siraliKategoriler,
    tumListe,
    toplamGiris,
    dosyaSayisi: gorunenDosyaSayisi,
  };

  komutCache[cacheKey] = sonuc;
  return sonuc;
}

function komutSayfalariOlustur(siraliKategoriler, idHarita) {
  const sayfalar = [];
  let aktifSayfa = [];
  let aktifUzunluk = 0;
  let aktifKomutSayisi = 0;

  for (const kat of siraliKategoriler) {
    let aktifBolum = null;
    let bolunduMu = false;

    for (const k of kat.komutlar) {
      const satir = `• ${komutEtiketi(k, idHarita, true)} — ${k.bilgi}`;
      const baslikMetni = `${kat.emoji} ${kat.etiket} (${kat.komutlar.length})${bolunduMu ? ' *(devam)*' : ''}`;
      const eklenecekUzunluk = satir.length + (aktifBolum ? 1 : baslikMetni.length + 8);

      const sayfaDolu =
        aktifSayfa.length > 0 &&
        (aktifUzunluk + eklenecekUzunluk > SAYFA_KARAKTER_LIMITI ||
          aktifKomutSayisi >= SAYFA_KOMUT_LIMITI);

      if (sayfaDolu) {
        sayfalar.push(aktifSayfa);
        aktifSayfa = [];
        aktifUzunluk = 0;
        aktifKomutSayisi = 0;
        aktifBolum = null;
        bolunduMu = true;
      }

      if (!aktifBolum) {
        const guncelBaslik = `${kat.emoji} ${kat.etiket} (${kat.komutlar.length})${bolunduMu ? ' *(devam)*' : ''}`;
        aktifBolum = {
          baslik: guncelBaslik,
          cizgi: aktifSayfa.length > 0,
          maddeler: [],
        };
        aktifSayfa.push(aktifBolum);
        aktifUzunluk += guncelBaslik.length + 8;
      }

      aktifBolum.maddeler.push(satir);
      aktifUzunluk += satir.length + 1;
      aktifKomutSayisi++;
    }
  }

  if (aktifSayfa.length > 0) {
    sayfalar.push(aktifSayfa);
  }

  return sayfalar;
}

function duzListeSayfalariOlustur(liste, baslikEtiketi, idHarita) {
  const sayfalar = [];
  for (let i = 0; i < liste.length; i += SAYFA_KOMUT_LIMITI) {
    const dilim = liste.slice(i, i + SAYFA_KOMUT_LIMITI);
    sayfalar.push([
      {
        baslik: `${E.liste} ${baslikEtiketi} (${liste.length})`,
        cizgi: true,
        maddeler: dilim.map((k) => `• ${k.emoji} ${komutEtiketi(k, idHarita, true)} — ${k.bilgi}`),
      },
    ]);
  }
  return sayfalar;
}

function gorunumOlustur(etkilesim, durum, devreDisi = false) {
  const client = etkilesim.client;
  const sahipGorunumu = Boolean(durum.sahipGorunumu);
  const idHarita = komutIdHaritasiGetir(client, etkilesim.guild);
  const { gruplar, siraliKategoriler, tumListe, toplamGiris, dosyaSayisi } =
    komutlariOtomatikCek(sahipGorunumu);
  const { secilen, sayfa = 0, arama } = durum;

  const sunucuSayisi = client?.guilds?.cache?.size ?? 0;
  const kullaniciSayisi =
    client?.guilds?.cache?.reduce((toplam, g) => toplam + (g.memberCount || 0), 0) ?? 0;
  const wsPing = Number(client?.ws?.ping);
  const anlikGecikme = Math.max(1, Date.now() - etkilesim.createdTimestamp);
  const ping = Number.isFinite(wsPing) && wsPing >= 0
    ? `${Math.round(wsPing)}ms`
    : `${anlikGecikme}ms`;

  const altBilgi = `${ui.BRAND.footer} • Yardım • ${dosyaSayisi} Komut (${toplamGiris} İşlev)`;
  let baslik = `${E.weston} ${client.user?.username || ui.BRAND.name} • Komut & Yardım Merkezi`;
  let giris = `Komutların üzerine **tıklayarak doğrudan kullanabilir**, menüden kategori seçebilir veya **Komut Ara** ile hızlı arama yapabilirsin.`;
  let bolumler = [];
  let toplamSayfa = 1;
  let gecerliSayfa = 0;

  if (secilen === 'tumu') {
    const sayfalar = komutSayfalariOlustur(siraliKategoriler, idHarita);
    toplamSayfa = Math.max(1, sayfalar.length);
    gecerliSayfa = Math.min(Math.max(0, sayfa), toplamSayfa - 1);
    bolumler = sayfalar[gecerliSayfa] || [];

    baslik = `${E.list} Tüm Komutlar • Sayfa ${gecerliSayfa + 1}/${toplamSayfa}`;
    giris = `Sistemde aktif **${dosyaSayisi}** komut dosyası ve **${toplamGiris}** işlev bulunuyor.`;
  } else if (secilen === 'arama') {
    const aranan = (arama || '').toLocaleLowerCase('tr');
    const eslesenler = tumListe.filter(
      (k) =>
        k.ad.toLocaleLowerCase('tr').includes(aranan) ||
        k.bilgi.toLocaleLowerCase('tr').includes(aranan),
    );

    if (eslesenler.length > 0) {
      const sayfalar = duzListeSayfalariOlustur(eslesenler, 'Eşleşen Komutlar', idHarita);
      toplamSayfa = Math.max(1, sayfalar.length);
      gecerliSayfa = Math.min(Math.max(0, sayfa), toplamSayfa - 1);
      bolumler = sayfalar[gecerliSayfa] || [];
      giris = `**"${arama}"** aramasıyla eşleşen **${eslesenler.length}** komut bulundu.`;
    } else {
      giris = `**"${arama}"** kelimesiyle eşleşen hiçbir komut bulunamadı.`;
    }

    baslik = `${E.search} Arama Sonuçları: "${arama}"`;
  } else if (secilen && secilen !== 'ana_sayfa' && gruplar[secilen]) {
    const kat = gruplar[secilen];
    const sayfalar = komutSayfalariOlustur([kat], idHarita);
    toplamSayfa = Math.max(1, sayfalar.length);
    gecerliSayfa = Math.min(Math.max(0, sayfa), toplamSayfa - 1);
    bolumler = sayfalar[gecerliSayfa] || [];

    baslik = `${kat.emoji} ${kat.etiket}${toplamSayfa > 1 ? ` • Sayfa ${gecerliSayfa + 1}/${toplamSayfa}` : ''}`;
    giris = kat.aciklama;
  } else {
    bolumler = [
      {
        cizgi: true,
        maddeler: [
          `${E.botserver} **Sunucu:** \`${sunucuSayisi.toLocaleString('tr-TR')}\`  •  ${E.member} **Kullanıcı:** \`${kullaniciSayisi.toLocaleString('tr-TR')}\`  •  ${E.gecikme} **Gecikme:** \`${ping}\``,
        ],
      },
      ...siraliKategoriler.map((kat) => {
        const kisaKomutlar = kat.komutlar
          .slice(0, 6)
          .map((k) => komutEtiketi(k, idHarita, false))
          .join(' • ');
        const kalan = kat.komutlar.length > 6 ? ` *(+${kat.komutlar.length - 6})*` : '';

        return {
          baslik: `${kat.emoji} ${kat.etiket} (${kat.komutlar.length})`,
          cizgi: true,
          maddeler: [
            `• *${kat.aciklama}*`,
            `• ${kisaKomutlar}${kalan}`,
          ],
        };
      }),
    ];
  }

  durum.sayfa = gecerliSayfa;

  const menuSecenekleri = [
    {
      label: 'Ana Sayfa (Genel Bakış)',
      description: 'Tüm modüllerin özet görünümüne dön',
      value: 'ana_sayfa',
      emoji: E.genel,
      default: secilen === 'ana_sayfa',
    },
    ...siraliKategoriler.map((kat) => ({
      label: kat.etiket.slice(0, 100),
      description: `${kat.komutlar.length} komut • ${kat.aciklama}`.slice(0, 100),
      value: kat.anahtar,
      emoji: kat.emoji,
      default: secilen === kat.anahtar,
    })),
  ];

  const menu = new StringSelectMenuBuilder()
    .setCustomId('yardim:kategori')
    .setPlaceholder(
      toplamSayfa > 1
        ? `Sayfa ${gecerliSayfa + 1}/${toplamSayfa} • Kategori değiştir...`
        : 'İncelemek istediğin kategoriyi seç...',
    )
    .setDisabled(devreDisi)
    .addOptions(menuSecenekleri.slice(0, 25));

  const satir1Butonlar = [
    new ButtonBuilder()
      .setCustomId('yardim:ana_sayfa')
      .setLabel('Ana Sayfa')
      .setEmoji(E.genel)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi || secilen === 'ana_sayfa'),
    new ButtonBuilder()
      .setCustomId('yardim:tumu')
      .setLabel('Tüm Komutlar')
      .setEmoji(E.list)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi || secilen === 'tumu'),
    new ButtonBuilder()
      .setCustomId('yardim:ara_modal')
      .setLabel('Komut Ara')
      .setEmoji(E.search)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setLabel('Davet Et')
      .setEmoji(E.link)
      .setStyle(ButtonStyle.Link)
      .setURL(davetUrlOlustur(client)),
  ];

  const bilesenSatirlari = [
    new ActionRowBuilder().addComponents(menu),
    new ActionRowBuilder().addComponents(satir1Butonlar),
  ];

  if (toplamSayfa > 1) {
    const sayfaButonlari = [
      new ButtonBuilder()
        .setCustomId('yardim:onceki')
        .setLabel('Önceki Sayfa')
        .setEmoji(E.cikis)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi || gecerliSayfa === 0),
      new ButtonBuilder()
        .setCustomId('yardim:sayfa_gosterge')
        .setLabel(`Sayfa ${gecerliSayfa + 1} / ${toplamSayfa}`)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true),
      new ButtonBuilder()
        .setCustomId('yardim:sonraki')
        .setLabel('Sonraki Sayfa')
        .setEmoji(E.giris)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi || gecerliSayfa >= toplamSayfa - 1),
    ];
    bilesenSatirlari.push(new ActionRowBuilder().addComponents(sayfaButonlari));
  }

  const kart = ui.kart({
    baslik,
    giris,
    client,
    renk: ui.BRAND.color,
    bolumler,
    altBilgi,
    bilesenSatirlari,
  });

  return {
    components: [kart],
    flags: V2,
  };
}

module.exports = {
  category: 'sistem',
  data: new SlashCommandBuilder()
    .setName('yardım')
    .setDescription(`${ui.BRAND.name} botunun komutlarını kategorilere göre listeler ve arama sunar`),

  async execute(etkilesim) {
    const sahipGorunumu = await botSahibiMi(etkilesim.client, etkilesim.user.id);

    if (etkilesim.client?.application?.commands && etkilesim.client.application.commands.cache.size === 0) {
      await etkilesim.client.application.commands.fetch().catch(() => {});
    }
    if (etkilesim.guild?.commands && etkilesim.guild.commands.cache.size === 0) {
      await etkilesim.guild.commands.fetch().catch(() => {});
    }

    const durum = {
      secilen: 'ana_sayfa',
      sayfa: 0,
      arama: '',
      sahipGorunumu,
    };

    const mesaj = await etkilesim.reply({
      ...gorunumOlustur(etkilesim, durum),
      fetchReply: true,
    });

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) =>
        i.message.id === mesaj.id &&
        i.customId.startsWith('yardim:') &&
        i.user.id === etkilesim.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.isStringSelectMenu()) {
          const secilenDeger = i.values[0];
          if (secilenDeger === 'sahip' && !durum.sahipGorunumu) {
            return await i.reply(
              ui.kartErr('Yardım', 'Bu kategori yalnızca **bot sahibine** açıktır.', true),
            );
          }
          durum.secilen = secilenDeger;
          durum.sayfa = 0;
          return await i.update(gorunumOlustur(etkilesim, durum));
        }

        if (i.customId === 'yardim:ana_sayfa') {
          durum.secilen = 'ana_sayfa';
          durum.sayfa = 0;
          return await i.update(gorunumOlustur(etkilesim, durum));
        }

        if (i.customId === 'yardim:tumu') {
          durum.secilen = 'tumu';
          durum.sayfa = 0;
          return await i.update(gorunumOlustur(etkilesim, durum));
        }

        if (i.customId === 'yardim:onceki') {
          durum.sayfa = Math.max(0, durum.sayfa - 1);
          return await i.update(gorunumOlustur(etkilesim, durum));
        }

        if (i.customId === 'yardim:sonraki') {
          durum.sayfa++;
          return await i.update(gorunumOlustur(etkilesim, durum));
        }

        if (i.customId === 'yardim:ara_modal') {
          const modalId = `yardim:ara:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Komut Ara')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sorgu')
                  .setLabel('Aranacak komut adı veya anahtar kelime')
                  .setStyle(TextInputStyle.Short)
                  .setPlaceholder('Örn: kayıt, jail, sicil, ticket...')
                  .setMaxLength(50)
                  .setRequired(true),
              ),
            );

          await i.showModal(modal);
          const yanit = await i
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
              time: 60_000,
            })
            .catch(() => null);

          if (!yanit) return;
          durum.secilen = 'arama';
          durum.sayfa = 0;
          durum.arama = yanit.fields.getTextInputValue('sorgu').trim();
          return await yanit.update(gorunumOlustur(etkilesim, durum));
        }
      } catch (err) {
        console.error('[yardim] etkileşim hatası:', err);
      }
    });

    toplayici.on('end', () => {
      etkilesim.editReply(gorunumOlustur(etkilesim, durum, true)).catch(() => {});
    });
  },
};
