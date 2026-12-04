/* Yönetim paneli etkileşimleri: menü, onay kutuları, oyuncu formu (fotoğraf yöneticisi + özgeçmiş kalemleri). */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }

  /* ---- Yan menü (mobil) ---- */
  var side = $('#side');
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-side-toggle]')) document.body.classList.toggle('side-open');
    else if (e.target.closest('[data-side-close]')) document.body.classList.remove('side-open');
  });

  /* ---- Silme vb. için onay ---- */
  document.addEventListener('submit', function (e) {
    var msg = e.target.getAttribute && e.target.getAttribute('data-confirm');
    if (msg && !window.confirm(msg)) e.preventDefault();
  });

  /* ---- Oyuncu formu ---- */
  var form = $('#player-form');
  if (!form) return;
  var dataEl = $('#player-data');
  var data = { items: [], photos: [] };
  try { data = JSON.parse(dataEl.textContent); } catch (err) { /* boş başla */ }

  /* Özgeçmiş kalemleri */
  var SECTIONS = [
    { kind: 'education', title: 'Oyunculuk eğitimi', fields: [['title', 'Okul / eğitim'], ['detail', 'Bölüm / program'], ['year', 'Yıl']] },
    { kind: 'course', title: 'Kurslar ve eğitimler', fields: [['title', 'Kurs / eğitim'], ['detail', 'Kurum'], ['year', 'Yıl']] },
    { kind: 'experience', title: 'Oyunculuk deneyimi', fields: [['title', 'Deneyim'], ['detail', 'Yer / rol'], ['year', 'Yıl']] },
    { kind: 'film', title: 'Projeler — Film', fields: [['title', 'Yapım adı'], ['detail', 'Rol'], ['year', 'Yıl'], ['note', 'Not']] },
    { kind: 'dizi', title: 'Projeler — Dizi', fields: [['title', 'Yapım adı'], ['detail', 'Rol'], ['year', 'Yıl'], ['note', 'Not']] },
    { kind: 'reklam', title: 'Projeler — Reklam', fields: [['title', 'Marka / yapım'], ['detail', 'Rol'], ['year', 'Yıl'], ['note', 'Not']] },
    { kind: 'tiyatro', title: 'Projeler — Tiyatro', fields: [['title', 'Oyun adı'], ['detail', 'Rol'], ['year', 'Yıl'], ['note', 'Not']] },
    { kind: 'language', title: 'Yabancı diller', fields: [['title', 'Dil'], ['detail', 'Seviye (ör. İyi, Ana dil)']] },
    { kind: 'skill', title: 'Yetenekler', tags: true, hint: 'Virgülle veya satır satır yazın (ör. Dans, Binicilik, Piyano)' },
    { kind: 'special_skill', title: 'Özel yetenekler', tags: true, hint: 'Virgülle veya satır satır yazın' },
  ];
  var itemsRoot = $('#items-root');
  var sectionState = {};

  SECTIONS.forEach(function (sec) {
    var wrap = el('fieldset', { class: 'sec' }, [el('legend', { text: sec.title })]);
    var existing = data.items.filter(function (i) { return i.kind === sec.kind; });
    if (sec.tags) {
      var ta = el('textarea', { rows: '2', maxlength: '1500', 'aria-label': sec.title });
      ta.value = existing.map(function (i) { return i.title; }).join(', ');
      wrap.appendChild(ta);
      wrap.appendChild(el('p', { class: 'hint', text: sec.hint }));
      sectionState[sec.kind] = { tags: ta };
    } else {
      var list = el('div', { class: 'rows' });
      var add = el('button', { type: 'button', class: 'btn btn--sm', text: '+ Satır ekle' });
      var addRow = function (it) {
        it = it || {};
        var row = el('div', { class: 'row' });
        sec.fields.forEach(function (f) {
          var inp = el('input', { type: 'text', placeholder: f[1], 'aria-label': f[1], maxlength: f[0] === 'year' ? '20' : '200', 'data-f': f[0] });
          inp.value = it[f[0]] || '';
          if (f[0] === 'year') inp.className = 'row__year';
          row.appendChild(inp);
        });
        var del = el('button', { type: 'button', class: 'btn btn--sm btn--ghost', 'aria-label': 'Satırı sil', text: '✕' });
        del.addEventListener('click', function () { row.remove(); });
        row.appendChild(del);
        list.appendChild(row);
      };
      existing.forEach(addRow);
      add.addEventListener('click', function () { addRow(); var last = list.lastChild; if (last) last.querySelector('input').focus(); });
      wrap.appendChild(list); wrap.appendChild(add);
      sectionState[sec.kind] = { list: list };
    }
    itemsRoot.appendChild(wrap);
  });

  function collectItems() {
    var out = [];
    SECTIONS.forEach(function (sec) {
      var st = sectionState[sec.kind];
      if (st.tags) {
        st.tags.value.split(/[,\n;]/).map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (t) {
          out.push({ kind: sec.kind, title: t, detail: '', year: '', note: '' });
        });
      } else {
        Array.prototype.forEach.call(st.list.children, function (row) {
          var it = { kind: sec.kind, title: '', detail: '', year: '', note: '' };
          Array.prototype.forEach.call(row.querySelectorAll('input[data-f]'), function (i) { it[i.getAttribute('data-f')] = i.value.trim(); });
          if (it.title) out.push(it);
        });
      }
    });
    return out;
  }

  /* Fotoğraf yöneticisi: durum = [{id?, alt, blob?, thumb?, preview?, info?}] */
  var photos = data.photos.map(function (p) { return { id: p.id, alt: p.alt || '', info: '' }; });
  var listEl = $('#photo-list');
  var summary = $('#photo-summary');
  var dragFrom = null;

  function srcOf(p) { return p.preview || (listEl.getAttribute('data-existing-base') + p.id + '/k'); }
  function move(i, j) {
    if (j < 0 || j >= photos.length) return;
    var t = photos.splice(i, 1)[0]; photos.splice(j, 0, t); renderPhotos();
  }
  function renderPhotos() {
    listEl.textContent = '';
    photos.forEach(function (p, i) {
      var li = el('li', { class: 'photo', draggable: 'true' });
      li.appendChild(el('img', { src: srcOf(p), alt: 'Fotoğraf ' + (i + 1), loading: 'lazy' }));
      if (i === 0) li.appendChild(el('span', { class: 'photo__cover', text: 'Kapak' }));
      var bar = el('div', { class: 'photo__bar' });
      var mk = function (txt, label, fn, dis) {
        var b = el('button', { type: 'button', class: 'btn btn--sm btn--ghost', 'aria-label': label, title: label, text: txt });
        if (dis) b.disabled = true;
        b.addEventListener('click', fn); return b;
      };
      bar.appendChild(mk('←', 'Öne al', function () { move(i, i - 1); }, i === 0));
      bar.appendChild(mk('→', 'Arkaya al', function () { move(i, i + 1); }, i === photos.length - 1));
      if (i !== 0) bar.appendChild(mk('★', 'Kapak yap', function () { move(i, 0); }));
      bar.appendChild(mk('✕', 'Fotoğrafı sil', function () { photos.splice(i, 1); renderPhotos(); }));
      li.appendChild(bar);
      var alt = el('input', { type: 'text', class: 'photo__alt', placeholder: 'Alt metin (isteğe bağlı)', maxlength: '160', 'aria-label': 'Fotoğraf açıklaması' });
      alt.value = p.alt || '';
      alt.addEventListener('input', function () { p.alt = alt.value; });
      li.appendChild(alt);
      if (p.info) li.appendChild(el('small', { class: 'photo__info', text: p.info }));
      li.addEventListener('dragstart', function (e) { dragFrom = i; li.classList.add('is-drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(i)); } catch (x) {} });
      li.addEventListener('dragend', function () { li.classList.remove('is-drag'); dragFrom = null; });
      li.addEventListener('dragover', function (e) { if (dragFrom !== null) e.preventDefault(); });
      li.addEventListener('drop', function (e) { if (dragFrom === null) return; e.preventDefault(); move(dragFrom, i); });
      listEl.appendChild(li);
    });
    var n = photos.length, newer = photos.filter(function (p) { return p.blob; });
    var total = newer.reduce(function (s, p) { return s + p.blob.size; }, 0);
    summary.textContent = n + ' fotoğraf' + (newer.length ? ' · ' + newer.length + ' yeni (toplam ' + window.NarImg.fmt(total) + ' — optimize edildi)' : '') + (n > 30 ? ' · En fazla 30 fotoğraf eklenebilir!' : '');
  }
  renderPhotos();

  var errBox = $('#form-errors');
  function showErrors(list) {
    errBox.textContent = '';
    errBox.appendChild(el('strong', { text: 'Kaydedilemedi:' }));
    var ul = el('ul'); list.forEach(function (m) { ul.appendChild(el('li', { text: m })); });
    errBox.appendChild(ul); errBox.hidden = false; errBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  var input = $('#photo-input');
  function addFiles(files) {
    files = Array.prototype.slice.call(files);
    if (!files.length) return;
    if (photos.length + files.length > 30) { showErrors(['En fazla 30 fotoğraf eklenebilir.']); return; }
    errBox.hidden = true;
    summary.textContent = 'Fotoğraflar optimize ediliyor…';
    files.reduce(function (chain, f) {
      return chain.then(function () {
        return window.NarImg.optimize(f, { maxSide: 2000 }).then(function (r) {
          photos.push({ alt: '', blob: r.full, thumb: r.thumb, preview: URL.createObjectURL(r.thumb), info: r.info });
          renderPhotos();
        });
      });
    }, Promise.resolve()).catch(function (err) { renderPhotos(); showErrors([err.message || 'Görsel işlenemedi.']); });
  }
  input.addEventListener('change', function () { addFiles(input.files); input.value = ''; });
  var drop = $('#photo-drop');
  ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { if (dragFrom === null) { e.preventDefault(); drop.classList.add('is-over'); } }); });
  ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function () { drop.classList.remove('is-over'); }); });
  drop.addEventListener('drop', function (e) { if (dragFrom === null && e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } });

  /* Kaydet */
  var saving = false;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (saving) return;
    var status = $('#save-status'), btn = $('#save-btn');
    var first = form.elements.first_name.value.trim(), last = form.elements.last_name.value.trim();
    var errs = [];
    if (!first) errs.push('Ad zorunlu.');
    if (!last) errs.push('Soyad zorunlu.');
    if (form.elements.status.value === 'published' && !photos.length) errs.push('Yayınlamak için en az bir fotoğraf ekleyin.');
    if (errs.length) return showErrors(errs);
    errBox.hidden = true;
    var fd = new FormData(form);
    fd.append('items_json', JSON.stringify(collectItems()));
    var plan = [], n = 0;
    photos.forEach(function (p) {
      if (p.id) plan.push({ id: p.id, alt: p.alt });
      else { plan.push({ new: n, alt: p.alt }); fd.append('photo_' + n, p.blob, 'foto' + n + (p.blob.type === 'image/webp' ? '.webp' : '.jpg')); fd.append('thumb_' + n, p.thumb, 'k' + n + (p.thumb.type === 'image/webp' ? '.webp' : '.jpg')); n++; }
    });
    fd.append('photos_json', JSON.stringify(plan));
    saving = true; btn.disabled = true; status.textContent = 'Kaydediliyor…';
    fetch(form.action, { method: 'POST', body: fd, credentials: 'same-origin', headers: { Accept: 'application/json', 'X-Requested-With': 'fetch' } })
      .then(function (r) { return r.json().catch(function () { return { ok: false, errors: ['Sunucudan beklenmeyen yanıt (' + r.status + ').'] }; }); })
      .then(function (j) {
        if (j.ok) { status.textContent = 'Kaydedildi.'; window.location.href = j.redirect; return; }
        showErrors(j.errors || [j.error || 'Kaydedilemedi.']);
        saving = false; btn.disabled = false; status.textContent = '';
      })
      .catch(function () { showErrors(['Bağlantı hatası. Lütfen tekrar deneyin.']); saving = false; btn.disabled = false; status.textContent = ''; });
  });
})();
