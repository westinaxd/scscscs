// web/public/js/giris.js
// Sunucu sahipleri ve yöneticiler için Discord ile giriş sayfası.

(function () {
  'use strict';

  const { hydrateIcons } = window.Weston;

  const button = document.getElementById('discordLoginBtn');
  const errorBox = document.getElementById('loginError');
  const errorText = document.getElementById('loginErrorText');
  const setupNote = document.getElementById('setupNote');
  const setupText = document.getElementById('setupText');
  const setupRedirect = document.getElementById('setupRedirect');

  const HATA_MESAJLARI = {
    discord_iptal: 'Discord’daki yetkilendirmeyi iptal ettin. Hazır olduğunda tekrar deneyebilirsin.',
    discord_yapilandirma:
      'Discord girişi henüz yapılandırılmadı. Kurulum tamamlanana kadar bu yolla panele giriş yapılamıyor.',
    discord_durum: 'Giriş isteği doğrulanamadı. Sayfayı yenileyip tekrar dene.',
    discord_ag: 'Discord’a bağlanılamadı. İnternet bağlantını kontrol edip tekrar dene.',
    discord_token: 'Discord girişi tamamlanamadı. Lütfen tekrar dene.',
    discord_dogrulama: 'Discord yetkilendirmesi doğrulanamadı. Lütfen tekrar giriş yapmayı dene.',
    discord_token_expired: 'Discord oturumunun süresi doldu. Yeniden giriş yapman gerekiyor.',
  };

  function sorguParametresi(ad) {
    try {
      return new URLSearchParams(window.location.search).get(ad) || '';
    } catch {
      return '';
    }
  }

  function hataGoster(mesaj) {
    if (!errorBox || !errorText) return;
    errorText.textContent = String(mesaj);
    errorBox.hidden = false;
  }

  function guvenliDonusYolu(deger) {
    const metin = String(deger || '').trim();
    if (!metin || metin[0] !== '/' || metin.startsWith('//') || metin.startsWith('/auth/') || metin.includes('\\')) {
      return '/panel';
    }
    if (/[\u0000-\u001f\u007f]/.test(metin)) return '/panel';
    return metin;
  }

  hydrateIcons();

  const next = guvenliDonusYolu(sorguParametresi('next'));
  if (button) {
    button.setAttribute('href', `/auth/discord?next=${encodeURIComponent(next)}`);
  }

  const hataKodu = sorguParametresi('error');
  if (hataKodu) {
    hataGoster(HATA_MESAJLARI[hataKodu] || 'Giriş tamamlanamadı. Lütfen tekrar dene.');
  }

  // Discord girişi sunucu tarafında yapılandırılmamışsa ne yapılması gerektiğini açıkça yaz.
  fetch('/api/auth/discord/status', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
    .then((yanit) => (yanit.ok ? yanit.json() : null))
    .then((durum) => {
      if (!durum || durum.hazir) return;
      if (setupNote && setupText && setupRedirect) {
        setupText.textContent =
          'Sunucudaki .env dosyasına CLIENT_SECRET eklenmemiş ya da Discord uygulamasında Public Client seçeneği açık değil. Aşağıdaki adresi Discord Developer Portal’da OAuth2 > Redirects bölümüne de eklemeyi unutma.';
        setupRedirect.textContent = durum.yonlendirmeAdresi || '';
        setupNote.hidden = false;
      }
    })
    .catch(() => {
      /* durum bilgisi alınamazsa giriş düğmesi yine de çalışır */
    });
})();
