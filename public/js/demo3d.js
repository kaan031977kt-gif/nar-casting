// 3B galeri demosu: CSS 3D dönüşümleri (kütüphanesiz). Sürükle / tekerlek / klavye ile döner.
(function () {
  'use strict';
  var root = document.querySelector('.d3');
  var ring = document.querySelector('.d3__ring');
  if (!root || !ring) return;
  var cards = Array.prototype.slice.call(ring.children);
  var n = cards.length;
  var step = 360 / n;
  var radius = Math.max(230, Math.min(window.innerWidth * 0.3, 460));
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  cards.forEach(function (c, i) { c.style.transform = 'rotateY(' + (i * step) + 'deg) translateZ(' + radius + 'px)'; });

  var rot = 0, vel = reduce ? 0 : 0.12, drag = false, lastX = 0, moved = 0, tiltX = 0, tiltY = 0, tx = 0, ty = 0;
  function frame() {
    if (!drag) { rot += vel; vel += ((reduce ? 0 : 0.12) - vel) * 0.02; }
    tx += (tiltX - tx) * 0.06; ty += (tiltY - ty) * 0.06;
    ring.style.transform = 'rotateX(' + (-8 + ty) + 'deg) rotateY(' + (rot + tx) + 'deg)';
    requestAnimationFrame(frame);
  }
  root.addEventListener('pointerdown', function (e) { drag = true; moved = 0; lastX = e.clientX; root.classList.add('is-drag'); });
  window.addEventListener('pointerup', function () { drag = false; root.classList.remove('is-drag'); });
  window.addEventListener('pointermove', function (e) {
    if (drag) { var dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx); rot += dx * 0.35; vel = dx * 0.1; }
    var r = root.getBoundingClientRect();
    tiltX = ((e.clientX - r.left) / r.width - 0.5) * 10;
    tiltY = ((e.clientY - r.top) / r.height - 0.5) * -8;
  });
  root.addEventListener('wheel', function (e) { rot += e.deltaY * 0.05; }, { passive: true });
  root.addEventListener('click', function (e) { if (moved > 6) e.preventDefault(); }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') rot -= step; if (e.key === 'ArrowRight') rot += step; });
  requestAnimationFrame(frame);
})();
