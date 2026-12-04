// Yedek alır: veritabanı (tutarlı kopya) + yüklenen dosyalar -> data/backups/<tarih>/
const fs = require('fs');
const path = require('path');
const config = require('../server/config');
const { db } = require('../server/db');

const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
const dest = path.join(config.BACKUP_DIR, stamp);
fs.mkdirSync(dest, { recursive: true });
db.exec(`VACUUM INTO '${path.join(dest, 'nar.sqlite').replace(/'/g, "''")}'`);
if (fs.existsSync(config.UPLOAD_DIR)) fs.cpSync(config.UPLOAD_DIR, path.join(dest, 'uploads'), { recursive: true });
console.log('Yedek alındı:', dest);
console.log('Not: Geri yüklemek için nar.sqlite dosyasını data/ klasörüne, uploads klasörünü data/uploads olarak kopyalayın (sunucu kapalıyken).');
