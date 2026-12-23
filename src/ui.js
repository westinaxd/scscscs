// src/ui.js
const {
  EmbedBuilder,
  ContainerBuilder,
  SectionBuilder,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  Routes,
} = require('discord.js');

const BRAND = {
  name: 'Weston',
  footer: '© 2026 developed by westina',
  color: 0xff004b,
  ok: 0x43d17a,
  err: 0xf04d5d,
  warn: 0xf5a623,
  neutral: 0x2b2d31,
  cezali: 0x992d22,
};

const EMOJIS = {
  onay: '<a:w_onay:1577446063667810304>',
  red: '<a:w_red:1577446061868322816>',
  ping: '<a:w_ping:1577446059947335860>',
  indir: '<:w_indir:1577446057867083808>',
  ses: '<:w_ses:1577446055430332456>',
  kulaklik: '<:w_kulaklik:1577446053467263017>',
  giris: '<:w_giris:1577446051684810802>',
  cikis: '<:w_cikis:1577446050015219893>',
  mute: '<:w_mute:1577446048392020128>',
  kanal: '<:w_kanal:1577446046194204872>',
  link: '<:w_link:1577446044378075146>',
  member: '<:w_member:1577446042721320980>',
  westonOnay: '<:weston_onay:1577446040422850620>',
  info: '<:w_info:1577446038313238689>',
  search: '<:w_search:1577446036434329622>',
  bot: '<:w_bot:1577446033955225743>',
  ok: '<a:w_ok:1577446032332292207>',
  uptime: '<a:w_uptime:1577446030075502684>',
  uyari: '<:w_uyari:1577446028393578650>',
  ticket: '<:ticket:1577446026716119081>',
  settings: '<a:settings:1577451145218097192>',
  list: '<:w_list:1577446023251632158>',
  send: '<:w_send:1577446021263265922>',
  trash: '<:w_trash:1577446018901876756>',
  yenile: '<:w_yenile:1577446016758841567>',
  liste: '<:liste:1577446014883729540>',
  botserver: '<:botserver:1577446013080313856>',
  islemci: '<:w_islemci:1577446011188551763>',
  tarih: '<:w_tarih:1577446009477406881>',
  kod: '<:w_kod:1577446007686565908>',
  gecikme: '<:w_gecikme:1577446005538947152>',
  zaman: '<:w_zaman:1577446003668295680>',
  developer: '<:w_developer:1577446001646768148>',
  genel: '<:w_genel:1577445999826305075>',
  surum: '<:w_surum:1577445997758517298>',
  djs: '<:w_djs:1577445995950907617>',
  nodejs: '<:w_nodejs:1577445993702629486>',
  windows: '<:w_windows:1577445991886495888>',
  server: '<:w_server:1577445989965631632>',
  westonAvatar: '<:westonavatar:1577445988124205136>',
  arti: '<:w_arti:1577453619429515384>',
  eksi: '<:w_eksi:1577453628275425431>',
  cekilis: '<a:cekilis:1577469160676663418>',
  cizgi: '<a:izgi1:1577469941802733589>',
  staff: '<:w_staff:1578200307660230748>',
  perm: '<:w_perm:1578201097766576208>',
  jail: '<:jail:1578204216550490304>',
  bans: '<a:bans:1578204565658927257>',
  male: '<:w_male:1578219995308101824>',
  female: '<:w_female:1578220006997495888>',
  lock: '<:w_lock:1578223480942370856>',
  unlock: '<:w_unlock:1578223478958596164>',
  mabetoldtac: '<:mabetoldtac:1578224185132589169>',
  kick: '<:w_kick:1578224485641879732>',
  key: '<:w_key:1578224724578668624>',
  wstnPartner: '<:wstn_partner:1578915771445289103>',
  weston: '<:weston:1581848529566175375>',
  sound: '<:w_sound:1578941944246046820>',
  music: '<a:w_music:1578941941738119309>',
  spotify: '<:w_spotify:1578941938978000948>',
  youtube: '<:w_youtube:1578941933416480799>',
  soundcloud: '<:w_soundcloud:1578941931092844595>',
  resumePause: '<:w_resumepause:1578941929281036348>',
  musicNote: '<:w_musicnote:1578941927343128587>',
  thunder: '<:w_thunder:1578941923555680288>',
  whiteStar: '<:w_whitestar:1578941921873756223>',
  microphone: '<:w_microphone:1578941920187523155>',
  bell: '<:w_bell:1578941918421979176>',
  checkmark: '<:w_checkmark:1578941916526157986>',
  bookmark: '<:w_bookmark:1578941914827333733>',
  checkmarkCircle: '<:w_checkmarkcircle:1578941913136889896>',
  crossCircle: '<:w_crosscircle:1578941910767239208>',
  shuffle: '<:w_shuffle:1578941907583770644>',
  pause: '<:w_pause:1578941905851650078>',
  resume: '<:w_resume:1578941827203993761>',
  deaf: '<a:w_deaf:1582914542575292537>',
  okb: '<:990249okb:1582915731538845786>',
  cardano: '<:986639cardano:1582915729525837988>',
  litecoin: '<:956383litecoin:1582915727780872293>',
  tron: '<:891293tron:1582915724685353050>',
  chainlink: '<:826900chainlink:1582915722873544714>',
  cosmos: '<:819120cosmos:1582915720394834071>',
  usdc: '<:698214usdc:1582915718704406759>',
  ethereum: '<:696530ethereum:1582915716833878057>',
  avalanche: '<:675219avalanche:1582915715105824870>',
  ethereumclassic: '<:666349ethereumclassic:1582915713365188628>',
  tether: '<:587616tether:1582915711662039040>',
  polkadot: '<:376343polkadot:1582915709598699540>',
  zcash: '<:222774zcash:1582915707539300464>',
  ripple: '<:143507xrp:1582915704200372354>',
  solana: '<:116433solana:1582915701734117427>',
  bitcoin: '<:11692bitcoin:1582915698471084083>',
  binancecoin: '<:624202bnb:1582919533633732719>',
  dogecoin: '<:dogecoin:1582919536074694666>',
  ceviri: '<:w_translate:1582922507441152041>',
  greendot: '<a:w_greendot:1582922509521518735>',
  yellowdot: '<a:w_yellowdot:1582922511404900504>',
  orangedot: '<a:w_orangedot:1582922513305043187>',
  reddot: '<a:w_reddot:1582922514919854090>',
  pulse: '<:w_pulse:1582924844285300887>',
  trade: '<:w_trade:1582926092665360504>',
  kapali: '<:kapali:1583254146243366954>',
  acik: '<:acik:1583254285569884262>',
  etiket: '<:etiket:1583254371171303474>',
  guard: '<:w_guard:1583257002925228082>',
  staff_2: '<:staff:1583257441049772102>',
  rule: '<:rule:1583257674244554935>',
  muafkanal: '<:669316_discordspoilerchannel:1583258086309625876>',
  delete: '<:delete:1583259332114514033>',
  ban2: '<:ban2:1583259570359238727>',
  modFormat: '<:mod_format:1583268116639522888>',
  modFormat2: '<:mod_format_2:1583268118619361311>',
  ustlen: '<:ustlen:1583271349172838541>',
  maksticket: '<:maksticket:1583271352171896873>',
  stil: '<:stil:1583275224747614309>',
  destekrol: '<:destekrol:1583275227314389032>',
  question: '<:w_question:1583275995543109822>',
  kalem: '<:kalem:1583276319427530775>',
  bookmark_2: '<:bookmark:1583276621979455528>',
  info_2: '<:info:1583279799302885557>',
  ticketgif: '<a:ticketgif:1583279155854970983>',
  liste2: '<:liste2:1583280434471632926>',
  succes: '<:w_succes:1583302626601336953>',
  yes: '<:w_yes:1583303046740574312>',
  no: '<:w_no:1583303049168818268>',
  none: '<:w_none:1583303050976694292>',
  gumus10: '<:10gumus:1583301444646342716>',
  camgobegi09: '<:09camgobegi:1583301441119064174>',
  turuncu08: '<:08turuncu:1583301439101603990>',
  yesil07: '<:07yesil:1583301436736016384>',
  turkuaz06: '<:06turkuaz:1583301434567430174>',
  altin05: '<:05altin:1583301431350403163>',
  kirmizi04: '<:04kirmizi:1583301429299519508>',
  mor03: '<:03mor:1583301427202359366>',
  mavi02: '<:02mavi:1583301425075593246>',
  pembe01: '<:01pembe:1583301423267975321>',
  gokkusagi12: '<:12gokkusagi:1583301421128880209>',
  siyahgumus11: '<:11siyahgumus:1583301418809426082>',
  mod: '<:mod:1583305367755030549>',
  messagedelete: '<:w_messagedelete:1583308141536350251>',
  messageupdate: '<:w_messageupdate:1583308142991638600>',
  roleadd: '<:w_roleadd:1583308145051312341>',
  roledelete: '<:w_roledelete:1583308147022364793>',
  roleupdate: '<:w_roleupdate:1583308148910067734>',
  prem: '<:w_prem:1583308150226948108>',
  mium: '<:w_mium:1583308152428953741>',
  newmember: '<:w_newmember:1583308155960561747>',
  menu: '<:w_menu:1583308157697007756>',
  linkk: '<:linkk:1583309196672237708>',
  spam: '<:spam:1583309554815606904>',
  takvim: '<:takvim:1583311838345433269>',
  live: '<:live:1583312888729440388>',
  sleeptime: '<:sleeptime:1583315862071541810>',
  photo: '<:photo:1583316650911072377>',
  discover: '<:discover:1583317976772387018>',
  boost: '<:boost:1583320991315132428>',
  cekilisgif: '<a:cekilisgif:1583323628391506061>',
  hediyegif: '<a:hediyegif:1583323631943946363>',
};

let varsayilanBotIkonUrl = null;

function metinSinirla(metin, limit = 4000) {
  const str = String(metin ?? '');
  if (str.length <= limit) return str;
  return `${str.slice(0, Math.max(0, limit - 1))}…`;
}

function setBotAvatar(client) {
  if (client?.user) {
    varsayilanBotIkonUrl = client.user.displayAvatarURL({ extension: 'png', size: 256 });
  }
  return varsayilanBotIkonUrl;
}

function botIkonGetir(client, ozelUrl) {
  if (ozelUrl) return ozelUrl;
  if (client?.user) {
    return client.user.displayAvatarURL({ extension: 'png', size: 256 });
  }
  return varsayilanBotIkonUrl;
}

async function gorselLinktenDataUri(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Geçersiz görsel bağlantısı.');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Geçersiz görsel bağlantısı. Yalnızca http/https linkleri desteklenir.');
  }

  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    throw new Error(`Görsel indirilemedi (HTTP ${res.status}).`);
  }

  const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const gecerliTipler = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
  const tip = gecerliTipler.includes(mime) ? mime : 'image/png';

  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) {
    throw new Error('Görsel dosyası boş.');
  }
  if (buf.length > 8 * 1024 * 1024) {
    throw new Error('Görsel boyutu 8 MB sınırını aşıyor.');
  }

  return `data:${tip};base64,${buf.toString('base64')}`;
}

async function sunucuBotGorseliAyarla(client, guildId, { avatarUrl, bannerUrl, sifirlaTur }) {
  const body = {};

  if (sifirlaTur === 'avatar' || sifirlaTur === 'ikisi') {
    body.avatar = null;
  } else if (avatarUrl) {
    body.avatar = await gorselLinktenDataUri(avatarUrl);
  }

  if (sifirlaTur === 'banner' || sifirlaTur === 'ikisi') {
    body.banner = null;
  } else if (bannerUrl) {
    body.banner = await gorselLinktenDataUri(bannerUrl);
  }

  if (Object.keys(body).length === 0) {
    throw new Error('Güncellenecek görsel bilgisi bulunamadı.');
  }

  await client.rest.patch(Routes.guildMember(guildId, '@me'), { body });
  return body;
}

function base(module, color) {
  const footerMetni = module ? `${BRAND.footer} • ${module}` : BRAND.footer;
  return new EmbedBuilder()
    .setColor(color)
    .setFooter({ text: footerMetni, iconURL: varsayilanBotIkonUrl || undefined })
    .setTimestamp();
}

function logSatiriBicimle(alan) {
  if (!alan) return null;
  if (typeof alan === 'string') return alan;
  if (typeof alan.satir === 'string') return alan.satir;

  const onEk = alan.emoji ? `${alan.emoji} ` : '';
  const etiket = alan.ad ? `**${alan.ad}:** ` : '';
  const deger = alan.deger ?? '';
  return `│ ${onEk}${etiket}${deger}`.trim();
}

function logEmbed(modul, baslik, alanlar = [], renk = BRAND.color, ekstraSecenekler = {}) {
  const { aciklamaUst, aciklamaAlt, kucukResimUrl, buyukResimUrl, yazar, ekstraFooter } =
    ekstraSecenekler;

  const satirlar = Array.isArray(alanlar)
    ? alanlar.map(logSatiriBicimle).filter(Boolean)
    : [logSatiriBicimle(alanlar)].filter(Boolean);

  const govde = [aciklamaUst, satirlar.join('\n'), aciklamaAlt].filter(Boolean).join('\n\n');

  const embed = new EmbedBuilder()
    .setColor(renk)
    .setTitle(baslik ? metinSinirla(baslik, 256) : null)
    .setDescription(govde ? metinSinirla(govde, 4096) : null)
    .setTimestamp();

  if (yazar) {
    embed.setAuthor(yazar);
  }
  if (kucukResimUrl) {
    embed.setThumbnail(kucukResimUrl);
  }
  if (buyukResimUrl) {
    embed.setImage(buyukResimUrl);
  }

  const footerMetni = metinSinirla([BRAND.footer, modul, ekstraFooter].filter(Boolean).join(' • '), 2048);
  embed.setFooter({ text: footerMetni, iconURL: varsayilanBotIkonUrl || undefined });

  return embed;
}

function butonOlustur(btn) {
  if (!btn) return null;
  if (btn instanceof ButtonBuilder) return btn;

  const style = btn.url ? ButtonStyle.Link : (btn.style ?? ButtonStyle.Secondary);
  const builder = new ButtonBuilder()
    .setStyle(style)
    .setDisabled(Boolean(btn.disabled));

  if (btn.url) {
    builder.setURL(btn.url);
  } else if (btn.customId) {
    builder.setCustomId(btn.customId);
  }

  if (btn.label) builder.setLabel(metinSinirla(btn.label, 80));
  if (btn.emoji) builder.setEmoji(btn.emoji);
  return builder;
}

function satirHazirla(satir) {
  if (!satir) return null;
  if (satir instanceof ActionRowBuilder) return satir;

  const ogeler = Array.isArray(satir) ? satir : satir.components;
  if (!Array.isArray(ogeler) || ogeler.length === 0) return null;

  const donusturulmus = ogeler
    .map((oge) => {
      if (!oge) return null;
      if (typeof oge.toJSON === 'function') return oge;
      if (oge.customId || oge.label || oge.emoji || oge.url) {
        return butonOlustur(oge);
      }
      return oge;
    })
    .filter(Boolean);

  if (donusturulmus.length === 0) return null;
  return new ActionRowBuilder().addComponents(donusturulmus);
}

function kart({
  baslik,
  giris,
  gorselUrl,
  fotoUrl,
  renk,
  bolumler = [],
  kapanis,
  altBilgi,
  client,
  bilesenSatirlari = [],
}) {
  const container = new ContainerBuilder();

  if (typeof renk === 'number') {
    container.setAccentColor(renk);
  }

  const sagUstGorsel = gorselUrl || botIkonGetir(client);

  const ustMetin = [baslik ? `## ${baslik}` : null, giris || null].filter(Boolean).join('\n');
  if (sagUstGorsel && ustMetin) {
    const ustSection = new SectionBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(metinSinirla(ustMetin)),
    );
    ustSection.setThumbnailAccessory(new ThumbnailBuilder().setURL(sagUstGorsel));
    container.addSectionComponents(ustSection);
  } else {
    if (baslik) {
      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(metinSinirla(`## ${baslik}`)));
    }
    if (giris) {
      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(metinSinirla(giris)));
    }
  }

  for (const bolum of bolumler) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(bolum.cizgi ?? false),
    );

    if (bolum.baslik) {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(metinSinirla(`**${bolum.baslik}**`)),
      );
    }

    const duzSatirTamponu = [];
    const duzSatirlariBosalt = () => {
      if (duzSatirTamponu.length > 0) {
        container.addTextDisplayComponents(
          new TextDisplayBuilder().setContent(metinSinirla(duzSatirTamponu.join('\n'))),
        );
        duzSatirTamponu.length = 0;
      }
    };

    for (const madde of bolum.maddeler || []) {
      if (madde && typeof madde === 'object' && madde.buton) {
        duzSatirlariBosalt();
        const section = new SectionBuilder()
          .addTextDisplayComponents(new TextDisplayBuilder().setContent(metinSinirla(madde.metin || '')))
          .setButtonAccessory(butonOlustur(madde.buton));
        container.addSectionComponents(section);
      } else if (madde && typeof madde === 'object' && madde.metin !== undefined) {
        duzSatirTamponu.push(madde.metin);
      } else if (madde !== null && madde !== undefined) {
        duzSatirTamponu.push(String(madde));
      }
    }

    duzSatirlariBosalt();
  }

  if (fotoUrl) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(false),
    );
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(fotoUrl)),
    );
  }

  if (kapanis) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(false),
    );
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(metinSinirla(kapanis)));
  }

  if (altBilgi) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(metinSinirla(`-# ${altBilgi}`)));
  }

  for (const satir of bilesenSatirlari) {
    const hazirSatir = satirHazirla(satir);
    if (hazirSatir) {
      container.addActionRowComponents(hazirSatir);
    }
  }

  return container;
}

function kartYanit(secenekler, gizli = false) {
  const flags = [MessageFlags.IsComponentsV2];
  if (gizli) flags.push(MessageFlags.Ephemeral);
  return {
    components: [kart(secenekler)],
    flags,
  };
}

const ui = {
  BRAND,
  EMOJIS,
  V2_FLAG: MessageFlags.IsComponentsV2,
  setBotAvatar,
  sunucuBotGorseliAyarla,
  butonOlustur,

  embed: (module, title, description, color = BRAND.color) =>
    base(module, color).setTitle(title).setDescription(description),
  logEmbed,
  ok: (module, text) => base(module, BRAND.ok).setDescription(`${EMOJIS.onay} ${text}`),
  err: (module, text) => base(module, BRAND.err).setDescription(`${EMOJIS.red} ${text}`),
  warn: (module, text) => base(module, BRAND.warn).setDescription(`${EMOJIS.uyari} ${text}`),
  info: (module, text) => base(module, BRAND.color).setDescription(`${EMOJIS.info} ${text}`),

  kart,
  kartYanit,
  kartOk: (modul, text, gizli = true, renk = BRAND.ok) =>
    kartYanit(
      {
        baslik: `${EMOJIS.onay} İşlem Başarılı`,
        giris: text,
        renk,
        altBilgi: `${BRAND.footer} • ${modul}`,
      },
      gizli,
    ),
  kartErr: (modul, text, gizli = true, renk = BRAND.err) =>
    kartYanit(
      {
        baslik: `${EMOJIS.red} İşlem Gerçekleştirilemedi`,
        giris: text,
        renk,
        altBilgi: `${BRAND.footer} • ${modul}`,
      },
      gizli,
    ),
  kartWarn: (modul, text, gizli = true, renk = BRAND.warn) =>
    kartYanit(
      {
        baslik: `${EMOJIS.uyari} Dikkat`,
        giris: text,
        renk,
        altBilgi: `${BRAND.footer} • ${modul}`,
      },
      gizli,
    ),
  kartInfo: (modul, text, gizli = true, renk = BRAND.color) =>
    kartYanit(
      {
        baslik: `${EMOJIS.info} Bilgilendirme`,
        giris: text,
        renk,
        altBilgi: `${BRAND.footer} • ${modul}`,
      },
      gizli,
    ),
};

module.exports = ui;
