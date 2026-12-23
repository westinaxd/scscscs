// web/lib/features.js
// Bot özelliklerinin tek kaynaktan okunması, doğrulanması ve kaydedilmesi.

const { db, getConfig, setConfig, replaceConfig } = require('../../src/database');
const ticketMod = require('../../src/modules/ticket');
const { VARSAYILAN_DM_MESAJI } = require('../../src/modules/statusRole');

const SNOWFLAKE = /^\d{17,20}$/;
const RENK = /^#[0-9a-fA-F]{6}$/;
const TICKET_STILLERI = ['Primary', 'Secondary', 'Success', 'Danger'];
const TICKET_PANEL_STILLERI = ['button', 'select', 'topic'];

class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function hata(mesaj, status = 400) {
  throw new HttpError(mesaj, status);
}

function nesneMi(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function varMi(obje, anahtar) {
  return Object.prototype.hasOwnProperty.call(obje, anahtar);
}

function diziKopya(v) {
  return Array.isArray(v) ? [...v] : [];
}

function benzersizDizi(v) {
  return [...new Set((Array.isArray(v) ? v : []).map((x) => String(x)))];
}

function boolDogrula(deger, etiket) {
  if (deger === true || deger === 1 || deger === 'true' || deger === '1') return true;
  if (deger === false || deger === 0 || deger === 'false' || deger === '0') return false;
  return hata(`${etiket} alanı true veya false olmalı.`);
}

function sayiOku(deger, alan) {
  const sayi = typeof deger === 'number' ? deger : Number(String(deger ?? '').replace(',', '.'));
  if (!Number.isFinite(sayi)) return hata(`"${alan.label}" alanına geçerli bir sayı girin.`);
  if (alan.integer !== false && !Number.isInteger(sayi)) {
    return hata(`"${alan.label}" alanı tam sayı olmalı.`);
  }
  if (alan.min !== undefined && sayi < alan.min) {
    return hata(`"${alan.label}" alanı en az ${alan.min} olmalı.`);
  }
  if (alan.max !== undefined && sayi > alan.max) {
    return hata(`"${alan.label}" alanı en fazla ${alan.max} olmalı.`);
  }
  return sayi;
}

function metinOku(deger, alan, cokSatir = false) {
  if (deger === null || deger === undefined) deger = '';
  if (typeof deger !== 'string' && typeof deger !== 'number') {
    hata(`"${alan.label}" alanı metin olmalı.`);
  }
  let metin = String(deger).replace(/\r\n/g, '\n').trim();
  if (alan.emptyAsNull && !metin) return null;
  if (!metin && alan.required) hata(`"${alan.label}" alanı zorunlu.`);
  const sinir = alan.maxLength ?? (cokSatir ? 2000 : 255);
  if (metin.length > sinir) hata(`"${alan.label}" alanı en fazla ${sinir} karakter olabilir.`);
  return metin;
}

function idDogrula(deger, alan) {
  if (deger === null || deger === undefined || deger === '') {
    if (alan.required) hata(`"${alan.label}" alanı zorunlu.`);
    return null;
  }
  const metin = String(deger).trim();
  if (!SNOWFLAKE.test(metin)) hata(`"${alan.label}" alanı için geçerli bir seçim yapın.`);
  return metin;
}

function diziyeCevir(deger, alan) {
  let dizi;
  if (Array.isArray(deger)) dizi = deger;
  else if (typeof deger === 'string') dizi = deger.split(/[\n,]/);
  else if (deger === null || deger === undefined) dizi = [];
  else hata(`"${alan.label}" alanı liste olmalı.`);
  return dizi.map((x) => String(x ?? '').trim()).filter(Boolean);
}

function kanalDogrula(deger, alan, resources) {
  const id = idDogrula(deger, alan);
  if (!id) return null;
  if (resources?.channels?.length) {
    const kanal = resources.channels.find((c) => c.id === id);
    if (!kanal) hata(`"${alan.label}" için seçilen kanal sunucuda bulunamadı.`);
    if (Array.isArray(alan.channelTypes) && alan.channelTypes.length && !alan.channelTypes.includes(kanal.group)) {
      const isimler = { text: 'metin', voice: 'ses', category: 'kategori' };
      hata(`"${alan.label}" için ${alan.channelTypes.map((t) => isimler[t] || t).join(' veya ')} türünde bir kanal seçin.`);
    }
  }
  return id;
}

function rolDogrula(deger, alan, resources) {
  const id = idDogrula(deger, alan);
  if (!id) return null;
  if (resources?.roles?.length && !resources.roles.some((r) => r.id === id)) {
    hata(`"${alan.label}" için seçilen rol sunucuda bulunamadı veya atanamaz bir rol.`);
  }
  return id;
}

function alanDogrula(alan, deger, resources) {
  switch (alan.type) {
    case 'toggle':
      return boolDogrula(deger, alan.label);
    case 'text':
      return metinOku(deger, alan);
    case 'textarea':
      return metinOku(deger, alan, true);
    case 'url': {
      const metin = metinOku(deger, alan);
      if (!metin) return null;
      let url;
      try {
        url = new URL(metin);
      } catch {
        return hata(`"${alan.label}" alanına geçerli bir http/https bağlantısı girin.`);
      }
      if (!['http:', 'https:'].includes(url.protocol)) {
        return hata(`"${alan.label}" alanına yalnızca http veya https bağlantısı girin.`);
      }
      return metin;
    }
    case 'number':
      return sayiOku(deger, alan);
    case 'select': {
      const metin = String(deger ?? '');
      if (!(alan.options || []).some((o) => o.value === metin)) {
        hata(`"${alan.label}" alanı için geçerli bir seçenek seçin.`);
      }
      return metin;
    }
    case 'channel':
      return kanalDogrula(deger, alan, resources);
    case 'role':
      return rolDogrula(deger, alan, resources);
    case 'color': {
      const metin = String(deger ?? '').trim();
      if (!RENK.test(metin)) return hata(`"${alan.label}" alanı #RRGGBB biçiminde bir renk olmalı.`);
      return metin.toUpperCase();
    }
    case 'tags': {
      const dizi = diziyeCevir(deger, alan);
      const tekil = [];
      const gorulen = new Set();
      for (const oge of dizi) {
        const kucuk = oge.toLocaleLowerCase('tr');
        if (gorulen.has(kucuk)) continue;
        gorulen.add(kucuk);
        tekil.push(oge);
      }
      const sinir = alan.maxItems ?? 50;
      if (tekil.length > sinir) hata(`"${alan.label}" alanına en fazla ${sinir} öğe ekleyebilirsiniz.`);
      for (const oge of tekil) {
        if (oge.length > (alan.maxLength ?? 50)) {
          hata(`"${alan.label}" içindeki her öğe en fazla ${alan.maxLength ?? 50} karakter olabilir.`);
        }
      }
      return tekil;
    }
    case 'multiChannel': {
      const dizi = benzersizDizi(diziyeCevir(deger, alan));
      const sinir = alan.maxItems ?? 50;
      if (dizi.length > sinir) hata(`"${alan.label}" alanına en fazla ${sinir} kanal ekleyebilirsiniz.`);
      for (const id of dizi) kanalDogrula(id, alan, resources);
      return dizi;
    }
    case 'multiRole': {
      const dizi = benzersizDizi(diziyeCevir(deger, alan));
      const sinir = alan.maxItems ?? 25;
      if (dizi.length > sinir) hata(`"${alan.label}" alanına en fazla ${sinir} rol ekleyebilirsiniz.`);
      for (const id of dizi) rolDogrula(id, alan, resources);
      return dizi;
    }
    case 'userIds': {
      const dizi = benzersizDizi(diziyeCevir(deger, alan));
      const sinir = alan.maxItems ?? 15;
      if (dizi.length > sinir) hata(`"${alan.label}" alanına en fazla ${sinir} kullanıcı ekleyebilirsiniz.`);
      for (const id of dizi) {
        if (!SNOWFLAKE.test(id)) hata(`"${alan.label}" alanındaki tüm kullanıcı kimlikleri 17-20 haneli olmalı.`);
      }
      return dizi;
    }
    default:
      return hata('Bilinmeyen alan türü.');
  }
}

function alanlariTemizle(feature, payload, resources) {
  if (!nesneMi(payload)) hata('Geçersiz istek gövdesi.');
  const temiz = {};
  for (const alan of feature.fields) {
    if (!varMi(payload, alan.key)) continue;
    temiz[alan.key] = alanDogrula(alan, payload[alan.key], resources);
  }
  return temiz;
}

/* ------------------------------------------------------------------ */
/*  Sabitler                                                           */
/* ------------------------------------------------------------------ */

const AUTOMOD_VARSAYILAN = {
  enabled: false,
  inviteBlock: true,
  allLinksBlock: false,
  profanityBlock: true,
  spamBlock: true,
  capsBlock: false,
  mentionBlock: true,
  mentionLimit: 5,
  capsRatio: 70,
  warnTimeoutMinutes: 0,
  escalateAfterWarns: 3,
  exemptRoleIds: [],
  exemptChannelIds: [],
  extraBadWords: [],
  allowedDomains: [],
};

const WELCOME_VARSAYILAN = {
  enabled: true,
  cardMode: 'both',
  cardBgUrl: null,
  welcomeChannelId: null,
  leaveChannelId: null,
  autoRoleId: null,
  newAccountDays: 7,
  newAccountJailEnabled: true,
  welcomeTitle: 'Sunucumuza Hoş Geldin!',
  welcomeMessage:
    '• **Hoş Geldin:** {user} (`{tag}`)\n• **Üye Sayısı:** `{memberCount}` • **Kuruluş:** {createdAt}',
  leaveMessage: '• **Ayrılan Üye:** **{username}** (`{id}`)\n• **Kalan Üye:** `{memberCount}`',
};

const GUARD_VARSAYILAN = {
  enabled: false,
  antiNuke: true,
  antiRaid: true,
  botGuard: true,
  webhookGuard: true,
  autoRestore: true,
  punishment: 'strip',
  channelLimit: 2,
  roleLimit: 2,
  banKickLimit: 3,
  raidJoinCount: 8,
  raidWindowSeconds: 15,
  lockdownActive: false,
  whitelistUsers: [],
  whitelistRoles: [],
};

const KAYIT_VARSAYILAN = {
  enabled: false,
  mode: 'cinsiyetli',
  ageRequired: true,
  separator: '|',
  tag: '',
  unregisteredName: 'Kayıtsız',
  yasakliTagOtoJail: false,
  bannedTags: [],
  unregisteredRoleId: null,
  staffRoleId: null,
  erkekRoleId: null,
  kizRoleId: null,
  uyeRoleId: null,
  kayitChannelId: null,
  sohbetChannelId: null,
};

const TEMPVOICE_VARSAYILAN = {
  enabled: true,
  creatorChannelId: null,
  categoryId: null,
  nameTemplate: '{user} Odası',
  defaultLimit: 0,
  panel: true,
};

const INVITES_VARSAYILAN = {
  enabled: true,
  girisKanalId: null,
  cikisKanalId: null,
  girisMesajTuru: 'embed',
  cikisMesajTuru: 'embed',
  girisMesaji: '{user} aramıza katıldı! **{inviter.tag}** tarafından davet edildi. (Toplam: **{invites}** davet)',
  cikisMesaji: '**{user.tag}** sunucudan ayrıldı. (Davet eden: **{inviter.tag}** • Güncel davet: **{invites}**)',
  sahteGunSiniri: 7,
};

const TICKET_VARSAYILAN = {
  enabled: 0,
  log_channel: null,
  support_role: null,
  max_open: 1,
  transcript: 1,
  claim: 1,
  auto_close_hours: 0,
  panel_channel: null,
  panel_message: null,
  panel_title: 'Destek Merkezi',
  panel_desc: 'Aşağıdan bir kategori seçerek destek talebi oluşturabilirsin.',
  panel_style: 'button',
  panel_color: '#5865F2',
  panel_button: 'Ticket Oluştur',
  menu_placeholder: 'Bir kategori seç...',
  default_question: 'Destek talebi sebebiniz nedir?',
  default_placeholder: 'Sorununuzu veya talebinizi detaylıca açıklayın...',
  btn_close: 'Kapat',
  btn_claim: 'Üstlen',
  btn_add: 'Üye Ekle',
  btn_remove: 'Üye Çıkar',
  counter: 0,
};

const MEMBER_VARSAYILAN = {
  enabled: true,
  messageTracking: { enabled: true, excludedChannels: [], excludedRoles: [] },
  voiceTracking: { enabled: true, excludedChannels: [], excludedRoles: [] },
  visibility: { mode: 'managers', allowedRoles: [] },
  reports: { enabled: true, channelId: null, daily: true, weekly: true, monthly: true },
  retentionDays: 0,
};

const MODLOG_KATEGORILERI = [
  { key: 'cezaLog', label: 'Ceza Logları' },
  { key: 'uyeRolLog', label: 'Üye & Rol Logları' },
  { key: 'kanalLog', label: 'Kanal Logları' },
  { key: 'mesajLog', label: 'Mesaj Logları' },
  { key: 'sesLog', label: 'Ses Logları' },
  { key: 'sunucuLog', label: 'Sunucu Logları' },
];

const DEGISKEN_YARDIMI = 'Değişkenler: {user}, {username}, {tag}, {id}, {guild}, {memberCount}, {createdAt}';
const DAVET_DEGISKEN_YARDIMI =
  'Değişkenler: {user}, {user.tag}, {inviter}, {inviter.tag}, {invites}, {total}, {leaves}, {fake}, {code}, {guild}, {memberCount}';
const OTO_CEVAP_DEGISKEN_YARDIMI = 'Değişkenler: {user}, {username}, {server}, {memberCount}';

/* ------------------------------------------------------------------ */
/*  Yükleme / kaydetme yardımcıları                                    */
/* ------------------------------------------------------------------ */

function ticketSatiri(guildId) {
  let satir = db.prepare('SELECT * FROM ticket_settings WHERE guild_id = ?').get(guildId);
  if (!satir) {
    db.prepare('INSERT OR IGNORE INTO ticket_settings (guild_id) VALUES (?)').run(guildId);
    satir = db.prepare('SELECT * FROM ticket_settings WHERE guild_id = ?').get(guildId);
  }
  return { ...TICKET_VARSAYILAN, ...satir };
}

function ticketYukle(guildId) {
  const s = ticketSatiri(guildId);
  return {
    enabled: Boolean(s.enabled),
    log_channel: s.log_channel ?? null,
    support_role: s.support_role ?? null,
    panel_channel: s.panel_channel ?? null,
    max_open: Number(s.max_open ?? 1),
    auto_close_hours: Number(s.auto_close_hours ?? 0),
    transcript: Boolean(s.transcript),
    claim: Boolean(s.claim),
    panel_title: s.panel_title ?? TICKET_VARSAYILAN.panel_title,
    panel_desc: s.panel_desc ?? TICKET_VARSAYILAN.panel_desc,
    panel_style: TICKET_PANEL_STILLERI.includes(s.panel_style) ? s.panel_style : 'button',
    panel_color: s.panel_color ?? TICKET_VARSAYILAN.panel_color,
    panel_button: s.panel_button ?? TICKET_VARSAYILAN.panel_button,
    menu_placeholder: s.menu_placeholder ?? TICKET_VARSAYILAN.menu_placeholder,
    default_question: s.default_question ?? TICKET_VARSAYILAN.default_question,
    default_placeholder: s.default_placeholder ?? TICKET_VARSAYILAN.default_placeholder,
    btn_close: s.btn_close ?? TICKET_VARSAYILAN.btn_close,
    btn_claim: s.btn_claim ?? TICKET_VARSAYILAN.btn_claim,
    btn_add: s.btn_add ?? TICKET_VARSAYILAN.btn_add,
    btn_remove: s.btn_remove ?? TICKET_VARSAYILAN.btn_remove,
  };
}

function ticketKaydet(guildId, values, enabled) {
  ticketSatiri(guildId);
  const sutunlar = [];
  const degerler = [];
  const ekle = (kolon, deger) => {
    sutunlar.push(`${kolon} = ?`);
    degerler.push(deger);
  };
  for (const [key, value] of Object.entries(values)) {
    if (['transcript', 'claim'].includes(key)) ekle(key, value ? 1 : 0);
    else if (['max_open', 'auto_close_hours'].includes(key)) ekle(key, Number(value));
    else ekle(key, value ?? null);
  }
  if (enabled !== undefined) ekle('enabled', enabled ? 1 : 0);
  if (!sutunlar.length) return;
  db.prepare(`UPDATE ticket_settings SET ${sutunlar.join(', ')} WHERE guild_id = ?`).run(...degerler, guildId);
}

function modlogYukle(guildId) {
  const ham = getConfig(guildId, 'modlog', {});
  const eskiKanal = ham.channelId || null;
  const yuk = {
    enabled: Boolean(ham.enabled ?? false),
    channelId: eskiKanal,
  };
  const kanallar = nesneMi(ham.kanallar) ? ham.kanallar : {};
  const durumlar = nesneMi(ham.durumlar) ? ham.durumlar : {};
  for (const kat of MODLOG_KATEGORILERI) {
    yuk[`${kat.key}Aktif`] = Boolean(durumlar[kat.key] ?? (kat.key === 'cezaLog' || kat.key === 'kanalLog' ? false : ham[kat.key]));
    yuk[`${kat.key}Kanal`] = kanallar[kat.key] ?? null;
  }
  return yuk;
}

function modlogKaydet(guildId, values, enabled) {
  const ham = getConfig(guildId, 'modlog', {});
  const mevcut = modlogYukle(guildId);
  const kanallar = {};
  const durumlar = {};
  for (const kat of MODLOG_KATEGORILERI) {
    kanallar[kat.key] = varMi(values, `${kat.key}Kanal`) ? values[`${kat.key}Kanal`] : varMi(ham.kanallar || {}, kat.key) ? ham.kanallar[kat.key] : null;
    durumlar[kat.key] = varMi(values, `${kat.key}Aktif`)
      ? Boolean(values[`${kat.key}Aktif`])
      : Boolean(mevcut[`${kat.key}Aktif`]);
  }
  const channelId = varMi(values, 'channelId') ? values.channelId : ham.channelId || null;
  const yeni = {
    ...ham,
    enabled: enabled === undefined ? Boolean(ham.enabled) : Boolean(enabled),
    channelId,
    kanallar,
    durumlar,
    // Eski sürüm alanlarıyla geriye dönük uyumluluk
    mesajLog: durumlar.mesajLog,
    sesLog: durumlar.sesLog,
    uyeRolLog: durumlar.uyeRolLog,
    sunucuLog: durumlar.sunucuLog,
  };
  replaceConfig(guildId, 'modlog', yeni);
}

function memberYukle(guildId) {
  const ham = getConfig(guildId, 'memberManagement', {});
  const birlestir = (taban, gelen) => {
    const sonuc = { ...taban };
    if (nesneMi(gelen)) {
      for (const [k, v] of Object.entries(gelen)) {
        sonuc[k] = nesneMi(v) && nesneMi(taban[k]) ? birlestir(taban[k], v) : v;
      }
    }
    return sonuc;
  };
  const m = birlestir(MEMBER_VARSAYILAN, ham);
  return {
    enabled: Boolean(m.enabled),
    msgEnabled: Boolean(m.messageTracking.enabled),
    voiceEnabled: Boolean(m.voiceTracking.enabled),
    reportsEnabled: Boolean(m.reports.enabled),
    reportChannelId: m.reports.channelId ?? null,
    daily: Boolean(m.reports.daily),
    weekly: Boolean(m.reports.weekly),
    monthly: Boolean(m.reports.monthly),
    visibilityMode: ['managers', 'selected_roles', 'everyone'].includes(m.visibility.mode) ? m.visibility.mode : 'managers',
    allowedRoles: diziKopya(m.visibility.allowedRoles),
    retentionDays: Number(m.retentionDays ?? 0),
    messageExcludedChannels: diziKopya(m.messageTracking.excludedChannels),
    messageExcludedRoles: diziKopya(m.messageTracking.excludedRoles),
    voiceExcludedChannels: diziKopya(m.voiceTracking.excludedChannels),
    voiceExcludedRoles: diziKopya(m.voiceTracking.excludedRoles),
  };
}

function memberKaydet(guildId, values, enabled) {
  const mevcut = memberYukle(guildId);
  const sec = (key, eski) => (varMi(values, key) ? values[key] : eski);
  const yeni = {
    enabled: enabled === undefined ? mevcut.enabled : Boolean(enabled),
    messageTracking: {
      enabled: sec('msgEnabled', mevcut.msgEnabled),
      excludedChannels: sec('messageExcludedChannels', mevcut.messageExcludedChannels),
      excludedRoles: sec('messageExcludedRoles', mevcut.messageExcludedRoles),
    },
    voiceTracking: {
      enabled: sec('voiceEnabled', mevcut.voiceEnabled),
      excludedChannels: sec('voiceExcludedChannels', mevcut.voiceExcludedChannels),
      excludedRoles: sec('voiceExcludedRoles', mevcut.voiceExcludedRoles),
    },
    visibility: {
      mode: sec('visibilityMode', mevcut.visibilityMode),
      allowedRoles: sec('allowedRoles', mevcut.allowedRoles),
    },
    reports: {
      enabled: sec('reportsEnabled', mevcut.reportsEnabled),
      channelId: sec('reportChannelId', mevcut.reportChannelId),
      daily: sec('daily', mevcut.daily),
      weekly: sec('weekly', mevcut.weekly),
      monthly: sec('monthly', mevcut.monthly),
    },
    retentionDays: sec('retentionDays', mevcut.retentionDays),
  };
  replaceConfig(guildId, 'memberManagement', yeni);
}

function otoCevapVerisi(guildId) {
  const ham = getConfig(guildId, 'auto_replies', { items: [] });
  return { enabled: ham.enabled !== false, items: Array.isArray(ham.items) ? ham.items : [] };
}

function zamanliMesajVerisi(guildId) {
  const ham = getConfig(guildId, 'scheduled_messages', { items: [] });
  return { enabled: ham.enabled !== false, items: Array.isArray(ham.items) ? ham.items : [] };
}

function durumRolVerisi(guildId) {
  const ham = getConfig(guildId, 'statusRole', {});
  return {
    enabled: Boolean(ham.enabled),
    logChannelId: ham.logChannelId ?? null,
    rules: Array.isArray(ham.rules)
      ? ham.rules.map((r) => ({
          id: String(r.id || ''),
          text: String(r.text || ''),
          roleId: r.roleId || null,
          removeOnLeave: r.removeOnLeave !== false,
          caseSensitive: Boolean(r.caseSensitive),
          enabled: r.enabled !== false,
          dmEnabled: Boolean(r.dmEnabled),
          dmMessage: typeof r.dmMessage === 'string' && r.dmMessage.trim() ? r.dmMessage : VARSAYILAN_DM_MESAJI,
        }))
      : [],
  };
}

function durumRolKaydet(guildId, veri) {
  setConfig(guildId, 'statusRole', {
    enabled: Boolean(veri.enabled),
    logChannelId: veri.logChannelId || null,
    rules: Array.isArray(veri.rules) ? veri.rules : [],
  });
}

/* ------------------------------------------------------------------ */
/*  Özellik tanımları                                                  */
/* ------------------------------------------------------------------ */

const FEATURES = [
  {
    id: 'automod',
    name: 'AutoMod',
    description: 'Davet, link, küfür, spam, CAPS ve etiket korumasını tek panelden açıp kapatabilirsin.',
    category: 'guvenlik',
    icon: 'shield',
    accent: '#ff4d6d',
    command: '/automod',
    fields: [
      { key: 'inviteBlock', label: 'Discord davetlerini engelle', type: 'toggle', group: 'Filtreler', help: 'discord.gg ve benzeri davet bağlantılarını yakalar.' },
      { key: 'allLinksBlock', label: 'Tüm bağlantıları engelle', type: 'toggle', group: 'Filtreler', help: 'İzin verilen alan adları hariç tüm linkleri engeller.' },
      { key: 'profanityBlock', label: 'Küfür ve argo filtresi', type: 'toggle', group: 'Filtreler' },
      { key: 'spamBlock', label: 'Spam koruması', type: 'toggle', group: 'Filtreler' },
      { key: 'capsBlock', label: 'BÜYÜK HARF (CAPS) koruması', type: 'toggle', group: 'Filtreler' },
      { key: 'mentionBlock', label: 'Toplu etiket koruması', type: 'toggle', group: 'Filtreler' },
      { key: 'mentionLimit', label: 'Etiket sınırı', type: 'number', min: 2, max: 25, group: 'Eşikler & Muafiyetler' },
      { key: 'capsRatio', label: 'CAPS oranı (%)', type: 'number', min: 50, max: 100, group: 'Eşikler & Muafiyetler' },
      { key: 'warnTimeoutMinutes', label: 'İhlalde zaman aşımı (dakika)', type: 'number', min: 0, max: 1440, group: 'Eşikler & Muafiyetler', help: '0 = zaman aşımı uygulanmaz.' },
      { key: 'escalateAfterWarns', label: 'Kaç uyarıdan sonra zaman aşımı?', type: 'number', min: 0, max: 20, group: 'Eşikler & Muafiyetler', help: '0 = bu eşik devre dışı.' },
      { key: 'extraBadWords', label: 'Ek yasaklı kelimeler', type: 'tags', placeholder: 'Kelime yazıp Enter’a basın', maxItems: 100, group: 'Eşikler & Muafiyetler' },
      { key: 'allowedDomains', label: 'İzin verilen alan adları', type: 'tags', placeholder: 'örn: youtube.com', maxItems: 50, maxLength: 100, group: 'Eşikler & Muafiyetler' },
      { key: 'exemptChannelIds', label: 'Muaf kanallar', type: 'multiChannel', channelTypes: ['text'], maxItems: 10, group: 'Eşikler & Muafiyetler' },
      { key: 'exemptRoleIds', label: 'Muaf roller', type: 'multiRole', maxItems: 10, group: 'Eşikler & Muafiyetler' },
    ],
    yukle(guildId) {
      const ham = getConfig(guildId, 'automod', {});
      const m = { ...AUTOMOD_VARSAYILAN, ...ham };
      return {
        enabled: Boolean(m.enabled),
        inviteBlock: Boolean(m.inviteBlock),
        allLinksBlock: Boolean(m.allLinksBlock),
        profanityBlock: Boolean(m.profanityBlock),
        spamBlock: Boolean(m.spamBlock),
        capsBlock: Boolean(m.capsBlock),
        mentionBlock: Boolean(m.mentionBlock),
        mentionLimit: sayiAralik(m.mentionLimit, 2, 25, 5),
        capsRatio: sayiAralik(m.capsRatio, 50, 100, 70),
        warnTimeoutMinutes: sayiAralik(m.warnTimeoutMinutes, 0, 1440, 0),
        escalateAfterWarns: sayiAralik(m.escalateAfterWarns, 0, 20, 3),
        extraBadWords: diziKopya(m.extraBadWords),
        allowedDomains: diziKopya(m.allowedDomains),
        exemptChannelIds: diziKopya(m.exemptChannelIds),
        exemptRoleIds: diziKopya(m.exemptRoleIds),
      };
    },
    kaydet(guildId, values, enabled) {
      const ham = getConfig(guildId, 'automod', {});
      const eklenecek = { ...values };
      if (enabled !== undefined) eklenecek.enabled = enabled;
      setConfig(guildId, 'automod', { ...AUTOMOD_VARSAYILAN, ...ham, ...eklenecek });
    },
    ozet(config) {
      if (!config.enabled) return 'Tüm filtreler kapalı';
      const aktif = [
        config.inviteBlock && 'Davet',
        config.allLinksBlock && 'Link',
        config.profanityBlock && 'Küfür',
        config.spamBlock && 'Spam',
        config.capsBlock && 'CAPS',
        config.mentionBlock && 'Etiket',
      ].filter(Boolean);
      return aktif.length ? `${aktif.length} filtre etkin • ${aktif.slice(0, 3).join(', ')}` : 'Filtre seçilmedi';
    },
  },
  {
    id: 'modlog',
    name: 'ModLog',
    description: 'Ceza, üye, kanal, mesaj, ses ve sunucu olayları ayrı ayrı log kanallarına kaydedilir.',
    category: 'guvenlik',
    icon: 'fileText',
    accent: '#fb7185',
    command: '/modlog',
    fields: [
      { key: 'channelId', label: 'Genel log kanalı', type: 'channel', channelTypes: ['text'], group: 'Genel Ayarlar', help: 'Kategori için ayrı kanal seçilmezse kayıtlar bu kanala düşer.' },
      ...MODLOG_KATEGORILERI.flatMap((kat) => [
        { key: `${kat.key}Aktif`, label: `${kat.label} açık`, type: 'toggle', group: 'Log Kategorileri' },
        { key: `${kat.key}Kanal`, label: `${kat.label} kanalı`, type: 'channel', channelTypes: ['text'], group: 'Log Kategorileri', help: 'Boş bırakılırsa genel log kanalı kullanılır.' },
      ]),
    ],
    yukle: modlogYukle,
    kaydet: modlogKaydet,
    ozet(config) {
      if (!config.enabled) return 'Log kaydı kapalı';
      const acik = MODLOG_KATEGORILERI.filter((k) => config[`${k.key}Aktif`]).length;
      return `${acik}/6 kategori açık${config.channelId ? '' : ' • kanal seçilmedi'}`;
    },
  },
  {
    id: 'welcome',
    name: 'Giriş & Çıkış',
    description: 'Sunucuya katılan ve ayrılan üyeler için görselli kart ya da düz metin mesajı hazırlayabilirsin.',
    category: 'karsilama',
    icon: 'hand',
    accent: '#f472b6',
    command: '/giriş-çıkış',
    fields: [
      { key: 'welcomeChannelId', label: 'Karşılama kanalı', type: 'channel', channelTypes: ['text'], group: 'Kanallar & Roller' },
      { key: 'leaveChannelId', label: 'Uğurlama kanalı', type: 'channel', channelTypes: ['text'], group: 'Kanallar & Roller' },
      { key: 'autoRoleId', label: 'Otomatik verilecek rol', type: 'role', group: 'Kanallar & Roller' },
      { key: 'welcomeTitle', label: 'Karşılama başlığı', type: 'text', required: true, maxLength: 256, group: 'Mesajlar' },
      { key: 'welcomeMessage', label: 'Karşılama mesajı', type: 'textarea', required: true, maxLength: 2000, help: DEGISKEN_YARDIMI, group: 'Mesajlar' },
      { key: 'leaveMessage', label: 'Uğurlama mesajı', type: 'textarea', required: true, maxLength: 2000, help: 'Değişkenler: {user}, {username}, {tag}, {id}, {memberCount}', group: 'Mesajlar' },
      { key: 'cardMode', label: 'Görünüm', type: 'select', options: [{ value: 'both', label: 'Görselli kart + metin' }, { value: 'card', label: 'Sadece görselli kart' }, { value: 'text', label: 'Sadece metin' }], group: 'Görünüm & Yeni Hesap' },
      { key: 'cardBgUrl', label: 'Kart arka plan görseli', type: 'url', group: 'Görünüm & Yeni Hesap', placeholder: 'https://... (boş bırakılabilir)', help: 'PNG, JPG veya WebP bağlantısı.' },
      { key: 'newAccountDays', label: 'Yeni hesap eşiği (gün)', type: 'number', min: 1, max: 365, group: 'Görünüm & Yeni Hesap' },
      { key: 'newAccountJailEnabled', label: 'Yeni hesapları karantinaya al', type: 'toggle', group: 'Görünüm & Yeni Hesap' },
    ],
    yukle(guildId) {
      const m = { ...WELCOME_VARSAYILAN, ...getConfig(guildId, 'welcome', {}) };
      return {
        enabled: Boolean(m.enabled),
        welcomeChannelId: m.welcomeChannelId ?? null,
        leaveChannelId: m.leaveChannelId ?? null,
        autoRoleId: m.autoRoleId ?? null,
        welcomeTitle: String(m.welcomeTitle ?? WELCOME_VARSAYILAN.welcomeTitle),
        welcomeMessage: String(m.welcomeMessage ?? WELCOME_VARSAYILAN.welcomeMessage),
        leaveMessage: String(m.leaveMessage ?? WELCOME_VARSAYILAN.leaveMessage),
        cardMode: ['both', 'card', 'text'].includes(m.cardMode) ? m.cardMode : 'both',
        cardBgUrl: m.cardBgUrl ?? null,
        newAccountDays: sayiAralik(m.newAccountDays, 1, 365, 7),
        newAccountJailEnabled: m.newAccountJailEnabled !== false,
      };
    },
    kaydet(guildId, values, enabled) {
      const ham = getConfig(guildId, 'welcome', {});
      const eklenecek = { ...values };
      if (enabled !== undefined) eklenecek.enabled = enabled;
      setConfig(guildId, 'welcome', { ...WELCOME_VARSAYILAN, ...ham, ...eklenecek });
    },
    ozet(config) {
      if (!config.enabled) return 'Karşılama mesajları kapalı';
      const mod = { both: 'Kart + metin', card: 'Görselli kart', text: 'Sadece metin' }[config.cardMode] || 'Kart + metin';
      return `${config.welcomeChannelId ? 'Kanal bağlı' : 'Kanal seçilmedi'} • ${mod}`;
    },
  },
  {
    id: 'guard',
    name: 'Guard & Koruma',
    description: 'Anti-Nuke, Anti-Raid, bot ve webhook korumasını açar; sunucu yedeğini de otomatik alır.',
    category: 'guvenlik',
    icon: 'lock',
    accent: '#f97316',
    command: '/koruma',
    fields: [
      { key: 'antiNuke', label: 'Anti-Nuke', type: 'toggle', group: 'Koruma Modülleri', help: 'Toplu kanal/rol silme ve yetki değişikliklerini engeller.' },
      { key: 'antiRaid', label: 'Anti-Raid', type: 'toggle', group: 'Koruma Modülleri' },
      { key: 'botGuard', label: 'Bot koruması', type: 'toggle', group: 'Koruma Modülleri' },
      { key: 'webhookGuard', label: 'Webhook koruması', type: 'toggle', group: 'Koruma Modülleri' },
      { key: 'autoRestore', label: 'Otomatik geri yükleme', type: 'toggle', group: 'Koruma Modülleri' },
      { key: 'lockdownActive', label: 'Acil kilit modu (lockdown)', type: 'toggle', group: 'Koruma Modülleri', help: 'Açıkken sunucuya yeni katılımlar ve riskli işlemler kısıtlanır.' },
      { key: 'punishment', label: 'Saldırgan cezası', type: 'select', options: [{ value: 'strip', label: 'Rolleri çek' }, { value: 'ban', label: 'Yasakla' }], group: 'Eşikler & Ceza' },
      { key: 'channelLimit', label: 'Kanal işlemi limiti', type: 'number', min: 1, max: 10, group: 'Eşikler & Ceza' },
      { key: 'roleLimit', label: 'Rol işlemi limiti', type: 'number', min: 1, max: 10, group: 'Eşikler & Ceza' },
      { key: 'banKickLimit', label: 'Ban / Kick limiti', type: 'number', min: 1, max: 15, group: 'Eşikler & Ceza' },
      { key: 'raidJoinCount', label: 'Raid katılım eşiği', type: 'number', min: 3, max: 50, group: 'Eşikler & Ceza' },
      { key: 'raidWindowSeconds', label: 'Raid zaman penceresi (saniye)', type: 'number', min: 5, max: 60, group: 'Eşikler & Ceza' },
      { key: 'whitelistRoles', label: 'Muaf roller', type: 'multiRole', maxItems: 10, group: 'Muafiyetler' },
      { key: 'whitelistUsers', label: 'Muaf kullanıcı kimlikleri', type: 'userIds', maxItems: 15, placeholder: 'Kullanıcı ID’si yazıp Enter’a basın', group: 'Muafiyetler' },
    ],
    yukle(guildId) {
      const m = { ...GUARD_VARSAYILAN, ...getConfig(guildId, 'guard', {}) };
      return {
        enabled: Boolean(m.enabled),
        antiNuke: Boolean(m.antiNuke),
        antiRaid: Boolean(m.antiRaid),
        botGuard: Boolean(m.botGuard),
        webhookGuard: Boolean(m.webhookGuard),
        autoRestore: Boolean(m.autoRestore),
        lockdownActive: Boolean(m.lockdownActive),
        punishment: m.punishment === 'ban' ? 'ban' : 'strip',
        channelLimit: sayiAralik(m.channelLimit, 1, 10, 2),
        roleLimit: sayiAralik(m.roleLimit, 1, 10, 2),
        banKickLimit: sayiAralik(m.banKickLimit, 1, 15, 3),
        raidJoinCount: sayiAralik(m.raidJoinCount, 3, 50, 8),
        raidWindowSeconds: sayiAralik(m.raidWindowSeconds, 5, 60, 15),
        whitelistRoles: diziKopya(m.whitelistRoles),
        whitelistUsers: diziKopya(m.whitelistUsers),
      };
    },
    kaydet(guildId, values, enabled) {
      const ham = getConfig(guildId, 'guard', {});
      const eklenecek = { ...values };
      if (enabled !== undefined) eklenecek.enabled = enabled;
      setConfig(guildId, 'guard', { ...GUARD_VARSAYILAN, ...ham, ...eklenecek });
    },
    ozet(config) {
      if (!config.enabled) return 'Koruma sistemi kapalı';
      const aktif = [config.antiNuke && 'Anti-Nuke', config.antiRaid && 'Anti-Raid', config.botGuard && 'Bot', config.webhookGuard && 'Webhook'].filter(Boolean);
      return aktif.length ? `${aktif.length} modül etkin${config.lockdownActive ? ' • Lockdown açık' : ''}` : 'Modül seçilmedi';
    },
  },
  {
    id: 'kayit',
    name: 'Kayıt Sistemi',
    description: 'Karşılama, kayıtsız rolü, isimlendirme ve cinsiyetli/cinsiyetsiz kayıt akışını baştan sona ayarlayabilirsin.',
    category: 'karsilama',
    icon: 'userCheck',
    accent: '#ff7a59',
    command: '/kayıtkur',
    fields: [
      { key: 'mode', label: 'Kayıt modu', type: 'select', options: [{ value: 'cinsiyetli', label: 'Cinsiyetli (Erkek / Kız rolü)' }, { value: 'cinsiyetsiz', label: 'Cinsiyetsiz (Tek üye rolü)' }], group: 'Kayıt Akışı' },
      { key: 'ageRequired', label: 'Kayıtta yaş iste', type: 'toggle', group: 'Kayıt Akışı' },
      { key: 'kayitChannelId', label: 'Kayıt kanalı', type: 'channel', channelTypes: ['text'], group: 'Kayıt Akışı' },
      { key: 'sohbetChannelId', label: 'Kayıt sonrası sohbet kanalı', type: 'channel', channelTypes: ['text'], group: 'Kayıt Akışı' },
      { key: 'unregisteredRoleId', label: 'Kayıtsız rolü', type: 'role', group: 'Roller' },
      { key: 'staffRoleId', label: 'Yetkili rolü', type: 'role', group: 'Roller' },
      { key: 'uyeRoleId', label: 'Üye rolü', type: 'role', group: 'Roller', help: 'Cinsiyetsiz modda kayıt sonrası verilir.' },
      { key: 'erkekRoleId', label: 'Erkek rolü', type: 'role', group: 'Roller' },
      { key: 'kizRoleId', label: 'Kız rolü', type: 'role', group: 'Roller' },
      { key: 'tag', label: 'İsim başına eklenecek tag', type: 'text', maxLength: 20, group: 'İsimlendirme', placeholder: 'örn: ✦', help: 'Boş bırakılabilir.' },
      { key: 'separator', label: 'İsim / yaş ayırıcı', type: 'text', required: true, maxLength: 5, group: 'İsimlendirme', help: 'Örnek: | veya -' },
      { key: 'unregisteredName', label: 'Kayıtsız ismi', type: 'text', maxLength: 32, group: 'İsimlendirme' },
      { key: 'yasakliTagOtoJail', label: 'Yasaklı tagda otomatik jail', type: 'toggle', group: 'İsimlendirme' },
      { key: 'bannedTags', label: 'Yasaklı taglar', type: 'tags', maxItems: 50, maxLength: 40, group: 'İsimlendirme', placeholder: 'Tag yazıp Enter’a basın' },
    ],
    yukle(guildId) {
      const m = { ...KAYIT_VARSAYILAN, ...getConfig(guildId, 'kayit', {}) };
      return {
        enabled: Boolean(m.enabled),
        mode: m.mode === 'cinsiyetsiz' ? 'cinsiyetsiz' : 'cinsiyetli',
        ageRequired: m.ageRequired !== false,
        kayitChannelId: m.kayitChannelId ?? null,
        sohbetChannelId: m.sohbetChannelId ?? null,
        unregisteredRoleId: m.unregisteredRoleId ?? null,
        staffRoleId: m.staffRoleId ?? null,
        uyeRoleId: m.uyeRoleId ?? null,
        erkekRoleId: m.erkekRoleId ?? null,
        kizRoleId: m.kizRoleId ?? null,
        tag: String(m.tag ?? ''),
        separator: String(m.separator ?? '|') || '|',
        unregisteredName: String(m.unregisteredName ?? 'Kayıtsız'),
        yasakliTagOtoJail: Boolean(m.yasakliTagOtoJail),
        bannedTags: diziKopya(m.bannedTags),
      };
    },
    kaydet(guildId, values, enabled) {
      const ham = getConfig(guildId, 'kayit', {});
      const eklenecek = { ...values };
      if (enabled !== undefined) eklenecek.enabled = enabled;
      setConfig(guildId, 'kayit', { ...KAYIT_VARSAYILAN, ...ham, ...eklenecek });
    },
    ozet(config) {
      if (!config.enabled) return 'Kayıt sistemi kapalı';
      return `${config.mode === 'cinsiyetli' ? 'Cinsiyetli kayıt' : 'Cinsiyetsiz kayıt'} • ${config.staffRoleId ? 'Yetkili rolü bağlı' : 'Yetkili rolü seçilmedi'}`;
    },
  },
  {
    id: 'ticket',
    name: 'Ticket & Destek',
    description: 'Destek panelini, ticket kategorilerini, yetkili rollerini ve otomatik kapatmayı ayarlayabilir; talep dökümlerini HTML olarak saklayabilirsin.',
    category: 'destek',
    icon: 'lifeBuoy',
    accent: '#8b7cf6',
    command: '/ticket kurulum',
    fields: [
      { key: 'log_channel', label: 'Log kanalı', type: 'channel', channelTypes: ['text'], group: 'Kanal & Yetki' },
      { key: 'support_role', label: 'Genel destek rolü', type: 'role', group: 'Kanal & Yetki' },
      { key: 'panel_channel', label: 'Panel kanalı', type: 'channel', channelTypes: ['text'], group: 'Kanal & Yetki', help: 'Paneli yayınladığınızda mesaj bu kanala gönderilir.' },
      { key: 'max_open', label: 'Kullanıcı başına açık ticket limiti', type: 'number', min: 1, max: 10, group: 'Talep Kuralları' },
      { key: 'auto_close_hours', label: 'Hareketsizlikte otomatik kapatma (saat)', type: 'number', min: 0, max: 720, group: 'Talep Kuralları', help: '0 = otomatik kapatma kapalı.' },
      { key: 'claim', label: 'Yetkili üstlenme sistemi', type: 'toggle', group: 'Talep Kuralları' },
      { key: 'transcript', label: 'HTML döküm kaydı', type: 'toggle', group: 'Talep Kuralları' },
      { key: 'panel_title', label: 'Panel başlığı', type: 'text', required: true, maxLength: 100, group: 'Panel Görünümü' },
      { key: 'panel_desc', label: 'Panel açıklaması', type: 'textarea', required: true, maxLength: 1500, group: 'Panel Görünümü' },
      { key: 'panel_style', label: 'Panel stili', type: 'select', options: [{ value: 'button', label: 'Her kategori için ayrı buton' }, { value: 'select', label: 'Açılır seçim menüsü' }, { value: 'topic', label: 'Tek buton + konu menüsü' }], group: 'Panel Görünümü' },
      { key: 'panel_color', label: 'Panel rengi', type: 'color', group: 'Panel Görünümü' },
      { key: 'panel_button', label: 'Tek buton yazısı', type: 'text', required: true, maxLength: 80, group: 'Panel Görünümü' },
      { key: 'menu_placeholder', label: 'Menü ipucu yazısı', type: 'text', required: true, maxLength: 100, group: 'Panel Görünümü' },
      { key: 'default_question', label: 'Varsayılan soru', type: 'text', required: true, maxLength: 45, group: 'Form & Buton Metinleri' },
      { key: 'default_placeholder', label: 'Soru yer tutucusu', type: 'text', required: true, maxLength: 100, group: 'Form & Buton Metinleri' },
      { key: 'btn_close', label: 'Kapat butonu', type: 'text', required: true, maxLength: 80, group: 'Form & Buton Metinleri' },
      { key: 'btn_claim', label: 'Üstlen butonu', type: 'text', required: true, maxLength: 80, group: 'Form & Buton Metinleri' },
      { key: 'btn_add', label: 'Üye ekle butonu', type: 'text', required: true, maxLength: 80, group: 'Form & Buton Metinleri' },
      { key: 'btn_remove', label: 'Üye çıkar butonu', type: 'text', required: true, maxLength: 80, group: 'Form & Buton Metinleri' },
    ],
    yukle: ticketYukle,
    kaydet: ticketKaydet,
    ozet(config, ctx) {
      const acik = db.prepare("SELECT COUNT(*) AS c FROM tickets WHERE guild_id = ? AND status = 'open'").get(ctx.guildId)?.c || 0;
      const tur = db.prepare('SELECT COUNT(*) AS c FROM ticket_types WHERE guild_id = ?').get(ctx.guildId)?.c || 0;
      if (!config.enabled) return `${tur} kategori • sistem kapalı`;
      return `${acik} açık talep • ${tur} kategori`;
    },
    koleksiyon: 'ticketTypes',
  },
  {
    id: 'tempvoice',
    name: 'Özel Ses Odaları',
    description: 'Ses kanalına girenler için otomatik oda açar; oda ismi, kişi limiti ve oda içi kontrol panelini ayarlayabilirsin.',
    category: 'topluluk',
    icon: 'mic',
    accent: '#f59e0b',
    command: '/tempvoice kurulum',
    fields: [
      { key: 'creatorChannelId', label: 'Oluşturma kanalı', type: 'channel', channelTypes: ['voice'], group: 'Kanal Kurulumu', help: 'Bu ses kanalına giren üye için otomatik özel oda açılır.' },
      { key: 'categoryId', label: 'Oda kategorisi', type: 'channel', channelTypes: ['category'], group: 'Kanal Kurulumu', help: 'Boşsa oluşturma kanalının kategorisi kullanılır.' },
      { key: 'nameTemplate', label: 'Oda isim şablonu', type: 'text', required: true, maxLength: 100, group: 'Oda Ayarları', help: '{user} değişkeni üyenin görünen adıyla değişir.' },
      { key: 'defaultLimit', label: 'Varsayılan kişi limiti', type: 'number', min: 0, max: 99, group: 'Oda Ayarları', help: '0 = sınırsız.' },
      { key: 'panel', label: 'Oda içi kontrol paneli', type: 'toggle', group: 'Oda Ayarları', help: 'Odayı kilitleme, gizleme, isim değiştirme ve limit butonlarını gösterir.' },
    ],
    yukle(guildId) {
      const m = { ...TEMPVOICE_VARSAYILAN, ...getConfig(guildId, 'tempvoice', {}) };
      return {
        enabled: m.enabled !== false,
        creatorChannelId: m.creatorChannelId ?? null,
        categoryId: m.categoryId ?? null,
        nameTemplate: String(m.nameTemplate ?? TEMPVOICE_VARSAYILAN.nameTemplate),
        defaultLimit: sayiAralik(m.defaultLimit, 0, 99, 0),
        panel: m.panel !== false,
      };
    },
    kaydet(guildId, values, enabled) {
      const ham = getConfig(guildId, 'tempvoice', {});
      const eklenecek = { ...values };
      if (enabled !== undefined) eklenecek.enabled = enabled;
      setConfig(guildId, 'tempvoice', { ...TEMPVOICE_VARSAYILAN, ...ham, ...eklenecek });
    },
    ozet(config) {
      if (!config.enabled) return 'Yeni özel oda oluşturma kapalı';
      return `${config.creatorChannelId ? 'Oluşturma kanalı bağlı' : 'Kanal seçilmedi'} • ${config.defaultLimit === 0 ? 'Sınırsız' : `${config.defaultLimit} kişi`}`;
    },
  },
  {
    id: 'invites',
    name: 'Davet Sistemi',
    description: 'Davet takibi, giriş-çıkış duyuruları ve sahte davet koruması tek yerde; duyuru mesajlarını istediğin gibi değiştirebilirsin.',
    category: 'topluluk',
    icon: 'link',
    accent: '#38bdf8',
    command: '/davetayar',
    fields: [
      { key: 'girisKanalId', label: 'Giriş duyuru kanalı', type: 'channel', channelTypes: ['text'], group: 'Duyuru Kanalları' },
      { key: 'cikisKanalId', label: 'Çıkış duyuru kanalı', type: 'channel', channelTypes: ['text'], group: 'Duyuru Kanalları' },
      { key: 'girisMesajTuru', label: 'Giriş mesaj türü', type: 'select', options: [{ value: 'embed', label: 'Embed (gömülü kart)' }, { value: 'duz', label: 'Düz metin' }], group: 'Giriş Duyurusu' },
      { key: 'girisMesaji', label: 'Giriş mesajı', type: 'textarea', required: true, maxLength: 1500, help: DAVET_DEGISKEN_YARDIMI, group: 'Giriş Duyurusu' },
      { key: 'cikisMesajTuru', label: 'Çıkış mesaj türü', type: 'select', options: [{ value: 'embed', label: 'Embed (gömülü kart)' }, { value: 'duz', label: 'Düz metin' }], group: 'Çıkış Duyurusu' },
      { key: 'cikisMesaji', label: 'Çıkış mesajı', type: 'textarea', required: true, maxLength: 1500, help: DAVET_DEGISKEN_YARDIMI, group: 'Çıkış Duyurusu' },
      { key: 'sahteGunSiniri', label: 'Sahte davet hesap yaşı (gün)', type: 'number', min: 1, max: 90, group: 'Davet Kalitesi', help: 'Bu günden yeni hesapların davetleri sahte sayılır.' },
    ],
    yukle(guildId) {
      const m = { ...INVITES_VARSAYILAN, ...getConfig(guildId, 'invites', {}) };
      return {
        enabled: m.enabled !== false,
        girisKanalId: m.girisKanalId ?? null,
        cikisKanalId: m.cikisKanalId ?? null,
        girisMesajTuru: m.girisMesajTuru === 'duz' ? 'duz' : 'embed',
        girisMesaji: String(m.girisMesaji ?? INVITES_VARSAYILAN.girisMesaji),
        cikisMesajTuru: m.cikisMesajTuru === 'duz' ? 'duz' : 'embed',
        cikisMesaji: String(m.cikisMesaji ?? INVITES_VARSAYILAN.cikisMesaji),
        sahteGunSiniri: sayiAralik(m.sahteGunSiniri, 1, 90, 7),
      };
    },
    kaydet(guildId, values, enabled) {
      const ham = getConfig(guildId, 'invites', {});
      const eklenecek = { ...values };
      if (enabled !== undefined) eklenecek.enabled = enabled;
      setConfig(guildId, 'invites', { ...INVITES_VARSAYILAN, ...ham, ...eklenecek });
    },
    ozet(config) {
      if (!config.enabled) return 'Davet duyuruları kapalı (takip devam eder)';
      return `${config.girisKanalId ? 'Giriş duyurusu açık' : 'Giriş kanalı seçilmedi'} • ${config.cikisKanalId ? 'Çıkış açık' : 'Çıkış kanalı yok'}`;
    },
  },
  {
    id: 'statusRole',
    name: 'Durum Rol',
    description: 'Üyelerin özel durumuna göre otomatik rol verir; DM tebrik mesajını ve rol kurallarını panelden yönetebilirsin.',
    category: 'otomasyon',
    icon: 'badgeCheck',
    accent: '#34d399',
    command: '/durumrol',
    fields: [
      { key: 'logChannelId', label: 'Log kanalı', type: 'channel', channelTypes: ['text'], group: 'Genel Ayarlar', help: 'Rol verilme/alınma kayıtları bu kanala gönderilir.' },
    ],
    yukle(guildId) {
      const v = durumRolVerisi(guildId);
      return { enabled: v.enabled, logChannelId: v.logChannelId };
    },
    kaydet(guildId, values, enabled) {
      const mevcut = durumRolVerisi(guildId);
      if (enabled !== undefined) mevcut.enabled = enabled;
      if (varMi(values, 'logChannelId')) mevcut.logChannelId = values.logChannelId;
      durumRolKaydet(guildId, mevcut);
    },
    ozet(config, ctx) {
      const adet = durumRolVerisi(ctx.guildId).rules.length;
      if (!config.enabled) return `${adet} kural tanımlı • sistem kapalı`;
      return `${adet} kural etkin${config.logChannelId ? ' • log açık' : ''}`;
    },
    koleksiyon: 'statusRules',
  },
  {
    id: 'memberManagement',
    name: 'İstatistik & Takip',
    description: 'Mesaj ve ses aktivitesini takip eder, günlük ya da haftalık raporlar çıkarır; kimin hangi verisinin görüneceğini sen seçersin.',
    category: 'istatistik',
    icon: 'barChart',
    accent: '#22d3ee',
    command: '/istatistikayar',
    fields: [
      { key: 'msgEnabled', label: 'Mesaj takibi', type: 'toggle', group: 'Takip Sistemleri' },
      { key: 'voiceEnabled', label: 'Ses takibi', type: 'toggle', group: 'Takip Sistemleri' },
      { key: 'reportsEnabled', label: 'Otomatik raporlama', type: 'toggle', group: 'Takip Sistemleri' },
      { key: 'reportChannelId', label: 'Rapor kanalı', type: 'channel', channelTypes: ['text'], group: 'Raporlama' },
      { key: 'daily', label: 'Günlük rapor', type: 'toggle', group: 'Raporlama' },
      { key: 'weekly', label: 'Haftalık rapor', type: 'toggle', group: 'Raporlama' },
      { key: 'monthly', label: 'Aylık rapor', type: 'toggle', group: 'Raporlama' },
      { key: 'visibilityMode', label: 'İstatistikleri kimler görebilir?', type: 'select', options: [{ value: 'managers', label: 'Yöneticiler (Sunucuyu Yönet)' }, { value: 'selected_roles', label: 'Seçili roller' }, { value: 'everyone', label: 'Herkes' }], group: 'Görünürlük & Saklama' },
      { key: 'allowedRoles', label: 'İzinli roller', type: 'multiRole', maxItems: 25, group: 'Görünürlük & Saklama', help: 'Görünürlük "Seçili roller" olduğunda geçerlidir.' },
      { key: 'retentionDays', label: 'Veri saklama süresi (gün)', type: 'number', min: 0, max: 3650, group: 'Görünürlük & Saklama', help: '0 = sınırsız.' },
      { key: 'messageExcludedChannels', label: 'Mesaj takibinden hariç kanallar', type: 'multiChannel', channelTypes: ['text'], maxItems: 50, group: 'Hariç Tutulanlar' },
      { key: 'messageExcludedRoles', label: 'Mesaj takibinden hariç roller', type: 'multiRole', maxItems: 25, group: 'Hariç Tutulanlar' },
      { key: 'voiceExcludedChannels', label: 'Ses takibinden hariç kanallar', type: 'multiChannel', channelTypes: ['voice'], maxItems: 50, group: 'Hariç Tutulanlar' },
      { key: 'voiceExcludedRoles', label: 'Ses takibinden hariç roller', type: 'multiRole', maxItems: 25, group: 'Hariç Tutulanlar' },
    ],
    yukle: memberYukle,
    kaydet: memberKaydet,
    ozet(config) {
      if (!config.enabled) return 'İstatistik takibi kapalı';
      const parcalar = [config.msgEnabled && 'Mesaj', config.voiceEnabled && 'Ses', config.reportsEnabled && 'Rapor'].filter(Boolean);
      return parcalar.length ? parcalar.join(' • ') : 'Alt sistem seçilmedi';
    },
  },
  {
    id: 'auto_replies',
    name: 'Oto-Cevap',
    description: 'Belirli kelimelere ya da özel komutlara otomatik yanıt verir; yeni kuralları panelden ekleyip düzenleyebilirsin.',
    category: 'otomasyon',
    icon: 'messageSquare',
    accent: '#a78bfa',
    command: '/otocevap',
    fields: [],
    koleksiyon: 'autoReplies',
    yukle(guildId) {
      return { enabled: otoCevapVerisi(guildId).enabled };
    },
    kaydet(guildId, values, enabled) {
      const ham = getConfig(guildId, 'auto_replies', { items: [] });
      const yeni = { ...ham, enabled: enabled === undefined ? ham.enabled !== false : Boolean(enabled), items: Array.isArray(ham.items) ? ham.items : [] };
      setConfig(guildId, 'auto_replies', yeni);
    },
    ozet(config, ctx) {
      const adet = otoCevapVerisi(ctx.guildId).items.length;
      return `${adet} kural ${config.enabled ? 'aktif' : '• sistem kapalı'}`;
    },
  },
  {
    id: 'scheduled_messages',
    name: 'Zamanlı Mesajlar',
    description: 'Seçtiğin kanala düzenli aralıklarla otomatik mesaj ya da hatırlatma gönderebilirsin.',
    category: 'otomasyon',
    icon: 'clock',
    accent: '#fbbf24',
    command: '/otomesaj',
    fields: [],
    koleksiyon: 'scheduledMessages',
    yukle(guildId) {
      return { enabled: zamanliMesajVerisi(guildId).enabled };
    },
    kaydet(guildId, values, enabled) {
      const ham = getConfig(guildId, 'scheduled_messages', { items: [] });
      const yeni = { ...ham, enabled: enabled === undefined ? ham.enabled !== false : Boolean(enabled), items: Array.isArray(ham.items) ? ham.items : [] };
      setConfig(guildId, 'scheduled_messages', yeni);
    },
    ozet(config, ctx) {
      const adet = zamanliMesajVerisi(ctx.guildId).items.length;
      return `${adet} görev ${config.enabled ? 'aktif' : '• sistem kapalı'}`;
    },
  },
];

function sayiAralik(deger, min, max, varsayilan) {
  const sayi = Number(deger);
  if (!Number.isFinite(sayi)) return varsayilan;
  return Math.min(max, Math.max(min, sayi));
}

const KATEGORILER = [
  { id: 'guvenlik', ad: 'Güvenlik', icon: 'shield', renk: '#ff4d6d' },
  { id: 'karsilama', ad: 'Karşılama & Kayıt', icon: 'hand', renk: '#ff7a59' },
  { id: 'destek', ad: 'Destek', icon: 'lifeBuoy', renk: '#8b7cf6' },
  { id: 'topluluk', ad: 'Topluluk', icon: 'users', renk: '#38bdf8' },
  { id: 'otomasyon', ad: 'Otomasyon', icon: 'zap', renk: '#34d399' },
  { id: 'istatistik', ad: 'İstatistik', icon: 'barChart', renk: '#22d3ee' },
];

const FEATURE_MAP = new Map(FEATURES.map((f) => [f.id, f]));

function kategoriGetir(id) {
  return KATEGORILER.find((k) => k.id === id) || KATEGORILER[0];
}

function koleksiyonSayisi(feature, guildId) {
  if (!feature.koleksiyon) return null;
  if (feature.koleksiyon === 'ticketTypes') {
    return (
      db.prepare('SELECT COUNT(*) AS c FROM ticket_types WHERE guild_id = ?').get(guildId)?.c || 0
    );
  }
  if (feature.koleksiyon === 'statusRules') return durumRolVerisi(guildId).rules.length;
  if (feature.koleksiyon === 'autoReplies') return otoCevapVerisi(guildId).items.length;
  if (feature.koleksiyon === 'scheduledMessages') return zamanliMesajVerisi(guildId).items.length;
  return null;
}

function koleksiyonEtiketi(feature) {
  return (
    {
      ticketTypes: 'Ticket kategorileri',
      statusRules: 'Durum rol kuralları',
      autoReplies: 'Oto-cevap kuralları',
      scheduledMessages: 'Zamanlı mesaj görevleri',
    }[feature.koleksiyon] || null
  );
}

function ozetHesapla(feature, config, guildId) {
  try {
    return feature.ozet(config, { guildId });
  } catch {
    return config.enabled ? 'Aktif' : 'Kapalı';
  }
}

function ozellikNesnesi(feature, guildId, detay = false) {
  const config = feature.yukle(guildId);
  const kategori = kategoriGetir(feature.category);
  const sayi = koleksiyonSayisi(feature, guildId);
  const nesne = {
    id: feature.id,
    name: feature.name,
    description: feature.description,
    category: feature.category,
    categoryName: kategori.ad,
    categoryColor: kategori.renk,
    icon: feature.icon,
    accent: feature.accent,
    command: feature.command,
    enabled: Boolean(config.enabled),
    summary: ozetHesapla(feature, config, guildId),
    collection: feature.koleksiyon
      ? { type: feature.koleksiyon, label: koleksiyonEtiketi(feature), count: sayi }
      : null,
    canPublish: feature.id === 'ticket',
  };
  if (detay) {
    nesne.fields = feature.fields;
    nesne.config = config;
  }
  return nesne;
}

function ozellikleriGetir(guildId) {
  return {
    categories: KATEGORILER,
    features: FEATURES.map((f) => ozellikNesnesi(f, guildId, true)),
  };
}

function ozellikGetir(id, guildId, detay = true) {
  const feature = FEATURE_MAP.get(id);
  if (!feature) hata('Özellik bulunamadı.', 404);
  return ozellikNesnesi(feature, guildId, detay);
}

function ozellikGuncelle(id, guildId, payload, resources) {
  const feature = FEATURE_MAP.get(id);
  if (!feature) hata('Özellik bulunamadı.', 404);
  if (!nesneMi(payload)) hata('Geçersiz istek gövdesi.');

  const enabled = varMi(payload, 'enabled') ? boolDogrula(payload.enabled, 'Durum') : undefined;
  const values = alanlariTemizle(feature, payload, resources);
  const degisenAlanlar = feature.fields.filter((a) => varMi(values, a.key)).map((a) => a.label);
  if (enabled === undefined && degisenAlanlar.length === 0) {
    hata('Güncellenecek bir alan gönderilmedi.');
  }

  const onceki = feature.yukle(guildId);
  feature.kaydet(guildId, values, enabled);
  const sonraki = feature.yukle(guildId);

  let aksiyon = 'update';
  let detay = '';
  if (enabled !== undefined && Boolean(onceki.enabled) !== Boolean(enabled) && degisenAlanlar.length === 0) {
    aksiyon = 'toggle';
    detay = `${feature.name} ${enabled ? 'açıldı' : 'kapatıldı'}`;
  } else {
    if (enabled !== undefined && Boolean(onceki.enabled) !== Boolean(enabled)) {
      detay += `${feature.name} ${enabled ? 'açıldı' : 'kapatıldı'}. `;
      aksiyon = 'toggle';
    }
    if (degisenAlanlar.length) {
      detay += `${feature.name} ayarları güncellendi: ${degisenAlanlar.join(', ')}`;
      if (aksiyon === 'toggle') aksiyon = 'update';
      else aksiyon = 'update';
    }
  }

  return {
    feature: ozellikNesnesi(feature, guildId, true),
    activity: { action: aksiyon, feature: feature.name, detail: detay.trim() },
    before: onceki,
    after: sonraki,
  };
}

/* ------------------------------------------------------------------ */
/*  Koleksiyonlar: Ticket türleri, durum rol kuralları, oto-cevap,     */
/*  zamanlı mesajlar                                                   */
/* ------------------------------------------------------------------ */

function koleksiyonFeatureGetir(id) {
  const feature = FEATURE_MAP.get(id);
  if (!feature?.koleksiyon) hata('Bu özellik için liste yönetimi bulunmuyor.', 404);
  return feature;
}

function ticketTurleriGetir(guildId) {
  return db
    .prepare('SELECT id, guild_id, name, emoji, description, category_id, support_role, welcome, style, questions FROM ticket_types WHERE guild_id = ? ORDER BY id')
    .all(guildId)
    .map((t) => ({
      id: t.id,
      name: t.name,
      emoji: t.emoji || '',
      description: t.description || '',
      categoryId: t.category_id || null,
      supportRoleId: t.support_role || null,
      welcome: t.welcome || '',
      style: t.style || 'Secondary',
      questionCount: (() => {
        try {
          const q = JSON.parse(t.questions || '[]');
          return Array.isArray(q) ? q.length : 0;
        } catch {
          return 0;
        }
      })(),
    }));
}

const TICKET_TUR_ALANLARI = [
  { key: 'name', label: 'Kategori adı', type: 'text', required: true, maxLength: 80 },
  { key: 'emoji', label: 'Emoji', type: 'text', maxLength: 64, help: 'Unicode emoji veya sunucu emojisi.' },
  { key: 'description', label: 'Açıklama', type: 'text', maxLength: 100 },
  { key: 'categoryId', label: 'Ticket kanallarının açılacağı kategori', type: 'channel', channelTypes: ['category'] },
  { key: 'supportRoleId', label: 'Kategoriye özel destek rolü', type: 'role' },
  { key: 'style', label: 'Buton stili', type: 'select', options: TICKET_STILLERI.map((s) => ({ value: s, label: s })), default: 'Secondary' },
  { key: 'welcome', label: 'Karşılama mesajı', type: 'textarea', maxLength: 1000, help: '{user}, {type}, {number} değişkenleri kullanılabilir.' },
];

function ticketTuruDogrula(payload, resources) {
  if (!nesneMi(payload)) hata('Geçersiz istek gövdesi.');
  const temiz = {};
  for (const alan of TICKET_TUR_ALANLARI) {
    if (!varMi(payload, alan.key)) continue;
    temiz[alan.key] = alanDogrula(alan, payload[alan.key], resources);
  }
  return temiz;
}

function ticketTuruEkle(guildId, payload, resources) {
  const v = ticketTuruDogrula(payload, resources);
  if (!v.name) hata('Kategori adı zorunlu.');
  const adet = db.prepare('SELECT COUNT(*) AS c FROM ticket_types WHERE guild_id = ?').get(guildId)?.c || 0;
  if (adet >= 25) hata('En fazla 25 ticket kategorisi ekleyebilirsiniz.');
  const sonuc = db
    .prepare(
      `INSERT INTO ticket_types (guild_id, name, emoji, description, category_id, support_role, welcome, style, questions)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]')`,
    )
    .run(
      guildId,
      v.name,
      v.emoji || null,
      v.description || null,
      v.categoryId || null,
      v.supportRoleId || null,
      v.welcome || null,
      v.style || 'Secondary',
    );
  return { id: Number(sonuc.lastInsertRowid), name: v.name };
}

function ticketTuruGuncelle(guildId, id, payload, resources) {
  const mevcut = db.prepare('SELECT * FROM ticket_types WHERE id = ? AND guild_id = ?').get(id, guildId);
  if (!mevcut) hata('Ticket kategorisi bulunamadı.', 404);
  const v = ticketTuruDogrula(payload, resources);
  if (varMi(v, 'name') && !v.name) hata('Kategori adı boş olamaz.');
  const esleme = {
    name: 'name',
    emoji: 'emoji',
    description: 'description',
    categoryId: 'category_id',
    supportRoleId: 'support_role',
    welcome: 'welcome',
    style: 'style',
  };
  const sutunlar = [];
  const degerler = [];
  for (const [alan, kolon] of Object.entries(esleme)) {
    if (!varMi(v, alan)) continue;
    sutunlar.push(`${kolon} = ?`);
    degerler.push(['emoji', 'description', 'categoryId', 'supportRoleId', 'welcome'].includes(alan) ? v[alan] || null : v[alan]);
  }
  if (!sutunlar.length) hata('Güncellenecek alan gönderilmedi.');
  db.prepare(`UPDATE ticket_types SET ${sutunlar.join(', ')} WHERE id = ? AND guild_id = ?`).run(...degerler, id, guildId);
  return { id, name: v.name || mevcut.name };
}

function ticketTuruSil(guildId, id) {
  const mevcut = db.prepare('SELECT * FROM ticket_types WHERE id = ? AND guild_id = ?').get(id, guildId);
  if (!mevcut) hata('Ticket kategorisi bulunamadı.', 404);
  db.prepare('DELETE FROM ticket_types WHERE id = ? AND guild_id = ?').run(id, guildId);
  return { id, name: mevcut.name };
}

function durumRolKurallariGetir(guildId) {
  return durumRolVerisi(guildId).rules;
}

const DURUM_KURAL_ALANLARI = [
  { key: 'text', label: 'Aranacak metin', type: 'text', required: true, maxLength: 120 },
  { key: 'roleId', label: 'Verilecek rol', type: 'role', required: true },
  { key: 'removeOnLeave', label: 'Durum kalkınca rolü geri al', type: 'toggle' },
  { key: 'caseSensitive', label: 'Büyük/küçük harf duyarlı', type: 'toggle' },
  { key: 'enabled', label: 'Kural aktif', type: 'toggle' },
  { key: 'dmEnabled', label: 'DM tebrik gönder', type: 'toggle' },
  { key: 'dmMessage', label: 'DM tebrik mesajı', type: 'textarea', required: true, maxLength: 1500, default: VARSAYILAN_DM_MESAJI, help: 'Değişkenler: {user}, {username}, {guild}, {role}, {text}, {status}' },
];

function durumRolKuraliDogrula(payload, resources) {
  if (!nesneMi(payload)) hata('Geçersiz istek gövdesi.');
  const temiz = {};
  for (const alan of DURUM_KURAL_ALANLARI) {
    if (!varMi(payload, alan.key)) continue;
    temiz[alan.key] = alanDogrula(alan, payload[alan.key], resources);
  }
  return temiz;
}

function durumRolKuraliEkle(guildId, payload, resources) {
  const veri = durumRolVerisi(guildId);
  if (veri.rules.length >= 50) hata('En fazla 50 durum rol kuralı ekleyebilirsiniz.');
  const v = durumRolKuraliDogrula(payload, resources);
  if (!v.text) hata('Aranacak metin zorunlu.');
  if (!v.roleId) hata('Rol seçimi zorunlu.');
  if (veri.rules.some((r) => r.text.toLocaleLowerCase('tr') === v.text.toLocaleLowerCase('tr') && r.roleId === v.roleId)) {
    hata('Bu metin ve rol için zaten bir kural var.');
  }
  const kural = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    text: v.text,
    roleId: v.roleId,
    removeOnLeave: v.removeOnLeave ?? true,
    caseSensitive: v.caseSensitive ?? false,
    enabled: v.enabled ?? true,
    dmEnabled: v.dmEnabled ?? false,
    dmMessage: v.dmMessage || VARSAYILAN_DM_MESAJI,
  };
  veri.rules.push(kural);
  durumRolKaydet(guildId, veri);
  return kural;
}

function durumRolKuraliGuncelle(guildId, id, payload, resources) {
  const veri = durumRolVerisi(guildId);
  const kural = veri.rules.find((r) => r.id === id);
  if (!kural) hata('Durum rol kuralı bulunamadı.', 404);
  const v = durumRolKuraliDogrula(payload, resources);
  if (!Object.keys(v).length) hata('Güncellenecek alan gönderilmedi.');
  if (varMi(v, 'dmMessage') && !v.dmMessage) v.dmMessage = VARSAYILAN_DM_MESAJI;
  Object.assign(kural, v);
  durumRolKaydet(guildId, veri);
  return kural;
}

function durumRolKuraliSil(guildId, id) {
  const veri = durumRolVerisi(guildId);
  const kural = veri.rules.find((r) => r.id === id);
  if (!kural) hata('Durum rol kuralı bulunamadı.', 404);
  veri.rules = veri.rules.filter((r) => r.id !== id);
  durumRolKaydet(guildId, veri);
  return kural;
}

const OTO_CEVAP_ALANLARI = [
  { key: 'trigger', label: 'Tetikleyici', type: 'text', required: true, maxLength: 100, help: 'Örn: sa, !site, ip ne' },
  { key: 'response', label: 'Cevap', type: 'textarea', required: true, maxLength: 2000, help: OTO_CEVAP_DEGISKEN_YARDIMI },
  { key: 'matchType', label: 'Eşleşme türü', type: 'select', options: [{ value: 'tam', label: 'Tam eşleşme' }, { value: 'icerir', label: 'İçinde geçerse' }, { value: 'baslar', label: 'Bununla başlarsa' }] },
  { key: 'asCard', label: 'V2 kart olarak gönder', type: 'toggle' },
  { key: 'title', label: 'Kart başlığı', type: 'text', maxLength: 100 },
];

function otoCevapDogrula(payload) {
  if (!nesneMi(payload)) hata('Geçersiz istek gövdesi.');
  const temiz = {};
  for (const alan of OTO_CEVAP_ALANLARI) {
    if (!varMi(payload, alan.key)) continue;
    temiz[alan.key] = alanDogrula(alan, payload[alan.key], null);
  }
  if (varMi(temiz, 'trigger')) {
    temiz.trigger = temiz.trigger.toLocaleLowerCase('tr');
    if (!temiz.trigger) hata('Tetikleyici boş olamaz.');
  }
  if (varMi(temiz, 'title') && !temiz.title) temiz.title = null;
  return temiz;
}

function otoCevapKurallariGetir(guildId) {
  return otoCevapVerisi(guildId).items;
}

function otoCevapKuraliEkle(guildId, payload) {
  const veri = otoCevapVerisi(guildId);
  if (veri.items.length >= 50) hata('En fazla 50 oto-cevap kuralı ekleyebilirsiniz.');
  const v = otoCevapDogrula(payload);
  if (!v.trigger) hata('Tetikleyici zorunlu.');
  if (!v.response) hata('Cevap metni zorunlu.');
  if (veri.items.some((k) => String(k.trigger || '').toLocaleLowerCase('tr') === v.trigger)) {
    hata('Bu tetikleyici için zaten bir oto-cevap var.');
  }
  const kural = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    trigger: v.trigger,
    response: v.response,
    title: v.title || null,
    matchType: v.matchType || 'tam',
    asCard: Boolean(v.asCard),
    createdBy: 'web-panel',
  };
  veri.items.push(kural);
  setConfig(guildId, 'auto_replies', { enabled: veri.enabled, items: veri.items });
  return kural;
}

function otoCevapKuraliGuncelle(guildId, id, payload) {
  const veri = otoCevapVerisi(guildId);
  const kural = veri.items.find((k) => k.id === id);
  if (!kural) hata('Oto-cevap kuralı bulunamadı.', 404);
  const v = otoCevapDogrula(payload);
  if (!Object.keys(v).length) hata('Güncellenecek alan gönderilmedi.');
  if (varMi(v, 'trigger') && veri.items.some((k) => k.id !== id && String(k.trigger || '').toLocaleLowerCase('tr') === v.trigger)) {
    hata('Bu tetikleyici başka bir kuralda kullanılıyor.');
  }
  Object.assign(kural, v);
  setConfig(guildId, 'auto_replies', { enabled: veri.enabled, items: veri.items });
  return kural;
}

function otoCevapKuraliSil(guildId, id) {
  const veri = otoCevapVerisi(guildId);
  const kural = veri.items.find((k) => k.id === id);
  if (!kural) hata('Oto-cevap kuralı bulunamadı.', 404);
  veri.items = veri.items.filter((k) => k.id !== id);
  setConfig(guildId, 'auto_replies', { enabled: veri.enabled, items: veri.items });
  return kural;
}

const SURE_ARALIK = /^(\d+)\s*(m|dk|dakika|h|sa|saat|d|g|gun|gün)$/i;

function sureCozumle(metin) {
  const eslesme = String(metin || '').trim().match(SURE_ARALIK);
  if (!eslesme) return null;
  const miktar = Number.parseInt(eslesme[1], 10);
  if (!Number.isFinite(miktar) || miktar <= 0) return null;
  const birim = eslesme[2].toLowerCase();
  if (['m', 'dk', 'dakika'].includes(birim)) return miktar * 60_000;
  if (['h', 'sa', 'saat'].includes(birim)) return miktar * 3_600_000;
  return miktar * 86_400_000;
}

const ZAMANLI_ALANLARI = [
  { key: 'channelId', label: 'Hedef kanal', type: 'channel', channelTypes: ['text'], required: true },
  { key: 'intervalText', label: 'Gönderim aralığı', type: 'text', required: true, maxLength: 20, placeholder: '30m, 2h, 1d', help: 'En az 5m, en fazla 30d. Örnek: 30m, 2h, 1d' },
  { key: 'title', label: 'Kart başlığı', type: 'text', maxLength: 100 },
  { key: 'content', label: 'Mesaj içeriği', type: 'textarea', required: true, maxLength: 2000 },
  { key: 'asCard', label: 'V2 kart olarak gönder', type: 'toggle' },
  { key: 'skipIfLastBot', label: 'Son mesaj botundaysa atla', type: 'toggle' },
  { key: 'active', label: 'Görev aktif', type: 'toggle' },
];

function zamanliDogrula(payload, resources) {
  if (!nesneMi(payload)) hata('Geçersiz istek gövdesi.');
  const temiz = {};
  for (const alan of ZAMANLI_ALANLARI) {
    if (!varMi(payload, alan.key)) continue;
    temiz[alan.key] = alanDogrula(alan, payload[alan.key], resources);
  }
  if (varMi(temiz, 'intervalText')) {
    const ms = sureCozumle(temiz.intervalText);
    if (!ms) hata('Gönderim aralığı geçersiz. Örnek: 30m, 2h, 1d.');
    if (ms < 5 * 60_000 || ms > 30 * 86_400_000) hata('Gönderim aralığı en az 5 dakika, en fazla 30 gün olabilir.');
    temiz.intervalMs = ms;
    temiz.intervalText = temiz.intervalText.trim().toLowerCase();
  }
  if (varMi(temiz, 'title') && !temiz.title) temiz.title = null;
  return temiz;
}

function sureMetni(ms) {
  const sure = Number(ms);
  if (!Number.isFinite(sure) || sure <= 0) return '';
  if (sure % 86_400_000 === 0) return `${sure / 86_400_000}g`;
  if (sure % 3_600_000 === 0) return `${sure / 3_600_000}h`;
  return `${Math.max(1, Math.round(sure / 60_000))}m`;
}

function zamanliMesajlariGetir(guildId) {
  return zamanliMesajVerisi(guildId).items.map((g) => ({
    ...g,
    intervalText: g.intervalText || sureMetni(g.intervalMs),
  }));
}

function zamanliMesajEkle(guildId, payload, resources) {
  const veri = zamanliMesajVerisi(guildId);
  if (veri.items.length >= 25) hata('En fazla 25 zamanlı mesaj görevi ekleyebilirsiniz.');
  const v = zamanliDogrula(payload, resources);
  if (!v.channelId) hata('Hedef kanal seçimi zorunlu.');
  if (!v.intervalMs) hata('Gönderim aralığı zorunlu.');
  if (!v.content) hata('Mesaj içeriği zorunlu.');
  const aktif = v.active ?? true;
  const gorev = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    channelId: v.channelId,
    intervalMs: v.intervalMs,
    intervalText: v.intervalText,
    title: v.title || null,
    content: v.content,
    asCard: Boolean(v.asCard),
    skipIfLastBot: v.skipIfLastBot !== false,
    active: aktif,
    nextRunAt: aktif ? Date.now() + v.intervalMs : 0,
    createdBy: 'web-panel',
  };
  veri.items.push(gorev);
  setConfig(guildId, 'scheduled_messages', { enabled: veri.enabled, items: veri.items });
  return gorev;
}

function zamanliMesajGuncelle(guildId, id, payload, resources) {
  const veri = zamanliMesajVerisi(guildId);
  const gorev = veri.items.find((g) => g.id === id);
  if (!gorev) hata('Zamanlı mesaj görevi bulunamadı.', 404);
  const v = zamanliDogrula(payload, resources);
  if (!Object.keys(v).length) hata('Güncellenecek alan gönderilmedi.');
  const eskiAktif = gorev.active !== false;
  const eskiInterval = Number(gorev.intervalMs);
  const yeniAktif = varMi(v, 'active') ? v.active : eskiAktif;
  const yeniInterval = v.intervalMs || eskiInterval;

  Object.assign(gorev, v);
  if (yeniAktif && (!eskiAktif || yeniInterval !== eskiInterval)) {
    gorev.nextRunAt = Date.now() + yeniInterval;
  }
  if (!yeniAktif) gorev.nextRunAt = 0;

  setConfig(guildId, 'scheduled_messages', { enabled: veri.enabled, items: veri.items });
  return gorev;
}

function zamanliMesajSil(guildId, id) {
  const veri = zamanliMesajVerisi(guildId);
  const gorev = veri.items.find((g) => g.id === id);
  if (!gorev) hata('Zamanlı mesaj görevi bulunamadı.', 404);
  veri.items = veri.items.filter((g) => g.id !== id);
  setConfig(guildId, 'scheduled_messages', { enabled: veri.enabled, items: veri.items });
  return gorev;
}

function koleksiyonListele(featureId, guildId) {
  const feature = koleksiyonFeatureGetir(featureId);
  switch (feature.koleksiyon) {
    case 'ticketTypes':
      return { type: feature.koleksiyon, label: koleksiyonEtiketi(feature), items: ticketTurleriGetir(guildId), fields: TICKET_TUR_ALANLARI };
    case 'statusRules':
      return { type: feature.koleksiyon, label: koleksiyonEtiketi(feature), items: durumRolKurallariGetir(guildId), fields: DURUM_KURAL_ALANLARI };
    case 'autoReplies':
      return { type: feature.koleksiyon, label: koleksiyonEtiketi(feature), items: otoCevapKurallariGetir(guildId), fields: OTO_CEVAP_ALANLARI };
    case 'scheduledMessages':
      return { type: feature.koleksiyon, label: koleksiyonEtiketi(feature), items: zamanliMesajlariGetir(guildId), fields: ZAMANLI_ALANLARI };
    default:
      return hata('Liste bulunamadı.', 404);
  }
}

function koleksiyonOgeEkle(featureId, guildId, payload, resources) {
  const feature = koleksiyonFeatureGetir(featureId);
  let sonuc;
  switch (feature.koleksiyon) {
    case 'ticketTypes':
      sonuc = ticketTuruEkle(guildId, payload, resources);
      break;
    case 'statusRules':
      sonuc = durumRolKuraliEkle(guildId, payload, resources);
      break;
    case 'autoReplies':
      sonuc = otoCevapKuraliEkle(guildId, payload);
      break;
    case 'scheduledMessages':
      sonuc = zamanliMesajEkle(guildId, payload, resources);
      break;
    default:
      hata('Liste bulunamadı.', 404);
  }
  return {
    item: sonuc,
    activity: { action: 'create', feature: feature.name, detail: `${koleksiyonEtiketi(feature)}: yeni kayıt eklendi (${sonuc.name || sonuc.text || sonuc.trigger || sonuc.title || 'Görev'})` },
  };
}

function koleksiyonOgeGuncelle(featureId, guildId, itemId, payload, resources) {
  const feature = koleksiyonFeatureGetir(featureId);
  let sonuc;
  switch (feature.koleksiyon) {
    case 'ticketTypes':
      sonuc = ticketTuruGuncelle(guildId, Number(itemId), payload, resources);
      break;
    case 'statusRules':
      sonuc = durumRolKuraliGuncelle(guildId, itemId, payload, resources);
      break;
    case 'autoReplies':
      sonuc = otoCevapKuraliGuncelle(guildId, itemId, payload);
      break;
    case 'scheduledMessages':
      sonuc = zamanliMesajGuncelle(guildId, itemId, payload, resources);
      break;
    default:
      hata('Liste bulunamadı.', 404);
  }
  return {
    item: sonuc,
    activity: { action: 'update', feature: feature.name, detail: `${koleksiyonEtiketi(feature)} güncellendi (${sonuc.name || sonuc.text || sonuc.trigger || sonuc.title || 'Görev'})` },
  };
}

function koleksiyonOgeSil(featureId, guildId, itemId) {
  const feature = koleksiyonFeatureGetir(featureId);
  let sonuc;
  switch (feature.koleksiyon) {
    case 'ticketTypes':
      sonuc = ticketTuruSil(guildId, Number(itemId));
      break;
    case 'statusRules':
      sonuc = durumRolKuraliSil(guildId, itemId);
      break;
    case 'autoReplies':
      sonuc = otoCevapKuraliSil(guildId, itemId);
      break;
    case 'scheduledMessages':
      sonuc = zamanliMesajSil(guildId, itemId);
      break;
    default:
      hata('Liste bulunamadı.', 404);
  }
  return {
    item: sonuc,
    activity: { action: 'delete', feature: feature.name, detail: `${koleksiyonEtiketi(feature)} kaldırıldı (${sonuc.name || sonuc.text || sonuc.trigger || sonuc.title || 'Görev'})` },
  };
}

/* ------------------------------------------------------------------ */
/*  Ticket panelini Discord'a yayınlama                                */
/* ------------------------------------------------------------------ */

async function ticketPaneliniYayinla(guildId, { discordIstek }) {
  const ayarlar = ticketSatiri(guildId);
  if (!ayarlar.panel_channel) hata('Önce ticket paneli için bir kanal seçip kaydetmelisiniz.');
  const turSayisi = db.prepare('SELECT COUNT(*) AS c FROM ticket_types WHERE guild_id = ?').get(guildId)?.c || 0;
  if (!turSayisi) hata('Panel yayınlamak için en az bir ticket kategorisi ekleyin.');

  const gorunum = ticketMod.panelOlustur(guildId);
  if (!gorunum) hata('Ticket paneli oluşturulamadı. Kategori ve panel ayarlarını kontrol edin.');

  let govde;
  try {
    govde = JSON.parse(JSON.stringify(gorunum));
  } catch {
    hata('Ticket paneli verisi hazırlanamadı.');
  }

  let eskiSilindi = false;
  if (ayarlar.panel_channel && ayarlar.panel_message) {
    try {
      await discordIstek(`/channels/${ayarlar.panel_channel}/messages/${ayarlar.panel_message}`, { method: 'DELETE' });
      eskiSilindi = true;
    } catch {
      // Eski mesaj silinmiş olabilir; yeni panel yine de gönderilir.
    }
  }

  const mesaj = await discordIstek(`/channels/${ayarlar.panel_channel}/messages`, {
    method: 'POST',
    body: {
      components: govde.components,
      flags: govde.flags ?? 32768,
      allowed_mentions: { parse: [] },
    },
  });

  db.prepare('UPDATE ticket_settings SET panel_message = ? WHERE guild_id = ?').run(mesaj.id, guildId);

  return {
    channelId: ayarlar.panel_channel,
    messageId: mesaj.id,
    categoryCount: turSayisi,
    oldMessageDeleted: eskiSilindi,
  };
}

module.exports = {
  HttpError,
  FEATURES,
  KATEGORILER,
  ozellikleriGetir,
  ozellikGetir,
  ozellikGuncelle,
  koleksiyonListele,
  koleksiyonOgeEkle,
  koleksiyonOgeGuncelle,
  koleksiyonOgeSil,
  ticketPaneliniYayinla,
  ticketTurleriGetir,
};
