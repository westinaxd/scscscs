// web/public/js/panel.js
// Kontrol paneli başlatma: oturum akışı, yönlendirme, üst çubuk ve olay bağlamaları.

(function () {
  'use strict';

  const W = window.Weston;
  const P = window.WestonPanel;
  const { $, state, icon, toast } = P;

  let booting = false;
  let baslatildi = false;

  /* ------------------------------------------------------------------ */
  /*  Hata / yükleme durumları                                           */
  /* ------------------------------------------------------------------ */

  function showBootError(mesaj) {
    const root = $('viewRoot');
    if (!root) return;
    root.textContent = '';
    const kutu = document.createElement('div');
    kutu.className = 'alert alert-error';
    kutu.setAttribute('role', 'alert');
    kutu.innerHTML = `${icon('alertCircle', 18)}
      <div class="alert-body">
        <strong>Panel verileri yüklenemedi</strong>
        <span></span>
      </div>`;
    const span = kutu.querySelector('span');
    if (span) span.textContent = String(mesaj || 'Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-secondary btn-sm';
    btn.innerHTML = `${icon('refresh', 15)}<span>Tekrar Dene</span>`;
    btn.addEventListener('click', () => {
      boot();
    });
    kutu.appendChild(btn);
    root.appendChild(kutu);
  }

  /* ------------------------------------------------------------------ */
  /*  Yönlendirme ve veri yükleme                                        */
  /* ------------------------------------------------------------------ */

  async function ensureViewData() {
    if (!state.guildId) return;
    if (state.view === 'komutlar' && !state.commands && !state.commandsLoading) {
      P.renderCurrentView();
      await P.loadCommands();
      if (state.view === 'komutlar') P.renderCurrentView();
      return;
    }
    if (state.view === 'aktivite' && !state.activity && !state.activityLoading) {
      P.renderCurrentView();
      await P.loadActivity();
      if (state.view === 'aktivite') P.renderCurrentView();
    }
  }

  async function applyRoute() {
    if (P.hasOpenModal()) {
      P.closeAllModals();
      P.modals?.resetState?.();
      document.body.classList.remove('modal-open');
    }
    const view = P.parseHash();
    state.view = view;
    P.updateTopbar(view);
    P.setSidebar(false);
    P.renderCurrentView();
    await ensureViewData();
  }

  async function boot() {
    if (booting) return;
    booting = true;
    P.showLoading('Sunucu listesi alınıyor…');
    try {
      await P.loadGuilds();
    } catch (err) {
      booting = false;
      if (err && err.status === 401) return;
      showBootError(P.hataMesaji(err, 'Sunucu listesi alınamadı.'));
      return;
    }

    if (!state.guilds.length) {
      booting = false;
      P.updateBotStatus();
      P.renderCurrentView();
      return;
    }

    try {
      await P.loadOverview();
    } catch (err) {
      if (err && err.status === 401) {
        booting = false;
        return;
      }
      // Hata durumu bileşenlerde gösterilir; yönlendirme yine de tamamlanır.
    }

    booting = false;
    await applyRoute();
  }

  /* ------------------------------------------------------------------ */
  /*  Üst çubuk ve kabuk olayları                                        */
  /* ------------------------------------------------------------------ */

  async function refreshAll() {
    if (state.refreshing || !state.guildId) return;
    state.refreshing = true;
    const btn = $('refreshBtn');
    if (btn) btn.disabled = true;
    try {
      const komutlarGorunumu = state.view === 'komutlar';
      const aktiviteGorunumu = state.view === 'aktivite';

      if (komutlarGorunumu) {
        state.commands = null;
        state.commandsError = null;
      }
      if (aktiviteGorunumu) {
        state.activity = null;
        state.activityError = null;
      }

      const isler = [P.loadOverview({ refresh: true, silent: Boolean(state.overview) })];
      if (komutlarGorunumu) isler.push(P.loadCommands(true));
      if (aktiviteGorunumu) isler.push(P.loadActivity());

      const sonuclar = await Promise.all(isler);
      P.renderCurrentView();

      if (!sonuclar[0]) {
        toast(state.overviewError || 'Sunucu verileri yenilenemedi.', 'error');
      } else if (komutlarGorunumu && state.commandsError) {
        toast(state.commandsError, 'error');
      } else if (aktiviteGorunumu && state.activityError) {
        toast(state.activityError, 'error');
      } else {
        toast('Veriler yenilendi.', 'success', 2200);
      }
    } catch (err) {
      if (err && err.status !== 401) toast(P.hataMesaji(err, 'Veriler yenilenemedi.'), 'error');
    } finally {
      state.refreshing = false;
      if (btn) btn.disabled = false;
    }
  }

  function bindShell() {
    const guildSelect = $('guildSelect');
    if (guildSelect) {
      guildSelect.addEventListener('change', async () => {
        const yeni = guildSelect.value;
        if (!yeni || yeni === state.guildId) return;
        await P.selectGuild(yeni);
        await ensureViewData();
      });
    }

    const refreshBtn = $('refreshBtn');
    if (refreshBtn) refreshBtn.addEventListener('click', () => refreshAll());

    const logoutBtn = $('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        if (logoutBtn.disabled) return;
        logoutBtn.disabled = true;
        try {
          await P.apiCall('/api/logout', { method: 'POST', skipAuthRedirect: true });
        } catch {
          /* Çıkış her durumda giriş sayfasına yönlendirir. */
        }
        window.location.replace(state.owner ? '/sahip' : '/giris');
      });
    }

    const menuBtn = $('menuBtn');
    if (menuBtn) {
      menuBtn.addEventListener('click', () => {
        P.setSidebar(!document.body.classList.contains('sidebar-open'));
      });
    }
    const sidebarClose = $('sidebarClose');
    if (sidebarClose) sidebarClose.addEventListener('click', () => P.setSidebar(false));
    const overlay = $('sidebarOverlay');
    if (overlay) overlay.addEventListener('click', () => P.setSidebar(false));

    document.querySelectorAll('.sidebar a.side-link, .sidebar button.side-link').forEach((link) => {
      link.addEventListener('click', () => {
        if (window.innerWidth <= 1024) P.setSidebar(false);
      });
    });

    window.addEventListener('hashchange', () => {
      applyRoute();
    });
  }

  function bindAutoRefresh() {
    window.setInterval(async () => {
      if (document.hidden || !state.guildId || P.hasOpenModal() || state.refreshing) return;
      if (state.view === 'komutlar' || state.view === 'aktivite') return;
      const aktif = document.activeElement;
      const viewRoot = $('viewRoot');
      if (aktif && viewRoot && viewRoot.contains(aktif) && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(aktif.tagName)) return;
      if (state.overviewLoading) return;
      const ok = await P.loadOverview({ silent: true });
      if (!ok || P.hasOpenModal() || state.refreshing || document.hidden) return;
      if (state.view === 'genel' || state.view === 'bot' || state.view === 'ozellikler') {
        P.renderCurrentView();
      }
    }, 25000);
  }

  /* ------------------------------------------------------------------ */
  /*  Başlatma                                                           */
  /* ------------------------------------------------------------------ */

  function init() {
    if (baslatildi) return;
    baslatildi = true;

    W.hydrateIcons(document);
    P.modalKeysKur();
    bindShell();
    bindAutoRefresh();

    const view = P.parseHash();
    state.view = view;
    P.updateTopbar(view);

    boot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
