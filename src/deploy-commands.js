require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const FORCE_DEPLOY = process.argv.includes('--force');
const GUILD_MODE = process.argv.includes('--guild');
const CLEAR_GUILD = process.argv.includes('--clear-guild');

const MIN_ARALIK_MS = 15_000;
const LOCK_SURE_MS = 60_000;

const token = process.env.TOKEN?.trim();
const clientId = process.env.CLIENT_ID?.trim();
const guildId = process.env.GUILD_ID?.trim();

if (!token || !clientId) {
  console.error('❌ .env içinde TOKEN veya CLIENT_ID eksik!');
  process.exit(1);
}

if ((GUILD_MODE || CLEAR_GUILD) && !guildId) {
  console.error('❌ --guild veya --clear-guild kullanmak için .env içinde GUILD_ID tanımlı olmalı!');
  process.exit(1);
}

const hedefEtiket = CLEAR_GUILD
  ? `clear-guild-${guildId}`
  : GUILD_MODE
    ? `guild-${guildId}`
    : 'global';

const cacheDir = path.join(__dirname, '..', '.cache');
const lockFile = path.join(cacheDir, 'deploy-commands.lock');
const stateFile = path.join(cacheDir, `deploy-state-${hedefEtiket}.json`);

function jsDosyalariniBul(klasorYolu) {
  if (!fs.existsSync(klasorYolu)) return [];
  const sonuc = [];

  for (const giris of fs.readdirSync(klasorYolu, { withFileTypes: true })) {
    const tamYol = path.join(klasorYolu, giris.name);
    if (giris.isDirectory()) {
      sonuc.push(...jsDosyalariniBul(tamYol));
    } else if (giris.isFile() && giris.name.endsWith('.js')) {
      sonuc.push(tamYol);
    }
  }

  return sonuc;
}

console.log('1/4 Komut dosyaları taranıyor...');

const commands = [];
const seenCommands = new Map();
const commandsPath = path.join(__dirname, 'commands');

if (!CLEAR_GUILD) {
  const commandFiles = jsDosyalariniBul(commandsPath);

  for (const filePath of commandFiles) {
    const fileName = path.relative(commandsPath, filePath);
    let mod;

    try {
      mod = require(filePath);
    } catch (err) {
      console.error(`❌ "${fileName}" yüklenirken hata oluştu:`, err.message);
      continue;
    }

    if (!mod?.data || typeof mod.data.toJSON !== 'function') {
      console.warn(`⚠️ "${fileName}" dosyasında geçerli bir "data" (SlashCommandBuilder) bulunamadı, atlanıyor.`);
      continue;
    }

    const commandJson = mod.data.toJSON();
    if (seenCommands.has(commandJson.name)) {
      console.warn(
        `⚠️ Çakışan komut adı atlandı: "/${commandJson.name}" ("${fileName}" dosyası, daha önce "${seenCommands.get(commandJson.name)}" içinde tanımlanmış).`,
      );
      continue;
    }

    seenCommands.set(commandJson.name, fileName);
    commands.push(commandJson);
  }
}

console.log(
  CLEAR_GUILD
    ? `2/4 Test sunucusu (${guildId}) komut temizliği hazırlanıyor...`
    : `2/4 ${commands.length} komut hazırlandı (${GUILD_MODE ? `Test Sunucusu: ${guildId}` : 'Global - Tüm Sunucular'}).`,
);

fs.mkdirSync(cacheDir, { recursive: true });

function kilitAl() {
  if (fs.existsSync(lockFile)) {
    try {
      const lockStat = fs.statSync(lockFile);
      if (Date.now() - lockStat.mtimeMs < LOCK_SURE_MS) {
        return false;
      }
    } catch {}
  }
  fs.writeFileSync(lockFile, String(process.pid), 'utf8');
  return true;
}

function kilitBirak() {
  try {
    if (fs.existsSync(lockFile)) fs.unlinkSync(lockFile);
  } catch {}
}

function oncekiDurumuOku() {
  if (!fs.existsSync(stateFile)) return null;
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    return null;
  }
}

function yeniDurumuKaydet(hash) {
  fs.writeFileSync(
    stateFile,
    JSON.stringify(
      {
        hash,
        mode: hedefEtiket,
        count: commands.length,
        updatedAt: Date.now(),
      },
      null,
      2,
    ),
    'utf8',
  );
}

const payloadJson = JSON.stringify(commands);
const mevcutHash = crypto.createHash('sha256').update(payloadJson).digest('hex');
const oncekiDurum = oncekiDurumuOku();

if (!FORCE_DEPLOY && !CLEAR_GUILD && oncekiDurum?.hash === mevcutHash && oncekiDurum?.mode === hedefEtiket) {
  console.log('4/4 ✅ Komutlarda değişiklik yok, rate limit korunması için API isteği atlandı.');
  process.exit(0);
}

if (!FORCE_DEPLOY && oncekiDurum?.updatedAt && Date.now() - oncekiDurum.updatedAt < MIN_ARALIK_MS) {
  const kalanSn = Math.ceil((MIN_ARALIK_MS - (Date.now() - oncekiDurum.updatedAt)) / 1000);
  console.warn(`⚠️ Son deploy üzerinden henüz ${kalanSn} sn geçmedi. Sınırı aşmamak için işlem durduruldu (--force ile zorlayabilirsin).`);
  process.exit(0);
}

if (!kilitAl()) {
  console.warn('⚠️ Başka bir deploy işlemi zaten çalışıyor, sınırı aşmamak için çıkılıyor.');
  process.exit(0);
}

process.on('exit', kilitBirak);
process.on('SIGINT', () => {
  kilitBirak();
  process.exit(1);
});

const bekle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchIleYukle(deneme = 1, maxDeneme = 2) {
  const url =
    GUILD_MODE || CLEAR_GUILD
      ? `https://discord.com/api/v10/applications/${clientId}/guilds/${guildId}/commands`
      : `https://discord.com/api/v10/applications/${clientId}/commands`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bot ${token}`,
        'Content-Type': 'application/json',
      },
      body: payloadJson,
      signal: controller.signal,
    });

    const text = await res.text();

    if (res.status === 429) {
      let parsed = {};
      try {
        parsed = JSON.parse(text);
      } catch {}

      const headerRetry = Number(res.headers.get('retry-after'));
      const bodyRetry = Number(parsed.retry_after);
      const retrySn = Math.max(
        Number.isFinite(bodyRetry) ? bodyRetry : 0,
        Number.isFinite(headerRetry) ? headerRetry : 0,
        15,
      );

      if (deneme <= maxDeneme) {
        const bekleMs = Math.ceil((retrySn + 3) * 1000);
        console.warn(`⏳ Discord rate limit (429): ${(bekleMs / 1000).toFixed(1)} sn bekleniyor (${deneme}/${maxDeneme})...`);
        await bekle(bekleMs);
        return fetchIleYukle(deneme + 1, maxDeneme);
      }

      throw new Error(`Rate limit sürdü (retry_after: ${retrySn} sn). Lütfen süre bitene kadar hiç istek atma.`);
    }

    if (!res.ok) {
      throw new Error(`Discord HTTP ${res.status}: ${text.slice(0, 400)}`);
    }

    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

(async () => {
  try {
    console.log('3/4 Discord API ile bağlantı kuruluyor...');
    await fetchIleYukle();
    yeniDurumuKaydet(mevcutHash);
    console.log(
      CLEAR_GUILD
        ? `4/4 ✅ Test sunucusundaki (${guildId}) eski guild komutları temizlendi.`
        : `4/4 ✅ ${commands.length} komut ${GUILD_MODE ? `test sunucusuna (${guildId})` : 'global olarak (tüm sunuculara)'} yüklendi.`,
    );
    kilitBirak();
    process.exit(0);
  } catch (err) {
    kilitBirak();
    console.error('❌ Komutlar Discord\'a yüklenirken hata oluştu:', err.message || err);
    process.exit(1);
  }
})();