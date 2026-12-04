// NAR CASTING & MENAJERLİK — sunucu girişi. Bağımlılık yok; yalnızca Node yerleşik modülleri.
const http = require('http');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { db } = require('./db');
const auth = require('./auth');
const { HttpError, send, html } = require('./http');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');
const settings = require('./models/settings');
const pub = require('./views/public');

const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src https://www.youtube-nocookie.com https://player.vimeo.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

function securityHeaders(res, req) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (config.COOKIE_SECURE || (config.TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https')) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  }
}

function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  if (rel.includes('\0') || rel.includes('..')) return false;
  const abs = path.join(config.PUBLIC_DIR, rel);
  if (!abs.startsWith(config.PUBLIC_DIR + path.sep)) return false;
  let st;
  try { st = fs.statSync(abs); } catch { return false; }
  if (!st.isFile()) return false;
  const type = TYPES[path.extname(abs).toLowerCase()];
  if (!type) return false;
  const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const isImg = /\.(png|jpe?g|webp|ico)$/i.test(abs);
  const textual = /\.(css|js|svg|txt|webmanifest)$/i.test(abs) && st.size > 700;
  const gz = textual && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  const headers = { 'Content-Type': type, ETag: etag, Vary: 'Accept-Encoding', 'Cache-Control': isImg ? 'public, max-age=604800' : 'public, max-age=3600, must-revalidate' };
  if (!gz) headers['Content-Length'] = st.size; else headers['Content-Encoding'] = 'gzip';
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return true; }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') res.end(); else if (gz) fs.createReadStream(abs).pipe(zlib.createGzip({ level: 6 })).pipe(res); else fs.createReadStream(abs).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  securityHeaders(res, req);
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname = url.pathname;
    // Yönetim paneli hiçbir koşulda indekslenmez
    if (pathname === '/yonetim' || pathname.startsWith('/yonetim/')) res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    if (pathname.length > 1 && !pathname.endsWith('/') && !path.extname(pathname) && !pathname.startsWith('/medya/') && req.method === 'GET' && !pathname.startsWith('/yonetim')) {
      res.writeHead(301, { Location: pathname + '/' + url.search });
      return res.end();
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (serveStatic(req, res, pathname)) return;
    }
    if (pathname === '/yonetim' || pathname.startsWith('/yonetim/')) return await adminRoutes.handle(req, res, url);
    return await publicRoutes.handle(req, res, url, {});
  } catch (e) {
    handleError(req, res, e);
  }
});

function handleError(req, res, e) {
  const status = e instanceof HttpError ? e.status : 500;
  if (status === 500) console.error('[HATA]', req.method, req.url, e);
  if (res.headersSent) return res.end();
  const msg = e instanceof HttpError ? e.message : 'Beklenmeyen bir hata oluştu.';
  const accept = String(req.headers.accept || '');
  if (accept.includes('application/json') || req.headers['x-requested-with'] === 'fetch') {
    return send(res, status, JSON.stringify({ ok: false, error: msg }), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  }
  const cfg = settings.all();
  const body = pub.thanksPage({ cfg, title: status === 404 ? 'Sayfa bulunamadı' : 'Bir sorun oluştu', text: msg });
  html(res, body, status);
}

server.requestTimeout = 120_000;
server.headersTimeout = 20_000;

function start() {
  // Zamanlanmış profil yayınları (dakikada bir kontrol; ziyaretçi gelmese de zamanında yayına girer)
  setInterval(() => { try { require('./models/players').autoPublish(); } catch (e) { console.error('zamanlı yayın hatası', e.message); } }, 60_000).unref();
  server.listen(config.PORT, config.HOST, () => {
    const url = `http://${config.HOST === '0.0.0.0' ? 'localhost' : config.HOST}:${config.PORT}`;
    console.log(`\n  NAR CASTING & MENAJERLİK sunucusu çalışıyor: ${url}`);
    console.log(`  Yönetim paneli: ${url}/yonetim/`);
    const tok = auth.getSetupToken();
    if (tok) {
      console.log('\n  İlk yönetici hesabı henüz oluşturulmadı. Oluşturmak için bu adresi açın (yalnızca bu pencerede görünür):');
      console.log(`  ${url}/yonetim/kurulum?token=${tok}\n`);
    }
    console.log('  Durdurmak için bu pencerede Ctrl+C tuşlarına basın.\n');
    if (config.OPEN_BROWSER) {
      const target = tok ? `${url}/yonetim/kurulum?token=${tok}` : `${url}/yonetim/`;
      require('child_process').spawn('cmd', ['/c', 'start', '', target], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
    }
  });
}

process.on('SIGINT', () => { server.close(); try { db.close(); } catch {} process.exit(0); });

if (require.main === module) start();
module.exports = { server, start };
