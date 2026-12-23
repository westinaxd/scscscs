// web/public/js/panel-modals.js
// Özellik ayar modalı, koleksiyon (ticket kategorisi, durum rol kuralı, oto-cevap, zamanlı mesaj) yönetimi,
// ticket paneli yayınlama ve hızlı aç/kapat işlemleri.

(function () {
  'use strict';

  const P = window.WestonPanel;
  const { $, icon, esc, apiCall, hataMesaji, toast, fmtDate, ITEM_LABELS } = P;

  let aktifOzellik = null;
  let aktifKayit = null;
  let arkaPlanZaman = null;

  const STIL_ETIKETLERI = {
    Primary: 'Primary (mor)',
    Secondary: 'Secondary (gri)',
    Success: 'Success (yeşil)',
    Danger: 'Danger (kırmızı)',
  };

  const BOS_MESAJLARI = {
    ticketTypes: 'Henüz ticket kategorisi yok. İlk kategoriyi ekleyerek destek panelini hazırlayın.',
    statusRules: 'Henüz durum rol kuralı yok. Bir durum metni ve verilecek rol seçerek ilk kuralı ekleyin.',
    autoReplies: 'Henüz oto-cevap kuralı yok. Tetikleyici ve cevap metniyle ilk kuralı ekleyin.',
    scheduledMessages: 'Henüz zamanlı mesaj görevi yok. Kanal ve aralık seçerek ilk görevi oluşturun.',
  };

  const KOLEKSIYON_IKONLARI = {
    ticketTypes: 'lifeBuoy',
    statusRules: 'badgeCheck',
    autoReplies: 'messageSquare',
    scheduledMessages: 'clock',
  };

  function cssKacis(deger) {
    const metin = String(deger ?? '');
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(metin);
    return metin.replace(/["\\]/g, '\\$&');
  }

  function hataGoster(kutu, mesaj) {
    if (!kutu) return;
    const metin = kutu.querySelector('[data-hata-metni]');
    if (metin) metin.textContent = String(mesaj || 'İşlem tamamlanamadı.');
    kutu.hidden = false;
    try {
      kutu.scrollIntoView({ block: 'nearest' });
    } catch {
      /* yok say */
    }
  }

  function hataGizle(kutu) {
    if (kutu) kutu.hidden = true;
  }

  function kanalAdi(resources, id) {
    const metin = String(id ?? '');
    const kanal = (resources?.channels || []).find((c) => c.id === metin);
    if (!kanal) return metin ? `Kanal ID: ${metin}` : '';
    if (kanal.group === 'category') return kanal.name;
    if (kanal.group === 'voice') return `${kanal.name} (Ses)`;
    return `#${kanal.name}`;
  }

  function rolAdi(resources, id) {
    const metin = String(id ?? '');
    const rol = (resources?.roles || []).find((r) => r.id === metin);
    return rol ? `@${rol.name}` : metin ? `Rol ID: ${metin}` : '';
  }

  function durumRozeti(aktif) {
    return `<span class="mini-badge ${aktif ? 'on' : 'off'}">${aktif ? 'Aktif' : 'Pasif'}</span>`;
  }

  /* ------------------------------------------------------------------ */
  /*  Koleksiyon listesi                                                 */
  /* ------------------------------------------------------------------ */

  function koleksiyonOgesiHtml(oturum, item, idx) {
    const tip = oturum.koleksiyon.type;
    const r = oturum.resources;
    let baslik = '';
    let alt = '';

    if (tip === 'ticketTypes') {
      const emoji = item.emoji ? `${P.renderEmoji(item.emoji)} ` : '';
      const stil = STIL_ETIKETLERI[item.style] || item.style || 'Secondary';
      baslik = `${emoji}${esc(item.name || 'İsimsiz kategori')}<span class="mini-badge violet">${esc(stil)}</span>`;
      const parcalar = [];
      if (item.description) parcalar.push(item.description);
      parcalar.push(item.categoryId ? `Kategori: ${kanalAdi(r, item.categoryId)}` : 'Kategori seçilmedi');
      parcalar.push(item.supportRoleId ? `Destek rolü: ${rolAdi(r, item.supportRoleId)}` : 'Özel destek rolü yok');
      parcalar.push(`${Number(item.questionCount) || 0} soru`);
      alt = parcalar.map((x) => esc(x)).join(' • ');
    } else if (tip === 'statusRules') {
      const rol = rolAdi(r, item.roleId) || 'Rol seçilmedi';
      baslik = `${esc(item.text || '—')}${durumRozeti(item.enabled !== false)}<span class="mini-badge">${esc(rol)}</span>`;
      const parcalar = [
        item.removeOnLeave !== false ? 'Durum kalkınca rol geri alınır' : 'Rol kalıcı kalır',
        item.caseSensitive ? 'Büyük/küçük harf duyarlı' : 'Büyük/küçük harf duyarsız',
        item.dmEnabled ? 'DM tebrik açık' : 'DM tebrik kapalı',
      ];
      alt = parcalar.map((x) => esc(x)).join(' • ');
    } else if (tip === 'autoReplies') {
      const eslesme = P.MATCH_LABELS[item.matchType] || item.matchType || 'Tam eşleşme';
      baslik = `<code class="code-chip">${esc(item.trigger || '—')}</code><span class="mini-badge violet">${esc(eslesme)}</span>${
        item.asCard ? '<span class="mini-badge">V2 kart</span>' : ''
      }`;
      const parcalar = [];
      if (item.title) parcalar.push(`Başlık: ${item.title}`);
      parcalar.push(P.kisalt(item.response || '', 140) || 'Cevap metni yok');
      alt = parcalar.map((x) => esc(x)).join(' • ');
    } else if (tip === 'scheduledMessages') {
      const aralik = item.intervalText ? `${item.intervalText} aralıkla` : 'Aralık yok';
      baslik = `${esc(item.title || P.kisalt(item.content, 48) || 'Zamanlı görev')}${durumRozeti(item.active !== false)}<span class="mini-badge violet">${esc(aralik)}</span>${
        item.asCard ? '<span class="mini-badge">V2 kart</span>' : ''
      }`;
      const parcalar = [
        item.channelId ? `Kanal: ${kanalAdi(r, item.channelId)}` : 'Kanal seçilmedi',
        item.active !== false && item.nextRunAt ? `Sonraki gönderim: ${fmtDate(item.nextRunAt)}` : 'Görev pasif',
        P.kisalt(item.content || '', 90),
      ].filter(Boolean);
      alt = parcalar.map((x) => esc(x)).join(' • ');
    }

    return `<div class="collection-item">
      <div class="collection-item-main">
        <div class="collection-item-title">${baslik}</div>
        ${alt ? `<div class="collection-item-sub">${alt}</div>` : ''}
      </div>
      <div class="collection-item-actions">
        <button type="button" class="icon-btn icon-btn-sm" data-item-edit="${idx}" aria-label="Kaydı düzenle" title="Düzenle">${icon('edit', 15)}</button>
        <button type="button" class="icon-btn icon-btn-sm" data-item-delete="${idx}" aria-label="Kaydı sil" title="Sil">${icon('trash', 15)}</button>
      </div>
    </div>`;
  }

  function koleksiyonListeCiz(oturum) {
    const kap = oturum.backdrop.querySelector('[data-collection-list]');
    if (!kap) return;
    const k = oturum.koleksiyon;
    const items = Array.isArray(k?.items) ? k.items : [];
    const sayi = oturum.backdrop.querySelector('[data-collection-count]');
    if (sayi) sayi.textContent = String(items.length);
    if (!items.length) {
      kap.innerHTML = `<div class="collection-empty">${esc(BOS_MESAJLARI[k?.type] || 'Henüz kayıt eklenmedi.')}</div>`;
      return;
    }
    kap.innerHTML = `<div class="collection-list">${items
      .map((item, idx) => koleksiyonOgesiHtml(oturum, item, idx))
      .join('')}</div>`;
  }

  async function koleksiyonYukle(oturum, { sessiz = false } = {}) {
    const guildId = P.state.guildId;
    if (!guildId) return;
    const { featureId, backdrop } = oturum;
    const listeKap = backdrop.querySelector('[data-collection-list]');
    const ekleBtn = backdrop.querySelector('[data-collection-add]');
    if (ekleBtn) ekleBtn.disabled = true;
    if (!sessiz && listeKap) {
      listeKap.innerHTML = '<div class="collection-loading"><span class="spinner"></span><span>Kayıtlar yükleniyor…</span></div>';
    }
    try {
      const veri = await apiCall(
        `/api/guilds/${encodeURIComponent(guildId)}/features/${encodeURIComponent(featureId)}/items`,
      );
      if (aktifOzellik !== oturum) return;
      oturum.koleksiyon = {
        type: veri?.type || oturum.koleksiyon?.type || '',
        label: veri?.label || oturum.koleksiyon?.label || '',
        items: Array.isArray(veri?.items) ? veri.items : [],
        fields: Array.isArray(veri?.fields) ? veri.fields : [],
      };
      const alanlarVar = oturum.koleksiyon.fields.length > 0;
      if (ekleBtn) ekleBtn.disabled = !alanlarVar;
      koleksiyonListeCiz(oturum);
    } catch (err) {
      if (aktifOzellik !== oturum || err.status === 401) return;
      if (ekleBtn) ekleBtn.disabled = true;
      if (!listeKap) return;
      listeKap.innerHTML = `<div class="alert alert-error" role="alert">${icon('alertCircle', 17)}<div class="alert-body"><strong>Kayıtlar yüklenemedi</strong><span></span></div><button type="button" class="btn btn-secondary btn-sm" data-collection-retry>Tekrar Dene</button></div>`;
      const span = listeKap.querySelector('.alert-body span');
      if (span) span.textContent = hataMesaji(err, 'Liste alınamadı.');
    }
  }

  async function koleksiyonYenile(oturum) {
    if (!oturum || aktifOzellik !== oturum) return;
    await Promise.all([koleksiyonYukle(oturum, { sessiz: true }), P.refreshFeature(oturum.featureId)]);
    if (aktifOzellik !== oturum) return;
    const guncel = P.findFeature(oturum.featureId);
    if (guncel) {
      oturum.featureName = guncel.name || oturum.featureName;
      const ozet = oturum.backdrop.querySelector('[data-feature-summary]');
      if (ozet) ozet.textContent = guncel.summary || (guncel.enabled ? 'Etkin' : 'Kapalı');
      if (guncel.accent) P.setAccent(oturum.backdrop.querySelector('[data-feature-icon]'), guncel.accent);
    }
    P.backgroundRefresh();
  }

  /* ------------------------------------------------------------------ */
  /*  Kayıt (öğe) ekleme / düzenleme modalı                              */
  /* ------------------------------------------------------------------ */

  function openItemModal(oturum, item) {
    const koleksiyon = oturum.koleksiyon;
    if (!koleksiyon || !Array.isArray(koleksiyon.fields) || !koleksiyon.fields.length) return;
    if (aktifKayit) {
      P.closeModal(aktifKayit.backdrop, { silent: true });
      aktifKayit = null;
    }

    const yeni = !item;
    const fields = koleksiyon.fields;
    const tip = koleksiyon.type;
    const kayitEtiketi = ITEM_LABELS[tip] || koleksiyon.label || 'Kayıt';
    const degerler = P.form.baslangicDegerleri(fields, yeni ? null : item, { yeni });
    const ctx = P.form.createContext({
      fields,
      values: degerler,
      resources: oturum.resources,
      idPrefix: `item-${tip}`,
    });

    const root = $('itemModalRoot');
    if (!root) return;
    root.innerHTML = '';
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="itemModalTitle" aria-describedby="itemModalDesc">
        <div class="modal-head">
          <span class="feature-modal-icon" data-item-icon>${icon(KOLEKSIYON_IKONLARI[tip] || 'sliders', 22)}</span>
          <div class="modal-head-copy">
            <h2 id="itemModalTitle"></h2>
            <p id="itemModalDesc"></p>
          </div>
          <button type="button" class="icon-btn icon-btn-sm modal-close" data-item-close aria-label="Kapat">${icon('x', 17)}</button>
        </div>
        <div class="modal-body">
          <div class="item-modal-meta">${icon('info', 16)}<span data-item-meta></span></div>
          <div class="alert alert-error" role="alert" data-item-error hidden>
            ${icon('alertCircle', 17)}
            <div class="alert-body"><span data-hata-metni></span></div>
          </div>
          <div data-item-form>${P.form.buildItemFormHtml(ctx)}</div>
        </div>
        <div class="modal-foot">
          <span class="modal-foot-note">${icon('info', 15)}<span data-item-foot></span></span>
          <div class="modal-foot-actions">
            <button type="button" class="btn btn-ghost" data-item-close>Vazgeç</button>
            <button type="button" class="btn btn-primary" data-item-save>${icon('save', 16)}<span data-item-save-text></span></button>
          </div>
        </div>
      </div>`;
    root.appendChild(backdrop);

    backdrop.querySelector('#itemModalTitle').textContent = yeni ? `Yeni ${kayitEtiketi}` : `${kayitEtiketi} Düzenle`;
    backdrop.querySelector('#itemModalDesc').textContent = `${oturum.featureName} • ${koleksiyon.label || 'Kayıtlar'}`;
    backdrop.querySelector('[data-item-meta]').textContent = yeni
      ? 'Yeni kaydı oluşturmak için alanları doldurun. Zorunlu alanlar * ile işaretlidir.'
      : `Kayıt kimliği: ${item.id}. Alanları düzenleyip kaydedin; zorunlu alanlar * ile işaretlidir.`;
    backdrop.querySelector('[data-item-foot]').textContent = `${kayitEtiketi} kayıtları “${oturum.featureName}” özelliğine bağlıdır.`;
    const saveText = backdrop.querySelector('[data-item-save-text]');
    saveText.textContent = yeni ? 'Kaydı Ekle' : 'Değişiklikleri Kaydet';

    const formKok = backdrop.querySelector('[data-item-form]');
    const hataKutu = backdrop.querySelector('[data-item-error]');
    P.form.bindForm(formKok, ctx);

    const kayit = {
      backdrop,
      ctx,
      formKok,
      hataKutu,
      yeni,
      item,
      fields,
      degerler,
      oturum,
      kaydediliyor: false,
    };
    aktifKayit = kayit;

    backdrop.querySelectorAll('[data-item-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (kayit.kaydediliyor) return;
        P.closeModal(backdrop);
      });
    });

    const kaydetBtn = backdrop.querySelector('[data-item-save]');
    const durumAyarla = (kapali) => {
      kayit.kaydediliyor = kapali;
      kaydetBtn.disabled = kapali;
      kaydetBtn.classList.toggle('is-loading', kapali);
      saveText.textContent = kapali ? 'Kaydediliyor…' : yeni ? 'Kaydı Ekle' : 'Değişiklikleri Kaydet';
      backdrop.querySelectorAll('[data-item-close]').forEach((b) => {
        b.disabled = kapali;
      });
      P.form.setFormDisabled(formKok, kapali);
    };

    kaydetBtn.addEventListener('click', async () => {
      if (kayit.kaydediliyor) return;
      hataGizle(hataKutu);
      const sonuc = P.form.collectValues(formKok, ctx, fields);
      if (sonuc.errors.length) {
        hataGoster(hataKutu, sonuc.errors[0]);
        P.form.focusInvalid(formKok, sonuc.firstKey);
        return;
      }

      let govde;
      if (yeni) {
        govde = { ...sonuc.values };
      } else {
        govde = {};
        for (const alan of fields) {
          if (!P.form.degerleriKarsilastir(sonuc.values[alan.key], degerler[alan.key])) {
            govde[alan.key] = sonuc.values[alan.key];
          }
        }
        if (!Object.keys(govde).length) {
          toast('Değiştirilmiş bir alan yok.', 'info', 2400);
          return;
        }
      }

      const guildId = P.state.guildId;
      if (!guildId) return;
      durumAyarla(true);
      try {
        const yol = `/api/guilds/${encodeURIComponent(guildId)}/features/${encodeURIComponent(oturum.featureId)}/items${
          yeni ? '' : `/${encodeURIComponent(item.id)}`
        }`;
        await apiCall(yol, { method: yeni ? 'POST' : 'PATCH', body: govde });
        toast(yeni ? `${kayitEtiketi} eklendi.` : `${kayitEtiketi} güncellendi.`, 'success');
        aktifKayit = null;
        P.closeModal(backdrop, { silent: true });
        await koleksiyonYenile(oturum);
      } catch (err) {
        if (err.status !== 401) {
          const mesaj = hataMesaji(err);
          hataGoster(hataKutu, mesaj);
          toast(mesaj, 'error');
        }
        if (backdrop.isConnected) durumAyarla(false);
      }
    });

    P.openModal(backdrop, {
      initialFocus: '[data-item-form] input:not([type="checkbox"]), [data-item-form] select, [data-item-form] textarea',
      onClose: () => {
        if (aktifKayit === kayit) aktifKayit = null;
      },
    });
  }

  async function ogeSil(oturum, item, hataKutu) {
    const tip = oturum.koleksiyon?.type;
    const etiket = ITEM_LABELS[tip] || 'Kayıt';
    const ad = item.name || item.text || item.trigger || item.title || P.kisalt(item.content, 40) || 'Bu kayıt';
    const onay = await P.confirmDialog({
      title: `${etiket} silinsin mi?`,
      message: `“${P.kisalt(ad, 70)}” kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
      confirmLabel: 'Sil',
      cancelLabel: 'Vazgeç',
      danger: true,
    });
    if (!onay || aktifOzellik !== oturum) return;
    const guildId = P.state.guildId;
    if (!guildId) return;
    hataGizle(hataKutu);
    try {
      await apiCall(
        `/api/guilds/${encodeURIComponent(guildId)}/features/${encodeURIComponent(oturum.featureId)}/items/${encodeURIComponent(item.id)}`,
        { method: 'DELETE' },
      );
      toast(`${etiket} silindi.`, 'success');
      await koleksiyonYenile(oturum);
    } catch (err) {
      if (err.status !== 401) {
        const mesaj = hataMesaji(err);
        hataGoster(hataKutu, mesaj);
        toast(mesaj, 'error');
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Ticket panelini Discord'a yayınlama                                */
  /* ------------------------------------------------------------------ */

  async function ticketPaneliYayinla(oturum, hataKutu) {
    const btn = oturum.backdrop.querySelector('[data-publish-btn]');
    if (!btn || btn.disabled) return;
    const guildId = P.state.guildId;
    if (!guildId) return;
    hataGizle(hataKutu);
    const eskiHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span><span>Yayınlanıyor…</span>';
    try {
      const res = await apiCall(`/api/guilds/${encodeURIComponent(guildId)}/features/ticket/publish`, {
        method: 'POST',
        body: {},
      });
      const kanal = kanalAdi(oturum.resources, res?.channelId) || `#${res?.channelId || 'kanal'}`;
      toast(
        `Ticket paneli yayınlandı: ${kanal} kanalına ${Number(res?.categoryCount) || 0} kategorilik panel gönderildi.`,
        'success',
        4600,
      );
      P.backgroundRefresh();
    } catch (err) {
      if (err.status !== 401) {
        const mesaj = hataMesaji(err, 'Ticket paneli yayınlanamadı.');
        hataGoster(hataKutu, mesaj);
        toast(mesaj, 'error');
      }
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.innerHTML = eskiHtml;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Özellik modalı                                                     */
  /* ------------------------------------------------------------------ */

  function kaydetDurumu(oturum, kaydediliyor) {
    const { backdrop } = oturum;
    const btn = backdrop.querySelector('[data-feature-save]');
    if (btn) {
      btn.disabled = kaydediliyor;
      btn.classList.toggle('is-loading', kaydediliyor);
      const yazi = btn.querySelector('[data-save-text]');
      if (yazi) yazi.textContent = kaydediliyor ? 'Kaydediliyor…' : 'Değişiklikleri Kaydet';
    }
    const enabledInput = backdrop.querySelector('[data-feature-enabled]');
    if (enabledInput) enabledInput.disabled = kaydediliyor;
    backdrop.querySelectorAll('[data-feature-close]').forEach((b) => {
      b.disabled = kaydediliyor;
    });
    const formKok = backdrop.querySelector('[data-feature-form]');
    if (formKok) P.form.setFormDisabled(formKok, kaydediliyor);
    const koleksiyon = backdrop.querySelector('[data-collection]');
    if (koleksiyon) {
      koleksiyon.querySelectorAll('button, input, select, textarea').forEach((el) => {
        if (kaydediliyor) {
          if (!el.disabled) {
            el.dataset.ozellikEtkin = '1';
            el.disabled = true;
          }
        } else if (el.dataset.ozellikEtkin === '1') {
          delete el.dataset.ozellikEtkin;
          el.disabled = false;
        }
      });
    }
  }

  async function ozellikKaydet(oturum) {
    if (oturum.kaydediliyor) return;
    const { backdrop } = oturum;
    const hataKutu = backdrop.querySelector('[data-feature-error]');
    const formKok = backdrop.querySelector('[data-feature-form]');
    hataGizle(hataKutu);

    const sonuc = P.form.collectValues(formKok, oturum.ctx, oturum.fields);
    if (sonuc.errors.length) {
      hataGoster(hataKutu, sonuc.errors[0]);
      P.form.focusInvalid(formKok, sonuc.firstKey);
      return;
    }

    const enabledInput = backdrop.querySelector('[data-feature-enabled]');
    const yeniEnabled = Boolean(enabledInput?.checked);
    const govde = {};
    for (const alan of oturum.fields) {
      if (!P.form.degerleriKarsilastir(sonuc.values[alan.key], oturum.degerler[alan.key])) {
        govde[alan.key] = sonuc.values[alan.key];
      }
    }
    if (yeniEnabled !== Boolean(oturum.enabled)) govde.enabled = yeniEnabled;
    if (!Object.keys(govde).length) {
      toast('Kaydedilmemiş bir değişiklik yok.', 'info', 2400);
      return;
    }

    const guildId = P.state.guildId;
    if (!guildId) return;
    oturum.kaydediliyor = true;
    kaydetDurumu(oturum, true);

    try {
      const res = await apiCall(
        `/api/guilds/${encodeURIComponent(guildId)}/features/${encodeURIComponent(oturum.featureId)}`,
        { method: 'PATCH', body: govde },
      );
      const guncel = res?.feature;
      if (!guncel) throw new Error('Sunucu beklenmeyen bir yanıt döndürdü.');
      P.applyFeatureUpdate(guncel);

      if (aktifOzellik === oturum) {
        const yeniDegerler = P.form.baslangicDegerleri(oturum.fields, guncel.config || {});
        const yeniCtx = P.form.createContext({
          fields: oturum.fields,
          values: yeniDegerler,
          resources: oturum.resources,
          idPrefix: `feat-${oturum.featureId}`,
        });
        oturum.ctx = yeniCtx;
        oturum.degerler = yeniDegerler;
        oturum.enabled = Boolean(guncel.enabled);
        oturum.featureName = guncel.name || oturum.featureName;
        if (oturum.fields.length) {
          formKok.innerHTML = P.form.buildFeatureFormHtml(yeniCtx);
          P.form.bindForm(formKok, yeniCtx);
        }
        const en = backdrop.querySelector('[data-feature-enabled]');
        if (en) en.checked = Boolean(guncel.enabled);
        const ozet = backdrop.querySelector('[data-feature-summary]');
        if (ozet) ozet.textContent = guncel.summary || (guncel.enabled ? 'Etkin' : 'Kapalı');
        P.setAccent(backdrop.querySelector('[data-feature-icon]'), guncel.accent || '');
      }

      toast(`${guncel.name || oturum.featureName} kaydedildi.`, 'success');
      P.backgroundRefresh();
      P.renderCurrentView?.();
    } catch (err) {
      if (err.status !== 401) hataGoster(hataKutu, hataMesaji(err));
    } finally {
      oturum.kaydediliyor = false;
      if (backdrop.isConnected) {
        kaydetDurumu(oturum, false);
        if (aktifOzellik === oturum) {
          const btn = backdrop.querySelector('[data-feature-save]');
          if (btn) {
            try {
              btn.focus({ preventScroll: true });
            } catch {
              btn.focus();
            }
          }
        }
      }
    }
  }

  function openFeatureModal(featureId) {
    const feature = P.findFeature(featureId);
    if (!feature) {
      toast('Özellik bulunamadı. Verileri yenileyip tekrar deneyin.', 'error');
      return;
    }
    if (!P.state.guildId) return;

    if (aktifKayit) {
      P.closeModal(aktifKayit.backdrop, { silent: true });
      aktifKayit = null;
    }
    if (aktifOzellik) {
      P.closeModal(aktifOzellik.backdrop, { silent: true });
      aktifOzellik = null;
    }

    const resources = P.state.overview?.resources || null;
    const fields = Array.isArray(feature.fields) ? feature.fields : [];
    const degerler = P.form.baslangicDegerleri(fields, feature.config || {});
    const ctx = P.form.createContext({
      fields,
      values: degerler,
      resources,
      idPrefix: `feat-${feature.id}`,
    });
    const koleksiyonTipi = feature.collection?.type || null;
    const koleksiyonEtiket = feature.collection?.label || 'Kayıtlar';

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="featureModalTitle" aria-describedby="featureModalDesc">
        <div class="modal-head">
          <span class="feature-modal-icon" data-feature-icon></span>
          <div class="modal-head-copy">
            <h2 id="featureModalTitle"></h2>
            <p id="featureModalDesc"></p>
          </div>
          <button type="button" class="icon-btn icon-btn-sm modal-close" data-feature-close aria-label="Kapat">${icon('x', 17)}</button>
        </div>
        <div class="modal-body">
          <div class="modal-toggle-bar">
            <div>
              <strong>Özelliği etkinleştir</strong>
              <small data-feature-summary></small>
            </div>
            <label class="switch">
              <input type="checkbox" role="switch" data-feature-enabled aria-label="Özelliği etkinleştir">
              <span class="switch-track"></span>
            </label>
          </div>
          <div class="alert alert-error" role="alert" data-feature-error hidden>
            ${icon('alertCircle', 17)}
            <div class="alert-body"><span data-hata-metni></span></div>
          </div>
          <div data-feature-form></div>
          ${
            koleksiyonTipi
              ? `<div class="collection-section" data-collection>
                  <div class="collection-head">
                    <h3>${icon(KOLEKSIYON_IKONLARI[koleksiyonTipi] || 'layoutGrid', 19)}<span data-collection-title></span><span class="count-badge" data-collection-count>0</span></h3>
                    <button type="button" class="btn btn-secondary btn-sm" data-collection-add>${icon('plus', 15)}<span data-collection-add-text></span></button>
                  </div>
                  <div data-collection-list></div>
                  ${
                    feature.canPublish
                      ? `<div class="publish-bar" data-publish-bar>
                          <div class="publish-copy"><strong>Discord panosunu yayınla</strong>Ticket panelini seçili kanala gönderir; önceki panel mesajı kaldırılır.</div>
                          <button type="button" class="btn btn-primary btn-sm" data-publish-btn>${icon('send', 15)}<span>Paneli Yayınla</span></button>
                        </div>`
                      : ''
                  }
                </div>`
              : ''
          }
        </div>
        <div class="modal-foot">
          <span class="modal-foot-note">${icon('info', 15)}<span>Kaydettiğiniz ayarlar botun kullandığı veritabanına anında yazılır.</span></span>
          <div class="modal-foot-actions">
            <button type="button" class="btn btn-ghost" data-feature-close>Kapat</button>
            <button type="button" class="btn btn-primary" data-feature-save>${icon('save', 16)}<span data-save-text>Değişiklikleri Kaydet</span></button>
          </div>
        </div>
      </div>`;

    const root = $('modalRoot');
    if (!root) return;
    root.innerHTML = '';
    root.appendChild(backdrop);

    const iconEl = backdrop.querySelector('[data-feature-icon]');
    iconEl.innerHTML = icon(feature.icon || 'sliders', 22);
    P.setAccent(iconEl, feature.accent);

    backdrop.querySelector('#featureModalTitle').textContent = feature.name || 'Özellik';
    backdrop.querySelector('#featureModalDesc').textContent = feature.description || '';
    const enabledInput = backdrop.querySelector('[data-feature-enabled]');
    enabledInput.checked = Boolean(feature.enabled);
    const ozetEl = backdrop.querySelector('[data-feature-summary]');
    ozetEl.textContent = feature.summary || (feature.enabled ? 'Etkin' : 'Kapalı');

    const formKok = backdrop.querySelector('[data-feature-form]');
    if (fields.length) {
      formKok.innerHTML = P.form.buildFeatureFormHtml(ctx);
      P.form.bindForm(formKok, ctx);
    }

    const oturum = {
      backdrop,
      featureId: feature.id,
      featureName: feature.name || 'Özellik',
      fields,
      ctx,
      degerler,
      enabled: Boolean(feature.enabled),
      resources,
      kaydediliyor: false,
      koleksiyon: null,
    };
    aktifOzellik = oturum;

    const hataKutu = backdrop.querySelector('[data-feature-error]');
    const ekleBtn = backdrop.querySelector('[data-collection-add]');
    const listeKap = backdrop.querySelector('[data-collection-list]');

    if (koleksiyonTipi) {
      const baslikKap = backdrop.querySelector('[data-collection-title]');
      if (baslikKap) baslikKap.textContent = koleksiyonEtiket;
      const ekleYazi = backdrop.querySelector('[data-collection-add-text]');
      if (ekleYazi) ekleYazi.textContent = `Yeni ${ITEM_LABELS[koleksiyonTipi] || 'Kayıt'}`;
      if (ekleBtn) ekleBtn.disabled = true;
      if (listeKap) {
        listeKap.innerHTML = '<div class="collection-loading"><span class="spinner"></span><span>Kayıtlar yükleniyor…</span></div>';
      }
    }

    backdrop.querySelectorAll('[data-feature-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (oturum.kaydediliyor) return;
        P.closeModal(backdrop);
      });
    });

    backdrop.querySelector('[data-feature-save]').addEventListener('click', () => ozellikKaydet(oturum));

    if (koleksiyonTipi) {
      if (ekleBtn) {
        ekleBtn.addEventListener('click', () => {
          if (oturum.kaydediliyor) return;
          if (!oturum.koleksiyon?.fields?.length) return;
          openItemModal(oturum, null);
        });
      }
      if (listeKap) {
        listeKap.addEventListener('click', (event) => {
          const hedef = event.target instanceof Element ? event.target : null;
          if (!hedef) return;
          if (hedef.closest('[data-collection-retry]')) {
            koleksiyonYukle(oturum);
            return;
          }
          const duzenle = hedef.closest('[data-item-edit]');
          if (duzenle) {
            if (oturum.kaydediliyor) return;
            const idx = Number(duzenle.getAttribute('data-item-edit'));
            const item = oturum.koleksiyon?.items?.[idx];
            if (item) openItemModal(oturum, item);
            return;
          }
          const sil = hedef.closest('[data-item-delete]');
          if (sil) {
            if (oturum.kaydediliyor) return;
            const idx = Number(sil.getAttribute('data-item-delete'));
            const item = oturum.koleksiyon?.items?.[idx];
            if (item) ogeSil(oturum, item, hataKutu);
          }
        });
      }
      const publishBtn = backdrop.querySelector('[data-publish-btn]');
      if (publishBtn) {
        publishBtn.addEventListener('click', () => {
          if (oturum.kaydediliyor) return;
          ticketPaneliYayinla(oturum, hataKutu);
        });
      }
    }

    P.openModal(backdrop, {
      onClose: () => {
        if (aktifKayit) {
          P.closeModal(aktifKayit.backdrop, { silent: true });
          aktifKayit = null;
        }
        if (aktifOzellik === oturum) aktifOzellik = null;
        P.renderCurrentView?.();
        P.backgroundRefresh();
      },
    });

    if (koleksiyonTipi) koleksiyonYukle(oturum);
  }

  /* ------------------------------------------------------------------ */
  /*  Hızlı aç / kapat                                                   */
  /* ------------------------------------------------------------------ */

  async function toggleFeature(featureId, enabled, kaynak) {
    const guildId = P.state.guildId;
    const feature = P.findFeature(featureId);
    if (!guildId || !feature || !kaynak) return;
    if (kaynak.dataset.bekliyor === '1') return;
    kaynak.dataset.bekliyor = '1';
    kaynak.disabled = true;
    const nitelik = kaynak.hasAttribute('data-quick-toggle') ? 'data-quick-toggle' : 'data-card-toggle';
    try {
      const res = await apiCall(
        `/api/guilds/${encodeURIComponent(guildId)}/features/${encodeURIComponent(featureId)}`,
        { method: 'PATCH', body: { enabled: Boolean(enabled) } },
      );
      if (res?.feature) P.applyFeatureUpdate(res.feature);
      toast(`${feature.name || 'Özellik'} ${enabled ? 'açıldı' : 'kapatıldı'}.`, 'success');
      P.renderCurrentView?.();
      const yeniKontrol = document.querySelector(`[${nitelik}="${cssKacis(featureId)}"]`);
      if (yeniKontrol) {
        try {
          yeniKontrol.focus({ preventScroll: true });
        } catch {
          yeniKontrol.focus();
        }
      }
      P.backgroundRefresh();
    } catch (err) {
      if (kaynak.isConnected) {
        kaynak.checked = !Boolean(enabled);
        kaynak.disabled = false;
      }
      if (err.status !== 401) toast(hataMesaji(err), 'error');
    } finally {
      delete kaynak.dataset.bekliyor;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Arka plan yenileme                                                 */
  /* ------------------------------------------------------------------ */

  function backgroundRefresh() {
    window.clearTimeout(arkaPlanZaman);
    arkaPlanZaman = window.setTimeout(async () => {
      if (!P.state.guildId || P.hasOpenModal()) return;
      const basarili = await P.loadOverview({ silent: true });
      if (!basarili || P.hasOpenModal() || !P.state.guildId) return;
      const aktif = document.activeElement;
      const viewRoot = $('viewRoot');
      const gorunumIcinde = Boolean(aktif && viewRoot && viewRoot.contains(aktif) && aktif !== viewRoot);
      const yaziGirdisi =
        aktif instanceof HTMLElement &&
        aktif.matches('textarea, select, input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])');
      // Kullanıcı bir metin alanına yazarken görünümü yeniden çizme; onun dışında güncel veriyi göster.
      if (gorunumIcinde && yaziGirdisi) return;
      let geriOdak = null;
      if (gorunumIcinde && aktif instanceof HTMLElement) {
        if (aktif.hasAttribute('data-quick-toggle')) {
          geriOdak = { nitelik: 'data-quick-toggle', deger: aktif.getAttribute('data-quick-toggle') };
        } else if (aktif.hasAttribute('data-card-toggle')) {
          geriOdak = { nitelik: 'data-card-toggle', deger: aktif.getAttribute('data-card-toggle') };
        }
      }
      P.renderCurrentView?.();
      if (geriOdak) {
        const eslesen = Array.from(document.querySelectorAll(`[${geriOdak.nitelik}]`)).find(
          (el) => el.getAttribute(geriOdak.nitelik) === geriOdak.deger,
        );
        if (eslesen) {
          try {
            eslesen.focus({ preventScroll: true });
          } catch {
            eslesen.focus();
          }
        }
      }
    }, 280);
  }

  function resetState() {
    aktifOzellik = null;
    aktifKayit = null;
    window.clearTimeout(arkaPlanZaman);
  }

  P.modals = {
    openFeature: openFeatureModal,
    resetState,
  };
  P.toggleFeature = toggleFeature;
  P.backgroundRefresh = backgroundRefresh;
})();
