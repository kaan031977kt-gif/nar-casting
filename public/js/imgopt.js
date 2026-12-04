/* Tarayıcıda görsel optimizasyonu: yeniden boyutlandır + WebP'ye (yoksa JPEG) çevir + küçük önizleme üret. */
(function () {
  'use strict';
  function load(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return viaImg(file); });
    }
    return viaImg(file);
  }
  function viaImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Görsel okunamadı: ' + file.name)); };
      img.src = url;
    });
  }
  function render(src, w0, h0, maxSide, quality) {
    var scale = Math.min(1, maxSide / Math.max(w0, h0));
    var w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // şeffaflık beyaza
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    return new Promise(function (resolve, reject) {
      c.toBlob(function (b) {
        if (!b) return reject(new Error('Görsel dönüştürülemedi.'));
        if (b.type === 'image/webp') return resolve({ blob: b, w: w, h: h });
        c.toBlob(function (j) { j ? resolve({ blob: j, w: w, h: h }) : reject(new Error('Görsel dönüştürülemedi.')); }, 'image/jpeg', quality);
      }, 'image/webp', quality);
    });
  }
  function fmt(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  function optimize(file, opts) {
    opts = opts || {};
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return Promise.reject(new Error(file.name + ': yalnızca JPG, PNG veya WebP.'));
    if (file.size > 40 * 1048576) return Promise.reject(new Error(file.name + ': dosya çok büyük (en fazla 40 MB).'));
    return load(file).then(function (src) {
      var w0 = src.width, h0 = src.height;
      return render(src, w0, h0, opts.maxSide || 2000, opts.quality || 0.82).then(function (full) {
        return render(src, w0, h0, opts.thumbSide || 800, 0.8).then(function (th) {
          if (src.close) src.close();
          var saved = Math.max(0, Math.round((1 - full.blob.size / file.size) * 100));
          return {
            full: full.blob, thumb: th.blob, width: full.w, height: full.h, size: full.blob.size, original: file.size, name: file.name,
            info: full.w + '×' + full.h + ' px · ' + fmt(full.blob.size) + ' (orijinal ' + fmt(file.size) + (saved > 0 ? ', %' + saved + ' küçüldü' : '') + ')',
          };
        });
      });
    });
  }
  window.NarImg = { optimize: optimize, fmt: fmt };
})();
