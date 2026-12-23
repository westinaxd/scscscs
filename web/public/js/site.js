// web/public/js/site.js
// Tanıtım sayfası: canlı bot durumu, özellik kartları, komut kataloğu ve mobil menü.

(function () {
  'use strict';

  const { icon, hydrateIcons, esc, fmtNumber, api, toast } = window.Weston;

  const KATEGORI_SIRASI = ['guvenlik', 'karsilama', 'destek', 'topluluk', 'otomasyon', 'istatistik'];

  const FALLBACK_FEATURES = [
    {
      id: 'automod',
      name: 'AutoMod',
      description: 'Davet, link, küfür, spam, CAPS ve etiket korumasını tek panelden açıp kapatabilirsin.',
      icon: 'shield',
      accent: '#ff4d6d',
      command: '/automod',
      category: 'guvenlik',
      categoryName: 'Güvenlik',
    },
    {
      id: 'modlog',
      name: 'ModLog',
      description: 'Ceza, üye, kanal, mesaj, ses ve sunucu olayları ayrı ayrı log kanallarına kaydedilir.',
      icon: 'fileText',
      accent: '#fb7185',
      command: '/modlog',
      category: 'guvenlik',
      categoryName: 'Güvenlik',
    },
    {
      id: 'welcome',
      name: 'Giriş & Çıkış',
      description: 'Sunucuya katılan ve ayrılan üyeler için görselli kart ya da düz metin mesajı hazırlayabilirsin.',
      icon: 'hand',
      accent: '#f472b6',
      command: '/giriş-çıkış',
      category: 'karsilama',
      categoryName: 'Karşılama & Kayıt',
    },
    {
      id: 'guard',
      name: 'Guard & Koruma',
      description: 'Anti-Nuke, Anti-Raid, bot ve webhook korumasını açar; sunucu yedeğini de otomatik alır.',
      icon: 'lock',
      accent: '#f97316',
      command: '/koruma',
      category: 'guvenlik',
      categoryName: 'Güvenlik',
    },
    {
      id: 'kayit',
      name: 'Kayıt Sistemi',
      description: 'Karşılama, kayıtsız rolü, isimlendirme ve cinsiyetli/cinsiyetsiz kayıt akışını baştan sona ayarlayabilirsin.',
      icon: 'userCheck',
      accent: '#ff7a59',
      command: '/kayıtkur',
      category: 'karsilama',
      categoryName: 'Karşılama & Kayıt',
    },
    {
      id: 'ticket',
      name: 'Ticket & Destek',
      description: 'Destek panelini, ticket kategorilerini, yetkili rollerini ve otomatik kapatmayı ayarlayabilir; talep dökümlerini HTML olarak saklayabilirsin.',
      icon: 'lifeBuoy',
      accent: '#8b7cf6',
      command: '/ticket kurulum',
      category: 'destek',
      categoryName: 'Destek',
    },
    {
      id: 'tempvoice',
      name: 'Özel Ses Odaları',
      description: 'Ses kanalına girenler için otomatik oda açar; oda ismi, kişi limiti ve oda içi kontrol panelini ayarlayabilirsin.',
      icon: 'mic',
      accent: '#f59e0b',
      command: '/tempvoice kurulum',
      category: 'topluluk',
      categoryName: 'Topluluk',
    },
    {
      id: 'invites',
      name: 'Davet Sistemi',
      description: 'Davet takibi, giriş-çıkış duyuruları ve sahte davet koruması tek yerde; duyuru mesajlarını istediğin gibi değiştirebilirsin.',
      icon: 'link',
      accent: '#38bdf8',
      command: '/davetayar',
      category: 'topluluk',
      categoryName: 'Topluluk',
    },
    {
      id: 'statusRole',
      name: 'Durum Rol',
      description: 'Üyelerin özel durumuna göre otomatik rol verir; DM tebrik mesajını ve rol kurallarını panelden yönetebilirsin.',
      icon: 'badgeCheck',
      accent: '#34d399',
      command: '/durumrol',
      category: 'otomasyon',
      categoryName: 'Otomasyon',
    },
    {
      id: 'memberManagement',
      name: 'İstatistik & Takip',
      description: 'Mesaj ve ses aktivitesini takip eder, günlük ya da haftalık raporlar çıkarır; kimin hangi verisinin görüneceğini sen seçersin.',
      icon: 'barChart',
      accent: '#22d3ee',
      command: '/istatistikayar',
      category: 'istatistik',
      categoryName: 'İstatistik',
    },
    {
      id: 'auto_replies',
      name: 'Oto-Cevap',
      description: 'Belirli kelimelere ya da özel komutlara otomatik yanıt verir; yeni kuralları panelden ekleyip düzenleyebilirsin.',
      icon: 'messageSquare',
      accent: '#a78bfa',
      command: '/otocevap',
      category: 'otomasyon',
      categoryName: 'Otomasyon',
    },
    {
      id: 'scheduled_messages',
      name: 'Zamanlı Mesajlar',
      description: 'Seçtiğin kanala düzenli aralıklarla otomatik mesaj ya da hatırlatma gönderebilirsin.',
      icon: 'clock',
      accent: '#fbbf24',
      command: '/otomesaj',
      category: 'otomasyon',
      categoryName: 'Otomasyon',
    },
  ];

  const state = {
    features: [],
    featureCategory: 'all',
    commands: [],
    commandCategories: [],
    commandCategory: 'all',
    commandQuery: '',
    commandLimit: 12,
    inviteUrl: null,
    loaded: false,
    loading: false,
  };

  /* ------------------------------------------------------------------ */
  /*  Menü & görünüm                                                     */
  /* ------------------------------------------------------------------ */

  function initHeader() {
    const header = document.getElementById('siteHeader');
    const nav = document.getElementById('siteNav');
    const toggle = document.getElementById('navToggle');

    const onScroll = () => {
      if (header) header.classList.toggle('scrolled', window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    if (toggle && nav) {
      toggle.addEventListener('click', () => {
        const acik = nav.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(acik));
        toggle.setAttribute('aria-label', acik ? 'Menüyü kapat' : 'Menüyü aç');
        toggle.innerHTML = icon(acik ? 'x' : 'menu', 20);
      });

      nav.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => {
          nav.classList.remove('open');
          toggle.setAttribute('aria-expanded', 'false');
          toggle.setAttribute('aria-label', 'Menüyü aç');
          toggle.innerHTML = icon('menu', 20);
        });
      });

      document.addEventListener('click', (event) => {
        if (!nav.classList.contains('open')) return;
        if (nav.contains(event.target) || toggle.contains(event.target)) return;
        nav.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Menüyü aç');
        toggle.innerHTML = icon('menu', 20);
      });

      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && nav.classList.contains('open')) {
          nav.classList.remove('open');
          toggle.setAttribute('aria-expanded', 'false');
          toggle.focus();
        }
      });
    }
  }

  function initReveal() {
    const ogeler = [...document.querySelectorAll('.reveal')];
    if (!ogeler.length) return;

    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      ogeler.forEach((el) => el.classList.add('in-view'));
      return;
    }

    const gozlemci = new IntersectionObserver(
      (girisler, obs) => {
        girisler.forEach((giris) => {
          if (!giris.isIntersecting) return;
          giris.target.classList.add('in-view');
          obs.unobserve(giris.target);
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -36px 0px' },
    );
    ogeler.forEach((el) => gozlemci.observe(el));
  }

  /* ------------------------------------------------------------------ */
  /*  Özellikler                                                         */
  /* ------------------------------------------------------------------ */

  function kategoriSirala(items) {
    const harita = new Map();
    items.forEach((f) => {
      const id = f.category || 'diger';
      if (!harita.has(id)) harita.set(id, { id, ad: f.categoryName || 'Diğer', count: 0 });
      harita.get(id).count += 1;
    });
    return [...harita.values()].sort((a, b) => {
      const ai = KATEGORI_SIRASI.indexOf(a.id);
      const bi = KATEGORI_SIRASI.indexOf(b.id);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
  }

  function renderFeatureFilter() {
    const kap = document.getElementById('featureFilter');
    if (!kap) return;
    const kategoriler = kategoriSirala(state.features);
    const parcalar = [
      `<button type="button" class="chip${state.featureCategory === 'all' ? ' active' : ''}" data-feature-cat="all">Tümü <span class="chip-count">${state.features.length}</span></button>`,
      ...kategoriler.map(
        (k) =>
          `<button type="button" class="chip${state.featureCategory === k.id ? ' active' : ''}" data-feature-cat="${esc(k.id)}">${esc(k.ad)} <span class="chip-count">${k.count}</span></button>`,
      ),
    ];
    kap.innerHTML = parcalar.join('');
  }

  function renderFeatures() {
    const kap = document.getElementById('featureGrid');
    if (!kap) return;

    const liste =
      state.featureCategory === 'all'
        ? state.features
        : state.features.filter((f) => f.category === state.featureCategory);

    const empty = document.getElementById('featureFilter');
    if (empty) renderFeatureFilter();

    if (!liste.length) {
      kap.innerHTML = `<div class="empty-state"><span class="empty-icon">${icon('sliders', 20)}</span><span>Bu kategoride gösterilecek özellik yok.</span></div>`;
      return;
    }

    kap.innerHTML = liste
      .map(
        (f) => `
        <article class="feature-card" data-accent="${esc(f.accent || '#ff4d6d')}">
          <span class="feature-icon">${icon(f.icon || 'sparkles', 22)}</span>
          <h3>${esc(f.name)}</h3>
          <p>${esc(f.description)}</p>
          <div class="feature-meta">
            <span class="tag-cat">${esc(f.categoryName || 'Özellik')}</span>
            ${f.command ? `<span class="code-chip">${esc(f.command)}</span>` : ''}
          </div>
        </article>`,
      )
      .join('');

    kap.querySelectorAll('.feature-card').forEach((kart) => {
      const accent = kart.getAttribute('data-accent');
      if (accent) kart.style.setProperty('--accent', accent);
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Komutlar                                                           */
  /* ------------------------------------------------------------------ */

  function renderCommandFilters() {
    const kap = document.getElementById('commandFilter');
    if (!kap) return;
    const toplam = state.commands.length;
    const parcalar = [
      `<button type="button" class="chip${state.commandCategory === 'all' ? ' active' : ''}" data-command-cat="all">Tümü <span class="chip-count">${toplam}</span></button>`,
      ...state.commandCategories.map((k) => {
        const adet = state.commands.filter((c) => c.category === k.id).length;
        return `<button type="button" class="chip${state.commandCategory === k.id ? ' active' : ''}" data-command-cat="${esc(k.id)}">${esc(k.ad)} <span class="chip-count">${adet}</span></button>`;
      }),
    ];
    kap.innerHTML = parcalar.join('');
  }

  function filtreliKomutlar() {
    const q = state.commandQuery.trim().toLocaleLowerCase('tr');
    return state.commands.filter((c) => {
      if (state.commandCategory !== 'all' && c.category !== state.commandCategory) return false;
      if (!q) return true;
      if (c.name.toLocaleLowerCase('tr').includes(q)) return true;
      if ((c.description || '').toLocaleLowerCase('tr').includes(q)) return true;
      if ((c.subcommands || []).some((s) => (s.ad || '').toLocaleLowerCase('tr').includes(q) || (s.aciklama || '').toLocaleLowerCase('tr').includes(q))) {
        return true;
      }
      return false;
    });
  }

  function komutKarti(komut) {
    const altlar = Array.isArray(komut.subcommands) ? komut.subcommands : [];
    const altHtml = altlar.length
      ? `<details class="command-subs">
          <summary>${altlar.length} alt komut ${icon('chevronDown', 14)}</summary>
          <div class="sub-list">
            ${altlar
              .map(
                (alt) => `<div class="sub-item">
                  <code>/${esc(alt.ad)}${alt.parametreMetni ? ` ${esc(alt.parametreMetni)}` : ''}</code>
                  <span>${esc(alt.aciklama || 'Açıklama belirtilmedi.')}</span>
                </div>`,
              )
              .join('')}
          </div>
        </details>`
      : '';

    return `<article class="command-card">
      <div class="command-head">
        <code class="command-name">/${esc(komut.name)}</code>
        <span class="command-cat">${esc(komut.categoryName || 'Sistem')}</span>
      </div>
      <div class="command-usage">${esc(komut.example || `/${komut.name}`)}</div>
      <p class="command-desc">${esc(komut.description || 'Açıklama belirtilmedi.')}</p>
      ${altHtml}
    </article>`;
  }

  function renderCommands() {
    const kap = document.getElementById('commandGrid');
    const sayac = document.getElementById('commandCount');
    if (!kap) return;

    const liste = filtreliKomutlar();
    if (sayac) {
      sayac.textContent = state.loaded
        ? `${fmtNumber(liste.length)} komut gösteriliyor${state.commandQuery ? ` • “${state.commandQuery.trim()}” aramasıyla` : ''}`
        : 'Komutlar yükleniyor…';
    }

    if (!liste.length) {
      kap.classList.add('is-empty');
      kap.innerHTML = `<div class="empty-state">
        <span class="empty-icon">${icon('search', 20)}</span>
        <strong>Sonuç bulunamadı</strong>
        <span>Arama kelimenizi veya kategori filtresini değiştirmeyi deneyin.</span>
      </div>`;
      return;
    }
    kap.classList.remove('is-empty');

    const gorunen = liste.slice(0, state.commandLimit);
    const kalan = liste.length - gorunen.length;
    kap.innerHTML =
      gorunen.map(komutKarti).join('') +
      (kalan > 0
        ? `<div class="command-more"><button type="button" class="btn btn-secondary" id="commandMoreBtn">Daha fazla göster (${fmtNumber(kalan)} komut)</button></div>`
        : '');
  }

  function resetCommandView() {
    state.commandLimit = 12;
    renderCommandFilters();
    renderCommands();
  }

  /* ------------------------------------------------------------------ */
  /*  Veri yükleme                                                       */
  /* ------------------------------------------------------------------ */

  function uygula(site) {
    const profil = site.profile || {};
    if (profil.name) {
      const brand = document.getElementById('brandName');
      if (brand) brand.textContent = profil.name;
    }
    // Hero açıklaması ve etiketi sabit kalır; Discord uygulama açıklaması burada gösterilmez.

    const durum = site.status || {};
    const nokta = document.getElementById('heroStatusDot');
    const metin = document.getElementById('heroStatusText');
    const kapsayici = document.getElementById('heroStatusPill');
    if (nokta && metin) {
      nokta.classList.remove('loading', 'online', 'offline');
      if (durum.online) {
        nokta.classList.add('online');
        metin.textContent = Number.isFinite(durum.ping) && durum.ping >= 0 ? `Bot çevrimiçi • ${durum.ping} ms` : 'Bot çevrimiçi';
        if (kapsayici) kapsayici.classList.remove('is-offline');
      } else {
        nokta.classList.add('offline');
        metin.textContent = durum.lastSeenAt ? 'Bot çevrimdışı • son görülme ' + window.Weston.timeAgo(durum.lastSeenAt) : 'Bot çevrimdışı';
        if (kapsayici) kapsayici.classList.add('is-offline');
      }
    }

    const komutSayisi = site.commands?.counts?.public ?? site.commands?.items?.length ?? 0;
    const ozellikSayisi = Array.isArray(site.features) ? site.features.length : FALLBACK_FEATURES.length;
    document.getElementById('statCommands').textContent = fmtNumber(komutSayisi) || '—';
    document.getElementById('statFeatures').textContent = fmtNumber(ozellikSayisi) || '—';
    document.getElementById('statGuilds').textContent = Number.isFinite(site.guildCount) ? fmtNumber(site.guildCount) : '—';

    state.features = Array.isArray(site.features) && site.features.length ? site.features : FALLBACK_FEATURES;
    state.commands = Array.isArray(site.commands?.items) ? site.commands.items : [];
    state.commandCategories = Array.isArray(site.commands?.categories) ? site.commands.categories : [];
    state.loaded = true;
    state.loading = false;

    if (!state.features.some((f) => f.category === state.featureCategory)) state.featureCategory = 'all';
    if (state.commandCategory !== 'all' && !state.commandCategories.some((k) => k.id === state.commandCategory)) {
      state.commandCategory = 'all';
    }

    renderFeatures();
    renderCommandFilters();
    renderCommands();
  }

  function yedekUygula() {
    state.features = FALLBACK_FEATURES;
    state.featureCategory = 'all';
    state.loaded = false;
    state.loading = false;
    renderFeatures();
    renderCommandFilters();

    const kap = document.getElementById('commandGrid');
    const sayac = document.getElementById('commandCount');
    if (sayac) sayac.textContent = 'Komut kataloğu şu anda yüklenemedi.';
    if (kap) {
      kap.innerHTML = `<div class="empty-state">
        <span class="empty-icon">${icon('alertCircle', 20)}</span>
        <strong>Komutlar yüklenemedi</strong>
        <span>Sunucuya şu anda ulaşılamıyor. Bağlantını kontrol edip tekrar dene.</span>
        <button type="button" class="btn btn-secondary btn-sm" data-retry-site>${icon('refresh', 15)} Tekrar Dene</button>
      </div>`;
    }

    const nokta = document.getElementById('heroStatusDot');
    const metin = document.getElementById('heroStatusText');
    if (nokta && metin) {
      nokta.classList.remove('loading', 'online');
      nokta.classList.add('offline');
      metin.textContent = 'Durum bilgisi alınamadı';
    }
    const kapsayici = document.getElementById('heroStatusPill');
    if (kapsayici) kapsayici.classList.add('is-offline');
    document.getElementById('statFeatures').textContent = fmtNumber(FALLBACK_FEATURES.length);
    document.getElementById('statGuilds').textContent = '—';
    document.getElementById('statCommands').textContent = '—';
  }

  async function siteyiYukle() {
    if (state.loading) return;
    state.loading = true;
    try {
      const site = await api('/api/public/site');
      uygula(site);
    } catch (err) {
      yedekUygula();
      toast(err.message || 'Site bilgileri alınamadı. Lütfen biraz sonra tekrar dene.', 'error');
    } finally {
      state.loading = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Olaylar                                                            */
  /* ------------------------------------------------------------------ */

  function olaylariBagla() {
    const featureFilter = document.getElementById('featureFilter');
    if (featureFilter) {
      featureFilter.addEventListener('click', (event) => {
        const buton = event.target.closest('[data-feature-cat]');
        if (!buton) return;
        state.featureCategory = buton.getAttribute('data-feature-cat') || 'all';
        renderFeatures();
      });
    }

    const commandFilter = document.getElementById('commandFilter');
    if (commandFilter) {
      commandFilter.addEventListener('click', (event) => {
        const buton = event.target.closest('[data-command-cat]');
        if (!buton) return;
        state.commandCategory = buton.getAttribute('data-command-cat') || 'all';
        resetCommandView();
      });
    }

    const arama = document.getElementById('commandSearch');
    if (arama) {
      arama.addEventListener('input', () => {
        state.commandQuery = arama.value || '';
        resetCommandView();
      });
    }

    const grid = document.getElementById('commandGrid');
    if (grid) {
      grid.addEventListener('click', (event) => {
        const daha = event.target.closest('#commandMoreBtn');
        if (daha) {
          state.commandLimit += 12;
          renderCommands();
          return;
        }
        if (event.target.closest('[data-retry-site]')) siteyiYukle();
      });
    }
  }

  function baslat() {
    hydrateIcons();
    initHeader();
    initReveal();
    olaylariBagla();
    renderFeatures();
    siteyiYukle();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', baslat);
  } else {
    baslat();
  }
})();
