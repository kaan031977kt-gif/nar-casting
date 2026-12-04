// Dosya yükleme: tür (magic byte) + boyut + ölçü kontrolü, rastgele dosya adı, güvenli yol çözümleme.
// Yüklenen dosyalar data/uploads altında tutulur (web kökünün dışında); yalnızca kontrollü rotalarla sunulur.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', svg: 'image/svg+xml' };

function sniffImage(buf) {
  if (buf.length < 16) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function imageSize(buf, ext) {
  try {
    if (ext === 'png') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (ext === 'jpg') {
      let i = 2;
      while (i < buf.length - 9) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
        i += 2 + buf.readUInt16BE(i + 2);
      }
      return null;
    }
    if (ext === 'webp') {
      const kind = buf.toString('ascii', 12, 16);
      if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
      if (kind === 'VP8L') {
        const b = buf.subarray(21, 25);
        return { w: 1 + (b[0] | ((b[1] & 0x3f) << 8)), h: 1 + ((b[1] >> 6) | (b[2] << 2) | ((b[3] & 0xf) << 10)) };
      }
      if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    }
  } catch { /* ölçü okunamadı */ }
  return null;
}

/** Görsel doğrular. Başarılıysa { ext, mime, w, h }, değilse { error }. */
function checkImage(buf) {
  if (!buf || !buf.length) return { error: 'Dosya boş.' };
  if (buf.length > config.LIMITS.imageBytes) return { error: 'Görsel en fazla 8 MB olabilir.' };
  const ext = sniffImage(buf);
  if (!ext) return { error: 'Yalnızca JPG, PNG veya WebP görseller yüklenebilir.' };
  const size = imageSize(buf, ext);
  if (!size || !size.w || !size.h) return { error: 'Görsel okunamadı.' };
  if (size.w > config.LIMITS.maxImageSidePx || size.h > config.LIMITS.maxImageSidePx) return { error: 'Görsel boyutları çok büyük.' };
  return { ext, mime: MIME[ext], w: size.w, h: size.h };
}

function checkPdf(buf) {
  if (!buf || !buf.length) return { error: 'Dosya boş.' };
  if (buf.length > config.LIMITS.pdfBytes) return { error: 'PDF en fazla 5 MB olabilir.' };
  if (buf.toString('latin1', 0, 5) !== '%PDF-') return { error: 'Yalnızca PDF dosyası yüklenebilir.' };
  const text = buf.toString('latin1');
  if (!text.includes('%%EOF')) return { error: 'PDF dosyası bozuk görünüyor.' };
  if (/\/(JavaScript|JS|Launch|EmbeddedFile)\b/.test(text)) return { error: 'Etkin içerik barındıran PDF dosyaları kabul edilmez.' };
  return { ext: 'pdf', mime: MIME.pdf };
}

const safeSub = (sub) => sub.split('/').every((p) => /^[a-zA-Z0-9_-]+$/.test(p));

/** Tampon belleği rastgele adla kaydeder; UPLOAD_DIR'e göre göreli (posix) yolu döndürür. */
function save(sub, buf, ext) {
  if (!safeSub(sub) || !/^[a-z0-9]{2,4}$/.test(ext)) throw new Error('Geçersiz yükleme yolu.');
  const rel = `${sub}/${crypto.randomBytes(12).toString('hex')}.${ext}`;
  const abs = path.join(config.UPLOAD_DIR, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, buf, { mode: 0o640 });
  return rel;
}

/** Göreli yolu mutlak yola çevirir; UPLOAD_DIR dışına çıkan her şeyi reddeder. */
function resolve(rel) {
  if (typeof rel !== 'string' || !/^[a-zA-Z0-9_\-/.]+$/.test(rel) || rel.includes('..')) return null;
  const abs = path.resolve(config.UPLOAD_DIR, rel);
  if (!abs.startsWith(path.resolve(config.UPLOAD_DIR) + path.sep)) return null;
  return abs;
}

const remove = (rel) => {
  const abs = rel && resolve(rel);
  if (abs) fs.rmSync(abs, { force: true });
};
const removeDir = (sub) => {
  if (!safeSub(sub)) return;
  fs.rmSync(path.join(config.UPLOAD_DIR, sub), { recursive: true, force: true });
};
const copyTo = (rel, sub) => {
  const abs = resolve(rel);
  if (!abs || !fs.existsSync(abs)) return null;
  const ext = path.extname(rel).slice(1);
  return save(sub, fs.readFileSync(abs), ext);
};

module.exports = { MIME, checkImage, checkPdf, save, resolve, remove, removeDir, copyTo };
