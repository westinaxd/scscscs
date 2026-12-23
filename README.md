# Weston — Discord Bot & Kontrol Paneli

**Weston**, Discord sunucuları için moderasyon, destek, karşılama ve otomasyon araçlarını tek çatı altında toplayan bir Discord botudur. Bu depo botun kendisinin yanında, **aynı SQLite veritabanını** kullanan modern bir web kontrol paneli de içerir: panelden yaptığınız her değişiklik botun okuduğu ayarlara anında yazılır.

> Geliştirici: **westina** · Bot: `Weston#4140` · Panel: `http://localhost:3000/panel`

---

## İçindekiler

1. [Öne Çıkanlar](#öne-çıkanlar)
2. [Klasör Yapısı](#klasör-yapısı)
3. [Gereksinimler](#gereksinimler)
4. [Kurulum ve Yerel Çalıştırma](#kurulum-ve-yerel-çalıştırma)
5. [Ortam Değişkenleri](#ortam-değişkenleri)
6. [Kontrol Paneli](#kontrol-paneli)
7. [Yönetilebilir Özellikler](#yönetilebilir-özellikler)
8. [API Özeti](#api-özeti)
9. [Güvenlik](#güvenlik)
10. [Yayın (Deployment)](#yayın-deployment)
11. [Sorun Giderme](#sorun-giderme)

---

## Öne Çıkanlar

- **Tanıtım sayfası (`/`)**: Botun tanıtımı, canlı çevrimiçi durumu, özellik listesi, herkese açık slash komut kataloğu, davet bağlantısı ve kontrol paneline giriş.
- **Yönetici girişi (`/giris`)**: `.env` içindeki `PANEL_PASSWORD` ile giriş; imzalı, `HttpOnly` ve `SameSite=Lax` çerez tabanlı 12 saatlik oturum.
- **Kontrol paneli (`/panel`)**: Tek sayfa uygulama (hash yönlendirme) hâlinde:
  - **Genel Bakış** — sunucu özeti, canlı istatistikler, bot durumu, hızlı aç/kapat anahtarları ve son aktiviteler.
  - **Özellikler** — 12 modülün tamamı için ayrıntılı ayar formları; toggle, metin, sayı, kanal/rol seçimi, renk seçici, etiket listeleri ve koleksiyon yönetimi (ekle / düzenle / sil).
  - **Komutlar** — 69 slash komutunun aranabilir, kategori filtreli kataloğu (sahip komutları işaretli).
  - **Bot Bilgisi** — Discord profili, davet bağlantısı (kopyala / davet et), sistem durumu (gecikme, çalışma süresi, RSS, sunucu sayısı), sunucu kaynakları.
  - **Aktivite** — panelde yapılan tüm işlemlerin denetim kaydı (giriş/çıkış dâhil).
  - Sunucu seçici (botun bulunduğu tüm sunucular), otomatik yenileme, bildirimler (toast), erişilebilir modallar (klavye + `Escape`), mobil uyumlu kenar çubuğu.
- **Bot ile gerçek entegrasyon**: Panel, botun `data.db` dosyasını kullanır: modül ayarları `settings` tablosuna, Ticket ayarları ise botun `src/modules/ticket.js` ile paylaştığı `ticket_settings` ve `ticket_types` tablolarına yazılır. Açma/kapama ve ayar değişiklikleri botun davranışını doğrudan etkiler.
- **Canlı bot durumu**: Bot her 15 saniyede `.data/bot-heartbeat.json` dosyasına kalp atışı yazar; web paneli 60 saniyeden taze sinyali "çevrimiçi" kabul eder.
- **Sıkı güvenlik**: Panel, Discord `TOKEN`'ını asla tarayıcıya göndermez; tüm Discord REST çağrıları sunucu tarafından yapılır. Tüm yanıtlarda katı `Content-Security-Policy` (inline script/style yok), API'de CSRF doğrulaması, giriş denemesi sınırlama ve güvenli çerez ayarları vardır.

---

## Klasör Yapısı

```
.
├── src/                        # Discord botu (discord.js v14)
│   ├── index.js                # Bot giriş noktası
│   ├── database.js             # SQLite (better-sqlite3) bağlantısı, getConfig/setConfig
│   ├── events/
│   │   ├── ready.js            # Kalp atışı (heartbeat) yazıcısı
│   │   ├── otoSistemler.js     # Oto-cevap & zamanlı mesaj zamanlayıcıları
│   │   └── ...
│   ├── modules/                # ticket, tempvoice, inviteTracker, memberManagement, ...
│   └── commands/               # Slash komutları
├── web/                        # Web sitesi + kontrol paneli (Express 4)
│   ├── server.js               # API + sayfa sunucusu, CSP, oturum/CSRF ara katmanları
│   ├── lib/
│   │   ├── auth.js             # İmzalı çerez oturumu, giriş limiti, CSRF
│   │   ├── discord.js          # Discord REST çağrıları (token yalnızca burada)
│   │   ├── features.js         # 12 özelliğin şeması, doğrulaması, koleksiyon CRUD'u
│   │   ├── commands.js         # Slash komut kataloğu (TR açıklamalarla)
│   │   └── activity.js         # web_activity tablosu (denetim kaydı)
│   └── public/
│       ├── index.html          # Tanıtım sayfası
│       ├── giris.html          # Yönetici girişi
│       ├── panel.html          # Kontrol paneli kabuğu
│       ├── 404.html
│       ├── css/                # base.css, site.css, panel.css
│       └── js/                 # common.js, site.js, auth.js, panel-*.js
├── data.db                     # Bot + panel ortak SQLite veritabanı (WAL)
├── .data/bot-heartbeat.json    # Bot çalışırken otomatik oluşur
├── .env                        # Gizli anahtarlar (depoya eklemeyin!)
├── ecosystem.config.js         # PM2 yapılandırması (weston + weston-web)
└── package.json
```

---

## Gereksinimler

- **Node.js 20+** (geliştirme ortamı: Node 26)
- **npm**
- Botun bulunduğu bir Discord sunucusu ve Discord Developer Portal'dan alınmış bot tokenı
- İsteğe bağlı: **PM2** (üretimde süreç yönetimi için), HTTPS için bir ters vekil sunucu (Nginx, Caddy, Cloudflare Tunnel vb.)

---

## Kurulum ve Yerel Çalıştırma

```bash
# 1) Bağımlılıkları kurun
npm install

# 2) .env dosyasını düzenleyin (.env.example dosyasını kopyalayarak başlayabilirsiniz;
#    aşağıdaki "Ortam Değişkenleri" bölümüne de bakın). Özellikle PANEL_PASSWORD ve
#    SESSION_SECRET değerlerini değiştirin.

# 3) Slash komutlarını Discord'a kaydedin (ilk kurulumda veya komutlar değiştiğinde)
npm run deploy

# 4) Web sitesi + paneli başlatın (terminal 1)
npm run web
#    → http://localhost:3000

# 5) Botu başlatın (terminal 2)
npm start
```

Panelde oturum açmak için `http://localhost:3000/giris` adresine gidin ve `.env` içindeki `PANEL_PASSWORD` değerini girin. Girişten sonra `/panel` sayfası açılır.

> **İpucu:** Botu çalıştırmadan da paneli kullanabilirsiniz; ancak "Bot çevrimdışı" görünür. Bot başladıktan sonra en geç 15 saniye içinde panel durumu "Çevrimiçi" olur. Kalp atışı dosyasının güncellenmesi 60 saniyeden uzun sürerse bot çevrimdışı sayılır.

### Faydalı npm komutları

| Komut | Açıklama |
| --- | --- |
| `npm start` | Botu başlatır (`node src/index.js`) |
| `npm run web` | Web sitesi + kontrol panelini başlatır (`node web/server.js`) |
| `npm run deploy` | Slash komutlarını Discord'a kaydeder |
| `npm run pm2:start` | PM2 ile hem botu hem paneli başlatır |
| `npm run pm2:restart` / `npm run pm2:restart:web` | Botu / paneli yeniden başlatır |
| `npm run pm2:logs` / `npm run pm2:logs:web` | Bot / panel günlüklerini izler |

---

## Ortam Değişkenleri

Tüm ayarlar kök dizindeki `.env` dosyasından okunur. **`.env` dosyasını asla herkese açık bir depoya eklemeyin.**

### Bot

| Değişken | Zorunlu | Açıklama |
| --- | --- | --- |
| `TOKEN` | Evet | Discord bot tokenı. Yalnızca bot ve web sunucusu kullanır; tarayıcıya asla gönderilmez. |
| `CLIENT_ID` | Evet | Botun uygulama (client) kimliği. Davet bağlantısı ve komut kaydı için kullanılır. |
| `GUILD_ID` | Önerilir | Ana sunucu kimliği. Panelde varsayılan seçili sunucudur; komut kaydında da kullanılır. |
| `OWNER_ID` | Önerilir | Bot sahibinin Discord kullanıcı kimliği. |
| `STATUS_CHANNEL_ID` | İsteğe bağlı | Bot durum bildirimlerinin gönderildiği kanal. |

### Web / Panel

| Değişken | Varsayılan | Açıklama |
| --- | --- | --- |
| `PANEL_PASSWORD` | — (zorunlu) | Kontrol paneline giriş şifresi. Güçlü ve benzersiz bir değer kullanın. |
| `SESSION_SECRET` | — (zorunlu) | Oturum çerezini imzalayan gizli anahtar; **en az 32 karakter** olmalı. Değiştirilirse tüm oturumlar düşer. |
| `WEB_HOST` | `127.0.0.1` | Sunucunun dinleyeceği adres. Yerelde `127.0.0.1` bırakın; ters vekil arkasında da `127.0.0.1` önerilir. |
| `WEB_PORT` | `3000` | Sunucu portu. |
| `PUBLIC_URL` | `http://localhost:3000` | Sitenin herkese açık adresi (günlük ve bağlantılar için). |
| `COOKIE_SECURE` | `false` | `true` ise oturum çerezi yalnızca HTTPS üzerinden gönderilir. Üretimde HTTPS kullanıyorsanız `true` yapın. |
| `TRUST_PROXY` | `0` | Ters vekil (Nginx/Caddy vb.) arkasında `1` yapın; böylece istemci IP'si ve HTTPS bilgisi doğru okunur. |
| `PUBLIC_INVITE_URL` | — (isteğe bağlı) | Davet bağlantısını tamamen özel bir URL ile değiştirmek isterseniz. |
| `INVITE_PERMISSIONS` | `8` | Davet bağlantısındaki `permissions` değeri (varsayılan: Yönetici). |

> Panel açılışta `PANEL_PASSWORD` ve `SESSION_SECRET` değerlerini doğrular; eksik veya kısa ise başlamaz ve gerekli değişkenleri konsola yazar.

---

## Kontrol Paneli

### Giriş ve oturum

- `/panel` adresi oturum yoksa `/giris` sayfasına yönlendirir.
- Giriş, `PANEL_PASSWORD` ile yapılır. Şifre yanlışsa hata mesajı gösterilir; aynı IP'den 15 dakika içinde **8 hatalı denemeden** sonra girişler geçici olarak engellenir (`429`).
- Başarılı girişte `weston_panel` adlı imzalı çerez yazılır: `HttpOnly`, `SameSite=Lax`, 12 saat geçerli. Çerez `SESSION_SECRET` ile HMAC-SHA256 imzalandığı için tarayıcı tarafından değiştirilemez.
- Çıkış düğmesi (`Çıkış Yap`) hem çerezi siler hem sunucudaki oturumu sonlandırır ve `/giris` sayfasına dönülür.

### Ekranlar

| Görünüm | Hash | İçerik |
| --- | --- | --- |
| Genel Bakış | `#genel` | Sunucu adı, kaynak özetleri (üye, kanal, rol), bot çevrimiçi durumu, 4 istatistik kartı, hızlı özellik anahtarları, son aktiviteler. |
| Özellikler | `#ozellikler` | Kategori sekmeleriyle 12 özellik kartı. Karta veya "Düzenle" alanına tıklayınca ayar modalı açılır; kart üzerindeki anahtarla hızlıca aç/kapat yapılabilir. |
| Komutlar | `#komutlar` | 69 slash komutu; isim, açıklama ve alt komutlarda canlı arama, kategori filtreleri, alt komutları açılır liste. |
| Bot Bilgisi | `#bot` | Profil kartı, davet bağlantısı (kopyala / yeni sekmede aç), sistem durumu ve sunucu kaynakları. |
| Aktivite | `#aktivite` | Son panel işlemleri (yenileme düğmeli). |

### Ortak davranışlar

- **Sunucu seçici**: Botun bulunduğu sunucular arasında geçiş yapar; seçim `localStorage` anahtarı `weston.panel.guild` ile hatırlanır. Varsayılan `GUILD_ID` sunucusudur. Yalnızca botun erişebildiği sunucular API tarafından döndürülür.
- **Kaydetme**: Ayar modalındaki "Değişiklikleri Kaydet" yalnızca değişen alanları `PATCH` ile gönderir. Doğrulama hataları modal içinde Türkçe gösterilir ve ilk hatalı alana odaklanılır.
- **Koleksiyonlar**: Ticket kategorileri, durum rol kuralları, oto-cevap kuralları ve zamanlı mesaj görevleri ayrı kayıt modallarında eklenir/düzenlenir/silinir (silme işlemi onay ister). Kayıt eklemek üstteki özellik modalını kapatmaz; değişiklikler anında koleksiyona yansır.
- **Ticket panelini yayınlama**: Ticket özelliği modalındaki "Paneli Yayınla" düğmesi, seçili `panel_channel` kanalına ticket panelini gönderir; önceki panel mesajı silinir. Kanal seçilmemişse veya kategori yoksa işlem yapılmadan anlaşılır bir hata gösterilir.
- **Otomatik yenileme**: Sekme görünürken 25 saniyede bir genel bakış sessizce tazelenir; açık modal veya odaklanılmış form alanı varsa görünüm yeniden çizilmez.
- **Erişilebilirlik**: Modallar `role="dialog"`, `aria-modal`, odak tuzağı ve `Escape` ile kapanma destekler; ikonlar satır içi SVG'dir, harici font veya CDN kullanılmaz.

---

## Yönetilebilir Özellikler

Paneldeki "Özellik" anahtarı ilgili modülün `enabled` ayarına yazar. Bot kodu bu bayrağı (`automod`, `guard`, `welcome`, `ticket`, `kayit`, `tempvoice`, `statusRole`, `invites`, `memberManagement`, `auto_replies`, `scheduled_messages` vb.) çalışma zamanında okur. Aşağıdaki tablo panelde yönetilen 12 modülü özetler:

| # | Modül | Komut | Koleksiyon / Özel işlem | Başlıca ayarlar |
| --- | --- | --- | --- | --- |
| 1 | **AutoMod** (`automod`) | `/automod` | — | Davet/link/küfür/spam/CAPS/etiket filtreleri, uyarı limitleri, zaman aşımı, ek yasaklı kelimeler, izinli alan adları, muaf kanal/rol listeleri |
| 2 | **ModLog** (`modlog`) | `/modlog` | — | Ceza, üye/rol, kanal, mesaj, ses ve sunucu log kanalları (her kategori için ayrı aç/kapat) |
| 3 | **Giriş & Çıkış** (`welcome`) | `/giriş-çıkış` | — | Karşılama/ayrılış kanalı, otomatik rol, başlık ve mesajlar, kart modu ve arka planı, yeni hesap koruması |
| 4 | **Guard & Koruma** (`guard`) | `/koruma` | — | Anti-Nuke, Anti-Raid, bot/webhook koruması, otomatik geri yükleme, kilit modu, ceza türü, eşikler, beyaz liste roller/kullanıcılar |
| 5 | **Kayıt Sistemi** (`kayit`) | `/kayıtkur` | — | Kayıt modu, yaş zorunluluğu, kanallar, kayıtsız/üye/erkek/kız/yetkili rolleri, tag ve ayraç, yasaklı etiketler |
| 6 | **Ticket & Destek** (`ticket`) | `/ticket kurulum` | **Ticket kategorileri** (ekle/düzenle/sil) + **Paneli Yayınla** | Log/support/panel kanalları, maksimum açık ticket, otomatik kapatma, üstlenme, transkript, panel görünümü ve buton metinleri |
| 7 | **Özel Ses Odaları** (`tempvoice`) | `/tempvoice kurulum` | — | Oluşturucu kanal, kategori, isim şablonu, varsayılan limit, oda içi kontrol paneli |
| 8 | **Davet Sistemi** (`invites`) | `/davetayar` | — | Giriş/çıkış kanalları, mesaj türleri ve metinleri, sahte davet gün sınırı |
| 9 | **Durum Rol** (`statusRole`) | `/durumrol` | **Durum rol kuralları** (ekle/düzenle/sil) | Log kanalı; kurallar: durum metni, verilecek rol, ayrılınca kaldırma, büyük/küçük harf duyarlılığı, DM tebriği |
| 10 | **İstatistik & Takip** (`memberManagement`) | `/istatistikayar` | — | Mesaj/ses takibi, raporlama, günlük/haftalık/aylık raporlar, görünürlük modu, izinli roller, saklama süresi, hariç tutulan kanal/roller |
| 11 | **Oto-Cevap** (`auto_replies`) | `/otocevap` | **Oto-cevap kuralları** (ekle/düzenle/sil) | Kural başına: tetikleyici, cevap, eşleşme türü (tam / içinde geçerse / bununla başlarsa), kart başlığı, V2 kart |
| 12 | **Zamanlı Mesajlar** (`scheduled_messages`) | `/otomesaj` | **Zamanlı mesaj görevleri** (ekle/düzenle/sil) | Görev başına: kanal, aralık, başlık, içerik, V2 kart, son mesaj bot tarafından gönderildiyse atlama, aktiflik |

> **Not:** Panel, yalnızca `web/lib/features.js` içinde tanımlı alanları ve değer aralıklarını kabul eder; bilinmeyen alanlar `400` ile reddedilir. Kanal ve rol kimlikleri Discord Snowflake formatına (`17-20` hane) göre doğrulanır; kaynak listesi alınamazsa mevcut değerler korunur.

### Veritabanı yapısı

- **Modül ayarları (`settings`)**: `automod`, `modlog`, `welcome`, `guard`, `kayit`, `tempvoice`, `invites`, `statusRole`, `memberManagement`, `auto_replies`, `scheduled_messages` gibi modüller `(guild_id, module, data)` satırlarında JSON olarak saklanır. Paneldeki koleksiyonlar (`autoReplies`, `statusRules`, `scheduledMessages`) ilgili modülün JSON verisi içindeki `items` / `rules` dizilerine yazılır.
- **Ticket tabloları (`ticket_settings`, `ticket_types`)**: Ticket modülü kendi tablolarını kullanır. Paneldeki "Ticket kategorileri" koleksiyonu `ticket_types` satırlarına karşılık gelir; "Paneli Yayınla" işlemi `ticket_settings.panel_message` alanını yeni mesaj kimliğiyle günceller.
- **Denetim kaydı (`web_activity`)**: Panelin ilk çalışmasında otomatik oluşturulur; giriş/çıkış ve tüm panel işlemleri burada tutulur (en fazla son 2000 kayıt).
- **Kalp atışı (`.data/bot-heartbeat.json`)**: Bot süreci tarafından 15 saniyede bir yazılır; panel yalnızca okur.

Bazı modüllerin veritabanında eski/farklı yapıda kayıtları olabilir (ör. `modlog` düz anahtarlar, `auto_replies` içinde eski bir `"0"` anahtarı). Panel yalnızca değiştirilen alanları gönderir ve bu modüller için kendi koleksiyon/güncelleme mantığını kullanır; mevcut yapı korunur.

---

## API Özeti

Tüm API yanıtları JSON'dur ve `/api/*` yanıtlarında `Cache-Control: no-store` bulunur. Oturum gerektiren uç noktalar geçersiz oturumda `401` döner. `POST`, `PATCH` ve `DELETE` istekleri `x-requested-with: weston-panel` başlığı (ve varsa aynı kökene ait `Origin`) olmadan `403` ile reddedilir.

### Genel (oturumsuz)

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| `GET` | `/api/public/site` | Bot profili, davet bağlantısı, canlı durum, sunucu sayısı, herkese açık komut kataloğu (63 komut) ve 12 özelliğin tanıtımı. |
| `GET` | `/api/session` | Oturum durumu: `{ authenticated, expiresAt }`. |
| `POST` | `/api/login` | `{ password }` ile giriş; başarıda oturum çerezi yazar. CSRF başlığı zorunludur. |
| `POST` | `/api/logout` | Oturumu kapatır ve çerezi siler. CSRF başlığı zorunludur. |

### Oturum gerektiren

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| `GET` | `/api/guilds` | Botun bulunduğu sunucular: `{ id, name, iconUrl, isPrimary }[]`. |
| `GET` | `/api/commands` | Panel komut kataloğu: 69 komut (6 sahip komutu dâhil), kategoriler ve sayımlar. |
| `GET` | `/api/guilds/:guildId/overview` | Genel bakış: sunucu, kaynaklar, bot profili + durum, 12 özellik, istatistikler, son 8 aktivite. `?refresh=1` kaynak önbelleğini atlar. |
| `GET` | `/api/guilds/:guildId/resources` | Sunucu kanalları, rolleri ve sayımları (`?refresh=1` desteklenir). |
| `GET` | `/api/guilds/:guildId/features` | Tüm özellikler ve kategorileri. |
| `GET` | `/api/guilds/:guildId/features/:featureId` | Tek özellik (şema + yapılandırma). |
| `PATCH` | `/api/guilds/:guildId/features/:featureId` | `{ enabled, ...alanlar }` ile kısmi güncelleme; `{ feature, activity }` döner. |
| `GET` | `/api/guilds/:guildId/features/:featureId/items` | Koleksiyon kayıtları ve alan şeması. |
| `POST` | `/api/guilds/:guildId/features/:featureId/items` | Yeni kayıt (`201`, `{ item, activity }`). |
| `PATCH` | `/api/guilds/:guildId/features/:featureId/items/:itemId` | Kaydı günceller. |
| `DELETE` | `/api/guilds/:guildId/features/:featureId/items/:itemId` | Kaydı siler. |
| `POST` | `/api/guilds/:guildId/features/ticket/publish` | Ticket panelini Discord'a yayınlar; `{ channelId, messageId, categoryCount, oldMessageDeleted, activity }` döner. |
| `GET` | `/api/guilds/:guildId/activity?limit=50` | Panel denetim kayıtları (en fazla 200). |

Hata yanıtları `{ "error": "Türkçe mesaj" }` biçimindedir. Örnek durum kodları: `400` doğrulama, `401` oturum, `403` CSRF, `404` kayıt/sunucu bulunamadı, `429` çok fazla hatalı giriş, `502` Discord API hatası.

---

## Güvenlik

- **Bot tokenı yalnızca sunucuda**: `TOKEN` yalnızca `web/lib/discord.js` içindeki sunucu tarafı `fetch` çağrılarında kullanılır. Frontend'e, API yanıtlarına veya günlüklere sızmaz. Panel yönetici işlemleri kendi oturumuyla yetkilendirilir.
- **Katı CSP**: Tüm sayfalarda `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`. Satır içi script, satır içi stil veya `onclick` gibi öznitelikler kullanılmaz; dinamik renkler CSSOM (`style.setProperty`) ile uygulanır.
- **XSS'e karşı güvenli DOM**: Sunucudan gelen tüm metinler `textContent` veya `esc()` ile kaçışlanarak yazılır; kullanıcı girdileri HTML olarak yorumlanmaz.
- **CSRF koruması**: Oturum çerezi `SameSite=Lax` olsa bile tüm değiştirici API istekleri `x-requested-with: weston-panel` başlığı ve aynı kökenli `Origin` doğrulaması ister. Giriş ve çıkış dâhil.
- **Giriş denemesi sınırı**: IP başına 15 dakikada 8 hatalı deneme; sonrasında `429` ve `Retry-After` döner. Şifre karşılaştırması sabit zamanlıdır (SHA-256 özetler üzerinde `timingSafeEqual`).
- **Çerez ek özellikleri**: `HttpOnly`, `SameSite=Lax`, `Path=/`; HTTPS'de `Secure`. İmza doğrulanmadan çerez kabul edilmez; süresi dolan oturumlar reddedilir.
- **Ek başlıklar**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` ile kamera/mikrofon/konum ödeme API'leri kapatılır.
- **Gövde boyutu sınırı**: JSON gövdeleri en fazla `128kb`'dır.
- **Girdi doğrulama**: Sunucu tarafında tüm alanlar tür, uzunluk, aralık ve seçenek listesine göre doğrulanır; sunucu erişimi botun gerçekten bulunduğu sunucularla sınırlıdır.

> **Öneri:** Üretimde güçlü bir `PANEL_PASSWORD` ve rastgele bir `SESSION_SECRET` kullanın. Örnek üretmek için: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

---

## Yayın (Deployment)

### 1) PM2 ile süreç yönetimi

`ecosystem.config.js` iki uygulama tanımlar: `weston` (bot) ve `weston-web` (panel). Her ikisi de `NODE_ENV=production` ile çalışır.

```bash
npm install -g pm2        # bir kez
npm run pm2:start         # weston + weston-web başlar
pm2 save                  # mevcut süreç listesini kaydet
pm2 startup               # sunucu açılışında otomatik başlatma (yönetim komutunu çalıştırın)
```

Günlükler `logs/` klasörüne yazılır: `weston-out.log`, `weston-error.log`, `weston-web-out.log`, `weston-web-error.log`.

### 2) HTTPS ve ters vekil

Panel yalnızca `127.0.0.1:3000` üzerinde dinlenirken bir ters vekil (Nginx, Caddy veya Cloudflare Tunnel) ile HTTPS'e açın. `.env` içinde:

```env
PUBLIC_URL=https://panel.ornek.com
WEB_HOST=127.0.0.1
WEB_PORT=3000
COOKIE_SECURE=true
TRUST_PROXY=1
```

Örnek Nginx bloğu:

```nginx
server {
    listen 443 ssl http2;
    server_name panel.ornek.com;

    ssl_certificate     /etc/letsencrypt/live/panel.ornek.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/panel.ornek.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

server {
    listen 80;
    server_name panel.ornek.com;
    return 301 https://$host$request_uri;
}
```

> `TRUST_PROXY=1` yalnızca güvenilir bir ters vekilin arkasında kullanılmalıdır. Doğrudan internetten erişim yoksa sorun olmaz; aksi hâlde istemciler `X-Forwarded-For` başlığını taklit ederek giriş limitini atlatabilir.

### 3) Yayın öncesi kontrol listesi

- [ ] `.env` içinde `PANEL_PASSWORD` ve `SESSION_SECRET` güçlü değerlerle değiştirildi; `.env` depoya eklenmedi.
- [ ] `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`, `PUBLIC_URL=https://...` ayarlandı.
- [ ] `data.db` ve `.env` dosyaları için dosya izinleri kısıtlandı; web sunucusu yalnızca ters vekilden erişilebilir.
- [ ] `data.db` düzenli olarak yedekleniyor. SQLite WAL kipinde çalıştığı için çevrimiçi yedek alırken `sqlite3 data.db ".backup 'yedek.db'"` veya `better-sqlite3` yedek API'si tercih edin.
- [ ] PM2 süreçleri (`weston`, `weston-web`) çalışıyor ve `pm2 logs` temiz.
- [ ] `npm run deploy` ile slash komutları güncel; bot sunucularda çevrimiçi ve panelde "Çevrimiçi" görünüyor.

---

## Sorun Giderme

| Belirti | Olası neden / Çözüm |
| --- | --- |
| Panel açılmıyor, konsolda "PANEL_PASSWORD tanımlı değil" | `.env` içinde `PANEL_PASSWORD` boş. Değer atayıp sunucuyu yeniden başlatın. |
| "SESSION_SECRET en az 32 karakter olmalı" | `SESSION_SECRET` çok kısa. En az 32 karakterlik rastgele bir değer girin. |
| Girişte sürekli "Şifre hatalı" | `.env` içindeki `PANEL_PASSWORD` ile tarayıcıya yazdığınız değerin aynı olduğundan emin olun; değiştirdiyseniz `npm run web` / PM2 sürecini yeniden başlatın. |
| "Çok fazla hatalı giriş denemesi" (429) | 15 dakika bekleyin veya web sürecini yeniden başlatın (sayaç bellek içindedir). |
| Panelde her istek `401` dönüyor | Oturum süresi dolmuş veya `SESSION_SECRET` değişmiş olabilir. Çıkış yapıp yeniden giriş yapın. |
| İstekler `403` dönüyor | İstek CSRF başlığı (`x-requested-with: weston-panel`) olmadan veya farklı bir `Origin` ile gelmiş. Normal kullanımda panel bunu otomatik gönderir; API'yi elle test ederken başlığı ekleyin. |
| Bot "Çevrimdışı" görünüyor | Bot süreci çalışmıyor olabilir (`npm start`). Çalışıyorsa `.data/bot-heartbeat.json` dosyasının güncellendiğini kontrol edin; 60 saniyelik eşik dolduysa durum çevrimdışına döner. |
| "Sunucu kaynakları alınamadı" uyarısı | Discord API geçici olarak yanıt vermemiş veya bot sunucuda erişimini yitirmiş olabilir. Üstteki Yenile düğmesiyle tekrar deneyin; ayarlar mevcut değerlerini korur. |
| Ticket "Paneli Yayınla" hata veriyor | Ticket özelliğinde `panel_channel` seçili olmalı ve en az bir ticket kategorisi bulunmalıdır. Ayrıca botun kanala mesaj gönderme yetkisi olduğundan emin olun. |
| Ayarlar kaydediliyor ama bot farklı davranıyor | Botun aynı kök dizindeki `data.db` dosyasını kullandığından emin olun. Bazı modüllerde ilgili özelliğin anahtarı (`enabled`) açık olmalıdır. |
| Tarayıcıda eski stil/JS görünüyor | Geliştirme dışı ortamda statik dosyalar `1h` önbelleklenir. Sayfayı sert yenileyin (`Ctrl+F5`) veya süreci yeniden başlatın. |

### Hızlı sağlık kontrolü

```bash
# Oturumsuz genel API
curl http://127.0.0.1:3000/api/session

# Genel site verileri
curl http://127.0.0.1:3000/api/public/site

# Kalp atışı (bot çalışıyorsa güncel olmalı)
cat .data/bot-heartbeat.json
```

---

## Lisans

ISC — geliştirici: **westina**
