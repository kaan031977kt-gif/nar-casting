// Herkese açık rotalar: sayfalar, iletişim ve başvuru formları, korumalı medya dosyaları.
const fs = require('fs');
const { db } = require('../db');
const auth = require('../auth');
const settings = require('../models/settings');
const players = require('../models/players');
const inbox = require('../models/inbox');
const posts = require('../models/posts');
const uploads = require('../uploads');
const config = require('../config');
const { HttpError, html, redirect, rateLimit, clientIp, parseBody, send } = require('../http');
const { clean, isEmail, isPhone, parseDate, ageFromBirth, intInRange } = require('../util');
const v = require('../views/public');
const seo = require('../seo');
const { baseUrl } = require('../models/settings');

const MIN_SUBMIT_MS = 3000;

function guardForm(req, fields, purpose) {
  if (!originOk(req)) throw new HttpError(403, 'Geçersiz istek kaynağı.');
  if (fields.website) throw new HttpError(400, 'İstek reddedildi.'); // honeypot
  if (!auth.checkFormToken(purpose, fields._t, { minAgeMs: MIN_SUBMIT_MS })) {
    return 'Form süresi doldu veya çok hızlı gönderildi. Lütfen sayfayı yenileyip tekrar deneyin.';
  }
  return null;
}

function originOk(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // eski tarayıcılar / aynı kaynak
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

async function handle(req, res, url, ctx) {
  const { pathname } = url;
  const m = req.method;
  const cfg = settings.all();

  if (m === 'GET' || m === 'HEAD') {
    if (pathname === '/') return html(res, v.homePage({ cfg, players: players.listPublished() }), 200, { 'Cache-Control': 'public, max-age=60' });
    if (pathname === '/oyuncularimiz/') return html(res, v.playersPage({ cfg, players: players.listPublished() }), 200, { 'Cache-Control': 'public, max-age=60' });
    let mm;
    if ((mm = /^\/oyuncular\/([a-z0-9-]{1,90})\/$/.exec(pathname))) {
      const all = players.listPublished();
      const i = all.findIndex((p) => p.slug === mm[1]);
      if (i < 0) {
        const target = players.redirectTarget(mm[1]); // profil adresi değiştiyse kalıcı yönlendirme
        if (target) return send(res, 301, '', { Location: `/oyuncular/${target}/`, 'Cache-Control': 'public, max-age=3600' });
        return notFound(res, cfg);
      }
      const prev = all.length > 1 ? all[(i - 1 + all.length) % all.length] : null;
      const next = all.length > 1 ? all[(i + 1) % all.length] : null;
      return html(res, v.playerPage({ cfg, p: all[i], prev, next }), 200, { 'Cache-Control': 'public, max-age=60' });
    }
    if (pathname === '/haberler/') return html(res, v.postsPage({ cfg, list: posts.listPublished() }), 200, { 'Cache-Control': 'public, max-age=60' });
    if ((mm = /^\/haberler\/([a-z0-9-]{1,90})\/$/.exec(pathname))) {
      const post = posts.getPublished(mm[1]);
      return post ? html(res, v.postPage({ cfg, post }), 200, { 'Cache-Control': 'public, max-age=60' }) : notFound(res, cfg);
    }
    if (pathname === '/3d/') return html(res, v.demo3dPage({ cfg, players: players.listPublished() }), 200, { 'Cache-Control': 'no-store' });
    if (pathname === '/seckim/') {
      const slugs = parseSlugs(url.searchParams.get('o'));
      const all = players.listPublished();
      const picked = slugs.map((sl) => all.find((p) => p.slug === sl)).filter(Boolean);
      return html(res, v.shortlistPage({ cfg, players: picked, slugs: picked.map((p) => p.slug) }), 200, { 'Cache-Control': 'no-store' });
    }
    if (pathname === '/proje-talebi/') {
      const all = players.listPublished();
      const picked = parseSlugs(url.searchParams.get('o')).map((sl) => all.find((p) => p.slug === sl)).filter(Boolean);
      return html(res, v.requestPage({ cfg, token: auth.formToken('request'), picked }));
    }
    if (pathname === '/tesekkurler/proje/') return html(res, v.thanksPage({ cfg, title: 'Proje talebiniz alındı', text: 'Talebinizi inceleyip uygun oyuncu önerileriyle size dönüş yapacağız.' }));
    if (pathname === '/hakkimizda/') return html(res, v.aboutPage({ cfg }), 200, { 'Cache-Control': 'public, max-age=60' });
    if (pathname === '/kvkk/') return html(res, v.kvkkPage({ cfg }), 200, { 'Cache-Control': 'public, max-age=60' });
    if (pathname === '/iletisim/') return html(res, v.contactPage({ cfg, token: auth.formToken('contact') }));
    if (pathname === '/basvuru/') return html(res, v.applyPage({ cfg, token: auth.formToken('apply') }));
    if (pathname === '/tesekkurler/iletisim/') return html(res, v.thanksPage({ cfg, title: 'Mesajınız alındı', text: 'En kısa sürede size dönüş yapacağız.' }));
    if (pathname === '/tesekkurler/basvuru/') return html(res, v.thanksPage({ cfg, title: 'Başvurunuz alındı', text: 'Başvurunuz ekibimize ulaştı. Değerlendirme sonrasında sizinle iletişime geçeceğiz.' }));
    if (pathname === '/robots.txt') return send(res, 200, seo.robotsTxt(cfg), { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    if (pathname === '/sitemap.xml') {
      const xml = seo.sitemapXml(cfg);
      if (!xml) return send(res, 404, 'Sitemap, yönetim panelinde alan adı (Site adresi) girildiğinde oluşturulur.\n', { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      return send(res, 200, xml, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    }
    // Google Search Console "HTML dosyası" doğrulaması: dosya adı panelden girilir
    if (cfg.gscFileName && pathname === '/' + cfg.gscFileName) return send(res, 200, `google-site-verification: ${cfg.gscFileName}`, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    if ((mm = /^\/medya\/foto\/(\d{1,9})(\/k)?$/.exec(pathname))) return servePhoto(req, res, Number(mm[1]), !!mm[2]);
    if ((mm = /^\/medya\/cv\/(\d{1,9})$/.exec(pathname))) return serveCv(req, res, Number(mm[1]));
    return notFound(res, cfg);
  }

  if (m === 'POST' && pathname === '/iletisim/') return postContact(req, res, ctx, cfg);
  if (m === 'POST' && pathname === '/proje-talebi/') return postRequest(req, res, ctx, cfg);
  if (m === 'POST' && pathname === '/basvuru/') return postApplication(req, res, ctx, cfg);
  throw new HttpError(m === 'POST' ? 404 : 405);
}

/** "ad-soyad,ad2-soyad2" biçimindeki seçki listesini doğrular (en çok 40, yalnızca güvenli karakterler). */
function parseSlugs(raw) {
  return [...new Set(String(raw || '').split(',').map((x) => x.trim()).filter((x) => /^[a-z0-9-]{1,90}$/.test(x)))].slice(0, 40);
}

// --- Proje talebi formu
async function postRequest(req, res, ctx, cfg) {
  const ip = clientIp(req);
  if (!rateLimit('req-try:' + ip, 30, 3600_000) || !rateLimit('req-ok:' + ip, 5, 3600_000, false)) throw new HttpError(429, 'Çok fazla deneme. Lütfen daha sonra tekrar deneyin.');
  const { fields } = await parseBody(req, config.LIMITS.smallFormBytes);
  const tokenError = guardForm(req, fields, 'request');
  const all = players.listPublished();
  const picked = parseSlugs(fields.o).map((sl) => all.find((p) => p.slug === sl)).filter(Boolean);
  const values = {
    name: clean(fields.name, 100), company: clean(fields.company, 120), email: clean(fields.email, 254), phone: clean(fields.phone, 24),
    project_type: clean(fields.project_type, 20), project_title: clean(fields.project_title, 120),
    roles: clean(fields.roles, 1500, { multiline: true }), description: clean(fields.description, 3000, { multiline: true }),
    shoot_start: clean(fields.shoot_start, 10), budget: clean(fields.budget, 120),
  };
  const errors = tokenError ? [tokenError] : [];
  if (!tokenError) {
    if (values.name.length < 2) errors.push('Ad soyad gerekli.');
    if (!isEmail(values.email)) errors.push('Geçerli bir e-posta girin.');
    if (values.phone && !isPhone(values.phone)) errors.push('Telefon numarası geçersiz.');
    if (values.roles.length < 5) errors.push('Aradığınız rolleri kısaca yazın.');
    if (values.shoot_start && (!/^\d{4}-\d{2}-\d{2}$/.test(values.shoot_start) || isNaN(Date.parse(values.shoot_start)))) errors.push('Çekim tarihi geçersiz.');
    if (values.project_type && !v.REQUEST_TYPES.includes(values.project_type)) values.project_type = '';
    if (fields.consent !== '1') errors.push('KVKK onayı gerekli.');
  }
  if (errors.length) return html(res, v.requestPage({ cfg, token: auth.formToken('request'), errors, values, picked }), 400);
  inbox.addProjectRequest({ ...values, shortlist: picked.map((p) => `${p.firstName} ${p.lastName}`).join(', '), ip_hash: auth.ipHash(req) });
  rateLimit('req-ok:' + ip, 5, 3600_000);
  return redirect(res, '/tesekkurler/proje/');
}

const notFound = (res, cfg) => html(res, v.notFoundPage({ cfg }), 404);

// --- Medya: yalnızca yayınlanmış oyuncuların dosyaları herkese açık
function streamFile(req, res, rel, { type, filename, cache }) {
  const abs = uploads.resolve(rel);
  if (!abs || !fs.existsSync(abs)) throw new HttpError(404);
  const st = fs.statSync(abs);
  const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const headers = {
    'X-Robots-Tag': type === 'application/pdf' ? 'noindex, nofollow' : 'index',
    'Content-Type': type,
    'Content-Length': st.size,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': cache,
    ETag: etag,
  };
  if (filename) headers['Content-Disposition'] = `inline; filename="${filename}"`;
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(abs).pipe(res);
}

function servePhoto(req, res, id, isThumb) {
  const row = db.prepare(
    `SELECT ph.file, ph.thumb FROM player_photos ph JOIN players p ON p.id = ph.player_id WHERE ph.id = ? AND p.status = 'published'`
  ).get(id);
  if (!row) throw new HttpError(404);
  const rel = isThumb ? row.thumb : row.file;
  streamFile(req, res, rel, { type: uploads.MIME[rel.split('.').pop()] || 'application/octet-stream', cache: 'public, max-age=3600' });
}

function serveCv(req, res, playerId) {
  const row = db.prepare("SELECT cv_file, slug FROM players WHERE id = ? AND status = 'published' AND cv_file IS NOT NULL").get(playerId);
  if (!row) throw new HttpError(404);
  streamFile(req, res, row.cv_file, { type: 'application/pdf', filename: `${row.slug}-cv.pdf`, cache: 'public, max-age=600' });
}

// --- İletişim formu
async function postContact(req, res, ctx, cfg) {
  const ip = clientIp(req);
  if (!rateLimit('contact-try:' + ip, 30, 3600_000) || !rateLimit('contact-ok:' + ip, 5, 3600_000, false)) throw new HttpError(429, 'Çok fazla deneme. Lütfen daha sonra tekrar deneyin.');
  const { fields } = await parseBody(req, config.LIMITS.smallFormBytes);
  const tokenError = guardForm(req, fields, 'contact');
  const values = { name: clean(fields.name, 100), email: clean(fields.email, 254), phone: clean(fields.phone, 24), message: clean(fields.message, 3000, { multiline: true }) };
  const errors = tokenError ? [tokenError] : [];
  if (!tokenError) {
    if (values.name.length < 2) errors.push('Ad soyad gerekli.');
    if (!isEmail(values.email)) errors.push('Geçerli bir e-posta girin.');
    if (values.phone && !isPhone(values.phone)) errors.push('Telefon numarası geçersiz.');
    if (values.message.length < 5) errors.push('Mesaj çok kısa.');
    if (fields.consent !== '1') errors.push('KVKK onayı gerekli.');
  }
  if (errors.length) return html(res, v.contactPage({ cfg, token: auth.formToken('contact'), errors, values }), 400);
  inbox.addMessage({ ...values, ipHash: auth.ipHash(req) });
  rateLimit('contact-ok:' + ip, 5, 3600_000);
  return redirect(res, '/tesekkurler/iletisim/');
}

// --- Başvuru formu
async function postApplication(req, res, ctx, cfg) {
  const ip = clientIp(req);
  if (!rateLimit('apply-try:' + ip, 40, 3600_000) || !rateLimit('apply-ok:' + ip, 3, 3600_000, false)) throw new HttpError(429, 'Çok fazla başvuru denemesi. Lütfen daha sonra tekrar deneyin.');
  if (!cfg.applicationsOpen) throw new HttpError(403, 'Başvurular kapalı.');
  const { fields, files } = await parseBody(req, config.LIMITS.applicationFormBytes);
  const tokenError = guardForm(req, fields, 'apply');
  const values = {
    full_name: clean(fields.full_name, 100), birth_date: clean(fields.birth_date, 10), phone: clean(fields.phone, 24), email: clean(fields.email, 254),
    height_cm: clean(fields.height_cm, 4), weight_kg: clean(fields.weight_kg, 4),
    education: clean(fields.education, 2000, { multiline: true }), experience: clean(fields.experience, 2000, { multiline: true }), skills: clean(fields.skills, 1500, { multiline: true }),
    guardian_name: clean(fields.guardian_name, 100), guardian_phone: clean(fields.guardian_phone, 24),
  };
  const errors = tokenError ? [tokenError] : [];
  const photoFiles = files.filter((f) => f.field === 'photos');
  const thumbFiles = files.filter((f) => f.field === 'thumbs'); // tarayıcıda üretilen küçük sürümler (isteğe bağlı)
  const cvFile = files.find((f) => f.field === 'cv');
  const checked = [];
  let height = null, weight = null, birth = null;
  if (!tokenError) {
    if (values.full_name.length < 3 || !values.full_name.includes(' ')) errors.push('Ad ve soyadınızı birlikte yazın.');
    birth = parseDate(values.birth_date);
    if (!values.birth_date || birth === undefined || birth === null) errors.push('Geçerli bir doğum tarihi girin.');
    if (!isPhone(values.phone)) errors.push('Geçerli bir telefon numarası girin.');
    if (!isEmail(values.email)) errors.push('Geçerli bir e-posta girin.');
    height = intInRange(values.height_cm, 50, 250);
    weight = intInRange(values.weight_kg, 20, 300);
    if (height === undefined) errors.push('Boy 50–250 cm arasında olmalı.');
    if (weight === undefined) errors.push('Kilo 20–300 kg arasında olmalı.');
    const age = birth ? ageFromBirth(birth) : null;
    if (age !== null && age < 18 && (!values.guardian_name || !isPhone(values.guardian_phone))) errors.push('18 yaşından küçükler için veli/vasi adı ve telefonu zorunludur.');
    if (fields.consent_info !== '1') errors.push('Aydınlatma metnini okuduğunuzu onaylamalısınız.');
    if (fields.consent_processing !== '1') errors.push('Kişisel verilerin işlenmesine açık rıza vermelisiniz.');
    if (!photoFiles.length) errors.push('En az bir fotoğraf yüklemelisiniz.');
    if (photoFiles.length > config.LIMITS.maxApplicationPhotos) errors.push(`En fazla ${config.LIMITS.maxApplicationPhotos} fotoğraf yükleyebilirsiniz.`);
    if (!errors.length) {
      for (const f of photoFiles) {
        const c = uploads.checkImage(f.data);
        if (c.error) { errors.push(`${f.filename || 'Fotoğraf'}: ${c.error}`); break; }
        checked.push({ ...c, data: f.data });
      }
      if (!errors.length && thumbFiles.length === photoFiles.length) {
        for (let i = 0; i < thumbFiles.length; i++) {
          const c = uploads.checkImage(thumbFiles[i].data);
          if (c.error) { errors.push('Küçük önizleme geçersiz.'); break; }
          checked[i].thumb = { ...c, data: thumbFiles[i].data };
        }
      }
      if (cvFile) {
        const c = uploads.checkPdf(cvFile.data);
        if (c.error) errors.push('CV: ' + c.error);
      }
    }
  }
  if (errors.length) return html(res, v.applyPage({ cfg, token: auth.formToken('apply'), errors, values }), 400);

  const dir = `applications/${require('crypto').randomBytes(8).toString('hex')}`;
  const saved = [];
  try {
    const photos = checked.map((c) => {
      const file = uploads.save(dir, c.data, c.ext);
      saved.push(file);
      let thumb = file;
      if (c.thumb) { thumb = uploads.save(dir, c.thumb.data, c.thumb.ext); saved.push(thumb); }
      return { file, thumb };
    });
    let cv = null;
    if (cvFile) { cv = uploads.save(dir, cvFile.data, 'pdf'); saved.push(cv); }
    inbox.addApplication({ ...values, birth_date: birth, height_cm: height, weight_kg: weight, cv_file: cv, consent_publish: fields.consent_publish === '1', consent_version: cfg.kvkkVersion, ip_hash: auth.ipHash(req) }, photos);
  } catch (e) {
    saved.forEach(uploads.remove);
    throw e;
  }
  rateLimit('apply-ok:' + ip, 3, 3600_000);
  return redirect(res, '/tesekkurler/basvuru/');
}

module.exports = { handle, originOk };
