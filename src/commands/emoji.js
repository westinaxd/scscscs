// src/commands/emoji.js
const fs = require('node:fs');
const path = require('node:path');
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Emoji';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;
const uiJsFile = path.join(__dirname, '..', 'ui.js');

function ownerMi(userId) {
  const ownerIds = [process.env.OWNER_ID, process.env.BOT_OWNER_ID]
    .filter(Boolean)
    .flatMap((v) => v.split(',').map((s) => s.trim()))
    .filter(Boolean);

  return ownerIds.includes(String(userId));
}

function guvenliEmojiAdi(hamAd, varsayilan = 'emoji') {
  const temiz = String(hamAd || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  const sonuc = temiz.length >= 2 ? temiz.slice(0, 32) : varsayilan;
  return sonuc.padEnd(2, '_').slice(0, 32);
}

function cokluAdUret(tabanAd, index) {
  const temizTaban = guvenliEmojiAdi(tabanAd, 'emoji');
  if (index === 0) return temizTaban;
  const ek = `_${index + 1}`;
  return `${temizTaban.slice(0, Math.max(2, 32 - ek.length))}${ek}`;
}

function ozelAdlariAyikla(ozelAd) {
  const ham = String(ozelAd || '').trim();
  if (!ham) return [];

  if (!ham.includes(',')) {
    return [ham];
  }

  return ham
    .split(',')
    .map((parca) => parca.trim())
    .filter(Boolean);
}

function anahtarAdiUret(hamAd, mevcutAnahtarlar) {
  let temiz = String(hamAd || '')
    .toLowerCase()
    .replace(/^w_/, '')
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase())
    .replace(/[^a-zA-Z0-9_]/g, '');

  if (!temiz || /^[0-9]/.test(temiz)) {
    temiz = `emoji_${temiz || 'yeni'}`;
  }

  if (!mevcutAnahtarlar.has(temiz)) {
    return temiz;
  }

  let sayac = 2;
  while (mevcutAnahtarlar.has(`${temiz}_${sayac}`)) {
    sayac += 1;
  }
  return `${temiz}_${sayac}`;
}

function unicodeEmojiMi(parca) {
  if (!parca || /^[a-zA-Z0-9_:#<>/-]+$/.test(parca)) return false;
  try {
    return /\p{Extended_Pictographic}/u.test(parca);
  } catch {
    return false;
  }
}

function gorselUrlMi(hamUrl) {
  const temiz = String(hamUrl || '').trim().replace(/[)>.,]+$/, '');
  if (!/^https?:\/\//i.test(temiz)) return false;

  try {
    const parsed = new URL(temiz);
    const pathname = parsed.pathname.toLowerCase();
    const uzantiUygun = /\.(?:png|jpe?g|webp|gif)$/.test(pathname);
    const cdnUygun =
      (parsed.hostname.includes('discordapp.com') || parsed.hostname.includes('discord.com')) &&
      (pathname.includes('/emojis/') ||
        pathname.includes('/attachments/') ||
        pathname.includes('/avatars/') ||
        parsed.searchParams.has('format') ||
        parsed.searchParams.has('animated'));

    return uzantiUygun || cdnUygun;
  } catch {
    return false;
  }
}

function metindenEmojileriAyikla(girdi, ozelAd = '') {
  const bulunanlar = [];
  const gorulenAnahtar = new Set();

  // 1) <:isim:123456789> veya <a:isim:123456789>
  const customRegex = /<(a?):([a-zA-Z0-9_]{2,32}):(\d{17,22})>/g;
  let match;
  while ((match = customRegex.exec(girdi)) !== null) {
    const animated = match[1] === 'a';
    const ad = guvenliEmojiAdi(match[2], `emoji_${match[3].slice(-4)}`);
    const id = match[3];
    const ext = animated ? 'gif' : 'png';
    const url = `https://cdn.discordapp.com/emojis/${id}.${ext}?size=128`;
    const key = `custom:${id}`;

    if (!gorulenAnahtar.has(key)) {
      gorulenAnahtar.add(key);
      bulunanlar.push({
        type: 'custom',
        key,
        name: ad,
        id,
        animated,
        tag: `<${animated ? 'a' : ''}:${ad}:${id}>`,
        url,
      });
    }
  }

  // 2) Doğrudan resim / görsel URL'leri
  const urlRegex = /https?:\/\/[^\s<>()]+/gi;
  const hamUrller = girdi.match(urlRegex) || [];
  let urlSayac = 0;
  for (const ham of hamUrller) {
    const temizUrl = ham.replace(/[)>.,]+$/, '');
    if (!gorselUrlMi(temizUrl)) continue;

    const key = `url:${temizUrl}`;
    if (!gorulenAnahtar.has(key)) {
      gorulenAnahtar.add(key);
      const parsedUrl = new URL(temizUrl);
      const formatParam = (parsedUrl.searchParams.get('format') || '').toLowerCase();
      const animatedQuery = parsedUrl.searchParams.get('animated') === 'true';

      let finalUrl = temizUrl;
      if (animatedQuery && parsedUrl.hostname.includes('discordapp.com')) {
        finalUrl = `${parsedUrl.origin}${parsedUrl.pathname.replace(/\.webp$/i, '.gif')}${parsedUrl.search}`;
      }

      const dosyaAdi = path.basename(
        parsedUrl.pathname,
        path.extname(parsedUrl.pathname),
      );
      const ad = guvenliEmojiAdi(dosyaAdi, `custom_${urlSayac + 1}`);
      const animated =
        animatedQuery ||
        formatParam === 'gif' ||
        finalUrl.toLowerCase().includes('.gif');

      bulunanlar.push({
        type: 'url',
        key,
        name: ad,
        id: null,
        animated,
        tag: ad,
        url: finalUrl,
      });
      urlSayac += 1;
    }
  }

  // 3) Unicode emojiler
  const temizMetin = girdi.replace(customRegex, ' ').replace(urlRegex, ' ');
  const segmenter =
    typeof Intl !== 'undefined' && Intl.Segmenter
      ? new Intl.Segmenter('tr', { granularity: 'grapheme' })
      : null;

  const parcalar = segmenter
    ? Array.from(segmenter.segment(temizMetin), (s) => s.segment.trim()).filter(Boolean)
    : temizMetin.split(/\s+/).filter(Boolean);

  let uIdx = 1;
  for (const parca of parcalar) {
    if (!unicodeEmojiMi(parca)) continue;
    const key = `unicode:${parca}`;
    if (!gorulenAnahtar.has(key)) {
      gorulenAnahtar.add(key);
      bulunanlar.push({
        type: 'unicode',
        key,
        name: `emoji_${uIdx++}`,
        id: null,
        animated: false,
        tag: parca,
        url: parca,
      });
    }
  }

  const ozelAdListesi = ozelAdlariAyikla(ozelAd);
  if (ozelAdListesi.length === 1) {
    const tekAd = ozelAdListesi[0];
    return bulunanlar.map((aday, idx) => ({
      ...aday,
      name: cokluAdUret(tekAd, idx),
    }));
  }

  if (ozelAdListesi.length > 1) {
    return bulunanlar.map((aday, idx) => ({
      ...aday,
      name: ozelAdListesi[idx] ? guvenliEmojiAdi(ozelAdListesi[idx], aday.name) : aday.name,
    }));
  }

  return bulunanlar;
}

async function gorseliDataUriYap(url, forceGif = false) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Görsel indirilemedi (HTTP ${res.status})`);
  }

  const contentTypeHeader = (res.headers.get('content-type') || '').toLowerCase();
  const arrayBuffer = await res.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString('base64');

  let mime = 'image/png';
  if (forceGif || contentTypeHeader.includes('gif') || url.toLowerCase().includes('.gif')) {
    mime = 'image/gif';
  } else if (contentTypeHeader.includes('jpeg') || contentTypeHeader.includes('jpg')) {
    mime = 'image/jpeg';
  } else if (contentTypeHeader.includes('webp')) {
    mime = 'image/webp';
  }

  return `data:${mime};base64,${base64}`;
}

async function uygulamaEmojisineYukle({ clientId, token, name, imageUrl, animated }) {
  const dataUri = await gorseliDataUriYap(imageUrl, Boolean(animated));
  const res = await fetch(`https://discord.com/api/v10/applications/${clientId}/emojis`, {
    method: 'POST',
    headers: {
      Authorization: `Bot ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      image: dataUri,
    }),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Portal HTTP ${res.status}: ${text.slice(0, 200)}`);
  }

  const data = JSON.parse(text);
  const isAnimated = Boolean(data.animated);
  const emojiAd = data.name || name;
  return {
    id: data.id,
    name: emojiAd,
    animated: isAnimated,
    tag: `<${isAnimated ? 'a' : ''}:${emojiAd}:${data.id}>`,
  };
}

function uiEmojisBlogunaEkle(yuklenenPortalEmojileri) {
  if (!fs.existsSync(uiJsFile)) return [];

  let mevcutIcerik = fs.readFileSync(uiJsFile, 'utf8');
  const blokRegex = /(const\s+EMOJIS\s*=\s*\{)([\s\S]*?)(\n\};)/;
  const match = mevcutIcerik.match(blokRegex);
  if (!match) return [];

  const mevcutGovde = match[2];
  const mevcutAnahtarlar = new Set();
  const anahtarRegex = /^\s*([a-zA-Z0-9_]+)\s*:/gm;
  let kMatch;
  while ((kMatch = anahtarRegex.exec(mevcutGovde)) !== null) {
    mevcutAnahtarlar.add(kMatch[1]);
  }

  const eklenecekSatirlar = [];
  const eklenenKayitlar = [];

  for (const item of yuklenenPortalEmojileri) {
    const key = anahtarAdiUret(item.name, mevcutAnahtarlar);
    mevcutAnahtarlar.add(key);
    eklenecekSatirlar.push(`  ${key}: '${item.tag}',`);
    eklenenKayitlar.push({
      key,
      name: item.name,
      id: item.id,
      animated: item.animated,
      tag: item.tag,
    });
  }

  if (eklenecekSatirlar.length > 0) {
    const guncelGovde = `${mevcutGovde}\n${eklenecekSatirlar.join('\n')}`;
    mevcutIcerik = mevcutIcerik.replace(blokRegex, `$1${guncelGovde}$3`);
    fs.writeFileSync(uiJsFile, mevcutIcerik, 'utf8');
  }

  return eklenenKayitlar;
}

async function sunucuyaEmojileriYukle(guild, adaylar, userTag, client = null) {
  const eklenenler = [];
  const hataliOlanlar = [];

  for (const aday of adaylar) {
    try {
      const attachment =
        aday.type === 'unicode'
          ? aday.url
          : await gorseliDataUriYap(aday.url, Boolean(aday.animated));

      const kayit = await guild.emojis.create({
        attachment,
        name: aday.name,
        reason: `/emoji ekle komutu - İsteyen: ${userTag}`,
      });

      const isAnimated = Boolean(kayit.animated);
      const ext = isAnimated ? 'gif' : 'png';

      eklenenler.push({
        name: kayit.name,
        id: kayit.id,
        animated: isAnimated,
        tag: `<${isAnimated ? 'a' : ''}:${kayit.name}:${kayit.id}>`,
        url: `https://cdn.discordapp.com/emojis/${kayit.id}.${ext}`,
      });
    } catch (err) {
      hataliOlanlar.push(`• \`${aday.name}\` (${err.message || 'Yüklenemedi'})`);
    }
  }

  const sonEmoji = eklenenler.length > 0 ? eklenenler[eklenenler.length - 1] : null;
  const bolumler = [
    {
      baslik: `${E.onay} Sunucuya Eklenenler (${eklenenler.length})`,
      cizgi: true,
      maddeler: eklenenler.length
        ? eklenenler.map((e) => `• ${e.tag} \`${e.tag}\``)
        : ['• Hiçbir emoji eklenemedi.'],
    },
  ];

  if (sonEmoji) {
    bolumler.push({
      baslik: `${E.info} En Son Eklenen Emoji Kodu`,
      cizgi: true,
      maddeler: [`• ${sonEmoji.tag} \`${sonEmoji.tag}\``],
    });
  }

  if (hataliOlanlar.length > 0) {
    bolumler.push({
      baslik: `${E.red} Eklenemeyenler (${hataliOlanlar.length})`,
      cizgi: true,
      maddeler: hataliOlanlar,
    });
  }

  return ui.kart({
    baslik: `${E.arti} ${guild.name} • Sunucu Emoji Yükleme`,
    giris: `${E.liste} **İşlem Özeti:** \`${eklenenler.length}\` başarılı • \`${hataliOlanlar.length}\` hatalı`,
    gorselUrl: guild.iconURL({ extension: 'png', size: 256 }) || undefined,
    client,
    renk: eklenenler.length > 0 ? ui.BRAND.ok : ui.BRAND.err,
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });
}

async function sistemeEmojileriYukle(adaylar, client = null) {
  const token = process.env.TOKEN?.trim();
  const clientId = process.env.CLIENT_ID?.trim();
  if (!token || !clientId) {
    return ui.kart({
      baslik: `${E.red} Eksik Yapılandırma`,
      giris: '`.env` içinde `TOKEN` veya `CLIENT_ID` eksik.',
      client,
      renk: ui.BRAND.err,
      altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
    });
  }

  const gecerliAdaylar = adaylar.filter((a) => a.type !== 'unicode');
  const atlananUnicode = adaylar.filter((a) => a.type === 'unicode');

  const basariliPortal = [];
  const basarisizPortal = [];

  for (const item of gecerliAdaylar) {
    try {
      const portalEmoji = await uygulamaEmojisineYukle({
        clientId,
        token,
        name: item.name,
        imageUrl: item.url,
        animated: item.animated,
      });
      basariliPortal.push(portalEmoji);
    } catch (err) {
      basarisizPortal.push(`• \`${item.name}\` (${err.message})`);
    }
  }

  for (const u of atlananUnicode) {
    basarisizPortal.push(`• ${u.tag} (Unicode emojiler Developer Portal'a yüklenemez)`);
  }

  const eklenenUiSatirlari =
    basariliPortal.length > 0 ? uiEmojisBlogunaEkle(basariliPortal) : [];

  const sonEklenen =
    eklenenUiSatirlari.length > 0
      ? eklenenUiSatirlari[eklenenUiSatirlari.length - 1]
      : basariliPortal.length > 0
        ? basariliPortal[basariliPortal.length - 1]
        : null;

  const bolumler = [
    {
      baslik: `${E.onay} Developer Portal & src/ui.js Eklenenler (${eklenenUiSatirlari.length})`,
      cizgi: true,
      maddeler: eklenenUiSatirlari.length
        ? eklenenUiSatirlari.map((x) => `• ${x.tag} \`${x.tag}\` • \`E.${x.key}\``)
        : ['• Hiçbir emoji sisteme eklenemedi.'],
    },
  ];

  if (sonEklenen) {
    bolumler.push({
      baslik: `${E.info} En Son Eklenen Emoji Kodu`,
      cizgi: true,
      maddeler: [`• ${sonEklenen.tag} \`${sonEklenen.tag}\``],
    });
  }

  if (basarisizPortal.length > 0) {
    bolumler.push({
      baslik: `${E.red} Eklenemeyenler (${basarisizPortal.length})`,
      cizgi: true,
      maddeler: basarisizPortal,
    });
  }

  return ui.kart({
    baslik: `${E.settings} Sistem Emoji Yükleme Sonucu`,
    giris: `${E.liste} **Kayıt Durumu:** \`${eklenenUiSatirlari.length}\` emoji Portal & \`src/ui.js\` dosyasına eklendi.`,
    client,
    renk: eklenenUiSatirlari.length > 0 ? ui.BRAND.ok : ui.BRAND.err,
    bolumler,
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });
}

module.exports = {
  category: 'sistem',
  data: new SlashCommandBuilder()
    .setName('emoji')
    .setDescription('Yazdığın emojileri veya görsel linklerini ekler.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuildExpressions)
    .addSubcommand((sub) =>
      sub
        .setName('ekle')
        .setDescription('Özel emojileri, unicode emojileri veya görsel linklerini yükler.')
        .addStringOption((opt) =>
          opt
            .setName('emojiler')
            .setDescription('Eklenecek emojileri veya görsel linklerini yaz')
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName('ad')
            .setDescription('Emoji ad(lar)ı — virgülle ayırarak sırayla verebilirsin (örn: onay, red, kalp)')
            .setRequired(false),
        ),
    ),

  async execute(interaction) {
    const guild = interaction.guild;
    if (!guild) {
      return interaction.reply({
        ...ui.kartWarn(MODUL, 'Bu komut yalnızca sunucu içinde kullanılabilir.', true),
        flags: [GIZLI, V2],
      });
    }

    const isOwner = ownerMi(interaction.user.id);

    if (
      !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuildExpressions) &&
      !isOwner
    ) {
      return interaction.reply({
        ...ui.kartErr(
          MODUL,
          'Bu komutu kullanmak için **İfadeleri Yönet** yetkisine sahip olmalısın.',
          true,
        ),
        flags: [GIZLI, V2],
      });
    }

    const hamGirdi = interaction.options.getString('emojiler', true);
    const ozelAd = interaction.options.getString('ad') || '';
    const adaylar = metindenEmojileriAyikla(hamGirdi, ozelAd);

    if (!adaylar.length) {
      return interaction.reply({
        ...ui.kartWarn(
          MODUL,
          'Metin içinde eklenebilecek geçerli bir emoji veya görsel bağlantısı bulunamadı.',
          true,
        ),
        flags: [GIZLI, V2],
      });
    }

    // Normal yetkili ise doğrudan sunucuya yükle
    if (!isOwner) {
      await interaction.deferReply();
      const sonucKart = await sunucuyaEmojileriYukle(
        guild,
        adaylar,
        interaction.user.tag,
        interaction.client,
      );
      return interaction.editReply({ components: [sonucKart], flags: V2 });
    }

    // Bot sahibi ise hedef seçme menüsü göster (Sunucuya Ekle / Sisteme Ekle)
    const onizleme = adaylar
      .slice(0, 15)
      .map((a) => (a.type === 'custom' ? `${a.tag} (\`${a.name}\`)` : `\`${a.name}\``))
      .join(', ');

    const hedefMenu = new StringSelectMenuBuilder()
      .setCustomId(`emoji_hedef:${interaction.id}`)
      .setPlaceholder('Yükleme hedefini seç (Sunucuya / Sisteme)...')
      .addOptions([
        {
          label: 'Sunucuya Ekle',
          description: 'Emojileri yalnızca bu Discord sunucusuna yükler',
          value: 'sunucu',
          emoji: E.onay,
        },
        {
          label: 'Sisteme Ekle (Portal & ui.js)',
          description: 'Sunucuya yüklemeden doğrudan Developer Portal ve ui.js içine kaydeder',
          value: 'sistem',
          emoji: E.settings,
        },
      ]);

    const secimKart = ui.kart({
      baslik: `${E.settings} Emoji Hedefi Seçin`,
      giris:
        `${E.developer} **Bot Sahibi:** <@${interaction.user.id}>\n` +
        `${E.info} Algılanan **${adaylar.length}** emojiyi nereye yüklemek istediğini aşağıdan seç:`,
      client: interaction.client,
      renk: ui.BRAND.color,
      bolumler: [
        {
          baslik: `${E.liste} Algılanan Adaylar (${adaylar.length})`,
          cizgi: true,
          maddeler: [
            `• ${onizleme}${adaylar.length > 15 ? ` *+${adaylar.length - 15} daha*` : ''}`,
          ],
        },
      ],
      altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
      bilesenSatirlari: [new ActionRowBuilder().addComponents(hedefMenu)],
    });

    await interaction.reply({
      components: [secimKart],
      flags: [GIZLI, V2],
    });

    const collector = interaction.channel?.createMessageComponentCollector({
      filter: (i) =>
        i.customId === `emoji_hedef:${interaction.id}` && i.user.id === interaction.user.id,
      time: 60_000,
      max: 1,
    });

    if (!collector) return;

    collector.on('collect', async (i) => {
      try {
        const secim = i.values[0];
        const yukleniyorKart = ui.kart({
          baslik: `${E.yenile} Emoji Yükleniyor`,
          giris:
            secim === 'sunucu'
              ? `**${adaylar.length}** emoji sunucuya yükleniyor...`
              : `**${adaylar.length}** emoji Developer Portal ve \`src/ui.js\` sistemine yükleniyor...`,
          client: i.client,
          renk: ui.BRAND.warn,
          altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
        });

        await i.update({
          components: [yukleniyorKart],
          flags: [GIZLI, V2],
        });

        const sonucKart =
          secim === 'sunucu'
            ? await sunucuyaEmojileriYukle(guild, adaylar, interaction.user.tag, i.client)
            : await sistemeEmojileriYukle(adaylar, i.client);

        await interaction.editReply({
          components: [sonucKart],
          flags: [GIZLI, V2],
        });
      } catch (err) {
        console.error('[emoji] yükleme hatası:', err);
        await interaction
          .editReply({
            ...ui.kartErr(MODUL, `İşlem sırasında hata oluştu: \`${err.message}\``, true),
            flags: [GIZLI, V2],
          })
          .catch(() => {});
      }
    });

    collector.on('end', async (collected, reason) => {
      if (reason === 'time' && collected.size === 0) {
        const zamanAsimiKart = ui.kart({
          baslik: `${E.info} Süre Doldu`,
          giris: 'Seçim süresi dolduğu için emoji yükleme işlemi iptal edildi.',
          client: interaction.client,
          renk: ui.BRAND.neutral,
          altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
        });

        await interaction
          .editReply({
            components: [zamanAsimiKart],
            flags: [GIZLI, V2],
          })
          .catch(() => {});
      }
    });
  },
};
