// web/public/js/panel-core.js
// Kontrol paneli çekirdeği: durum, API istemcisi, modal yönetimi, kabuk (üst çubuk / kenar çubuğu) yardımcıları.

(function () {
  'use strict';

  const W = window.Weston;
  const { icon, esc, api, toast, hydrateIcons, fmtDate, timeAgo, fmtNumber, fmtDuration, renderEmoji, copyText } = W;

  const $ = (id) => document.getElementById(id);
  const GUILD_KEY = 'weston.panel.guild';

  const VIEWS = {
    genel: { eyebrow: 'Genel Bakış', title: 'Sunucu kontrol merkezi' },
    ozellikler: { eyebrow: 'Özellikler', title: 'Özellikleri yönet' },
    komutlar: { eyebrow: 'Komutlar', title: 'Komut kataloğu' },
    bot: { eyebrow: 'Bot Bilgisi', title: 'Bot ve sistem durumu' },
    aktivite: { eyebrow: 'Aktivite', title: 'İşlem geçmişi' },
  };

  const ACTION_META = {
    login: { icon: 'key', label: 'Giriş' },
    logout: { icon: 'logOut', label: 'Çıkış' },
    toggle: { icon: 'power', label: 'Aç / Kapat' },
    update: { icon: 'edit', label: 'Güncelleme' },
    create: { icon: 'plus', label: 'Ekleme' },
    delete: { icon: 'trash', label: 'Silme' },
    publish: { icon: 'send', label: 'Yayınlama' },
  };

  const ITEM_LABELS = {
    ticketTypes: 'Ticket Kategorisi',
    statusRules: 'Durum Rol Kuralı',
    autoReplies: 'Oto-Cevap Kuralı',
    scheduledMessages: 'Zamanlı Mesaj Görevi',
  };

  // Yeni kayıt formlarında alan bazlı varsayılanlar (sunucu tarafı varsayılanlarıyla uyumlu).
  const ITEM_DEFAULTS = {
    removeOnLeave: true,
    enabled: true,
    skipIfLastBot: true,
    active: true,
    asCard: false,
    dmEnabled: false,
    caseSensitive: false,
    matchType: 'tam',
    style: 'Secondary',
  };

  const MATCH_LABELS = { tam: 'Tam eşleşme', icerir: 'İçinde geçerse', baslar: 'Bununla başlarsa' };

  const state = {
    owner: false,
    user: null,
    managedGuilds: [],
    guilds: [],
    guildId: null,
    overview: null,
    overviewError: null,
    overviewLoading: false,
    overviewToken: 0,
    features: [],
    categories: [],
    commands: null,
    commandsError: null,
    commandsLoading: false,
    activity: null,
    activityError: null,
    activityLoading: false,
    activityToken: 0,
    view: 'genel',
    featureCategory: 'all',
    commandQuery: '',
    commandCategory: 'all',
    refreshing: false,
  };

  /* ------------------------------------------------------------------ */
  /*  Genel yardımcılar                                                  */
  /* ------------------------------------------------------------------ */

  let yonlendiriliyor = false;

  function oturumBitti() {
    if (yonlendiriliyor) return;
    yonlendiriliyor = true;
    try {
      localStorage.removeItem('weston.panel.sonuyari');
    } catch {
      /* yok say */
    }
    const sahipYolu = state.owner || window.location.pathname === '/sahip';
    toast('Oturumun sona erdi. Yeniden giriş yapman için yönlendiriyorum…', 'info', 2200);
    window.setTimeout(() => window.location.replace(sahipYolu ? '/sahip' : '/giris'), 650);
  }

  async function apiCall(yol, secenekler = {}) {
    try {
      return await api(yol, secenekler);
    } catch (err) {
      if (err && err.status === 401 && !secenekler.skipAuthRedirect) oturumBitti();
      throw err;
    }
  }

  function hataMesaji(err, yedek = 'İşlem tamamlanamadı. Lütfen tekrar dene.') {
    if (!err) return yedek;
    const mesaj = String(err.message || '').trim();
    return mesaj || yedek;
  }

  function safeHex(deger, varsayilan = null) {
    const metin = String(deger ?? '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(metin) ? metin.toUpperCase() : varsayilan;
  }

  function guvenliHttps(url) {
    const metin = String(url ?? '').trim();
    return /^https:\/\/[^\s]+$/i.test(metin) ? metin : null;
  }

  function guvenliBaglanti(url) {
    const metin = String(url ?? '').trim();
    if (!metin) return null;
    try {
      const u = new URL(metin);
      return ['http:', 'https:'].includes(u.protocol) ? u.href : null;
    } catch {
      return null;
    }
  }

  function setAccent(el, renk) {
    const hex = safeHex(renk);
    if (el && hex) el.style.setProperty('--accent', hex);
  }

  function initials(ad, yedek = 'W') {
    const kelimeler = String(ad ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!kelimeler.length) return yedek;
    const harfler = kelimeler.slice(0, 2).map((k) => Array.from(k)[0] || '');
    return harfler.join('').toLocaleUpperCase('tr') || yedek;
  }

  function kisalt(metin, uzunluk = 90) {
    const temiz = String(metin ?? '').replace(/\s+/g, ' ').trim();
    if (temiz.length <= uzunluk) return temiz;
    return `${temiz.slice(0, Math.max(1, uzunluk - 1)).trimEnd()}…`;
  }

  function makeIconButton(name, boyut, className = 'icon-btn icon-btn-sm') {
    return `<button type="button" class="${className}">${icon(name, boyut)}</button>`;
  }

  /* ------------------------------------------------------------------ */
  /*  Modal altyapısı                                                    */
  /* ------------------------------------------------------------------ */

  const modalStack = [];

  function focusableIn(kapsam) {
    if (!kapsam) return [];
    const secici =
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(kapsam.querySelectorAll(secici)).filter((el) => el.getClientRects().length > 0);
  }

  function openModal(backdrop, { onClose, initialFocus } = {}) {
    const entry = { backdrop, onClose, prev: document.activeElement instanceof HTMLElement ? document.activeElement : null };
    modalStack.push(entry);
    document.body.classList.add('modal-open');

    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) {
        event.preventDefault();
        closeModal(backdrop);
      }
    });

    window.requestAnimationFrame(() => {
      if (!backdrop.isConnected) return;
      const hedef =
        (initialFocus && backdrop.querySelector(initialFocus)) ||
        focusableIn(backdrop.querySelector('.modal'))[0] ||
        backdrop.querySelector('.modal');
      if (hedef) {
        if (!hedef.matches('a, button, input, select, textarea')) hedef.setAttribute('tabindex', '-1');
        try {
          hedef.focus({ preventScroll: true });
        } catch {
          hedef.focus();
        }
      }
    });
    return entry;
  }

  function closeModal(backdrop, { silent = false } = {}) {
    const idx = modalStack.findIndex((e) => e.backdrop === backdrop);
    if (idx < 0) {
      if (backdrop?.isConnected) backdrop.remove();
      return;
    }
    const [entry] = modalStack.splice(idx, 1);
    if (entry.backdrop?.isConnected) entry.backdrop.remove();
    if (!modalStack.length) document.body.classList.remove('modal-open');
    if (!silent && typeof entry.onClose === 'function') {
      try {
        entry.onClose();
      } catch {
        /* yok say */
      }
    }
    const ust = modalStack[modalStack.length - 1];
    if (ust) {
      const hedef = focusableIn(ust.backdrop)[0];
      if (hedef) hedef.focus({ preventScroll: true });
    } else if (entry.prev && entry.prev.isConnected) {
      try {
        entry.prev.focus({ preventScroll: true });
      } catch {
        /* yok say */
      }
    }
  }

  function closeTopModal() {
    if (!modalStack.length) return false;
    closeModal(modalStack[modalStack.length - 1].backdrop);
    return true;
  }

  function closeAllModals() {
    while (modalStack.length) {
      const entry = modalStack.pop();
      if (entry.backdrop?.isConnected) entry.backdrop.remove();
    }
    document.body.classList.remove('modal-open');
  }

  function hasOpenModal() {
    return modalStack.length > 0;
  }

  function confirmDialog({
    title = 'Emin misiniz?',
    message = 'Bu işlem geri alınamaz.',
    confirmLabel = 'Sil',
    cancelLabel = 'Vazgeç',
    danger = true,
  } = {}) {
    return new Promise((resolve) => {
      const root = $('confirmRoot');
      if (!root) {
        resolve(false);
        return;
      }
      root.innerHTML = '';
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" aria-describedby="confirmMessage">
          <div class="modal-head">
            <div>
              <h2 id="confirmTitle"></h2>
            </div>
            <button type="button" class="icon-btn icon-btn-sm modal-close" data-cancel aria-label="Kapat">${icon('x', 17)}</button>
          </div>
          <div class="confirm-body">
            <p id="confirmMessage"></p>
          </div>
          <div class="confirm-foot">
            <button type="button" class="btn btn-ghost" data-cancel></button>
            <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm></button>
          </div>
        </div>`;
      backdrop.querySelector('#confirmTitle').textContent = title;
      backdrop.querySelector('#confirmMessage').textContent = message;
      const iptalBtn = backdrop.querySelector('.confirm-foot [data-cancel]');
      const onayBtn = backdrop.querySelector('[data-confirm]');
      iptalBtn.textContent = cancelLabel;
      onayBtn.textContent = confirmLabel;
      root.appendChild(backdrop);

      let kapandi = false;
      const bitir = (sonuc) => {
        if (kapandi) return;
        kapandi = true;
        resolve(sonuc);
      };

      openModal(backdrop, {
        initialFocus: '.confirm-foot [data-cancel]',
        onClose: () => bitir(false),
      });

      backdrop.querySelectorAll('[data-cancel]').forEach((btn) => {
        btn.addEventListener('click', () => closeModal(backdrop));
      });
      onayBtn.addEventListener('click', () => {
        closeModal(backdrop, { silent: true });
        bitir(true);
      });
    });
  }

  function modalKeysKur() {
    document.addEventListener('keydown', (event) => {
      const ust = modalStack[modalStack.length - 1];
      if (event.key === 'Escape') {
        if (ust) {
          event.preventDefault();
          closeModal(ust.backdrop);
          return;
        }
        if (document.body.classList.contains('sidebar-open')) setSidebar(false);
        return;
      }
      if (event.key !== 'Tab' || !ust) return;
      const modal = ust.backdrop.querySelector('.modal');
      if (!modal) return;
      const odaklanabilir = focusableIn(modal);
      if (!odaklanabilir.length) {
        event.preventDefault();
        modal.focus();
        return;
      }
      const ilk = odaklanabilir[0];
      const son = odaklanabilir[odaklanabilir.length - 1];
      const aktif = document.activeElement;
      if (event.shiftKey) {
        if (aktif === ilk || !modal.contains(aktif)) {
          event.preventDefault();
          son.focus();
        }
      } else if (aktif === son || !modal.contains(aktif)) {
        event.preventDefault();
        ilk.focus();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Kabuk: üst çubuk, kenar çubuğu, sunucu seçici                      */
  /* ------------------------------------------------------------------ */

  function parseHash() {
    const ham = String(window.location.hash || '')
      .replace(/^#\/?/, '')
      .split(/[?&]/)[0]
      .toLowerCase();
    return Object.prototype.hasOwnProperty.call(VIEWS, ham) ? ham : 'genel';
  }

  function applySession(res) {
    if (typeof res?.isOwner === 'boolean') state.owner = res.isOwner;
    if (res?.user) state.user = res.user;
    if (Array.isArray(res?.managedGuilds)) state.managedGuilds = res.managedGuilds;
    updateSessionUi();
  }

  function updateSessionUi() {
    const owner = Boolean(state.owner);
    const user = state.user || {};
    document.body.classList.toggle('owner-mode', owner);

    const brandSub = $('brandSub');
    if (brandSub) brandSub.textContent = owner ? 'Sahip Paneli' : 'Kontrol Paneli';

    const addLink = $('addServerLink');
    if (addLink) addLink.hidden = owner;

    const box = $('sideUser');
    if (!box) return;
    const avatar = $('sideUserAvatar');
    const name = $('sideUserName');
    const role = $('sideUserRole');

    const gorunenAd = owner ? 'Bot Sahibi' : user.displayName || user.username || 'Discord Kullanıcısı';
    if (name) name.textContent = gorunenAd;
    if (role) role.textContent = owner ? 'Tüm sunucular' : 'Sunucu Yöneticisi';

    if (avatar) {
      const harf = owner ? 'W' : initials(gorunenAd, 'W');
      avatar.textContent = '';
      const resmiEkle = (src) => {
        const img = document.createElement('img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener(
          'error',
          () => {
            avatar.textContent = harf;
          },
          { once: true },
        );
        avatar.appendChild(img);
      };
      if (owner) {
        resmiEkle('/img/weston-logo-64.png');
      } else {
        const url = guvenliHttps(user.avatarUrl);
        if (url) resmiEkle(url);
        else avatar.textContent = harf;
      }
    }

    box.hidden = false;
  }

  async function loadSession() {
    const oturum = await api('/api/session');
    state.owner = Boolean(oturum?.owner);
    state.user = oturum?.user || null;
    if (oturum?.authenticated) updateSessionUi();
    return oturum;
  }

  function updateTopbar(view) {
    const bilgi = VIEWS[view] || VIEWS.genel;
    const eyebrow = $('viewEyebrow');
    const title = $('viewTitle');
    const onek = state.owner ? 'Sahip Paneli · ' : '';
    if (eyebrow) eyebrow.textContent = `${onek}${bilgi.eyebrow}`;
    if (title) title.textContent = bilgi.title;
    document.title = `${bilgi.title} — Weston ${state.owner ? 'Sahip Paneli' : 'Kontrol Paneli'}`;
    document.querySelectorAll('.side-link[data-view]').forEach((link) => {
      const aktif = link.getAttribute('data-view') === view;
      link.classList.toggle('active', aktif);
      if (aktif) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function setSidebar(acik) {
    const acikMi = Boolean(acik);
    document.body.classList.toggle('sidebar-open', acikMi);
    const menuBtn = $('menuBtn');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(acikMi));
    const overlay = $('sidebarOverlay');
    if (overlay) overlay.setAttribute('aria-hidden', String(!acikMi));
  }

  function updateNavCounts() {
    const el = $('navFeatureCount');
    if (!el) return;
    const adet = state.features.length;
    el.textContent = adet ? String(adet) : '—';
  }

  function updateGuildAvatar() {
    const slot = $('guildAvatarSlot');
    if (!slot) return;
    const guild = state.guilds.find((g) => g.id === state.guildId) || null;
    slot.innerHTML = '';
    if (!guild) return;
    const yedek = () => {
      slot.innerHTML = '';
      const span = document.createElement('span');
      span.className = 'guild-avatar-fallback';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = initials(guild.name, 'S');
      slot.appendChild(span);
    };
    const url = guvenliHttps(guild.iconUrl);
    if (!url) {
      yedek();
      return;
    }
    const img = document.createElement('img');
    img.className = 'guild-avatar';
    img.src = url;
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', yedek, { once: true });
    slot.appendChild(img);
  }

  function updateBotStatus() {
    const bot = state.overview?.bot || null;
    const status = bot?.status || null;
    const profile = bot?.profile || null;

    const pill = $('botStatusPill');
    const dot = $('botStatusDot');
    const text = $('botStatusText');
    const miniDot = $('botMiniDot');
    const miniStatus = $('botMiniStatus');
    const miniName = $('botMiniName');
    const miniAvatar = $('botMiniAvatar');

    if (miniName) miniName.textContent = profile?.name || 'Weston';

    if (miniAvatar) {
      const harf = initials(profile?.name || 'Weston', 'W');
      const avatarUrl = guvenliHttps(profile?.avatarUrl);
      miniAvatar.innerHTML = '';
      if (avatarUrl) {
        const img = document.createElement('img');
        img.src = avatarUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener(
          'error',
          () => {
            miniAvatar.textContent = harf;
          },
          { once: true },
        );
        miniAvatar.appendChild(img);
      } else {
        miniAvatar.textContent = harf;
      }
    }

    let dotClass = 'status-dot loading';
    let etiket = 'Durum…';
    let miniMetin = 'Durum kontrol ediliyor…';
    let ipucu = 'Bot durumu yükleniyor…';

    if (status) {
      if (status.online) {
        dotClass = 'status-dot online';
        etiket = 'Çevrimiçi';
        miniMetin = `Çevrimiçi${status.ping !== null && status.ping !== undefined ? ` • ${status.ping} ms` : ''}`;
        ipucu = `Bot çevrimiçi${status.ping !== null && status.ping !== undefined ? ` • Gecikme: ${status.ping} ms` : ''}`;
      } else {
        dotClass = 'status-dot offline';
        etiket = 'Çevrimdışı';
        miniMetin = status.lastSeenAt ? `Çevrimdışı • ${timeAgo(status.lastSeenAt)}` : 'Çevrimdışı';
        ipucu = status.lastSeenAt ? `Bot çevrimdışı • Son sinyal: ${fmtDate(status.lastSeenAt)}` : 'Bot çevrimdışı • Henüz sinyal alınmadı';
      }
    } else if (state.overviewError) {
      dotClass = 'status-dot offline';
      etiket = 'Bilinmiyor';
      miniMetin = 'Durum alınamadı';
      ipucu = 'Bot durumu alınamadı';
    }

    if (dot) dot.className = dotClass;
    if (text) text.textContent = etiket;
    if (miniDot) miniDot.className = dotClass;
    if (miniStatus) miniStatus.textContent = miniMetin;
    if (pill) {
      pill.title = ipucu;
      pill.setAttribute('aria-label', `Bot durumu: ${etiket}`);
    }
  }

  function renderGuildSelect() {
    const sel = $('guildSelect');
    if (!sel) return;
    sel.innerHTML = '';
    if (!state.guilds.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = state.owner ? 'Sunucu yok' : 'Henüz sunucu yok';
      sel.appendChild(opt);
      sel.disabled = true;
      return;
    }
    for (const g of state.guilds) {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = g.isPrimary ? `${g.name} • Ana sunucu` : g.name;
      sel.appendChild(opt);
    }
    sel.disabled = false;
    if (state.guildId) sel.value = state.guildId;
  }

  function saveGuildChoice(guildId) {
    try {
      if (guildId) localStorage.setItem(GUILD_KEY, guildId);
    } catch {
      /* yok say */
    }
  }

  function readGuildChoice() {
    try {
      return localStorage.getItem(GUILD_KEY);
    } catch {
      return null;
    }
  }

  function resetGuildData() {
    state.overview = null;
    state.overviewError = null;
    state.overviewToken += 1;
    state.features = [];
    state.categories = [];
    state.activity = null;
    state.activityError = null;
    state.activityToken += 1;
  }

  async function loadGuilds() {
    const res = await apiCall('/api/guilds');
    applySession(res);
    const liste = Array.isArray(res?.guilds) ? res.guilds : [];
    state.guilds = liste.filter((g) => g && typeof g.id === 'string' && g.id);
    const kayitli = readGuildChoice();
    const secili =
      state.guilds.find((g) => g.id === kayitli) || state.guilds.find((g) => g.isPrimary) || state.guilds[0] || null;
    state.guildId = secili ? secili.id : null;
    renderGuildSelect();
    updateGuildAvatar();
    updateNavCounts();
    return state.guilds;
  }

  async function loadOverview({ refresh = false, silent = false } = {}) {
    const guildId = state.guildId;
    if (!guildId) return false;
    const token = ++state.overviewToken;
    if (!silent) state.overviewLoading = true;
    try {
      const yol = `/api/guilds/${encodeURIComponent(guildId)}/overview${refresh ? '?refresh=1' : ''}`;
      const data = await apiCall(yol);
      if (token !== state.overviewToken || guildId !== state.guildId) return false;
      state.overview = data;
      state.overviewError = null;
      state.overviewLoading = false;
      state.features = Array.isArray(data.features) ? data.features : [];
      state.categories = Array.isArray(data.categories) ? data.categories : [];
      updateBotStatus();
      updateNavCounts();
      return true;
    } catch (err) {
      if (token !== state.overviewToken || guildId !== state.guildId) return false;
      state.overviewLoading = false;
      if (err.status !== 401) {
        if (!(silent && state.overview)) state.overviewError = hataMesaji(err, 'Sunucu verileri alınamadı.');
        if (!silent) state.overview = null;
      }
      updateBotStatus();
      return false;
    }
  }

  async function selectGuild(guildId) {
    if (!guildId || guildId === state.guildId) return;
    if (!state.guilds.some((g) => g.id === guildId)) return;
    state.guildId = guildId;
    saveGuildChoice(guildId);
    updateGuildAvatar();
    resetGuildData();
    updateNavCounts();
    updateBotStatus();
    Panel.showLoading?.('Sunucu verileri yükleniyor…');
    const basarili = await loadOverview();
    if (state.guildId !== guildId) return;
    if (!basarili) {
      // Genel bakış alınamasa bile görünüm hata durumunu kendisi gösterir.
    }
    Panel.renderCurrentView?.();
  }

  async function loadCommands(force = false) {
    if (state.commands && !force) return state.commands;
    state.commandsLoading = true;
    state.commandsError = null;
    try {
      const data = await apiCall('/api/commands');
      state.commands = data && typeof data === 'object' ? data : { commands: [], categories: [], counts: {} };
      return state.commands;
    } catch (err) {
      if (err.status !== 401) state.commandsError = hataMesaji(err, 'Komut kataloğu yüklenemedi.');
      return null;
    } finally {
      state.commandsLoading = false;
    }
  }

  async function loadActivity() {
    const guildId = state.guildId;
    if (!guildId) return null;
    const token = ++state.activityToken;
    state.activityLoading = true;
    state.activityError = null;
    try {
      const data = await apiCall(`/api/guilds/${encodeURIComponent(guildId)}/activity?limit=100`);
      if (token !== state.activityToken || guildId !== state.guildId) return null;
      state.activity = Array.isArray(data?.items) ? data.items : [];
      return state.activity;
    } catch (err) {
      if (token !== state.activityToken || guildId !== state.guildId) return null;
      if (err.status !== 401) state.activityError = hataMesaji(err, 'Aktivite kayıtları alınamadı.');
      state.activity = null;
      return null;
    } finally {
      if (token === state.activityToken) state.activityLoading = false;
    }
  }

  function findFeature(featureId) {
    const yerel = state.features.find((f) => f.id === featureId);
    if (yerel) return yerel;
    return state.overview?.features?.find((f) => f.id === featureId) || null;
  }

  function applyFeatureUpdate(feature) {
    if (!feature || !feature.id) return;
    const yerlestir = (liste) => {
      if (!Array.isArray(liste)) return;
      const idx = liste.findIndex((f) => f.id === feature.id);
      if (idx >= 0) liste[idx] = { ...liste[idx], ...feature };
      else liste.push(feature);
    };
    yerlestir(state.features);
    yerlestir(state.overview?.features);
  }

  async function refreshFeature(featureId) {
    if (!state.guildId) return null;
    try {
      const res = await apiCall(
        `/api/guilds/${encodeURIComponent(state.guildId)}/features/${encodeURIComponent(featureId)}`,
      );
      if (res?.feature) {
        applyFeatureUpdate(res.feature);
        return res.feature;
      }
      return null;
    } catch {
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Dışa aktarım                                                       */
  /* ------------------------------------------------------------------ */

  const Panel = (window.WestonPanel = {
    state,
    $,
    icon,
    esc,
    apiCall,
    hataMesaji,
    toast,
    hydrateIcons,
    fmtNumber,
    fmtDate,
    timeAgo,
    fmtDuration,
    renderEmoji,
    copyText,
    VIEWS,
    ACTION_META,
    ITEM_LABELS,
    ITEM_DEFAULTS,
    MATCH_LABELS,
    safeHex,
    guvenliHttps,
    guvenliBaglanti,
    setAccent,
    initials,
    kisalt,
    parseHash,
    updateTopbar,
    setSidebar,
    updateNavCounts,
    updateGuildAvatar,
    updateBotStatus,
    renderGuildSelect,
    updateSessionUi,
    applySession,
    loadSession,
    loadGuilds,
    loadOverview,
    selectGuild,
    loadCommands,
    loadActivity,
    findFeature,
    applyFeatureUpdate,
    refreshFeature,
    resetGuildData,
    // modal altyapısı
    openModal,
    closeModal,
    closeTopModal,
    closeAllModals,
    hasOpenModal,
    confirmDialog,
    modalKeysKur,
    focusableIn,
  });
})();
