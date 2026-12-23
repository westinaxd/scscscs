// web/public/js/davet.js
// Sunucu sahipleri/yöneticiler için bot ekleme sayfası: yönetici olunan sunucuları listeler,
// Weston'ın olmadığı sunucular için Discord davet bağlantısı verir.

(function () {
  'use strict';

  const { icon, hydrateIcons, esc, api } = window.Weston;

  const listEl = document.getElementById('davetList');
  const errorBox = document.getElementById('davetError');
  const errorText = document.getElementById('davetErrorText');
  const genericBox = document.getElementById('davetGeneric');
  const genericBtn = document.getElementById('genericInvite');
  const leadEl = document.getElementById('davetLead');
  const titleEl = document.getElementById('davetListTitle');
  const refreshBtn = document.getElementById('davetRefresh');
  const userBox = document.getElementById('davetUser');
  const userAvatar = document.getElementById('davetUserAvatar');
  const userName = document.getElementById('davetUserName');

  let yukleniyor = false;

  function guvenliHttps(url) {
    const metin = String(url || '').trim();
    return /^https:\/\/[^\s]+$/i.test(metin) ? metin : null;
  }

  function basHarfler(ad) {
    const kelimeler = String(ad || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!kelimeler.length) return '?';
    return (
      kelimeler
        .slice(0, 2)
        .map((k) => Array.from(k)[0] || '')
        .join('')
        .toLocaleUpperCase('tr') || '?'
    );
  }

  function hataGizle() {
    if (errorBox) errorBox.hidden = true;
  }

  function hataGoster(mesaj) {
    if (!errorBox || !errorText) return;
    errorText.textContent = String(mesaj || 'Bir sorun oluştu. Lütfen tekrar dene.');
    errorBox.hidden = false;
  }

  function yukleniyorGoster() {
    if (!listEl) return;
    listEl.innerHTML = `<div class="davet-loading"><span class="spinner"></span><span>Sunucuların yükleniyor…</span></div>`;
  }

  function kullaniciyiGoster(user) {
    if (!userBox || !userName) return;
    const ad = user?.displayName || user?.username || '';
    if (!ad) {
      userBox.hidden = true;
      return;
    }
    userName.textContent = ad;
    const avatar = guvenliHttps(user.avatarUrl);
    if (userAvatar) {
      if (avatar) {
        userAvatar.src = avatar;
        userAvatar.hidden = false;
        userAvatar.addEventListener(
          'error',
          () => {
            userAvatar.hidden = true;
          },
          { once: true },
        );
      } else {
        userAvatar.hidden = true;
      }
    }
    userBox.hidden = false;
  }

  function sunucuKarti(guild) {
    const ad = String(guild.name || 'İsimsiz Sunucu');
    const iconUrl = guvenliHttps(guild.iconUrl);
    const harf = basHarfler(ad);
    const ikonHtml = iconUrl
      ? `<img src="${esc(iconUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-fallback="${esc(harf)}" />`
      : esc(harf);

    const altSatir = guild.hasBot
      ? guild.owner
        ? 'Weston burada · Sunucu sahibisin'
        : 'Weston burada · Yönetici iznin var'
      : guild.owner
        ? 'Weston henüz eklenmedi · Sunucu sahibisin'
        : 'Weston henüz eklenmedi · Yönetici iznin var';

    const davetUrl = !guild.hasBot ? guvenliHttps(guild.inviteUrl) : null;
    let aksiyon;
    if (guild.hasBot) {
      aksiyon = `<button type="button" class="btn btn-secondary btn-sm" data-open-panel="${esc(guild.id)}">${icon('sliders', 15)}<span>Panele Git</span></button>`;
    } else if (davetUrl) {
      aksiyon = `<a class="btn btn-primary btn-sm" href="${esc(davetUrl)}" target="_blank" rel="noopener noreferrer">${icon('plus', 15)}<span>Sunucuya Ekle</span></a>`;
    } else {
      aksiyon = `<span class="btn btn-secondary btn-sm" aria-disabled="true">Davet bağlantısı yok</span>`;
    }

    return `<article class="davet-item">
      <span class="davet-item-icon" aria-hidden="true">${ikonHtml}</span>
      <span class="davet-item-text">
        <strong>${esc(ad)}</strong>
        <small>${esc(altSatir)}</small>
      </span>
      ${aksiyon}
    </article>`;
  }

  function ikonYedekleriniBagla() {
    if (!listEl) return;
    listEl.querySelectorAll('.davet-item-icon img').forEach((img) => {
      img.addEventListener(
        'error',
        () => {
          const kap = img.parentElement;
          if (kap) kap.textContent = img.getAttribute('data-fallback') || '?';
        },
        { once: true },
      );
    });
  }

  function veriyiGoster(veri) {
    const managed = Array.isArray(veri?.managedGuilds) ? veri.managedGuilds : [];
    kullaniciyiGoster(veri?.user);

    if (veri?.isOwner) {
      if (leadEl) {
        leadEl.textContent =
          'Bot sahibi olarak Weston’ın bulunduğu tüm sunucuları burada görüyorsun. Bir sunucuyu seçip panele geçebilirsin.';
      }
      if (titleEl) titleEl.textContent = 'Botun bulunduğu tüm sunucular';
    }

    if (!listEl) return;
    if (!managed.length) {
      listEl.innerHTML = `<div class="empty-state">
        <span class="empty-icon">${icon('server', 20)}</span>
        <strong>Yönetici olduğun bir sunucu bulunamadı</strong>
        <span>Weston paneli yalnızca sunucu sahibi ya da Yönetici izni olanlara açılır. Discord’da yönetici olduğun bir sunucu varsa aşağıdaki bağlantıdan botu ekleyebilirsin.</span>
      </div>`;
    } else {
      listEl.innerHTML = managed.map(sunucuKarti).join('');
      ikonYedekleriniBagla();
    }

    const genelDavet = guvenliHttps(veri?.inviteUrl);
    if (genericBox && genericBtn) {
      if (genelDavet && !veri?.isOwner) {
        genericBtn.setAttribute('href', genelDavet);
        genericBox.hidden = false;
      } else {
        genericBox.hidden = true;
      }
    }
  }

  async function yukle(zorla = false) {
    if (yukleniyor) return;
    yukleniyor = true;
    hataGizle();
    if (refreshBtn) refreshBtn.disabled = true;
    yukleniyorGoster();

    try {
      const veri = await api(`/api/guilds${zorla ? '?refresh=1' : ''}`);
      veriyiGoster(veri);
    } catch (err) {
      if (err?.status === 401) {
        window.location.replace('/giris?next=%2Fdavet');
        return;
      }
      if (err?.status === 403) {
        hataGoster('Bu sayfayı görmek için Discord’da bir sunucunun sahibi ya da yöneticisi olman gerekiyor.');
      } else {
        hataGoster(err?.message || 'Sunucu listesi alınamadı. Lütfen tekrar dene.');
      }
      if (listEl) {
        const bos = !listEl.querySelector('.davet-item');
        if (bos) {
          listEl.innerHTML = `<div class="empty-state">
            <span class="empty-icon">${icon('alertCircle', 20)}</span>
            <strong>Sunucular yüklenemedi</strong>
            <span>Bağlantını kontrol edip tekrar dene.</span>
            <button type="button" class="btn btn-secondary btn-sm" data-davet-retry>${icon('refresh', 15)} Tekrar Dene</button>
          </div>`;
        }
      }
    } finally {
      yukleniyor = false;
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  if (listEl) {
    listEl.addEventListener('click', (event) => {
      const panelBtn = event.target.closest('[data-open-panel]');
      if (panelBtn) {
        const guildId = panelBtn.getAttribute('data-open-panel') || '';
        if (guildId) {
          try {
            localStorage.setItem('weston.panel.guild', guildId);
          } catch {
            /* yok say */
          }
        }
        window.location.href = '/panel#genel';
        return;
      }
      if (event.target.closest('[data-davet-retry]')) yukle(true);
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => yukle(true));
  }

  hydrateIcons();
  yukle(false);
})();
