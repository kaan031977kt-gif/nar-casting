// Seçki sayfası: yazdır/PDF, bağlantı kopyala, temizle; adres boşsa yerel seçkiden doldurur.
(function () {
  'use strict';
  var KEY = 'nar_seckim';
  function read() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function write(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* depolama kapalı */ } }
  var msg = document.querySelector('[data-seckim-msg]');
  function say(t) { if (msg) { msg.textContent = t; msg.hidden = false; } }

  var params = new URLSearchParams(location.search);
  // Adreste liste yoksa ama bu tarayıcıda seçki varsa listeyle yeniden yükle
  if (!params.get('o')) {
    var mine = read();
    if (mine.length) { location.replace('/seckim/?o=' + encodeURIComponent(mine.join(',')).replace(/%2C/g, ',')); return; }
  } else if (!read().length) {
    // bağlantıyla gelen ziyaretçinin kendi seçkisini bozmayız; yalnızca gösteririz
  }

  var print = document.querySelector('[data-seckim-print]');
  if (print) print.addEventListener('click', function () { window.print(); });

  var copy = document.querySelector('[data-seckim-copy]');
  if (copy) copy.addEventListener('click', function () {
    var url = location.origin + location.pathname + location.search;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { say('Bağlantı kopyalandı.'); }, function () { say(url); });
    } else { say(url); }
  });

  var clear = document.querySelector('[data-seckim-clear]');
  if (clear) clear.addEventListener('click', function () { write([]); location.replace('/seckim/'); });

  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-seckim-remove]') : null;
    if (!b) return;
    var slug = b.getAttribute('data-seckim-remove');
    var cur = (params.get('o') || '').split(',').filter(function (x) { return x && x !== slug; });
    write(read().filter(function (x) { return x !== slug; }));
    location.replace(cur.length ? '/seckim/?o=' + cur.join(',') : '/seckim/');
  });

  // Bağlantıyla gelen liste yerelde yoksa kullanıcı isterse kendi seçkisine alabilir
  var own = read();
  var shown = (params.get('o') || '').split(',').filter(Boolean);
  var differs = shown.some(function (s) { return own.indexOf(s) === -1; });
  if (shown.length && differs && own.length === 0) {
    var actions = document.querySelector('[data-seckim-actions]');
    if (actions) {
      var save = document.createElement('button');
      save.type = 'button'; save.className = 'btn btn--ghost'; save.textContent = 'Seçkimi bu listeyle kaydet';
      save.addEventListener('click', function () { write(shown); say('Liste seçkinize kaydedildi.'); });
      actions.appendChild(save);
    }
  }
})();
