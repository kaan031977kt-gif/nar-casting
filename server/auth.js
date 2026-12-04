// Kimlik doğrulama: scrypt şifre özeti, veritabanında tutulan oturumlar, CSRF/form jetonları, roller.
const crypto = require('crypto');
const fs = require('fs');
const { promisify } = require('util');
const config = require('./config');
const { db } = require('./db');
const { parseCookies, serializeCookie, isHttps, clientIp } = require('./http');

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 32768, r: 8, p: 1, keylen: 64, maxmem: 128 * 1024 * 1024 };
const COOKIE = 'nar_sid';

// --- Gizli anahtar: koda yazılmaz, ilk çalıştırmada rastgele üretilir (data/secret.key)
function loadKey() {
  fs.mkdirSync(config.DATA_DIR, { recursive: true });
  if (!fs.existsSync(config.KEY_FILE)) {
    fs.writeFileSync(config.KEY_FILE, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  }
  return Buffer.from(fs.readFileSync(config.KEY_FILE, 'utf8').trim(), 'hex');
}
const KEY = loadKey();

const hmac = (data) => crypto.createHmac('sha256', KEY).update(data).digest('hex');
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const ipHash = (req) => hmac('ip|' + clientIp(req)).slice(0, 16);

// --- Şifreler
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: SCRYPT.maxmem });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  const [alg, N, r, p, saltB64, hashB64] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(N), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem,
  });
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

// Kullanıcı yokken de aynı sürede doğrulama yapılır (kullanıcı varlığı sızdırılmaz)
let dummyHash;
async function dummyVerify(password) {
  dummyHash = dummyHash || (await hashPassword('dummy-password-for-timing'));
  await verifyPassword(password, dummyHash);
}

function passwordProblem(password, email = '') {
  if (typeof password !== 'string' || password.length < 10) return 'Şifre en az 10 karakter olmalı.';
  if (password.length > 200) return 'Şifre çok uzun.';
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(password) || !/\d/.test(password)) return 'Şifre en az bir harf ve bir rakam içermeli.';
  if (email && password.toLowerCase().includes(email.split('@')[0].toLowerCase()) && email.split('@')[0].length >= 4) {
    return 'Şifre e-posta adresinizi içermemeli.';
  }
  return null;
}

// --- Oturumlar (jeton tarayıcıda; veritabanında yalnızca özeti)
function createSession(userId, req, res) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, ip_hash, user_agent)
     VALUES (?, ?, datetime('now', '+${config.SESSION_HOURS} hours'), ?, ?)`
  ).run(sha256(token), userId, ipHash(req), String(req.headers['user-agent'] || '').slice(0, 200));
  setSessionCookie(req, res, token, config.SESSION_HOURS * 3600);
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(userId);
  return token;
}

function setSessionCookie(req, res, token, maxAge) {
  const c = serializeCookie(COOKIE, token, { maxAge, secure: isHttps(req) });
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', prev ? [].concat(prev, c) : c);
}

function getSession(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token || token.length > 100) return null;
  const hash = sha256(token);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.expires_at, u.id, u.email, u.name, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.active = 1`
    )
    .get(hash);
  if (!row) return null;
  // Kayan süre: yarısı geçtiyse yenile
  db.prepare(
    `UPDATE sessions SET expires_at = datetime('now', '+${config.SESSION_HOURS} hours')
     WHERE token_hash = ? AND expires_at < datetime('now', '+${config.SESSION_HOURS / 2} hours')`
  ).run(hash);
  return { hash, user: { id: row.id, email: row.email, name: row.name, role: row.role } };
}

function destroySession(req, res) {
  const token = parseCookies(req)[COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  setSessionCookie(req, res, '', 0);
}

const destroyOtherSessions = (userId, keepHash) =>
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, keepHash);

setInterval(() => db.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')").run(), 3600_000).unref();

// --- CSRF ve form jetonları
const tokenEq = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Oturuma bağlı CSRF jetonu (yönetim paneli). */
const csrfToken = (session) => hmac('csrf|' + session.hash).slice(0, 40);
const checkCsrf = (session, token) => !!token && tokenEq(token, csrfToken(session));

/** Oturumsuz formlar (giriş, iletişim, başvuru) için zaman damgalı imzalı jeton. */
function formToken(purpose) {
  const ts = Date.now();
  return `${ts}.${hmac(`form|${purpose}|${ts}`).slice(0, 40)}`;
}
function checkFormToken(purpose, token, { minAgeMs = 0, maxAgeMs = 6 * 3600_000 } = {}) {
  const [ts, sig] = String(token || '').split('.');
  if (!ts || !sig || !/^\d+$/.test(ts)) return false;
  if (!tokenEq(sig, hmac(`form|${purpose}|${ts}`).slice(0, 40))) return false;
  const age = Date.now() - Number(ts);
  return age >= minAgeMs && age <= maxAgeMs;
}

// --- Roller ve izinler (ileride yeni roller eklemek için altyapı)
const ROLES = {
  admin: { label: 'Yönetici', perms: ['*'] },
  editor: { label: 'Editör', perms: ['dashboard.view', 'players.manage', 'applications.manage', 'messages.manage', 'content.manage'] },
  viewer: { label: 'İzleyici', perms: ['dashboard.view', 'players.view', 'applications.view', 'messages.view'] },
};
function can(user, perm) {
  const role = ROLES[user && user.role];
  if (!role) return false;
  if (role.perms.includes('*') || role.perms.includes(perm)) return true;
  if (perm.endsWith('.view')) return role.perms.includes(perm.replace('.view', '.manage'));
  return false;
}

// --- Kurulum jetonu: hiç kullanıcı yokken ilk yöneticiyi oluşturmak için (konsola yazılır)
const hasUsers = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0;
let setupToken = null;
function getSetupToken() {
  if (hasUsers()) return null;
  if (!setupToken) setupToken = crypto.randomBytes(18).toString('base64url');
  return setupToken;
}

async function createUser({ email, name, password, role = 'admin' }) {
  const hash = await hashPassword(password);
  const r = db
    .prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(email.toLowerCase(), name, hash, role);
  return Number(r.lastInsertRowid);
}

module.exports = {
  hashPassword, verifyPassword, dummyVerify, passwordProblem, createUser,
  createSession, getSession, destroySession, destroyOtherSessions,
  csrfToken, checkCsrf, formToken, checkFormToken, ipHash,
  ROLES, can, hasUsers, getSetupToken, tokenEq,
};
