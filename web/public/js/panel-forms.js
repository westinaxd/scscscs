// web/public/js/panel-forms.js
// Şema tabanlı form üretici: özellik ayarları ve koleksiyon kayıtları için alanları çizer, okur ve doğrular.

(function () {
  'use strict';

  const P = window.WestonPanel;
  const { icon, esc, toast, safeHex, ITEM_DEFAULTS } = P;

  const DIZI_TIPLERI = ['tags', 'multiChannel', 'multiRole', 'userIds'];
  const TAM_GENISLIK = ['textarea', 'tags', 'multiChannel', 'multiRole', 'userIds'];

  /* ------------------------------------------------------------------ */
  /*  Küçük yardımcılar                                                  */
  /* ------------------------------------------------------------------ */

  function cssKacis(deger) {
    const metin = String(deger ?? '');
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(metin);
    return metin.replace(/["\\]/g, '\\$&');
  }

  function sec(root, attr, key) {
    if (!root) return null;
    return root.querySelector(`[${attr}="${cssKacis(key)}"]`);
  }

  function girdiId(ctx, alan) {
    return `${ctx.idPrefix}-${String(alan.key).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  }

  function tamGenislik(alan) {
    return TAM_GENISLIK.includes(alan.type);
  }

  function yardimHtml(alan, ek = '') {
    const parcalar = [];
    if (alan.help) parcalar.push(esc(String(alan.help)));
    if (ek) parcalar.push(esc(String(ek)));
    if (!parcalar.length) return '';
    return `<span class="field-help">${parcalar.join(' ')}</span>`;
  }

  function alanEtiketi(ctx, alan) {
    const yildiz = alan.required ? ' <em aria-hidden="true" title="Zorunlu">*</em>' : '';
    return `<label class="field-label" for="${esc(girdiId(ctx, alan))}">${esc(String(alan.label || alan.key))}${yildiz}</label>`;
  }

  function alanKabi(alan, icerik, ekSinif = '') {
    const sinif = `field${tamGenislik(alan) ? ' field-span' : ''}${ekSinif ? ` ${ekSinif}` : ''}`;
    return `<div class="${sinif}" data-field-key="${esc(alan.key)}" data-field-type="${esc(alan.type)}">${icerik}</div>`;
  }

  function sayiAraligiMetni(alan) {
    const minVar = alan.min !== undefined && alan.min !== null;
    const maxVar = alan.max !== undefined && alan.max !== null;
    if (minVar && maxVar) return `${alan.min} ile ${alan.max} arasında bir değer.`;
    if (minVar) return `En az ${alan.min}.`;
    if (maxVar) return `En fazla ${alan.max}.`;
    return '';
  }

  function kanalYazisi(kanal) {
    if (!kanal) return '';
    if (kanal.group === 'category') return `${kanal.name} (Kategori)`;
    if (kanal.group === 'voice') return `${kanal.name} (Ses)`;
    return `#${kanal.name}`;
  }

  function kanalEtiketi(resources, id) {
    const metin = String(id ?? '');
    const kanal = (resources?.channels || []).find((c) => c.id === metin);
    return kanal ? kanalYazisi(kanal) : `Kanal ID: ${metin}`;
  }

  function rolEtiketi(resources, id) {
    const metin = String(id ?? '');
    const rol = (resources?.roles || []).find((r) => r.id === metin);
    return rol ? `@${rol.name}` : `Rol ID: ${metin}`;
  }

  function chipEtiketi(resources, tip, id) {
    if (tip === 'multiRole') return rolEtiketi(resources, id);
    if (tip === 'multiChannel') return kanalEtiketi(resources, id);
    if (tip === 'userIds') return `Kullanıcı: ${id}`;
    return String(id);
  }

  function chipHtml(ctx, alan) {
    const dizi = ctx.arrays[alan.key] || [];
    return dizi
      .map((oge, i) => {
        const etiket = alan.type === 'tags' ? String(oge) : chipEtiketi(ctx.resources, alan.type, oge);
        return `<span class="chip-item"><span>${esc(etiket)}</span><button type="button" data-chip-remove="${esc(alan.key)}" data-index="${i}" aria-label="${esc(etiket)} öğesini kaldır" title="Kaldır">${icon('x', 12)}</button></span>`;
      })
      .join('');
  }

  /* ------------------------------------------------------------------ */
  /*  Başlangıç değerleri                                                */
  /* ------------------------------------------------------------------ */

  function baslangicDegeri(alan, ham, yeni) {
    switch (alan.type) {
      case 'toggle': {
        if (ham === undefined || ham === null) {
          if (yeni && Object.prototype.hasOwnProperty.call(ITEM_DEFAULTS, alan.key)) {
            return Boolean(ITEM_DEFAULTS[alan.key]);
          }
          if (Object.prototype.hasOwnProperty.call(alan, 'default')) return Boolean(alan.default);
          return false;
        }
        return Boolean(ham);
      }
      case 'select': {
        const secenekler = Array.isArray(alan.options) ? alan.options : [];
        let deger =
          ham === undefined || ham === null
            ? alan.default !== undefined
              ? String(alan.default)
              : String(secenekler[0]?.value ?? '')
            : String(ham);
        if (!secenekler.some((o) => String(o.value) === deger)) {
          deger = String(alan.default ?? secenekler[0]?.value ?? '');
          if (!secenekler.some((o) => String(o.value) === deger)) deger = String(secenekler[0]?.value ?? '');
        }
        return deger;
      }
      case 'color':
        return safeHex(ham) || safeHex(alan.default) || '#FF4D6D';
      case 'number': {
        if (ham === undefined || ham === null || ham === '') return '';
        const sayi = Number(ham);
        return Number.isFinite(sayi) ? sayi : '';
      }
      case 'channel':
      case 'role':
        return ham === undefined || ham === null ? '' : String(ham);
      case 'tags':
      case 'multiChannel':
      case 'multiRole':
      case 'userIds': {
        if (Array.isArray(ham)) return ham.map((x) => String(x));
        if (Array.isArray(alan.default)) return alan.default.map((x) => String(x));
        return [];
      }
      default: {
        if (ham === undefined || ham === null) {
          return Object.prototype.hasOwnProperty.call(alan, 'default') ? String(alan.default) : '';
        }
        return String(ham);
      }
    }
  }

  function baslangicDegerleri(alanlar, kaynak, { yeni = false } = {}) {
    const kaynakNesne = kaynak && typeof kaynak === 'object' ? kaynak : {};
    const sonuc = {};
    for (const alan of Array.isArray(alanlar) ? alanlar : []) {
      const ham = yeni ? undefined : kaynakNesne[alan.key];
      sonuc[alan.key] = baslangicDegeri(alan, ham, yeni);
    }
    return sonuc;
  }

  function createContext({ fields, values, resources = null, idPrefix = 'f' }) {
    const ctx = {
      fields: Array.isArray(fields) ? fields : [],
      values: values && typeof values === 'object' ? values : {},
      resources: resources && typeof resources === 'object' ? resources : null,
      idPrefix,
      arrays: {},
      fieldMap: new Map(),
    };
    for (const alan of ctx.fields) {
      ctx.fieldMap.set(alan.key, alan);
      if (DIZI_TIPLERI.includes(alan.type)) {
        const ham = ctx.values[alan.key];
        ctx.arrays[alan.key] = Array.isArray(ham) ? ham.map((x) => String(x)) : [];
      }
    }
    return ctx;
  }

  /* ------------------------------------------------------------------ */
  /*  Tekil alanlar                                                      */
  /* ------------------------------------------------------------------ */

  function toggleHtml(ctx, alan) {
    const checked = Boolean(ctx.values[alan.key]);
    return `<label class="switch-row" data-field-key="${esc(alan.key)}" data-field-type="toggle">
      <span class="switch-copy">
        <strong>${esc(String(alan.label || alan.key))}</strong>
        ${alan.help ? `<small>${esc(String(alan.help))}</small>` : ''}
      </span>
      <span class="switch">
        <input type="checkbox" role="switch" data-field-input="${esc(alan.key)}" aria-label="${esc(String(alan.label || alan.key))}"${checked ? ' checked' : ''}>
        <span class="switch-track"></span>
      </span>
    </label>`;
  }

  function metinAlaniHtml(ctx, alan) {
    const deger = ctx.values[alan.key] === undefined || ctx.values[alan.key] === null ? '' : String(ctx.values[alan.key]);
    const id = girdiId(ctx, alan);
    if (alan.type === 'textarea') {
      const sinir = alan.maxLength ?? 2000;
      return alanKabi(
        alan,
        `${alanEtiketi(ctx, alan)}
        <textarea class="textarea" id="${esc(id)}" data-field-input="${esc(alan.key)}" rows="3" maxlength="${sinir}" placeholder="${esc(alan.placeholder || '')}"${alan.required ? ' required' : ''}>${esc(deger)}</textarea>
        ${yardimHtml(alan)}`,
      );
    }
    const sinir = alan.maxLength ?? 255;
    const tur = alan.type === 'url' ? 'url' : 'text';
    return alanKabi(
      alan,
      `${alanEtiketi(ctx, alan)}
      <input class="input" type="${tur}" id="${esc(id)}" data-field-input="${esc(alan.key)}" value="${esc(deger)}" maxlength="${sinir}" placeholder="${esc(alan.placeholder || '')}" autocomplete="off" spellcheck="false"${alan.required ? ' required' : ''}>
      ${yardimHtml(alan)}`,
    );
  }

  function sayiAlaniHtml(ctx, alan) {
    const deger = ctx.values[alan.key] === undefined || ctx.values[alan.key] === null ? '' : String(ctx.values[alan.key]);
    const id = girdiId(ctx, alan);
    const adim = alan.integer === false ? 'any' : '1';
    const min = alan.min !== undefined && alan.min !== null ? ` min="${esc(alan.min)}"` : '';
    const max = alan.max !== undefined && alan.max !== null ? ` max="${esc(alan.max)}"` : '';
    const ek = [sayiAraligiMetni(alan)].filter(Boolean).join(' ');
    return alanKabi(
      alan,
      `${alanEtiketi(ctx, alan)}
      <input class="input" type="number" id="${esc(id)}" data-field-input="${esc(alan.key)}" value="${esc(deger)}" step="${adim}"${min}${max} placeholder="${esc(alan.placeholder || '')}" inputmode="numeric" autocomplete="off"${alan.required ? ' required' : ''}>
      ${yardimHtml(alan, ek)}`,
    );
  }

  function selectAlaniHtml(ctx, alan) {
    const secenekler = Array.isArray(alan.options) ? alan.options : [];
    const secili = String(ctx.values[alan.key] ?? '');
    const id = girdiId(ctx, alan);
    const secenekHtml = secenekler
      .map((o) => {
        const deger = String(o.value);
        return `<option value="${esc(deger)}"${deger === secili ? ' selected' : ''}>${esc(String(o.label ?? deger))}</option>`;
      })
      .join('');
    return alanKabi(
      alan,
      `${alanEtiketi(ctx, alan)}
      <select class="select" id="${esc(id)}" data-field-input="${esc(alan.key)}">${secenekHtml}</select>
      ${yardimHtml(alan)}`,
    );
  }

  function renkAlaniHtml(ctx, alan) {
    const deger = safeHex(ctx.values[alan.key], '#FF4D6D');
    const id = girdiId(ctx, alan);
    return alanKabi(
      alan,
      `${alanEtiketi(ctx, alan)}
      <div class="color-field">
        <input type="color" data-color-picker="${esc(alan.key)}" value="${esc(deger.toLowerCase())}" aria-label="${esc(String(alan.label || 'Renk'))} seçici">
        <input class="input" type="text" id="${esc(id)}" data-field-input="${esc(alan.key)}" value="${esc(deger)}" maxlength="7" placeholder="#FF4D6D" autocomplete="off" spellcheck="false">
      </div>
      ${yardimHtml(alan)}`,
    );
  }

  function kanalAlaniHtml(ctx, alan) {
    const deger = ctx.values[alan.key] === undefined || ctx.values[alan.key] === null ? '' : String(ctx.values[alan.key]);
    const id = girdiId(ctx, alan);
    if (!Array.isArray(ctx.resources?.channels)) {
      return alanKabi(
        alan,
        `${alanEtiketi(ctx, alan)}
        <input class="input" type="text" id="${esc(id)}" data-field-input="${esc(alan.key)}" value="${esc(deger)}" placeholder="${esc(alan.placeholder || 'Kanal kimliği (ID)')}" autocomplete="off" spellcheck="false" inputmode="numeric">
        ${yardimHtml(alan, 'Sunucu kaynakları şu anda alınamadığı için kanal kimliğini elle girebilirsiniz.')}`,
      );
    }

    const izinli = Array.isArray(alan.channelTypes) && alan.channelTypes.length ? alan.channelTypes : ['category', 'text', 'voice'];
    const gruplar = [
      ['category', 'Kategoriler'],
      ['text', 'Metin Kanalları'],
      ['voice', 'Ses Kanalları'],
    ];
    let secenekHtml = '';
    const bulunanlar = new Set();
    for (const [grup, ad] of gruplar) {
      if (!izinli.includes(grup)) continue;
      const ogeler = (ctx.resources.channels || []).filter((c) => c.group === grup);
      if (!ogeler.length) continue;
      secenekHtml += `<optgroup label="${ad}">${ogeler
        .map((c) => {
          bulunanlar.add(c.id);
          return `<option value="${esc(c.id)}"${c.id === deger ? ' selected' : ''}>${esc(kanalYazisi(c))}</option>`;
        })
        .join('')}</optgroup>`;
    }
    if (deger && !bulunanlar.has(deger)) {
      secenekHtml += `<option value="${esc(deger)}" selected>Mevcut seçim: ${esc(deger)}</option>`;
    }
    const ek = !secenekHtml && !deger ? 'Bu türde uygun kanal bulunamadı.' : '';
    return alanKabi(
      alan,
      `${alanEtiketi(ctx, alan)}
      <select class="select" id="${esc(id)}" data-field-input="${esc(alan.key)}">
        <option value=""${deger ? '' : ' selected'}>${alan.required ? 'Kanal seçin…' : '— Seçilmedi —'}</option>
        ${secenekHtml}
      </select>
      ${yardimHtml(alan, ek)}`,
    );
  }

  function rolAlaniHtml(ctx, alan) {
    const deger = ctx.values[alan.key] === undefined || ctx.values[alan.key] === null ? '' : String(ctx.values[alan.key]);
    const id = girdiId(ctx, alan);
    if (!Array.isArray(ctx.resources?.roles)) {
      return alanKabi(
        alan,
        `${alanEtiketi(ctx, alan)}
        <input class="input" type="text" id="${esc(id)}" data-field-input="${esc(alan.key)}" value="${esc(deger)}" placeholder="${esc(alan.placeholder || 'Rol kimliği (ID)')}" autocomplete="off" spellcheck="false" inputmode="numeric">
        ${yardimHtml(alan, 'Sunucu kaynakları şu anda alınamadığı için rol kimliğini elle girebilirsiniz.')}`,
      );
    }
    const roller = ctx.resources.roles || [];
    let secenekHtml = roller
      .map((r) => `<option value="${esc(r.id)}"${r.id === deger ? ' selected' : ''}>@${esc(r.name)}${r.color ? ` • ${esc(r.color)}` : ''}</option>`)
      .join('');
    if (deger && !roller.some((r) => r.id === deger)) {
      secenekHtml += `<option value="${esc(deger)}" selected>Mevcut seçim: ${esc(deger)}</option>`;
    }
    const ek = !secenekHtml && !deger ? 'Atanabilir rol bulunamadı.' : '';
    return alanKabi(
      alan,
      `${alanEtiketi(ctx, alan)}
      <select class="select" id="${esc(id)}" data-field-input="${esc(alan.key)}">
        <option value=""${deger ? '' : ' selected'}>${alan.required ? 'Rol seçin…' : '— Seçilmedi —'}</option>
        ${secenekHtml}
      </select>
      ${yardimHtml(alan, ek)}`,
    );
  }

  function cokluAlanHtml(ctx, alan) {
    const tip = alan.type;
    const metinGirdi = tip === 'tags' || tip === 'userIds';
    const id = girdiId(ctx, alan);
    let ek = '';
    let kontrol = '';
    let ekDisabled = false;

    if (metinGirdi) {
      const yerTutucu =
        alan.placeholder || (tip === 'tags' ? 'Değer yazıp Enter’a basın' : 'Kullanıcı ID’si yazıp Enter’a basın');
      const maks = tip === 'userIds' ? 20 : (alan.maxLength ?? 50);
      kontrol = `<input class="input" type="text" id="${esc(id)}" data-chip-input="${esc(alan.key)}" placeholder="${esc(yerTutucu)}" maxlength="${maks}" autocomplete="off" spellcheck="false"${tip === 'userIds' ? ' inputmode="numeric"' : ''}>`;
    } else {
      const rolMu = tip === 'multiRole';
      const kaynakVar = rolMu ? Array.isArray(ctx.resources?.roles) : Array.isArray(ctx.resources?.channels);
      let secenekHtml = '';
      if (!kaynakVar) {
        ek = `Sunucu ${rolMu ? 'rolleri' : 'kanalları'} alınamadığı için yeni seçim eklenemiyor; mevcut kayıtlar kaldırılabilir.`;
        ekDisabled = true;
      } else if (rolMu) {
        const roller = ctx.resources.roles || [];
        if (!roller.length) {
          ek = 'Sunucuda atanabilir rol bulunamadı.';
          ekDisabled = true;
        }
        secenekHtml = roller.map((r) => `<option value="${esc(r.id)}">@${esc(r.name)}${r.color ? ` • ${esc(r.color)}` : ''}</option>`).join('');
      } else {
        const tipler =
          Array.isArray(alan.channelTypes) && alan.channelTypes.length ? alan.channelTypes : ['category', 'text', 'voice'];
        const kanallar = (ctx.resources.channels || []).filter((c) => tipler.includes(c.group));
        if (!kanallar.length) {
          ek = 'Uygun türde kanal bulunamadı.';
          ekDisabled = true;
        }
        secenekHtml = [
          ['category', 'Kategoriler'],
          ['text', 'Metin Kanalları'],
          ['voice', 'Ses Kanalları'],
        ]
          .map(([grup, ad]) => {
            if (!tipler.includes(grup)) return '';
            const ogeler = kanallar.filter((c) => c.group === grup);
            if (!ogeler.length) return '';
            return `<optgroup label="${ad}">${ogeler
              .map((c) => `<option value="${esc(c.id)}">${esc(kanalYazisi(c))}</option>`)
              .join('')}</optgroup>`;
          })
          .join('');
      }
      kontrol = `<select class="select" id="${esc(id)}" data-multi-select="${esc(alan.key)}"${ekDisabled ? ' disabled' : ''}><option value="">${rolMu ? 'Eklenecek rol seçin…' : 'Eklenecek kanal seçin…'}</option>${secenekHtml}</select>`;
    }

    return `<div class="field field-span" data-field-key="${esc(alan.key)}" data-field-type="${esc(tip)}">
      ${alanEtiketi(ctx, alan)}
      <div class="multi-field">
        <div class="chips" data-chips="${esc(alan.key)}">${chipHtml(ctx, alan)}</div>
        <div class="chips-add">
          ${kontrol}
          <button type="button" class="chip-add-btn" data-chip-add="${esc(alan.key)}" aria-label="Ekle" title="Ekle"${ekDisabled ? ' disabled' : ''}>${icon('plus', 17)}</button>
        </div>
      </div>
      ${yardimHtml(alan, ek)}
    </div>`;
  }

  function alanHtml(ctx, alan) {
    switch (alan.type) {
      case 'toggle':
        return '';
      case 'textarea':
      case 'text':
      case 'url':
        return metinAlaniHtml(ctx, alan);
      case 'number':
        return sayiAlaniHtml(ctx, alan);
      case 'select':
        return selectAlaniHtml(ctx, alan);
      case 'color':
        return renkAlaniHtml(ctx, alan);
      case 'channel':
        return kanalAlaniHtml(ctx, alan);
      case 'role':
        return rolAlaniHtml(ctx, alan);
      case 'tags':
      case 'multiChannel':
      case 'multiRole':
      case 'userIds':
        return cokluAlanHtml(ctx, alan);
      default:
        return '';
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Form HTML üretimi                                                  */
  /* ------------------------------------------------------------------ */

  function buildFeatureFormHtml(ctx) {
    const gruplar = [];
    const harita = new Map();
    for (const alan of ctx.fields) {
      const ad = alan.group ? String(alan.group) : 'Ayarlar';
      if (!harita.has(ad)) {
        harita.set(ad, []);
        gruplar.push({ ad, alanlar: harita.get(ad) });
      }
      harita.get(ad).push(alan);
    }
    return gruplar
      .map(({ ad, alanlar }) => {
        const anahtarlar = alanlar.filter((a) => a.type === 'toggle');
        const digerleri = alanlar.filter((a) => a.type !== 'toggle');
        const tekSutun = digerleri.length > 0 && digerleri.every((a) => tamGenislik(a));
        return `<div class="form-group">
          <h4 class="form-group-title">${esc(ad)}</h4>
          ${
            digerleri.length
              ? `<div class="form-grid${tekSutun ? ' single' : ''}">${digerleri.map((a) => alanHtml(ctx, a)).join('')}</div>`
              : ''
          }
          ${anahtarlar.length ? `<div class="toggle-list">${anahtarlar.map((a) => toggleHtml(ctx, a)).join('')}</div>` : ''}
        </div>`;
      })
      .join('');
  }

  function buildItemFormHtml(ctx) {
    const anahtarlar = ctx.fields.filter((a) => a.type === 'toggle');
    const digerleri = ctx.fields.filter((a) => a.type !== 'toggle');
    const tekSutun = digerleri.length > 0 && digerleri.every((a) => tamGenislik(a));
    return `<div class="form-group">
      ${
        digerleri.length
          ? `<div class="form-grid${tekSutun ? ' single' : ''}">${digerleri.map((a) => alanHtml(ctx, a)).join('')}</div>`
          : ''
      }
      ${anahtarlar.length ? `<div class="toggle-list">${anahtarlar.map((a) => toggleHtml(ctx, a)).join('')}</div>` : ''}
    </div>`;
  }

  /* ------------------------------------------------------------------ */
  /*  Çoklu değer etkileşimleri                                          */
  /* ------------------------------------------------------------------ */

  function renderChips(root, ctx, key) {
    const alan = ctx.fieldMap.get(key);
    if (!alan) return;
    const kap = sec(root, 'data-chips', key);
    if (kap) kap.innerHTML = chipHtml(ctx, alan);
  }

  function chipEkle(root, ctx, key) {
    const alan = ctx.fieldMap.get(key);
    if (!alan) return;
    const dizi = ctx.arrays[key] || (ctx.arrays[key] = []);
    const metinGirdi = alan.type === 'tags' || alan.type === 'userIds';
    const maks = Number(alan.maxItems) || (alan.type === 'userIds' ? 15 : alan.type === 'multiRole' ? 25 : 50);

    let adaylar = [];
    let girdi = null;
    let secim = null;
    if (metinGirdi) {
      girdi = sec(root, 'data-chip-input', key);
      const ham = girdi ? String(girdi.value ?? '') : '';
      adaylar = ham
        .split(/[\n,]/)
        .map((x) => x.trim())
        .filter(Boolean);
      if (!adaylar.length) {
        if (girdi) girdi.focus();
        return;
      }
    } else {
      secim = sec(root, 'data-multi-select', key);
      const ham = secim ? String(secim.value ?? '').trim() : '';
      if (!ham) {
        if (secim) {
          toast('Önce listeden bir seçim yapın.', 'info', 2400);
          secim.focus();
        }
        return;
      }
      adaylar = [ham];
    }

    let eklenen = 0;
    let tekrar = false;
    for (const aday of adaylar) {
      if (alan.type === 'userIds' && !/^\d{17,20}$/.test(aday)) {
        toast(`"${alan.label}" için 17-20 haneli geçerli bir kullanıcı kimliği girin.`, 'error');
        continue;
      }
      if (alan.type === 'tags' && aday.length > (alan.maxLength ?? 50)) {
        toast(`Her öğe en fazla ${alan.maxLength ?? 50} karakter olabilir.`, 'error');
        continue;
      }
      const varMi = dizi.some((x) =>
        alan.type === 'tags' ? String(x).toLocaleLowerCase('tr') === aday.toLocaleLowerCase('tr') : String(x) === aday,
      );
      if (varMi) {
        tekrar = true;
        continue;
      }
      if (dizi.length >= maks) {
        toast(`"${alan.label}" alanına en fazla ${maks} öğe ekleyebilirsiniz.`, 'error');
        break;
      }
      dizi.push(aday);
      eklenen += 1;
    }

    if (eklenen > 0) {
      renderChips(root, ctx, key);
      if (girdi) {
        girdi.value = '';
        girdi.focus();
      }
      if (secim) secim.value = '';
    } else if (tekrar && adaylar.length === 1) {
      toast('Bu değer zaten listede ekli.', 'info', 2600);
      if (girdi) girdi.focus();
    }
  }

  function renkAlanlariniBagla(root, ctx) {
    for (const alan of ctx.fields) {
      if (alan.type !== 'color') continue;
      const metin = sec(root, 'data-field-input', alan.key);
      const secici = sec(root, 'data-color-picker', alan.key);
      if (!metin || !secici) continue;
      secici.addEventListener('input', () => {
        metin.value = String(secici.value || '').toUpperCase();
      });
      metin.addEventListener('input', () => {
        const hex = safeHex(metin.value);
        if (hex) secici.value = hex.toLowerCase();
      });
      metin.addEventListener('blur', () => {
        const hex = safeHex(metin.value);
        if (hex) {
          metin.value = hex;
          secici.value = hex.toLowerCase();
        }
      });
    }
  }

  function formEtkinlikleriniBagla(root, ctx) {
    if (!root) return;
    // Form yeniden çizildiğinde delegasyon aynı dinleyiciyi kullanır; güncel bağlamı kök üzerinde tut.
    root._ctx = ctx;
    renkAlanlariniBagla(root, ctx);
    if (root.dataset.formBound === '1') return;
    root.dataset.formBound = '1';

    root.addEventListener('click', (event) => {
      const guncel = root._ctx || ctx;
      const hedef = event.target instanceof Element ? event.target : null;
      if (!hedef) return;

      const kaldir = hedef.closest('[data-chip-remove]');
      if (kaldir && root.contains(kaldir)) {
        const key = kaldir.getAttribute('data-chip-remove');
        const idx = Number(kaldir.getAttribute('data-index'));
        const dizi = guncel.arrays[key];
        if (Array.isArray(dizi) && Number.isInteger(idx) && idx >= 0 && idx < dizi.length) {
          dizi.splice(idx, 1);
          renderChips(root, guncel, key);
          const eklenecek = sec(root, 'data-multi-select', key) || sec(root, 'data-chip-input', key);
          if (eklenecek && !eklenecek.disabled) eklenecek.focus();
        }
        return;
      }

      const ekle = hedef.closest('[data-chip-add]');
      if (ekle && root.contains(ekle) && !ekle.disabled) {
        chipEkle(root, guncel, ekle.getAttribute('data-chip-add'));
      }
    });

    root.addEventListener('keydown', (event) => {
      const guncel = root._ctx || ctx;
      const hedef = event.target instanceof Element ? event.target : null;
      if (!hedef) return;
      const girdi = hedef.closest('[data-chip-input]');
      if (!girdi || !root.contains(girdi) || girdi.disabled) return;
      const key = girdi.getAttribute('data-chip-input');
      if (event.key === 'Enter' || event.key === ',') {
        event.preventDefault();
        chipEkle(root, guncel, key);
        return;
      }
      if (event.key === 'Backspace' && !girdi.value) {
        const dizi = guncel.arrays[key];
        if (Array.isArray(dizi) && dizi.length) {
          dizi.pop();
          renderChips(root, guncel, key);
          girdi.focus();
        }
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Değer toplama ve doğrulama                                         */
  /* ------------------------------------------------------------------ */

  function collectValues(root, ctx, alanlar = ctx.fields) {
    const degerler = {};
    const hatalar = [];
    let ilkAnahtar = null;
    const hataEkle = (alan, mesaj) => {
      hatalar.push(mesaj);
      if (!ilkAnahtar) ilkAnahtar = alan.key;
    };

    for (const alan of Array.isArray(alanlar) ? alanlar : []) {
      const kontrol = sec(root, 'data-field-input', alan.key);
      switch (alan.type) {
        case 'toggle': {
          if (!kontrol) {
            hataEkle(alan, `"${alan.label}" alanı bulunamadı.`);
            break;
          }
          degerler[alan.key] = Boolean(kontrol.checked);
          break;
        }
        case 'text':
        case 'textarea':
        case 'url': {
          const ham = kontrol ? String(kontrol.value ?? '').replace(/\r\n/g, '\n').trim() : '';
          if (!ham && alan.required) {
            hataEkle(alan, `"${alan.label}" alanı zorunlu.`);
            break;
          }
          const sinir = alan.maxLength ?? (alan.type === 'textarea' ? 2000 : 255);
          if (ham.length > sinir) {
            hataEkle(alan, `"${alan.label}" alanı en fazla ${sinir} karakter olabilir.`);
            break;
          }
          if (alan.type === 'url' && ham) {
            let gecerli = false;
            try {
              const u = new URL(ham);
              gecerli = ['http:', 'https:'].includes(u.protocol);
            } catch {
              gecerli = false;
            }
            if (!gecerli) {
              hataEkle(alan, `"${alan.label}" alanına geçerli bir http/https bağlantısı girin.`);
              break;
            }
          }
          degerler[alan.key] = ham;
          break;
        }
        case 'number': {
          const ham = kontrol ? String(kontrol.value ?? '').trim().replace(',', '.') : '';
          const sayi = ham === '' ? NaN : Number(ham);
          if (ham === '' || !Number.isFinite(sayi)) {
            hataEkle(alan, `"${alan.label}" alanına geçerli bir sayı girin.`);
            break;
          }
          if (alan.integer !== false && !Number.isInteger(sayi)) {
            hataEkle(alan, `"${alan.label}" alanı tam sayı olmalı.`);
            break;
          }
          if (alan.min !== undefined && alan.min !== null && sayi < alan.min) {
            hataEkle(alan, `"${alan.label}" alanı en az ${alan.min} olmalı.`);
            break;
          }
          if (alan.max !== undefined && alan.max !== null && sayi > alan.max) {
            hataEkle(alan, `"${alan.label}" alanı en fazla ${alan.max} olmalı.`);
            break;
          }
          degerler[alan.key] = sayi;
          break;
        }
        case 'select': {
          const ham = kontrol ? String(kontrol.value ?? '') : '';
          if (!(alan.options || []).some((o) => String(o.value) === ham)) {
            hataEkle(alan, `"${alan.label}" için geçerli bir seçenek seçin.`);
            break;
          }
          degerler[alan.key] = ham;
          break;
        }
        case 'color': {
          const ham = kontrol ? String(kontrol.value ?? '').trim() : '';
          if (!/^#[0-9a-fA-F]{6}$/.test(ham)) {
            hataEkle(alan, `"${alan.label}" alanı #RRGGBB biçiminde bir renk olmalı.`);
            break;
          }
          degerler[alan.key] = ham.toUpperCase();
          break;
        }
        case 'channel':
        case 'role': {
          const ham = kontrol ? String(kontrol.value ?? '').trim() : '';
          if (!ham) {
            if (alan.required) hataEkle(alan, `"${alan.label}" alanı zorunlu.`);
            else degerler[alan.key] = null;
          } else if (!/^\d{17,20}$/.test(ham)) {
            hataEkle(alan, `"${alan.label}" için geçerli bir seçim yapın.`);
          } else {
            degerler[alan.key] = ham;
          }
          break;
        }
        case 'tags':
        case 'multiChannel':
        case 'multiRole':
        case 'userIds': {
          const dizi = Array.isArray(ctx.arrays[alan.key]) ? [...ctx.arrays[alan.key]] : [];
          if (alan.required && !dizi.length) {
            hataEkle(alan, `"${alan.label}" alanı zorunlu.`);
            break;
          }
          degerler[alan.key] = dizi;
          break;
        }
        default:
          degerler[alan.key] = null;
      }
    }

    return { values: degerler, errors: hatalar, firstKey: ilkAnahtar };
  }

  function focusInvalid(root, key) {
    if (!root || !key) return;
    const kapsam = sec(root, 'data-field-key', key);
    if (!kapsam) return;
    const hedef = kapsam.matches('input, select, textarea')
      ? kapsam
      : kapsam.querySelector('input:not([type="hidden"]), select, textarea, button');
    if (!hedef) return;
    try {
      hedef.focus({ preventScroll: false });
    } catch {
      hedef.focus();
    }
  }

  function setFormDisabled(root, kapali) {
    if (!root) return;
    root.querySelectorAll('input, select, textarea, button').forEach((el) => {
      if (kapali) {
        if (!el.disabled) {
          el.dataset.formEtkin = '1';
          el.disabled = true;
        }
      } else if (el.dataset.formEtkin === '1') {
        delete el.dataset.formEtkin;
        el.disabled = false;
      }
    });
  }

  function bindForm(root, ctx) {
    formEtkinlikleriniBagla(root, ctx);
  }

  function degerleriKarsilastir(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  P.form = {
    baslangicDegeri,
    baslangicDegerleri,
    createContext,
    buildFeatureFormHtml,
    buildItemFormHtml,
    bindForm,
    collectValues,
    focusInvalid,
    setFormDisabled,
    renderChips,
    degerleriKarsilastir,
  };
})();
