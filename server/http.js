// HTTP yardımcıları: gövde okuma (urlencoded + multipart), çerez, yanıt, hız sınırı.
const crypto = require('crypto');
const config = require('./config');

class HttpError extends Error {
  constructor(status, message) {
    super(message || String(status));
    this.status = status;
  }
}

function clientIp(req) {
  if (config.TRUST_PROXY) {
    const x = req.headers['x-forwarded-for'];
    if (x) return String(x).split(',')[0].trim();
  }
  return req.socket.remoteAddress || '';
}

function isHttps(req) {
  return config.COOKIE_SECURE || (config.TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https');
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k && !(k in out)) {
      try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* geçersiz çerez yok sayılır */ }
    }
  }
  return out;
}

function serializeCookie(name, value, { maxAge, secure, path = '/', sameSite = 'Lax' } = {}) {
  let c = `${name}=${encodeURIComponent(value)}; Path=${path}; HttpOnly; SameSite=${sameSite}`;
  if (maxAge !== undefined) c += `; Max-Age=${maxAge}`;
  if (secure) c += '; Secure';
  return c;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const len = Number(req.headers['content-length'] || 0);
    if (len > limit) return reject(new HttpError(413, 'Gönderilen veri çok büyük.'));
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'Gönderilen veri çok büyük.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseMultipart(buf, boundary) {
  const fields = {};
  const files = [];
  const delim = Buffer.from('--' + boundary);
  let pos = buf.indexOf(delim);
  let parts = 0;
  while (pos !== -1) {
    const start = pos + delim.length;
    if (buf[start] === 0x2d && buf[start + 1] === 0x2d) break; // kapanış sınırı
    const next = buf.indexOf(delim, start);
    if (next === -1) throw new HttpError(400, 'Bozuk form verisi.');
    if (++parts > 120) throw new HttpError(400, 'Çok fazla form alanı.');
    // [start+2 (CRLF) ... next-2 (CRLF)]
    const part = buf.subarray(start + 2, next - 2);
    const headEnd = part.indexOf('\r\n\r\n');
    if (headEnd === -1) throw new HttpError(400, 'Bozuk form verisi.');
    const head = part.subarray(0, headEnd).toString('utf8');
    const data = part.subarray(headEnd + 4);
    const disp = /content-disposition:[^\r\n]*/i.exec(head);
    const name = disp && /\bname="([^"]*)"/i.exec(disp[0]);
    if (!name) throw new HttpError(400, 'Bozuk form verisi.');
    const filename = /\bfilename="([^"]*)"/i.exec(disp[0]);
    if (filename) {
      if (filename[1] !== '' || data.length) {
        const type = /content-type:\s*([^\r\n;]+)/i.exec(head);
        files.push({ field: name[1], filename: filename[1], type: type ? type[1].trim().toLowerCase() : '', data });
      }
    } else {
      fields[name[1]] = data.toString('utf8');
    }
    pos = next;
  }
  return { fields, files };
}

async function parseBody(req, limit) {
  const type = String(req.headers['content-type'] || '').toLowerCase();
  const raw = await readBody(req, limit);
  if (type.startsWith('multipart/form-data')) {
    const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(req.headers['content-type']);
    if (!m) throw new HttpError(400, 'Bozuk form verisi.');
    return parseMultipart(raw, m[1] || m[2]);
  }
  if (type.startsWith('application/x-www-form-urlencoded')) {
    const fields = {};
    for (const [k, v] of new URLSearchParams(raw.toString('utf8'))) fields[k] = v;
    return { fields, files: [] };
  }
  if (!raw.length) return { fields: {}, files: [] };
  throw new HttpError(415, 'Desteklenmeyen içerik türü.');
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}
const zlib = require('zlib');
// HTML yanıtları (tarayıcı gzip destekliyorsa) sıkıştırılır: sayfa boyutu ~%75 azalır
function html(res, body, status = 200, headers = {}) {
  const h = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding', ...headers };
  const ae = String((res.req && res.req.headers['accept-encoding']) || '');
  if (body.length > 1024 && /\bgzip\b/.test(ae)) {
    const z = zlib.gzipSync(body, { level: 6 });
    return send(res, status, z, { ...h, 'Content-Encoding': 'gzip', 'Content-Length': z.length });
  }
  return send(res, status, body, h);
}
const json = (res, obj, status = 200, headers = {}) =>
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
const redirect = (res, location, headers = {}) => send(res, 303, '', { Location: location, 'Cache-Control': 'no-store', ...headers });

const wantsJson = (req) => String(req.headers.accept || '').includes('application/json') || req.headers['x-requested-with'] === 'fetch';

// --- Hız sınırı (bellek içi; sunucu yeniden başlayınca sıfırlanır)
const buckets = new Map();
function rateLimit(key, max, windowMs, increment = true) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset < now) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  if (increment) b.count++;
  return increment ? b.count <= max : b.count < max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
}, 60_000).unref();

const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

module.exports = { HttpError, clientIp, isHttps, parseCookies, serializeCookie, parseBody, send, html, json, redirect, wantsJson, rateLimit, randomToken };
