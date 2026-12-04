// Ortam ayarları. Gizli bilgiler (anahtar, şifre) koda yazılmaz:
// oturum/CSRF anahtarı ilk çalıştırmada data/secret.key dosyasına rastgele üretilir.
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');

module.exports = {
  ROOT,
  DATA_DIR,
  DB_FILE: path.join(DATA_DIR, 'nar.sqlite'),
  UPLOAD_DIR: path.join(DATA_DIR, 'uploads'),
  BACKUP_DIR: path.join(DATA_DIR, 'backups'),
  KEY_FILE: path.join(DATA_DIR, 'secret.key'),
  PUBLIC_DIR: path.join(ROOT, 'public'),
  PORT: Number(process.env.PORT || 3000),
  // Varsayılan yalnızca bu bilgisayardan erişim. Yayında HOST=0.0.0.0 ve HTTPS arkasında çalıştırın.
  HOST: process.env.HOST || '127.0.0.1',
  // HTTPS arkasında (ör. Nginx) 1 yapın: çerezler Secure olur, X-Forwarded-* başlıklarına güvenilir.
  COOKIE_SECURE: process.env.COOKIE_SECURE === '1',
  TRUST_PROXY: process.env.TRUST_PROXY === '1',
  OPEN_BROWSER: process.env.OPEN_BROWSER === '1',
  SESSION_HOURS: 12,
  LIMITS: {
    imageBytes: 8 * 1024 * 1024,
    pdfBytes: 5 * 1024 * 1024,
    playerFormBytes: 80 * 1024 * 1024,
    applicationFormBytes: 30 * 1024 * 1024,
    smallFormBytes: 256 * 1024,
    maxPhotosPerPlayer: 30,
    maxApplicationPhotos: 5,
    maxImageSidePx: 12000,
  },
};
