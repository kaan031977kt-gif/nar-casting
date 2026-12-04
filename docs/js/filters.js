// Oyuncular sayfası: tarayıcıda anlık filtreleme (yaş, boy, cinsiyet, şehir, ad).
(function () {
  'use strict';
  var form = document.querySelector('[data-pfilter]');
  if (!form) return;
  var items = Array.prototype.slice.call(document.querySelectorAll('.players__item'));
  var count = document.querySelector('[data-pcount]');
  var empty = document.querySelector('[data-pempty]');
  var grid = document.querySelector('.players');
  var num = function (v) { var n = parseInt(v, 10); return isNaN(n) ? null : n; };
  var norm = function (s) { return String(s || '').toLocaleLowerCase('tr').trim(); };

  function apply() {
    var f = new FormData(form);
    var q = norm(f.get('q')), g = f.get('gender') || '', c = f.get('city') || '';
    var amin = num(f.get('amin')), amax = num(f.get('amax')), hmin = num(f.get('hmin')), hmax = num(f.get('hmax'));
    var shown = 0, active = !!(q || g || c || amin !== null || amax !== null || hmin !== null || hmax !== null);
    items.forEach(function (li) {
      var ok = true;
      if (q && li.dataset.name.indexOf(q) === -1) ok = false;
      if (g && li.dataset.gender !== g) ok = false;
      if (c && li.dataset.city !== c) ok = false;
      var lo = num(li.dataset.amin), hi = num(li.dataset.amax);
      // yaş aralığı filtreyle kesişiyorsa oyuncu uygundur; yaşı girilmemiş oyuncular yaş filtresinde gösterilmez
      if (amin !== null || amax !== null) {
        if (lo === null) ok = false;
        else {
          if (amin !== null && hi < amin) ok = false;
          if (amax !== null && lo > amax) ok = false;
        }
      }
      var h = num(li.dataset.h);
      if (hmin !== null || hmax !== null) {
        if (h === null) ok = false;
        else {
          if (hmin !== null && h < hmin) ok = false;
          if (hmax !== null && h > hmax) ok = false;
        }
      }
      li.hidden = !ok;
      if (ok) shown++;
    });
    if (count) count.textContent = active ? shown + ' / ' + items.length + ' oyuncu' : items.length + ' oyuncu';
    if (empty) empty.hidden = shown !== 0;
    if (grid) grid.hidden = shown === 0;
  }
  var tg = form.querySelector('[data-pfilter-toggle]');
  if (tg) tg.addEventListener('click', function () { var o = form.classList.toggle('is-open'); tg.setAttribute('aria-expanded', String(o)); tg.textContent = o ? 'Filtreyi gizle' : 'Filtrele'; });
  form.addEventListener('input', apply);
  form.addEventListener('change', apply);
  form.addEventListener('submit', function (e) { e.preventDefault(); apply(); });
  form.addEventListener('reset', function () { setTimeout(apply, 0); });
  apply();
})();
