// web/public/js/sahip.js
// Sahip paneli giriş sayfası: şifre alanı etkileşimi ve /api/login isteği.

(function () {
  'use strict';

  const { icon, hydrateIcons, api } = window.Weston;

  const form = document.getElementById('loginForm');
  const input = document.getElementById('password');
  const toggle = document.getElementById('togglePassword');
  const errorBox = document.getElementById('loginError');
  const errorText = document.getElementById('loginErrorText');
  const submit = document.getElementById('loginSubmit');
  const submitIcon = document.getElementById('loginSubmitIcon');
  const submitText = document.getElementById('loginSubmitText');

  let busy = false;

  function hataGizle() {
    if (!errorBox) return;
    errorBox.hidden = true;
  }

  function hataGoster(mesaj) {
    if (!errorBox || !errorText) return;
    errorText.textContent = String(mesaj || 'Giriş yapılamadı. Lütfen tekrar dene.');
    errorBox.hidden = false;
    errorBox.classList.remove('shake');
    // Animasyonu yeniden başlatmak için tarayıcıya yer aç
    void errorBox.offsetWidth;
    errorBox.classList.add('shake');
  }

  function yukleniyorMu(deger) {
    busy = deger;
    if (!submit) return;
    submit.disabled = deger;
    if (submitIcon) {
      submitIcon.innerHTML = deger ? '<span class="spinner"></span>' : icon('key', 18);
    }
    if (submitText) submitText.textContent = deger ? 'Giriş yapılıyor…' : 'Sahip Paneline Gir';
  }

  function sifreGorunumu(acik) {
    if (!input || !toggle) return;
    input.type = acik ? 'text' : 'password';
    toggle.setAttribute('aria-label', acik ? 'Şifreyi gizle' : 'Şifreyi göster');
    toggle.setAttribute('aria-pressed', String(acik));
    toggle.innerHTML = icon(acik ? 'eyeOff' : 'eye', 18);
  }

  if (toggle && input) {
    toggle.innerHTML = icon('eye', 18);
    toggle.addEventListener('click', () => {
      const acik = input.type === 'password';
      sifreGorunumu(acik);
      input.focus();
      try {
        const son = input.value.length;
        input.setSelectionRange(son, son);
      } catch {
        /* yok say */
      }
    });
  }

  if (input) {
    input.addEventListener('input', hataGizle);
  }

  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;

      hataGizle();
      const sifre = input ? input.value : '';
      if (!sifre) {
        hataGoster('Lütfen panel şifreni gir.');
        if (input) input.focus();
        return;
      }

      yukleniyorMu(true);
      try {
        await api('/api/login', { method: 'POST', body: { password: sifre } });
        if (submitText) submitText.textContent = 'Yönlendiriliyorsun…';
        window.location.replace('/panel');
      } catch (err) {
        yukleniyorMu(false);
        hataGoster(err.message || 'Giriş yapılamadı. Lütfen tekrar dene.');
        if (input) {
          input.focus();
          input.select();
        }
      }
    });
  }

  // Zaten geçerli bir oturum varsa doğrudan panele geç
  (async function oturumKontrol() {
    try {
      const oturum = await api('/api/session');
      if (oturum?.authenticated) window.location.replace('/panel');
    } catch {
      /* giriş formu görünür kalır */
    }
  })();

  hydrateIcons();
})();
