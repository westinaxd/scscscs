// web/public/js/panel-views.js
// Panel görünümleri: genel bakış, özellikler, komut kataloğu, bot bilgisi ve aktivite.

(function () {
  'use strict';

  const P = window.WestonPanel;
  const {
    $,
    state,
    icon,
    esc,
    toast,
    fmtNumber,
    fmtDate,
    timeAgo,
    fmtDuration,
    safeHex,
    guvenliHttps,
  } = P;

  const ACTION_META = P.ACTION_META;
  const ACTION_FALLBACK = { icon: 'activity', label: 'İşlem' };

  /* ------------------------------------------------------------------ */
  /*  Ortak parçalar                                                     */
  /* ------------------------------------------------------------------ */

  function actionMeta(action) {
    return ACTION_META[action] || ACTION_FALLBACK;
  }

  function actionSinifi(action) {
    return Object.prototype.hasOwnProperty.call(ACTION_META, action) ? action : 'update';
  }

  function loadingHtml(mesaj = 'Yükleniyor…') {
    return `<div class="loading-state"><span class="spinner"></span><span>${esc(mesaj)}</span></div>`;
  }

  function emptyHtml(iconName, baslik, aciklama, ek = '') {
    return `<div class="empty">
      <span class="empty-icon">${icon(iconName || 'sparkles', 24)}</span>
      <strong>${esc(baslik || 'Kayıt bulunamadı')}</strong>
      <span>${esc(aciklama || '')}</span>
      ${ek}
    </div>`;
  }

  function hataHtml(mesaj, ek = '') {
    return `<div class="alert alert-error" role="alert">
      ${icon('alertCircle', 18)}
      <div class="alert-body">
        <strong>Bir sorun oluştu</strong>
        <span>${esc(mesaj || 'İşlem tamamlanamadı.')}</span>
      </div>
      ${ek}
    </div>`;
  }

  function resourceChip(iconName, metin) {
    if (!metin) return '';
    return `<span class="resource-chip">${icon(iconName, 14)}<span>${esc(metin)}</span></span>`;
  }

  function imgFallbackleriBagla(root) {
    if (!root) return;
    root.querySelectorAll('img[data-fallback]').forEach((img) => {
      img.addEventListener(
        'error',
        () => {
          if (!img.isConnected) return;
          const span = document.createElement('span');
          span.textContent = img.getAttribute('data-fallback') || 'W';
          img.replaceWith(span);
        },
        { once: true },
      );
    });
  }

  function activityItemHtml(item, genis = false) {
    const action = actionSinifi(item?.action);
    const meta = actionMeta(item?.action);
    const detail = item?.detail || `${meta.label} işlendi.`;
    const zaman = Number(item?.createdAt);
    const ozellik = item?.feature ? `<span class="badge-feature">${esc(item.feature)}</span>` : '';
    const zamanMetni = genis
      ? `${timeAgo(zaman)} • ${fmtDate(zaman)}`
      : timeAgo(zaman) || fmtDate(zaman);
    return `<div class="activity-item">
      <span class="activity-icon act-${esc(action)}">${icon(meta.icon, genis ? 19 : 17)}</span>
      <div class="activity-body">
        <div class="activity-detail">${esc(detail)}</div>
        <div class="activity-meta">
          ${ozellik}
          <span class="activity-time" title="${esc(fmtDate(zaman))}">${esc(zamanMetni)}</span>
        </div>
      </div>
    </div>`;
  }

  function activityListHtml(items, genis = false) {
    if (!Array.isArray(items) || !items.length) {
      return `<div class="empty">
        <span class="empty-icon">${icon('activity', 24)}</span>
        <strong>Henüz aktivite yok</strong>
        <span>Panelden bir özellik açıp kapatınca veya ayar kaydedince işlemler burada listelenir.</span>
      </div>`;
    }
    return `<div class="activity-list">${items.map((item) => activityItemHtml(item, genis)).join('')}</div>`;
  }

  /* ------------------------------------------------------------------ */
  /*  Genel Bakış                                                        */
  /* ------------------------------------------------------------------ */

  function quickFeatureHtml(f) {
    const accent = safeHex(f.accent) || '#ff4d6d';
    const aktif = Boolean(f.enabled);
    return `<div class="quick-feature">
      <button type="button" class="quick-feature-main" data-feature-open="${esc(f.id)}">
        <span class="quick-feature-icon" data-accent="${esc(accent)}">${icon(f.icon || 'sliders', 18)}</span>
        <span class="quick-feature-text">
          <strong>${esc(f.name || f.id)}</strong>
          <small>${esc(f.summary || f.description || (aktif ? 'Etkin' : 'Kapalı'))}</small>
        </span>
      </button>
      <span class="switch switch-sm" title="${esc(f.name)} özelliğini aç / kapat">
        <input
          type="checkbox"
          role="switch"
          data-quick-toggle="${esc(f.id)}"
          aria-label="${esc(f.name || f.id)} özelliğini aç / kapat"
          ${aktif ? 'checked' : ''}
        >
        <span class="switch-track"></span>
      </span>
    </div>`;
  }

  function statCardHtml({ label, value, sub, iconName, renk }) {
    return `<article class="stat-card">
      <div class="stat-top">
        <span class="stat-label">${esc(label)}</span>
        <span class="stat-icon ${esc(renk || '')}">${icon(iconName || 'barChart', 18)}</span>
      </div>
      <div class="stat-value">${esc(value)}</div>
      <div class="stat-sub">${esc(sub)}</div>
    </article>`;
  }

  function renderOverview() {
    const root = $('viewRoot');
    if (!root) return;

    if (!state.guildId) {
      root.innerHTML = emptyHtml(
        'server',
        'Yönetilecek sunucu bulunamadı',
        'Weston’ın bulunduğu bir Discord sunucusuna erişilemiyor. Botu sunucunuza ekleyip sayfayı yenileyin.',
      );
      return;
    }

    if (!state.overview) {
      if (state.overviewLoading) {
        root.innerHTML = loadingHtml('Sunucu verileri yükleniyor…');
        return;
      }
      if (state.overviewError) {
        root.innerHTML = hataHtml(
          state.overviewError,
          `<button type="button" class="btn btn-secondary btn-sm" data-overview-retry>${icon('refresh', 15)} Tekrar Dene</button>`,
        );
        const btn = root.querySelector('[data-overview-retry]');
        if (btn) {
          btn.addEventListener('click', async () => {
            state.overviewLoading = true;
            renderOverview();
            await P.loadOverview();
            if (state.view === 'genel') renderOverview();
          });
        }
        return;
      }
      root.innerHTML = loadingHtml('Sunucu verileri yükleniyor…');
      return;
    }

    const ov = state.overview;
    const guild = ov.guild || {};
    const res = ov.resources || null;
    const resGuild = res?.guild || {};
    const counts = res?.counts || {};
    const kanallar = Array.isArray(res?.channels) ? res.channels : null;
    const textKanal = kanallar ? kanallar.filter((c) => c.group === 'text').length : null;
    const sesKanal = kanallar ? kanallar.filter((c) => c.group === 'voice').length : null;
    const stats = ov.stats || {};
    const ozellikler = Array.isArray(ov.features) ? ov.features : state.features;
    const etkinSayi = ozellikler.filter((f) => f && f.enabled).length;
    const bot = ov.bot || {};
    const botStatus = bot.status || {};
    const botOnline = Boolean(botStatus.online);

    const uyeMetni =
      Number.isFinite(Number(resGuild.memberCount)) || Number.isFinite(Number(guild.memberCount))
        ? `${fmtNumber(resGuild.memberCount ?? guild.memberCount)} üye`
        : '';
    const cevrimiciMetni = Number.isFinite(Number(resGuild.onlineCount))
      ? `${fmtNumber(resGuild.onlineCount)} çevrimiçi`
      : '';
    const uyeChip = [uyeMetni, cevrimiciMetni].filter(Boolean).join(' • ');
    const kanalChip =
      textKanal !== null
        ? `${fmtNumber(textKanal)} metin • ${fmtNumber(sesKanal)} ses kanalı`
        : '';
    const rolChip =
      Number.isFinite(Number(counts.roles)) || Number.isFinite(Number(counts.categories))
        ? `${fmtNumber(counts.roles ?? 0)} rol • ${fmtNumber(counts.categories ?? 0)} kategori`
        : '';

    const resUyari = ov.resourcesError
      ? `<div class="alert alert-warn" role="status">
          ${icon('alertTriangle', 18)}
          <div class="alert-body">
            <strong>Sunucu kaynakları alınamadı</strong>
            <span>${esc(ov.resourcesError)} Kanal ve rol listeleri gerektiren alanlarda mevcut değerler korunur; yeniden denemek için üstteki yenile düğmesini kullanın.</span>
          </div>
        </div>`
      : '';

    const hedefUrl = guvenliHttps(ov.bot?.inviteUrl || bot.inviteUrl);

    root.innerHTML = `
      ${resUyari}
      <section class="overview-hero">
        <div>
          <span class="eyebrow">Sunucu Kontrol Merkezi</span>
          <h2>${esc(guild.name || 'Discord Sunucusu')}</h2>
          <p>
            ${esc(ozellikler.length)} özellikten <strong>${esc(etkinSayi)}</strong> tanesi etkin.
            Ticket, moderasyon, karşılama ve otomasyon ayarlarını buradan yönetin;
            yaptığınız değişiklikler botun kullandığı veritabanına anında yazılır.
          </p>
          <div class="hero-tags">
            ${resourceChip('users', uyeChip)}
            ${resourceChip('hash', kanalChip)}
            ${resourceChip('shield', rolChip)}
            ${resourceChip('bot', botOnline ? 'Bot çevrimiçi' : 'Bot çevrimdışı')}
          </div>
        </div>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#ozellikler">${icon('sliders', 16)} Özellikleri Yönet</a>
          <a class="btn btn-secondary" href="#komutlar">${icon('terminal', 16)} Komutlar</a>
          ${
            hedefUrl
              ? `<a class="btn btn-ghost" href="${esc(hedefUrl)}" target="_blank" rel="noopener noreferrer">${icon('externalLink', 16)} Botu Davet Et</a>`
              : ''
          }
        </div>
      </section>

      <div class="stats-grid">
        ${statCardHtml({
          label: 'Açık Ticket',
          value: fmtNumber(stats.openTickets),
          sub: `${fmtNumber(stats.totalTickets)} toplam ticket • ${fmtNumber(stats.ticketTypes)} kategori`,
          iconName: 'lifeBuoy',
          renk: 'violet',
        })}
        ${statCardHtml({
          label: 'Aktif Jail',
          value: fmtNumber(stats.activeJails),
          sub: 'Karantinadaki üye kaydı',
          iconName: 'lock',
          renk: 'cyan',
        })}
        ${statCardHtml({
          label: 'İsim Kayıtları',
          value: fmtNumber(stats.nameRecords),
          sub: 'Kayıt sistemi isim geçmişi',
          iconName: 'userCheck',
          renk: 'green',
        })}
        ${statCardHtml({
          label: 'Davet Kayıtları',
          value: fmtNumber(stats.inviteRecords),
          sub: 'Geçerli davet kaydı',
          iconName: 'gift',
          renk: 'amber',
        })}
      </div>

      <div class="overview-grid">
        <section class="panel-card">
          <div class="panel-card-head">
            <div>
              <h2>Hızlı Özellik Kontrolleri</h2>
              <p>Bir özelliği buradan açıp kapatabilir veya ayrıntılı ayarlarını düzenleyebilirsiniz.</p>
            </div>
            <a class="link-more" href="#ozellikler">Tümü ${icon('chevronRight', 14)}</a>
          </div>
          ${
            ozellikler.length
              ? `<div class="quick-list">${ozellikler.map(quickFeatureHtml).join('')}</div>`
              : emptyHtml('sliders', 'Özellik bulunamadı', 'Bu sunucu için tanımlı özellik yok.')
          }
        </section>

        <section class="panel-card">
          <div class="panel-card-head">
            <div>
              <h2>Son Aktiviteler</h2>
              <p>Bu sunucuda panel üzerinden yapılan son işlemler.</p>
            </div>
            <a class="link-more" href="#aktivite">Tümü ${icon('chevronRight', 14)}</a>
          </div>
          ${activityListHtml((Array.isArray(ov.activity) ? ov.activity : []).slice(0, 6))}
        </section>
      </div>`;

    root.querySelectorAll('[data-accent]').forEach((el) => {
      P.setAccent(el, el.getAttribute('data-accent'));
    });

    root.querySelectorAll('[data-feature-open]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        P.modals.openFeature(btn.getAttribute('data-feature-open'));
      });
    });

    root.querySelectorAll('input[data-quick-toggle]').forEach((input) => {
      input.addEventListener('change', () => {
        P.toggleFeature(input.getAttribute('data-quick-toggle'), Boolean(input.checked), input);
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Özellikler                                                         */
  /* ------------------------------------------------------------------ */

  function featureCardHtml(f) {
    const accent = safeHex(f.accent) || '#ff4d6d';
    const aktif = Boolean(f.enabled);
    const koleksiyon = f.collection;
    return `<article class="panel-feature-card" data-feature-open="${esc(f.id)}" data-accent="${esc(accent)}" tabindex="0" role="button" aria-label="${esc(f.name || f.id)} özelliğinin ayarlarını aç">
      <div class="pfc-head">
        <span class="feature-icon" data-accent="${esc(accent)}">${icon(f.icon || 'sliders', 21)}</span>
        <div class="pfc-title">
          <h3>${esc(f.name || f.id)}</h3>
          <span>${esc(f.categoryName || 'Özellik')}</span>
        </div>
        <span class="feature-state${aktif ? '' : ' off'}">${aktif ? 'Açık' : 'Kapalı'}</span>
      </div>
      <p class="feature-desc">${esc(f.description || '')}</p>
      <div class="feature-summary-row">
        <span class="feature-summary">${icon('info', 13)} ${esc(f.summary || (aktif ? 'Etkin' : 'Kapalı'))}</span>
        ${
          koleksiyon
            ? `<span class="collection-chip">${icon('layoutGrid', 12)} ${esc(koleksiyon.label || 'Kayıtlar')} • ${fmtNumber(koleksiyon.count)}</span>`
            : ''
        }
      </div>
      <div class="feature-card-foot">
        <code class="code-chip">${esc(f.command || `/${f.id}`)}</code>
        <div class="feature-foot-actions">
          <span class="switch switch-sm" title="${esc(f.name || f.id)} özelliğini aç / kapat">
            <input
              type="checkbox"
              role="switch"
              data-card-toggle="${esc(f.id)}"
              aria-label="${esc(f.name || f.id)} özelliğini aç / kapat"
              ${aktif ? 'checked' : ''}
            >
            <span class="switch-track"></span>
          </span>
          <span class="btn btn-subtle btn-sm" aria-hidden="true">${icon('edit', 14)} Düzenle</span>
        </div>
      </div>
    </article>`;
  }

  function renderFeatures() {
    const root = $('viewRoot');
    if (!root) return;

    if (!state.guildId) {
      root.innerHTML = emptyHtml('server', 'Sunucu seçilmedi', 'Özellikleri yönetmek için önce bir sunucu seçin.');
      return;
    }
    if (!state.overview && state.overviewLoading) {
      root.innerHTML = loadingHtml('Özellikler yükleniyor…');
      return;
    }
    if (!state.overview && state.overviewError) {
      root.innerHTML = hataHtml(state.overviewError);
      return;
    }

    const tum = Array.isArray(state.features) ? state.features : [];
    const kategoriler = Array.isArray(state.categories) ? state.categories : [];
    const gecerliKat = state.featureCategory === 'all' || kategoriler.some((k) => k.id === state.featureCategory);
    if (!gecerliKat) state.featureCategory = 'all';

    const filtreli =
      state.featureCategory === 'all' ? tum : tum.filter((f) => f.category === state.featureCategory);
    const etkinSayi = tum.filter((f) => f.enabled).length;
    const kategoriSayilari = new Map();
    for (const f of tum) kategoriSayilari.set(f.category, (kategoriSayilari.get(f.category) || 0) + 1);

    const chipler = [
      `<button type="button" class="chip${state.featureCategory === 'all' ? ' active' : ''}" data-feature-filter="all">Tümü <span>${esc(tum.length)}</span></button>`,
      ...kategoriler
        .filter((k) => kategoriSayilari.get(k.id))
        .map(
          (k) =>
            `<button type="button" class="chip${state.featureCategory === k.id ? ' active' : ''}" data-feature-filter="${esc(k.id)}">${esc(k.ad)} <span>${esc(kategoriSayilari.get(k.id) || 0)}</span></button>`,
        ),
    ].join('');

    root.innerHTML = `
      <div class="view-toolbar">
        <div class="chip-row" role="group" aria-label="Özellik kategorileri">${chipler}</div>
        <span class="result-note">${esc(filtreli.length)} özellik gösteriliyor • ${esc(etkinSayi)}/${esc(tum.length)} etkin</span>
      </div>
      ${
        state.overviewError
          ? `<div class="alert alert-warn" role="status">${icon('alertTriangle', 18)}<div class="alert-body"><strong>Bazı veriler güncel olmayabilir</strong><span>${esc(state.overviewError)}</span></div></div>`
          : ''
      }
      ${
        filtreli.length
          ? `<div class="features-grid">${filtreli.map(featureCardHtml).join('')}</div>`
          : emptyHtml('sliders', 'Bu kategoride özellik yok', 'Başka bir kategori seçerek diğer özellikleri görebilirsiniz.')
      }`;

    root.querySelectorAll('[data-accent]').forEach((el) => {
      P.setAccent(el, el.getAttribute('data-accent'));
    });

    root.querySelectorAll('[data-feature-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const yeni = chip.getAttribute('data-feature-filter') || 'all';
        if (yeni === state.featureCategory) return;
        state.featureCategory = yeni;
        renderFeatures();
        const aktifChip = Array.from(root.querySelectorAll('[data-feature-filter]')).find(
          (el) => el.getAttribute('data-feature-filter') === state.featureCategory,
        );
        if (aktifChip) {
          try {
            aktifChip.focus({ preventScroll: true });
          } catch {
            aktifChip.focus();
          }
        }
      });
    });

    root.querySelectorAll('article[data-feature-open]').forEach((kart) => {
      const ac = () => P.modals.openFeature(kart.getAttribute('data-feature-open'));
      kart.addEventListener('click', (event) => {
        const hedef = event.target instanceof Element ? event.target : null;
        if (hedef && hedef.closest('.switch')) return;
        event.preventDefault();
        ac();
      });
      kart.addEventListener('keydown', (event) => {
        if (event.target !== kart) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          ac();
        }
      });
    });

    root.querySelectorAll('input[data-card-toggle]').forEach((input) => {
      input.addEventListener('change', () => {
        P.toggleFeature(input.getAttribute('data-card-toggle'), Boolean(input.checked), input);
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Komutlar                                                           */
  /* ------------------------------------------------------------------ */

  const KOMUT_CACHE = { arama: '', kategori: 'all' };

  function komutNormalle(metin) {
    return String(metin ?? '')
      .toLocaleLowerCase('tr')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\u0131/g, 'i')
      .trim();
  }

  function komutEslesir(cmd, sorgu) {
    if (!sorgu) return true;
    const parcalar = [
      cmd.name,
      cmd.description,
      cmd.usage,
      cmd.example,
      cmd.categoryName,
      ...(Array.isArray(cmd.subcommands) ? cmd.subcommands.flatMap((s) => [s.ad, s.kisaAd, s.aciklama]) : []),
    ];
    return parcalar.some((p) => komutNormalle(p).includes(sorgu));
  }

  function komutKartiHtml(cmd) {
    const altlar = Array.isArray(cmd.subcommands) ? cmd.subcommands : [];
    const parametreler = Array.isArray(cmd.params) ? cmd.params : [];
    const kullanim =
      cmd.example ||
      `/${cmd.name}${parametreler.length ? ` ${parametreler.map((p) => (p.zorunlu ? `<${p.ad}>` : `[${p.ad}]`)).join(' ')}` : ''}`;
    const altHtml = altlar.length
      ? `<details class="command-subs">
          <summary>${icon('chevronDown', 14)} ${esc(altlar.length)} alt komut</summary>
          <div class="sub-list">
            ${altlar
              .map(
                (alt) => `<div class="sub-item">
                  <code>/${esc(cmd.name)} ${esc(alt.kisaAd || alt.ad || '')}${alt.parametreMetni ? ` ${esc(alt.parametreMetni)}` : ''}</code>
                  <span>${esc(alt.aciklama || '')}</span>
                </div>`,
              )
              .join('')}
          </div>
        </details>`
      : '';
    return `<article class="command-card" data-command-name="${esc(cmd.name)}" data-command-cat="${esc(cmd.category || '')}">
      <div class="command-head">
        <code class="command-name">/${esc(cmd.name)}</code>
        ${cmd.ownerOnly ? `<span class="mini-badge owner">${icon('lock', 11)} Sadece kurucu</span>` : ''}
        <span class="command-cat">${esc(cmd.categoryName || 'Genel')}</span>
      </div>
      <div class="command-usage">${esc(kullanim)}</div>
      <p class="command-desc">${esc(cmd.description || 'Açıklama belirtilmedi.')}</p>
      ${altHtml}
    </article>`;
  }

  function komutSonuclariniCiz(root, katalog) {
    const listeKap = root.querySelector('[data-command-results]');
    const notKap = root.querySelector('[data-command-note]');
    if (!listeKap) return;
    const tum = Array.isArray(katalog.commands) ? katalog.commands : [];
    const sorgu = komutNormalle(KOMUT_CACHE.arama);
    const kategori = KOMUT_CACHE.kategori;
    const sonuc = tum.filter((c) => (kategori === 'all' || c.category === kategori) && komutEslesir(c, sorgu));
    if (notKap) {
      notKap.textContent = `${sonuc.length} komut gösteriliyor • toplam ${tum.length} komut`;
      notKap.hidden = false;
    }
    listeKap.innerHTML = sonuc.length
      ? `<div class="command-grid">${sonuc.map(komutKartiHtml).join('')}</div>`
      : `<div class="empty">
          <span class="empty-icon">${icon('search', 24)}</span>
          <strong>Eşleşen komut bulunamadı</strong>
          <span>Arama terimini değiştirin veya kategori filtresini “Tümü” yapın.</span>
        </div>`;
  }

  function renderCommands() {
    const root = $('viewRoot');
    if (!root) return;

    if (state.commandsLoading && !state.commands) {
      root.innerHTML = loadingHtml('Komut kataloğu yükleniyor…');
      return;
    }
    if (state.commandsError && !state.commands) {
      root.innerHTML = hataHtml(
        state.commandsError,
        `<button type="button" class="btn btn-secondary btn-sm" data-commands-retry>${icon('refresh', 15)} Tekrar Dene</button>`,
      );
      const btn = root.querySelector('[data-commands-retry]');
      if (btn) {
        btn.addEventListener('click', async () => {
          state.commandsError = null;
          renderCommands();
          await P.loadCommands(true);
          if (state.view === 'komutlar') renderCommands();
        });
      }
      return;
    }
    if (!state.commands) {
      root.innerHTML = loadingHtml('Komut kataloğu yükleniyor…');
      return;
    }

    const katalog = state.commands;
    const tum = Array.isArray(katalog.commands) ? katalog.commands : [];
    const kategoriler = Array.isArray(katalog.categories) ? katalog.categories : [];
    const gecerli = KOMUT_CACHE.kategori === 'all' || kategoriler.some((k) => k.id === KOMUT_CACHE.kategori);
    if (!gecerli) KOMUT_CACHE.kategori = 'all';

    const sayilar = katalog.counts || {};
    const chipler = [
      `<button type="button" class="chip${KOMUT_CACHE.kategori === 'all' ? ' active' : ''}" data-command-filter="all">Tümü <span>${esc(sayilar.total ?? tum.length)}</span></button>`,
      ...kategoriler.map(
        (k) =>
          `<button type="button" class="chip${KOMUT_CACHE.kategori === k.id ? ' active' : ''}" data-command-filter="${esc(k.id)}">${esc(k.ad)} <span>${esc(k.count ?? 0)}</span></button>`,
      ),
    ].join('');

    root.innerHTML = `
      <section class="panel-card">
        <div class="commands-toolbar">
          <label class="search-box">
            <span class="search-icon">${icon('search', 17)}</span>
            <input class="search-input" type="search" data-command-search placeholder="Komut adı, açıklama veya alt komut ara…" aria-label="Komut ara" autocomplete="off" spellcheck="false" value="${esc(KOMUT_CACHE.arama)}">
          </label>
          <span class="result-note" data-command-note hidden></span>
        </div>
        <div class="chip-row command-filter" role="group" aria-label="Komut kategorileri">${chipler}</div>
        <div data-command-results></div>
      </section>`;

    komutSonuclariniCiz(root, katalog);

    const arama = root.querySelector('[data-command-search]');
    if (arama) {
      arama.addEventListener('input', () => {
        KOMUT_CACHE.arama = String(arama.value || '');
        komutSonuclariniCiz(root, katalog);
      });
    }

    root.querySelectorAll('[data-command-filter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const yeni = chip.getAttribute('data-command-filter') || 'all';
        if (yeni === KOMUT_CACHE.kategori) return;
        KOMUT_CACHE.kategori = yeni;
        root.querySelectorAll('[data-command-filter]').forEach((c) => {
          c.classList.toggle('active', c === chip);
        });
        komutSonuclariniCiz(root, katalog);
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Bot Bilgisi                                                        */
  /* ------------------------------------------------------------------ */

  function bilgiSatiriHtml(etiket, deger, ipucu = '') {
    return `<div class="info-row">
      <span class="info-label">${esc(etiket)}</span>
      <span class="info-value"${ipucu ? ` title="${esc(ipucu)}"` : ''}>${esc(deger ?? '—')}</span>
    </div>`;
  }

  function davetKutusuHtml(url) {
    if (!url) return '';
    return `<div class="invite-box">
      <code class="invite-code" title="${esc(url)}">${esc(url)}</code>
      <div class="invite-actions">
        <button type="button" class="icon-btn icon-btn-sm" data-copy-invite aria-label="Davet bağlantısını kopyala" title="Kopyala">${icon('copy', 15)}</button>
        <a class="btn btn-primary btn-sm" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="Discord davet bağlantısını aç">${icon('externalLink', 14)} Davet Et</a>
      </div>
    </div>`;
  }

  function renderBot() {
    const root = $('viewRoot');
    if (!root) return;

    if (!state.overview) {
      if (state.overviewLoading) {
        root.innerHTML = loadingHtml('Bot bilgileri yükleniyor…');
        return;
      }
      root.innerHTML = state.overviewError
        ? hataHtml(state.overviewError)
        : emptyHtml('bot', 'Bot bilgisi bulunamadı', 'Bot profili şu anda alınamıyor. Sayfayı yenileyip tekrar deneyin.');
      return;
    }

    const ov = state.overview;
    const bot = ov.bot || {};
    const profile = bot.profile || {};
    const status = bot.status || {};
    const res = ov.resources || null;
    const resGuild = res?.guild || null;
    const counts = res?.counts || {};
    const davetUrl = guvenliHttps(profile.inviteUrl || bot.inviteUrl);

    const ad = profile.name || profile.globalName || 'Weston';
    const kullaniciAdi = profile.username || 'weston';
    const ayirici = profile.discriminator && profile.discriminator !== '0' ? `#${profile.discriminator}` : '';
    const avatarUrl = guvenliHttps(profile.avatarUrl);
    const basHarfler = P.initials(ad, 'W');
    const avatarHtml = avatarUrl
      ? `<img src="${esc(avatarUrl)}" alt="${esc(ad)} avatarı" data-fallback="${esc(basHarfler)}" referrerpolicy="no-referrer">`
      : esc(basHarfler);

    const cevrimici = Boolean(status.online);
    const sayiGecerli = (deger) => deger !== null && deger !== undefined && deger !== '' && Number.isFinite(Number(deger));
    const pingMetni = sayiGecerli(status.ping) ? `${Number(status.ping)} ms` : '—';
    const uptimeMetni = sayiGecerli(status.uptimeSec) ? fmtDuration(Number(status.uptimeSec)) : '—';
    const rssMetni = sayiGecerli(status.rssMb) ? `${fmtNumber(Math.round(Number(status.rssMb)))} MB` : '—';
    const sunucuSayisi = sayiGecerli(status.guildCount)
      ? fmtNumber(Number(status.guildCount))
      : state.guilds.length
        ? fmtNumber(state.guilds.length)
        : '—';
    const sonSinyal = status.lastSeenAt ? timeAgo(status.lastSeenAt) : '—';
    const durumAciklama = cevrimici
      ? `Bot şu anda çevrimiçi${status.ping !== null && status.ping !== undefined ? ` • Gecikme ${Number(status.ping)} ms` : ''}.`
      : status.lastSeenAt
        ? `Bot çevrimdışı görünüyor. Son sinyal ${fmtDate(status.lastSeenAt)} (${timeAgo(status.lastSeenAt)}).`
        : 'Bot çevrimdışı görünüyor. Henüz kalp atışı sinyali alınmadı.';

    const kaynakSatirlari = res
      ? [
          bilgiSatiriHtml('Üye sayısı', fmtNumber(resGuild?.memberCount)),
          bilgiSatiriHtml('Çevrimiçi üye', fmtNumber(resGuild?.onlineCount)),
          bilgiSatiriHtml('Kanal sayısı', fmtNumber(counts.channels)),
          bilgiSatiriHtml('Kategori sayısı', fmtNumber(counts.categories)),
          bilgiSatiriHtml('Rol sayısı', `${fmtNumber(counts.roles)} atanabilir / ${fmtNumber(counts.totalRoles)} toplam`),
          bilgiSatiriHtml('Sunucu oluşturulma', fmtDate(resGuild?.createdAt)),
        ].join('')
      : `<div class="empty">
          <span class="empty-icon">${icon('server', 24)}</span>
          <strong>Sunucu kaynakları alınamadı</strong>
          <span>${esc(ov.resourcesError || 'Discord API yanıt vermedi.')}</span>
        </div>`;

    root.innerHTML = `
      ${
        ov.resourcesError
          ? `<div class="alert alert-warn" role="status">${icon('alertTriangle', 18)}<div class="alert-body"><strong>Sunucu kaynakları kısmen kullanılamıyor</strong><span>${esc(ov.resourcesError)}</span></div></div>`
          : ''
      }
      <div class="bot-grid">
        <section class="panel-card">
          <div class="profile-top">
            <div class="profile-avatar">${avatarHtml}</div>
            <div class="profile-info">
              <h2>${esc(ad)}</h2>
              <p>@${esc(kullaniciAdi)}${esc(ayirici)} • ID: ${esc(profile.id || '—')}</p>
              <div class="profile-badges">
                <span class="mini-badge violet">${icon('bot', 11)} Bot</span>
                <span class="mini-badge ${profile.botPublic ? 'on' : ''}">${profile.botPublic ? 'Herkese açık' : 'Özel uygulama'}</span>
                <span class="mini-badge">${icon('server', 11)} ${esc(sunucuSayisi)} sunucu</span>
              </div>
            </div>
          </div>
          <p class="profile-desc">${esc(profile.description || 'Weston, Discord sunucunuzun moderasyonunu, destek sistemini ve topluluk araçlarını tek panelden yönetmenizi sağlar.')}</p>
          ${davetKutusuHtml(davetUrl)}
          <div class="info-list">
            ${bilgiSatiriHtml('Bot kimliği', profile.id || '—')}
            ${bilgiSatiriHtml('Sahip kimliği', profile.ownerId || '—')}
            ${bilgiSatiriHtml('Etiket', profile.tag || `@${kullaniciAdi}${ayirici}`)}
            ${bilgiSatiriHtml('Oluşturulma', fmtDate(profile.createdAt))}
            ${bilgiSatiriHtml('Sunucu sayısı', sunucuSayisi)}
          </div>
          <p class="side-note">${icon('lock', 14)} Bot tokeni yalnızca sunucu tarafında kullanılır; panele veya tarayıcıya hiçbir zaman gönderilmez. Bu sayfadaki veriler Discord REST API’sinden canlı olarak alınır.</p>
        </section>

        <div class="bot-side">
          <section class="panel-card">
            <div class="panel-card-head">
              <div>
                <h2>Sistem Durumu</h2>
                <p>Botun çalışma zamanı ve son kalp atışı bilgileri.</p>
              </div>
              <span class="status-pill" title="${esc(durumAciklama)}">
                <span class="status-dot ${cevrimici ? 'online' : 'offline'}"></span>
                <span>${cevrimici ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
              </span>
            </div>
            <div class="status-banner ${cevrimici ? 'online' : 'offline'}">
              <span class="status-banner-icon">${icon(cevrimici ? 'power' : 'bot', 20)}</span>
              <div>
                <strong>${cevrimici ? 'Bot çevrimiçi' : 'Bot çevrimdışı'}</strong>
                <small>${esc(durumAciklama)}</small>
              </div>
            </div>
            <div class="status-grid">
              <div class="mini-stat"><span>Gecikme</span><strong>${esc(pingMetni)}</strong></div>
              <div class="mini-stat"><span>Çalışma süresi</span><strong>${esc(uptimeMetni)}</strong></div>
              <div class="mini-stat"><span>Bellek (RSS)</span><strong>${esc(rssMetni)}</strong></div>
              <div class="mini-stat"><span>Sunucu sayısı</span><strong>${esc(sunucuSayisi)}</strong></div>
              <div class="mini-stat"><span>Son sinyal</span><strong title="${esc(fmtDate(status.lastSeenAt))}">${esc(sonSinyal)}</strong></div>
              <div class="mini-stat"><span>Kalp atışı</span><strong>${status.heartbeat ? 'Aktif' : 'Bekleniyor'}</strong></div>
            </div>
          </section>

          <section class="panel-card">
            <div class="panel-card-head">
              <div>
                <h2>Sunucu Kaynakları</h2>
                <p>${esc(ov.guild?.name || resGuild?.name || 'Seçili sunucu')} için canlı Discord verileri.</p>
              </div>
            </div>
            ${
              res
                ? `<div class="info-list">${kaynakSatirlari}</div>`
                : kaynakSatirlari
            }
          </section>

          <section class="panel-card">
            <div class="panel-card-head">
              <div>
                <h2>Botu Sunucuya Davet Et</h2>
                <p>Weston’ı yeni bir sunucuya eklemek veya izinlerini yenilemek için bu bağlantıyı kullanın.</p>
              </div>
            </div>
            ${davetKutusuHtml(davetUrl) || emptyHtml('link', 'Davet bağlantısı yok', 'CLIENT_ID veya PUBLIC_INVITE_URL tanımlanmamış.')}
            <p class="side-note">Davet bağlantısı <code class="code-hint">bot + applications.commands</code> kapsamlarını ister; slash komutların görünmesi için bot yeniden yetkilendirilmelidir.</p>
          </section>
        </div>
      </div>`;

    imgFallbackleriBagla(root);

    root.querySelectorAll('[data-copy-invite]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!davetUrl) return;
        const ok = await P.copyText(davetUrl);
        toast(ok ? 'Davet bağlantısı kopyalandı.' : 'Bağlantı kopyalanamadı. Lütfen adres çubuğundan kopyalayın.', ok ? 'success' : 'error');
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Aktivite                                                           */
  /* ------------------------------------------------------------------ */

  function renderActivity() {
    const root = $('viewRoot');
    if (!root) return;

    if (!state.guildId) {
      root.innerHTML = emptyHtml('server', 'Sunucu seçilmedi', 'Aktivite kayıtlarını görmek için önce bir sunucu seçin.');
      return;
    }

    let icerik = '';
    if (state.activityLoading && !state.activity) {
      icerik = loadingHtml('Aktivite kayıtları yükleniyor…');
    } else if (state.activityError) {
      icerik = hataHtml(
        state.activityError,
        `<button type="button" class="btn btn-secondary btn-sm" data-activity-retry>${icon('refresh', 15)} Tekrar Dene</button>`,
      );
    } else if (Array.isArray(state.activity)) {
      icerik = activityListHtml(state.activity, true);
    } else {
      icerik = loadingHtml('Aktivite kayıtları yükleniyor…');
    }

    root.innerHTML = `
      <div class="view-toolbar">
        <span class="result-note">${
          Array.isArray(state.activity)
            ? `Son ${fmtNumber(state.activity.length)} işlem gösteriliyor • Giriş/çıkış dahil tüm panel işlemleri kaydedilir`
            : 'Panel işlem geçmişi'
        }</span>
        <button type="button" class="btn btn-secondary btn-sm" data-activity-refresh>${icon('refresh', 15)} Yenile</button>
      </div>
      ${state.activityError && state.activity ? `<div class="alert alert-warn" role="status">${icon('alertTriangle', 18)}<div class="alert-body"><strong>Liste yenilenemedi</strong><span>${esc(state.activityError)}</span></div></div>` : ''}
      <section class="panel-card activity-full">
        ${icerik}
      </section>`;

    root.querySelectorAll('[data-activity-retry], [data-activity-refresh]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.activity = null;
        state.activityError = null;
        renderActivity();
        await P.loadActivity();
        if (state.view === 'aktivite') renderActivity();
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Yönlendirme                                                        */
  /* ------------------------------------------------------------------ */

  function showLoading(mesaj) {
    const root = $('viewRoot');
    if (root) root.innerHTML = loadingHtml(mesaj || 'Sunucu verileri yükleniyor…');
  }

  function renderCurrentView() {
    switch (state.view) {
      case 'ozellikler':
        renderFeatures();
        break;
      case 'komutlar':
        renderCommands();
        break;
      case 'bot':
        renderBot();
        break;
      case 'aktivite':
        renderActivity();
        break;
      case 'genel':
      default:
        renderOverview();
        break;
    }
  }

  // Eski çağrılarla uyumluluk
  P.showLoading = showLoading;
  P.renderCurrentView = renderCurrentView;
  P.renderOverview = renderOverview;
  P.renderFeatures = renderFeatures;
  P.renderCommands = renderCommands;
  P.renderBot = renderBot;
  P.renderActivity = renderActivity;
})();
