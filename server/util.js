// Küçük yardımcılar: kaçış, temizleme, doğrulama.
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', İ: 'i', Ö: 'o', Ş: 's', Ü: 'u', I: 'i' };

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = (s) => esc(s).replace(/\r?\n/g, '<br>');

function slugify(s) {
  return String(s)
    .replace(/[çğıöşüÇĞİÖŞÜI]/g, (c) => TR[c])
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Kontrol karakterlerini atar, kenar boşluklarını siler, uzunluğu sınırlar. */
function clean(v, max = 200, { multiline = false } = {}) {
  let s = String(v ?? '').replace(/\r\n?/g, '\n');
  s = multiline ? s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '') : s.replace(/[\u0000-\u001F\u007F]/g, ' ');
  return s.trim().slice(0, max);
}

const isEmail = (s) => /^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/.test(s) && s.length <= 254;
const isPhone = (s) => /^[0-9+()\-\s]{7,24}$/.test(s) && (s.match(/\d/g) || []).length >= 7;

function parseDate(s) {
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return undefined;
  if (d.getUTCFullYear() < 1920 || d > new Date()) return undefined;
  return s;
}

function ageFromBirth(birth) {
  if (!birth) return null;
  const b = new Date(birth + 'T00:00:00Z');
  const now = new Date();
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  const m = now.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

function intInRange(v, min, max) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  if (!/^\d{1,4}$/.test(String(v).trim())) return undefined;
  const n = Number(v);
  return n >= min && n <= max ? n : undefined;
}

function safeUrl(s) {
  if (!s) return '';
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

const fmtDateTime = (s) => (s ? String(s).replace('T', ' ').slice(0, 16) : '');
const fmtDate = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('.') : '');

module.exports = { esc, nl2br, slugify, clean, isEmail, isPhone, parseDate, ageFromBirth, intInRange, safeUrl, fmtDateTime, fmtDate };
