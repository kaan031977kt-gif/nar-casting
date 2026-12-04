/* Başvuru formu: seçilen fotoğrafları göndermeden önce tarayıcıda optimize eder.
   JavaScript çalışmazsa form normal şekilde (özgün dosyalarla) gönderilir. */
(function () {
  'use strict';
  var form = document.querySelector('form[action="/basvuru/"]');
  if (!form || !window.NarImg || !window.fetch || !window.FormData) return;
  var input = form.elements.photos;
  var info = document.createElement('p');
  info.className = 'hint'; info.setAttribute('aria-live', 'polite');
  input.parentNode.appendChild(info);
  var submitting = false;

  input.addEventListener('change', function () {
    info.textContent = input.files.length ? input.files.length + ' fotoğraf seçildi; gönderirken otomatik küçültülecek.' : '';
  });

  form.addEventListener('submit', function (e) {
    if (submitting) return e.preventDefault();
    var files = Array.prototype.slice.call(input.files || []);
    if (!files.length || files.length > 5) return; // sunucu doğrulaması mesaj verir
    e.preventDefault();
    submitting = true;
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true; btn.textContent = 'Fotoğraflar hazırlanıyor…';
    Promise.all(files.map(function (f) { return window.NarImg.optimize(f, { maxSide: 2000 }); }))
      .then(function (res) {
        var fd = new FormData(form);
        fd.delete('photos');
        res.forEach(function (r, i) {
          fd.append('photos', r.full, 'foto' + (i + 1) + (r.full.type === 'image/webp' ? '.webp' : '.jpg'));
        });
        res.forEach(function (r, i) {
          fd.append('thumbs', r.thumb, 'kucuk' + (i + 1) + (r.thumb.type === 'image/webp' ? '.webp' : '.jpg'));
        });
        btn.textContent = 'Gönderiliyor…';
        return fetch(form.action, { method: 'POST', body: fd, credentials: 'same-origin' });
      })
      .then(function (r) {
        if (r.redirected) { window.location.href = r.url; return; }
        return r.text().then(function (t) { document.open(); document.write(t); document.close(); window.scrollTo(0, 0); });
      })
      .catch(function (err) {
        submitting = false; btn.disabled = false; btn.textContent = 'Başvuruyu gönder';
        info.textContent = (err && err.message) || 'Gönderilemedi. Lütfen tekrar deneyin.';
      });
  });
})();
