/* Cast Ajansı — küçük, bağımlılıksız davranışlar: mobil menü, lightbox, form, görünür olma */
(function () {
  'use strict';

  /* ---- Mobil menü ---- */
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  function setMenu(open) {
    if (!toggle || !nav) return;
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    document.body.classList.toggle('menu-open', open);
  }
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      setMenu(toggle.getAttribute('aria-expanded') !== 'true');
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 800) setMenu(false);
    });
  }

  /* ---- Lightbox ---- */
  var links = Array.prototype.slice.call(document.querySelectorAll('a[data-lightbox]'));
  if (links.length) {
    var lb = document.createElement('div');
    lb.className = 'lb';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'Fotoğraf görüntüleyici');
    lb.innerHTML =
      '<button class="lb__btn lb__close" type="button" aria-label="Kapat">✕</button>' +
      '<button class="lb__btn lb__prev" type="button" aria-label="Önceki fotoğraf">←</button>' +
      '<figure class="lb__figure"><img class="lb__img" alt=""><figcaption class="lb__count"></figcaption></figure>' +
      '<button class="lb__btn lb__next" type="button" aria-label="Sonraki fotoğraf">→</button>';
    document.body.appendChild(lb);

    var img = lb.querySelector('.lb__img');
    var count = lb.querySelector('.lb__count');
    var closeBtn = lb.querySelector('.lb__close');
    var current = 0;
    var lastFocus = null;

    // Kapak ile galeri aynı fotoğrafı gösterebilir; tekrarları ele
    var seen = {};
    var items = [];
    links.forEach(function (a) {
      var href = a.getAttribute('href');
      if (!Object.prototype.hasOwnProperty.call(seen, href)) {
        seen[href] = items.length;
        items.push({ href: href, alt: a.getAttribute('data-alt') || '' });
      }
    });

    function show(i) {
      current = (i + items.length) % items.length;
      img.src = items[current].href;
      img.alt = items[current].alt;
      count.textContent = String(current + 1).padStart(2, '0') + ' / ' + String(items.length).padStart(2, '0');
    }
    function open(i) {
      lastFocus = document.activeElement;
      show(i);
      lb.classList.add('is-open');
      document.body.classList.add('lb-open');
      closeBtn.focus();
    }
    function close() {
      lb.classList.remove('is-open');
      document.body.classList.remove('lb-open');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    links.forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        open(seen[a.getAttribute('href')]);
      });
    });
    closeBtn.addEventListener('click', close);
    lb.querySelector('.lb__prev').addEventListener('click', function () { show(current - 1); });
    lb.querySelector('.lb__next').addEventListener('click', function () { show(current + 1); });
    lb.addEventListener('click', function (e) {
      if (e.target === lb) close();
    });
    document.addEventListener('keydown', function (e) {
      if (!lb.classList.contains('is-open')) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') show(current - 1);
      else if (e.key === 'ArrowRight') show(current + 1);
      else if (e.key === 'Tab') {
        // Odağı iletişim kutusunda tut
        var f = lb.querySelectorAll('button');
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    // Dokunmatik kaydırma
    var startX = null;
    lb.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', function (e) {
      if (startX === null) return;
      var dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 50) show(current + (dx < 0 ? 1 : -1));
      startX = null;
    });
  }

  /* ---- Görünür olma animasyonu ---- */
  var reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && reveals.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-visible'); io.unobserve(en.target); }
      });
    }, { threshold: 0.12 });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add('is-visible'); });
  }

  /* ---- Kaydırma ilerleme çubuğu ---- */
  var bar = document.querySelector('.progress');
  if (bar) {
    var ticking = false;
    var update = function () {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, window.scrollY / h) : 0) + ')';
      ticking = false;
    };
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  /* ---- Ana sayfa kadro filtresi ---- */
  var rows = Array.prototype.slice.call(document.querySelectorAll('.roster__row'));
  var fbtns = Array.prototype.slice.call(document.querySelectorAll('.filters__btn'));
  function applyFilter(name) {
    rows.forEach(function (r) {
      var ok = name === 'all' || (name === 'yeni' ? r.getAttribute('data-new') === '1' : r.getAttribute('data-group') === name);
      r.hidden = !ok;
    });
    fbtns.forEach(function (b) {
      var on = b.getAttribute('data-filter') === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }
  if (rows.length) {
    fbtns.forEach(function (b) {
      b.addEventListener('click', function () { applyFilter(b.getAttribute('data-filter')); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.hero__cats a[data-filter]'), function (a) {
      a.addEventListener('click', function () { applyFilter(a.getAttribute('data-filter')); });
    });
  }

  /* ---- Hero: yeni yüzler slayt gösterisi ---- */
  var slides = Array.prototype.slice.call(document.querySelectorAll('.hero__slide'));
  if (slides.length > 1 && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    var cur = 0;
    var timer = null;
    var go = function () {
      slides[cur].classList.remove('is-active');
      cur = (cur + 1) % slides.length;
      slides[cur].classList.add('is-active');
    };
    var start = function () { if (!timer) timer = window.setInterval(go, Math.max(3000, parseInt((document.querySelector('.hero__slides') || {}).getAttribute ? document.querySelector('.hero__slides').getAttribute('data-interval') : '', 10) || 6500)); };
    var stop = function () { window.clearInterval(timer); timer = null; };
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
    start();
  }
})();

// Seçki: oyuncu kartlarındaki + düğmeleri ve menüdeki sayaç (tarayıcıda yerel olarak saklanır)
(function () {
  'use strict';
  var KEY = 'nar_seckim';
  function read() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function write(a) { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, 40))); } catch (e) { /* depolama kapalı */ } }
  function paint() {
    var list = read();
    document.querySelectorAll('[data-shortlist]').forEach(function (b) {
      var on = list.indexOf(b.getAttribute('data-shortlist')) !== -1;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-on', on);
      if (b.getAttribute('data-label')) b.textContent = on ? '✓ Seçkimde' : '+ Seçkime ekle';
      else { b.firstElementChild.textContent = on ? '✓' : '+'; b.title = on ? 'Seçkimden çıkar' : 'Seçkime ekle'; }
    });
    document.querySelectorAll('[data-shortlist-count]').forEach(function (n) { n.textContent = String(list.length); n.hidden = !list.length; });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-shortlist]') : null;
    if (!b) return;
    e.preventDefault();
    var slug = b.getAttribute('data-shortlist'), list = read(), i = list.indexOf(slug);
    if (i === -1) list.push(slug); else list.splice(i, 1);
    write(list);
    paint();
  });
  paint();
})();
