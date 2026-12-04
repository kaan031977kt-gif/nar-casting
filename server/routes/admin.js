// Yönetim paneli rotaları. Her rota sunucu tarafında oturum + izin + CSRF denetiminden geçer.
const fs = require('fs');
const crypto = require('crypto');
const { db, transaction } = require('../db');
const auth = require('../auth');
const config = require('../config');
const uploads = require('../uploads');
const settings = require('../models/settings');
const players = require('../models/players');
const inbox = require('../models/inbox');
const posts = require('../models/posts');
const { HttpError, html, json, redirect, parseBody, rateLimit, clientIp, wantsJson, send } = require('../http');
const { clean, isEmail, isPhone, parseDate, ageFromBirth, intInRange, safeUrl, slugify } = require('../util');
const { originOk } = require('./public');
const V = require('../views/admin');
const seo = require('../seo');

const ITEM_LIMITS = { title: 200, detail: 200, year: 20, note: 300 };

function ctxFor(session) {
  return {
    cfg: settings.all(),
    user: session.user,
    csrf: auth.csrfToken(session),
    counts: { newApps: (inbox.applicationCounts().new || 0), unread: inbox.unreadMessages(), newReqs: (inbox.projectRequestCounts().new || 0) },
  };
}

function need(user, perm) {
  if (!auth.can(user, perm)) throw new HttpError(403, 'Bu işlem için yetkiniz yok.');
}

/** Türkiye numarasını wa.me biçimine çevirir (0532 111 22 33 → 905321112233); geçersizse ''. */
function normalizeWhatsapp(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = '90' + d.slice(1);
  else if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return d.length >= 10 && d.length <= 15 ? d : '';
}

// Yönetim paneli yalnızca bilgisayar/tablet içindir; telefonlarda (tarayıcı bildirimine göre) açılmaz.
const PHONE_UA = /iPhone|iPod|Android.*Mobile|Mobile.*Android|Windows Phone|BlackBerry|Opera Mini|IEMobile|webOS/i;
function phoneBlockedPage() {
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Yönetim paneli</title><link rel="stylesheet" href="/css/style.css"></head><body><main class="section"><div class="wrap thanks"><p class="eyebrow">Yönetim paneli</p><h1 class="page-head__title">Yalnızca bilgisayardan</h1><p class="page-head__lead">Güvenlik ve kullanım kolaylığı için yönetim paneli telefonlarda açılmaz. Lütfen bir bilgisayar veya tablet kullanın.</p><p><a class="btn" href="/">Siteye dön</a></p></div></main></body></html>`;
}

async function handle(req, res, url) {
  if (PHONE_UA.test(req.headers['user-agent'] || '')) return html(res, phoneBlockedPage(), 403);
  const p = url.pathname.replace(/\/+$/, '') || '/yonetim';
  const m = req.method;
  if (m !== 'GET' && m !== 'HEAD' && m !== 'POST') throw new HttpError(405);

  // --- Oturumsuz rotalar
  if (p === '/yonetim/giris') return m === 'POST' ? loginPost(req, res) : loginGet(req, res);
  if (p === '/yonetim/kurulum') return m === 'POST' ? setupPost(req, res) : setupGet(req, res, url);

  const session = auth.getSession(req);
  if (!session) {
    if (m === 'POST' && wantsJson(req)) throw new HttpError(401, 'Oturumunuz sona erdi. Lütfen yeniden giriş yapın.');
    return redirect(res, auth.hasUsers() ? '/yonetim/giris' : '/yonetim/kurulum');
  }
  const ctx = ctxFor(session);
  ctx.flash = url.searchParams.get('m') || '';
  const user = session.user;

  // POST için ortak CSRF + kaynak denetimi: gövde ayrıştırıldıktan sonra yapılır (alan _csrf)
  let body = null;
  if (m === 'POST') {
    if (!originOk(req)) throw new HttpError(403, 'Geçersiz istek kaynağı.');
    const big = p === '/yonetim/oyuncular/kaydet';
    body = await parseBody(req, big ? config.LIMITS.playerFormBytes : config.LIMITS.smallFormBytes);
    if (!auth.checkCsrf(session, body.fields._csrf)) throw new HttpError(403, 'Güvenlik doğrulaması başarısız. Sayfayı yenileyip tekrar deneyin.');
  }
  const f = body ? body.fields : {};
  const log = (action, entity, id, detail) => inbox.audit(user, action, entity, id, detail, auth.ipHash(req));
  let mm;

  if (p === '/yonetim/cikis' && m === 'POST') { log('çıkış'); auth.destroySession(req, res); return redirect(res, '/yonetim/giris'); }

  // --- Genel bakış
  if (p === '/yonetim' && m === 'GET') {
    need(user, 'dashboard.view');
    return html(res, V.dashboard(ctx, {
      players: players.counts(), apps: inbox.applicationCounts(), unread: inbox.unreadMessages(),
      reqs: inbox.projectRequestCounts(), recentApps: inbox.listApplications().slice(0, 6), recentMsgs: inbox.listMessages().slice(0, 6),
    }));
  }

  // --- Yönetim dosyaları (yalnızca oturumlu; durumdan bağımsız)
  if ((mm = /^\/yonetim\/dosya\/(oyuncu-foto|basvuru-foto)\/(\d{1,9})(\/k)?$/.exec(p)) && m === 'GET') {
    need(user, mm[1] === 'oyuncu-foto' ? 'players.view' : 'applications.view');
    const row = mm[1] === 'oyuncu-foto' ? db.prepare('SELECT file, thumb FROM player_photos WHERE id = ?').get(Number(mm[2]))
      : db.prepare('SELECT file, thumb FROM application_photos WHERE id = ?').get(Number(mm[2]));
    if (!row) throw new HttpError(404);
    return sendFile(req, res, mm[3] ? row.thumb : row.file);
  }
  if ((mm = /^\/yonetim\/dosya\/(oyuncu-cv|basvuru-cv)\/(\d{1,9})$/.exec(p)) && m === 'GET') {
    need(user, mm[1] === 'oyuncu-cv' ? 'players.view' : 'applications.view');
    const row = mm[1] === 'oyuncu-cv' ? db.prepare('SELECT cv_file FROM players WHERE id = ?').get(Number(mm[2])) : db.prepare('SELECT cv_file FROM applications WHERE id = ?').get(Number(mm[2]));
    if (!row || !row.cv_file) throw new HttpError(404);
    return sendFile(req, res, row.cv_file, 'cv.pdf');
  }

  // --- Oyuncular
  if (p === '/yonetim/oyuncular' && m === 'GET') {
    need(user, 'players.view');
    const q = clean(url.searchParams.get('q'), 60), durum = clean(url.searchParams.get('durum'), 12);
    return html(res, V.playersList(ctx, { list: players.adminList({ q, status: durum }), q, durum }));
  }
  if (p === '/yonetim/oyuncular/yeni' && m === 'GET') {
    need(user, 'players.manage');
    return html(res, V.playerForm(ctx, { p: { status: 'draft', publish_consent: 1, items: [], photos: [] } }));
  }
  if (p === '/yonetim/oyuncular/kaydet' && m === 'POST') { need(user, 'players.manage'); return savePlayer(req, res, body, user, log); }
  if ((mm = /^\/yonetim\/oyuncular\/(\d{1,9})$/.exec(p)) && m === 'GET') {
    need(user, 'players.view');
    const pl = players.adminGet(Number(mm[1]));
    if (!pl) throw new HttpError(404);
    return html(res, V.playerForm(ctx, { p: pl }));
  }
  if ((mm = /^\/yonetim\/oyuncular\/(\d{1,9})\/(sil|durum|sira)$/.exec(p)) && m === 'POST') {
    need(user, 'players.manage');
    const id = Number(mm[1]);
    if (!players.adminGet(id)) throw new HttpError(404);
    if (mm[2] === 'sil') { players.remove(id); log('oyuncu silindi', 'player', id); return redirect(res, '/yonetim/oyuncular/?m=silindi'); }
    if (mm[2] === 'durum') {
      if (!['draft', 'published', 'hidden'].includes(f.durum)) throw new HttpError(400);
      players.setStatus(id, f.durum); log('oyuncu durumu: ' + f.durum, 'player', id);
      return redirect(res, `/yonetim/oyuncular/${id}?m=durum`);
    }
    players.move(id, f.yon === 'up' ? 'up' : 'down');
    return redirect(res, '/yonetim/oyuncular/');
  }

  // --- Başvurular
  if (p === '/yonetim/basvurular' && m === 'GET') {
    need(user, 'applications.view');
    const durum = clean(url.searchParams.get('durum'), 10);
    return html(res, V.applicationsList(ctx, { list: inbox.listApplications(durum), durum, counts: inbox.applicationCounts() }));
  }
  if ((mm = /^\/yonetim\/basvurular\/(\d{1,9})$/.exec(p)) && m === 'GET') {
    need(user, 'applications.view');
    const a = inbox.getApplication(Number(mm[1]));
    if (!a) throw new HttpError(404);
    return html(res, V.applicationDetail(ctx, a));
  }
  if ((mm = /^\/yonetim\/basvurular\/(\d{1,9})\/(karar|sil|not)$/.exec(p)) && m === 'POST') {
    need(user, 'applications.manage');
    const id = Number(mm[1]);
    const a = inbox.getApplication(id);
    if (!a) throw new HttpError(404);
    if (mm[2] === 'sil') {
      const files = inbox.deleteApplication(id);
      files.forEach(uploads.remove);
      log('başvuru silindi', 'application', id);
      return redirect(res, '/yonetim/basvurular/?m=silindi');
    }
    if (mm[2] === 'not') {
      const text = clean(f.note, 2000, { multiline: true });
      if (text) { inbox.addApplicationNote(id, user, text); log('başvuru notu eklendi', 'application', id); }
      return redirect(res, `/yonetim/basvurular/${id}?m=kaydedildi`);
    }
    const karar = f.karar;
    if (!['accepted', 'rejected', 'pending'].includes(karar)) throw new HttpError(400);
    const note = clean(f.note, 2000, { multiline: true });
    if (note && note !== a.admin_note) inbox.addApplicationNote(id, user, note);
    if (karar === 'accepted' && !a.player_id) {
      const pid = createPlayerFromApplication(a);
      inbox.setApplicationStatus(id, 'accepted', note, user.id);
      log('başvuru kabul edildi', 'application', id, `oyuncu #${pid}`);
      return redirect(res, `/yonetim/oyuncular/${pid}?m=oyuncu`);
    }
    inbox.setApplicationStatus(id, karar, note, user.id);
    log('başvuru: ' + karar, 'application', id);
    return redirect(res, `/yonetim/basvurular/${id}?m=karar`);
  }

  // --- Haberler (blog)
  if (p === '/yonetim/haberler' && m === 'GET') { need(user, 'content.manage'); return html(res, V.postsList(ctx, posts.adminList())); }
  if (p === '/yonetim/haberler/yeni' && m === 'GET') { need(user, 'content.manage'); return html(res, V.postForm(ctx, { post: { status: 'draft' }, errors: [] })); }
  if ((mm = /^\/yonetim\/haberler\/(\d{1,9})$/.exec(p)) && m === 'GET') {
    need(user, 'content.manage');
    const post = posts.adminGet(Number(mm[1]));
    if (!post) throw new HttpError(404);
    return html(res, V.postForm(ctx, { post, errors: [] }));
  }
  if (p === '/yonetim/haberler/kaydet' && m === 'POST') {
    need(user, 'content.manage');
    const id = f.id ? Number(f.id) : 0;
    const old = id ? posts.adminGet(id) : null;
    if (id && !old) throw new HttpError(404);
    const d = { title: clean(f.title, 140), slug: slugify(clean(f.slug, 90)), excerpt: clean(f.excerpt, 300, { multiline: true }), body: clean(f.body, 20000, { multiline: true }), status: f.status === 'published' ? 'published' : 'draft', published_at: old ? old.published_at : null };
    const errors = [];
    if (!d.title) errors.push('Başlık zorunlu.');
    if (d.status === 'published' && d.body.length < 20) errors.push('Yayınlamak için metin en az 20 karakter olmalı.');
    if (errors.length) return html(res, V.postForm(ctx, { post: { ...d, id }, errors }), 400);
    const pid = posts.save(id, d);
    log(id ? 'haber güncellendi' : 'haber eklendi', 'post', pid, d.title);
    return redirect(res, `/yonetim/haberler/${pid}?m=kaydedildi`);
  }
  if ((mm = /^\/yonetim\/haberler\/(\d{1,9})\/sil$/.exec(p)) && m === 'POST') {
    need(user, 'content.manage');
    const id = Number(mm[1]);
    if (!posts.adminGet(id)) throw new HttpError(404);
    posts.remove(id); log('haber silindi', 'post', id);
    return redirect(res, '/yonetim/haberler/?m=silindi');
  }

  // --- Proje talepleri
  if (p === '/yonetim/proje-talepleri' && m === 'GET') {
    need(user, 'messages.view');
    const durum = clean(url.searchParams.get('durum'), 10);
    return html(res, V.requestsList(ctx, { list: inbox.listProjectRequests(durum), durum, counts: inbox.projectRequestCounts() }));
  }
  if ((mm = /^\/yonetim\/proje-talepleri\/(\d{1,9})$/.exec(p)) && m === 'GET') {
    need(user, 'messages.view');
    const r = inbox.getProjectRequest(Number(mm[1]));
    if (!r) throw new HttpError(404);
    return html(res, V.requestDetail(ctx, r));
  }
  if ((mm = /^\/yonetim\/proje-talepleri\/(\d{1,9})\/(durum|sil)$/.exec(p)) && m === 'POST') {
    need(user, 'messages.manage');
    const id = Number(mm[1]);
    if (!inbox.getProjectRequest(id)) throw new HttpError(404);
    if (mm[2] === 'sil') { inbox.deleteProjectRequest(id); log('proje talebi silindi', 'project_request', id); return redirect(res, '/yonetim/proje-talepleri/?m=silindi'); }
    if (!inbox.PR_STATUSES.includes(f.durum)) throw new HttpError(400);
    inbox.setProjectRequestStatus(id, f.durum, clean(f.note, 2000, { multiline: true }));
    log('proje talebi: ' + f.durum, 'project_request', id);
    return redirect(res, `/yonetim/proje-talepleri/${id}?m=durum`);
  }

  // --- Mesajlar
  if (p === '/yonetim/mesajlar' && m === 'GET') { need(user, 'messages.view'); return html(res, V.messagesList(ctx, inbox.listMessages())); }
  if ((mm = /^\/yonetim\/mesajlar\/(\d{1,9})$/.exec(p)) && m === 'GET') {
    need(user, 'messages.view');
    const msg = inbox.getMessage(Number(mm[1]));
    if (!msg) throw new HttpError(404);
    if (!msg.is_read && auth.can(user, 'messages.manage')) { inbox.markMessage(msg.id, true); msg.is_read = 1; ctx.counts.unread = Math.max(0, ctx.counts.unread - 1); }
    return html(res, V.messageDetail(ctx, msg));
  }
  if ((mm = /^\/yonetim\/mesajlar\/(\d{1,9})\/(okundu|sil)$/.exec(p)) && m === 'POST') {
    need(user, 'messages.manage');
    const id = Number(mm[1]);
    if (!inbox.getMessage(id)) throw new HttpError(404);
    if (mm[2] === 'sil') { inbox.deleteMessage(id); log('mesaj silindi', 'message', id); return redirect(res, '/yonetim/mesajlar/?m=silindi'); }
    inbox.markMessage(id, f.deger === '1');
    return redirect(res, `/yonetim/mesajlar/${id}`);
  }

  // --- Site içeriği
  if (p === '/yonetim/icerik') {
    need(user, 'content.manage');
    if (m === 'GET') return html(res, V.contentPage(ctx, settings.all()));
    const cur = settings.all();
    const next = {
      agencyName: clean(f.agencyName, 80), tagline: clean(f.tagline, 120), heroTitle: clean(f.heroTitle, 120),
      heroLead: clean(f.heroLead, 400, { multiline: true }), homeTitle: clean(f.homeTitle, 70), description: clean(f.description, 300, { multiline: true }),
      siteUrl: clean(f.siteUrl, 200), applicationsOpen: f.applicationsOpen === '1',
      phone: clean(f.phone, 30), email: clean(f.email, 254), address: clean(f.address, 400, { multiline: true }),
      instagramHandle: clean(f.instagramHandle, 60), instagramUrl: clean(f.instagramUrl, 200),
      whatsapp: normalizeWhatsapp(f.whatsapp), showreelUrl: clean(f.showreelUrl, 300),
      heroInterval: Math.min(15, Math.max(3, Number(String(f.heroInterval || '').replace(',', '.')) || 6.5)), heroMax: Math.min(10, Math.max(1, parseInt(f.heroMax, 10) || 6)), heroOrder: f.heroOrder === 'newest' ? 'newest' : 'order',
      tiktokUrl: clean(f.tiktokUrl, 200), facebookUrl: clean(f.facebookUrl, 200), xUrl: clean(f.xUrl, 200),
      partners: String(f.partners || '').split(/\r?\n/).map((x) => clean(x, 80)).filter(Boolean).slice(0, 24),
      projects: String(f.projects || '').split(/\r?\n/).map((x) => clean(x, 200)).filter(Boolean).slice(0, 12),
      aboutAgency: clean(f.aboutAgency, 2000, { multiline: true }), aboutVision: clean(f.aboutVision, 2000, { multiline: true }), aboutMission: clean(f.aboutMission, 2000, { multiline: true }),
      services: String(f.services || '').split(/\r?\n/).map((s) => clean(s, 200)).filter(Boolean).slice(0, 12),
      kvkkText: clean(f.kvkkText, 8000, { multiline: true }),
    };
    const errors = [];
    if (!next.agencyName) errors.push('Ajans adı boş olamaz.');
    if (clean(f.whatsapp, 30) && !next.whatsapp) errors.push('WhatsApp numarası geçersiz (ör. 0532 111 22 33).');
    if (next.showreelUrl && !require('../views/public').embedUrl(next.showreelUrl)) errors.push('Showreel bağlantısı YouTube veya Vimeo adresi olmalı.');
    if (next.email && !isEmail(next.email)) errors.push('E-posta geçersiz.');
    if (next.siteUrl) {
      const siteUrl = safeUrl(next.siteUrl);
      if (!siteUrl) errors.push('Site adresi geçerli bir http(s) adresi olmalı (ör. https://alanadiniz.com).');
      else if (/^(localhost|127\.|0\.0\.0\.0)/.test(new URL(siteUrl).hostname)) errors.push('Site adresi gerçek alan adınız olmalı (localhost olamaz).');
      else next.siteUrl = new URL(siteUrl).origin;
    }
    if (next.instagramUrl && !safeUrl(next.instagramUrl)) errors.push('Instagram bağlantısı geçersiz.');
    for (const [k, n] of [['tiktokUrl', 'TikTok'], ['facebookUrl', 'Facebook'], ['xUrl', 'X']]) if (next[k] && !safeUrl(next[k])) errors.push(n + ' bağlantısı geçersiz.');
    if (!next.kvkkText) errors.push('KVKK metni boş olamaz.');
    if (errors.length) return html(res, V.contentPage(ctx, { ...cur, ...next }, errors), 400);
    if (f.kvkkBump === '1') next.kvkkVersion = String(Number(cur.kvkkVersion || 1) + 1);
    settings.setMany(next);
    log('site içeriği güncellendi', 'settings');
    return redirect(res, '/yonetim/icerik/?m=kaydedildi');
  }

  // --- SEO & Google
  if (p === '/yonetim/seo') {
    need(user, 'content.manage');
    const cfg = settings.all();
    const render = (errors, status = 200) => {
      const pl = players.adminList();
      const issues = [];
      for (const x of pl.filter((y) => y.status === 'published')) {
        const name = `${x.first_name} ${x.last_name}`;
        if (!x.photos.length) issues.push({ id: x.id, name, msg: 'Fotoğrafı yok; sitede ve sitemap\'te görünmez.' });
        else if (!x.tagline && !x.bio && !x.seo_description) issues.push({ id: x.id, name, msg: 'Kısa tanıtım/biyografi yok; açıklama yalnızca boy-yaş bilgisinden üretilir.' });
      }
      return html(res, V.seoPage(ctx, { base: require('../models/settings').baseUrl(settings.all()), urlCount: seo.sitemapCount(settings.all()), published: pl.filter((y) => y.status === 'published' && y.photos.length).length, gscConfigured: !!(settings.all().gscMetaToken || settings.all().gscFileName), issues, errors }), status);
    };
    if (m === 'POST') {
      const meta = clean(f.gscMetaToken, 100), file = clean(f.gscFileName, 60);
      const errs = [];
      if (meta && !/^[A-Za-z0-9_\-]{20,100}$/.test(meta)) errs.push('HTML etiketi kodu yalnızca harf, rakam, tire ve alt çizgi içermeli (Google\'ın verdiği content değerini aynen yapıştırın).');
      if (file && !/^google[a-z0-9]{8,40}\.html$/.test(file)) errs.push('Dosya adı "google" ile başlamalı ve ".html" ile bitmeli (ör. google1234567890abcdef.html).');
      if (errs.length) return render(errs, 400);
      settings.setMany({ gscMetaToken: meta, gscFileName: file });
      log('Search Console doğrulama bilgisi güncellendi', 'settings');
      return redirect(res, '/yonetim/seo/?m=kaydedildi');
    }
    return render();
  }

  // --- Hesap
  if (p === '/yonetim/hesap') {
    if (m === 'GET') return html(res, V.accountPage(ctx));
    if (!rateLimit('pwchange:' + user.id, 6, 900_000)) throw new HttpError(429, 'Çok fazla deneme. Biraz bekleyin.');
    const errors = [];
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
    if (!(await auth.verifyPassword(String(f.current || ''), row.password_hash))) errors.push('Mevcut şifre yanlış.');
    if (f.password !== f.password2) errors.push('Yeni şifreler eşleşmiyor.');
    const prob = auth.passwordProblem(f.password, user.email);
    if (prob) errors.push(prob);
    if (errors.length) return html(res, V.accountPage(ctx, errors), 400);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await auth.hashPassword(f.password), user.id);
    auth.destroyOtherSessions(user.id, session.hash);
    log('şifre değiştirildi', 'user', user.id);
    return redirect(res, '/yonetim/hesap/?m=sifre');
  }

  if (p === '/yonetim/log' && m === 'GET') {
    if (user.role !== 'admin') throw new HttpError(403, 'Bu işlem için yetkiniz yok.');
    return html(res, V.auditPage(ctx, inbox.recentAudit(200)));
  }

  throw new HttpError(404);
}

// --- Dosya gönderimi (yönetim)
function sendFile(req, res, rel, filename) {
  const abs = uploads.resolve(rel);
  if (!abs || !fs.existsSync(abs)) throw new HttpError(404);
  const st = fs.statSync(abs);
  const headers = {
    'Content-Type': uploads.MIME[rel.split('.').pop()] || 'application/octet-stream',
    'Content-Length': st.size, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'private, max-age=300',
  };
  if (filename) headers['Content-Disposition'] = `inline; filename="${filename}"`;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(abs).pipe(res);
}

// --- Giriş
function loginGet(req, res) {
  if (!auth.hasUsers()) return redirect(res, '/yonetim/kurulum');
  if (auth.getSession(req)) return redirect(res, '/yonetim/');
  return html(res, V.loginPage({ cfg: settings.all(), token: auth.formToken('login') }));
}

async function loginPost(req, res) {
  if (!originOk(req)) throw new HttpError(403, 'Geçersiz istek kaynağı.');
  const ip = clientIp(req);
  const { fields } = await parseBody(req, config.LIMITS.smallFormBytes);
  const email = clean(fields.email, 254).toLowerCase();
  const fail = (msg, status = 400) => html(res, V.loginPage({ cfg: settings.all(), token: auth.formToken('login'), error: msg }), status);
  if (!rateLimit('login-ip:' + ip, 15, 600_000) || !rateLimit('login-mail:' + email, 6, 900_000)) {
    return fail('Çok fazla başarısız deneme. Lütfen 15 dakika sonra tekrar deneyin.', 429);
  }
  if (!auth.checkFormToken('login', fields._t, { minAgeMs: 0 })) return fail('Form süresi doldu. Lütfen tekrar deneyin.');
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(email);
  const ok = user ? await auth.verifyPassword(String(fields.password || ''), user.password_hash) : (await auth.dummyVerify(String(fields.password || '')), false);
  if (!ok) { inbox.audit(null, 'başarısız giriş', 'user', null, email.slice(0, 80), auth.ipHash(req)); return fail('E-posta veya şifre hatalı.', 401); }
  auth.createSession(user.id, req, res);
  inbox.audit({ id: user.id, email: user.email }, 'giriş', 'user', user.id, '', auth.ipHash(req));
  return redirect(res, '/yonetim/', { 'Set-Cookie': res.getHeader('Set-Cookie') });
}

// --- İlk kurulum (yalnızca hiç kullanıcı yokken, konsoldaki tek kullanımlık jetonla)
function setupGet(req, res, url) {
  const st = auth.getSetupToken();
  if (!st) return redirect(res, '/yonetim/giris');
  if (!auth.tokenEq(url.searchParams.get('token') || '', st)) throw new HttpError(403, 'Kurulum adresi geçersiz. Sunucuyu başlattığınız pencerede yazan adresi kullanın.');
  return html(res, V.setupPage({ cfg: settings.all(), token: auth.formToken('setup'), setupToken: st }));
}

async function setupPost(req, res) {
  if (!originOk(req)) throw new HttpError(403, 'Geçersiz istek kaynağı.');
  const st = auth.getSetupToken();
  if (!st) throw new HttpError(403, 'Kurulum zaten tamamlanmış.');
  if (!rateLimit('setup:' + clientIp(req), 10, 900_000)) throw new HttpError(429, 'Çok fazla deneme.');
  const { fields } = await parseBody(req, config.LIMITS.smallFormBytes);
  if (!auth.tokenEq(fields.setup || '', st)) throw new HttpError(403, 'Kurulum jetonu geçersiz.');
  const values = { name: clean(fields.name, 100), email: clean(fields.email, 254).toLowerCase() };
  const fail = (msg) => html(res, V.setupPage({ cfg: settings.all(), token: auth.formToken('setup'), setupToken: st, error: msg, values }), 400);
  if (!auth.checkFormToken('setup', fields._t)) return fail('Form süresi doldu. Sayfayı yenileyin.');
  if (values.name.length < 2) return fail('Ad soyad gerekli.');
  if (!isEmail(values.email)) return fail('Geçerli bir e-posta girin.');
  if (fields.password !== fields.password2) return fail('Şifreler eşleşmiyor.');
  const prob = auth.passwordProblem(fields.password, values.email);
  if (prob) return fail(prob);
  if (auth.hasUsers()) throw new HttpError(403, 'Kurulum zaten tamamlanmış.');
  const id = await auth.createUser({ email: values.email, name: values.name, password: fields.password, role: 'admin' });
  inbox.audit({ id, email: values.email }, 'ilk yönetici oluşturuldu', 'user', id, '', auth.ipHash(req));
  auth.createSession(id, req, res);
  return redirect(res, '/yonetim/', { 'Set-Cookie': res.getHeader('Set-Cookie') });
}

// --- Başvurudan taslak oyuncu
function createPlayerFromApplication(a) {
  const parts = a.full_name.trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop() : '';
  const first = parts.join(' ');
  const age = ageFromBirth(a.birth_date);
  const lines = (s) => String(s || '').split(/\r?\n|;/).map((x) => x.trim()).filter(Boolean).slice(0, 30);
  const items = [
    ...lines(a.education).map((t) => ({ kind: 'education', title: t.slice(0, 200), detail: '', year: '', note: '' })),
    ...lines(a.experience).map((t) => ({ kind: 'experience', title: t.slice(0, 200), detail: '', year: '', note: '' })),
    ...String(a.skills || '').split(/[\n,;]/).map((x) => x.trim()).filter(Boolean).slice(0, 30).map((t) => ({ kind: 'skill', title: t.slice(0, 200), detail: '', year: '', note: '' })),
  ];
  const dir = `players/${crypto.randomBytes(8).toString('hex')}`;
  const copied = a.photos.map((ph) => ({ file: uploads.copyTo(ph.file, dir), thumb: uploads.copyTo(ph.thumb, dir), alt: '' })).filter((x) => x.file && x.thumb);
  const data = {
    slugBase: slugify(`${first} ${last}`) || 'oyuncu', first_name: first, last_name: last, gender: '', birth_date: a.birth_date, age_range: age !== null ? `${Math.max(0, age - 2)}-${age + 2}` : '',
    height_cm: a.height_cm, weight_kg: a.weight_kg, hair: '', eyes: '', build: '', tagline: '', bio: '', showreel_url: '', status: 'draft',
    publish_consent: a.consent_publish_at ? 1 : 0, contact_phone: a.phone, contact_email: a.email,
    contact_notes: a.guardian_name ? `Veli/vasi: ${a.guardian_name} (${a.guardian_phone})` : '', source_application_id: a.id,
  };
  const r = players.save(0, data, items, copied.map((_, i) => ({ new: i })), copied, a.cv_file ? uploads.copyTo(a.cv_file, dir) : undefined);
  db.prepare('UPDATE applications SET player_id = ? WHERE id = ?').run(r.id, a.id);
  return r.id;
}

// --- Oyuncu kaydet (çok parçalı form, fetch ile gönderilir)
async function savePlayer(req, res, body, user, log) {
  const f = body.fields;
  const id = f.id ? Number(f.id) : 0;
  const existing = id ? players.adminGet(id) : null;
  if (id && !existing) throw new HttpError(404, 'Oyuncu bulunamadı.');
  const errors = [];
  const d = {
    first_name: clean(f.first_name, 60), last_name: clean(f.last_name, 60), gender: ['Kadın', 'Erkek', 'Diğer'].includes(f.gender) ? f.gender : '',
    age_range: clean(f.age_range, 12), hair: clean(f.hair, 40), eyes: clean(f.eyes, 40), build: clean(f.build, 40),
    tagline: clean(f.tagline, 160), bio: clean(f.bio, 3000, { multiline: true }), status: ['draft', 'published', 'hidden'].includes(f.status) ? f.status : 'draft',
    publish_consent: f.publish_consent === '1' ? 1 : 0,
    city: clean(f.city, 40), is_featured: f.is_featured === '1' ? 1 : 0, is_new: f.is_new === '1' ? 1 : 0,
    contact_phone: clean(f.contact_phone, 24), contact_email: clean(f.contact_email, 254), contact_notes: clean(f.contact_notes, 2000, { multiline: true }),
  };
  if (!d.first_name) errors.push('Ad zorunlu.');
  if (!d.last_name) errors.push('Soyad zorunlu.');
  d.birth_date = parseDate(clean(f.birth_date, 10)) ?? null;
  if (f.birth_date && d.birth_date === undefined) { errors.push('Doğum tarihi geçersiz.'); d.birth_date = null; }
  if (d.age_range && !/^\d{1,2}(\s*[-–]\s*\d{1,2})?$/.test(d.age_range)) errors.push('Yaş aralığı "25-30" biçiminde olmalı.');
  d.age_range = d.age_range.replace(/\s*–\s*|\s*-\s*/, '-');
  if (!d.age_range && d.birth_date) { const a = ageFromBirth(d.birth_date); d.age_range = `${Math.max(0, a - 2)}-${a + 2}`; }
  d.height_cm = intInRange(f.height_cm, 50, 250); d.weight_kg = intInRange(f.weight_kg, 20, 300);
  if (d.height_cm === undefined) { errors.push('Boy 50–250 cm arasında olmalı.'); d.height_cm = null; }
  if (d.weight_kg === undefined) { errors.push('Kilo 20–300 kg arasında olmalı.'); d.weight_kg = null; }
  d.showreel_url = clean(f.showreel_url, 300);
  if (d.showreel_url) { const u = safeUrl(d.showreel_url); if (!u) errors.push('Video bağlantısı geçerli bir http(s) adresi olmalı.'); else d.showreel_url = u; }
  if (d.contact_email && !isEmail(d.contact_email)) errors.push('İletişim e-postası geçersiz.');
  if (d.contact_phone && !isPhone(d.contact_phone)) errors.push('İletişim telefonu geçersiz.');
  d.slugBase = slugify(`${d.first_name} ${d.last_name}`) || 'oyuncu';
  d.seo_title = clean(f.seo_title, 70); d.seo_description = clean(f.seo_description, 170);
  if (existing && f.slug !== undefined) {
    const sl = clean(f.slug, 80).toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sl)) errors.push('Profil adresi yalnızca küçük harf, rakam ve tire içerebilir.');
    else if (players.slugTaken(sl, existing.id)) errors.push('Bu profil adresi başka bir oyuncuda kullanılıyor ya da geçmişte kullanılmış.');
    else d.slug = sl;
  }

  // Kalemler
  let items = [];
  try {
    const raw = JSON.parse(f.items_json || '[]');
    if (!Array.isArray(raw) || raw.length > 300) throw new Error();
    for (const it of raw) {
      if (!players.ITEM_KINDS.includes(it.kind)) continue;
      const title = clean(it.title, ITEM_LIMITS.title);
      if (!title) continue;
      items.push({ kind: it.kind, title, detail: clean(it.detail, ITEM_LIMITS.detail), year: clean(it.year, ITEM_LIMITS.year), note: clean(it.note, ITEM_LIMITS.note) });
    }
  } catch { errors.push('Özgeçmiş verisi okunamadı.'); }

  // Fotoğraf planı
  let plan = [];
  try {
    const raw = JSON.parse(f.photos_json || '[]');
    if (!Array.isArray(raw) || raw.length > config.LIMITS.maxPhotosPerPlayer) throw new Error();
    plan = raw.map((x) => (x && Number.isInteger(x.id) ? { id: x.id, alt: clean(x.alt, 160) } : x && Number.isInteger(x.new) ? { new: x.new, alt: clean(x.alt, 160) } : null));
    if (plan.includes(null)) throw new Error();
  } catch { errors.push(`Fotoğraf listesi geçersiz (en fazla ${config.LIMITS.maxPhotosPerPlayer} fotoğraf).`); plan = []; }
  const ownIds = new Set((existing ? existing.photos : []).map((p) => p.id));
  if (plan.some((x) => x.id && !ownIds.has(x.id))) errors.push('Fotoğraf listesi bu oyuncuya ait değil.');
  if (new Set(plan.map((x) => x.id).filter(Boolean)).size !== plan.filter((x) => x.id).length) errors.push('Fotoğraf listesinde yinelenen kayıt var.');

  const fullFiles = {}, thumbFiles = {};
  for (const file of body.files) {
    let mm;
    if ((mm = /^photo_(\d{1,2})$/.exec(file.field))) fullFiles[mm[1]] = file;
    else if ((mm = /^thumb_(\d{1,2})$/.exec(file.field))) thumbFiles[mm[1]] = file;
  }
  const newCount = plan.filter((x) => x.new !== undefined).length;
  const checked = {};
  if (!errors.length) {
    for (const x of plan.filter((y) => y.new !== undefined)) {
      const full = fullFiles[x.new], th = thumbFiles[x.new];
      if (!full || !th) { errors.push('Yeni fotoğraf dosyası eksik.'); break; }
      const c1 = uploads.checkImage(full.data), c2 = uploads.checkImage(th.data);
      if (c1.error || c2.error) { errors.push(c1.error || c2.error); break; }
      checked[x.new] = { full: { ...c1, data: full.data }, thumb: { ...c2, data: th.data } };
    }
  }
  let cvFile; // undefined: değişmedi, null: kaldır, string: yeni
  const cvUpload = body.files.find((x) => x.field === 'cv');
  let cvCheck = null;
  if (cvUpload) { cvCheck = uploads.checkPdf(cvUpload.data); if (cvCheck.error) errors.push('CV: ' + cvCheck.error); }
  const publishAtRaw = clean(f.publish_at, 16);
  const publishAt = d.status === 'draft' && publishAtRaw ? players.fromLocalInput(publishAtRaw) : null;
  if (publishAtRaw && d.status === 'draft' && !publishAt) errors.push('Otomatik yayın tarihi geçersiz.');
  if (publishAt && !d.publish_consent) errors.push('Zamanlı yayın için oyuncunun yayın izni onaylanmalı.');
  if (publishAt && plan.length === 0) errors.push('Zamanlı yayın için en az bir fotoğraf gerekli.');
  if (d.status === 'published' && plan.length === 0) errors.push('Yayınlamak için en az bir fotoğraf gerekli.');

  if (errors.length) return respondPlayerError(req, res, errors);

  // Dosyaları yaz, sonra tek işlemde veritabanına işle; hata olursa yazılanları sil
  const dir = `players/${crypto.randomBytes(8).toString('hex')}`;
  const written = [];
  try {
    const newPhotos = [];
    for (const x of plan.filter((y) => y.new !== undefined)) {
      const c = checked[x.new];
      const file = uploads.save(dir, c.full.data, c.full.ext); written.push(file);
      const thumb = uploads.save(dir, c.thumb.data, c.thumb.ext); written.push(thumb);
      newPhotos[x.new] = { file, thumb, alt: x.alt };
    }
    if (cvUpload) { cvFile = uploads.save(dir, cvUpload.data, 'pdf'); written.push(cvFile); }
    else if (f.remove_cv === '1') cvFile = null;
    const r = players.save(id, d, items, plan, newPhotos, cvFile);
    players.setPublishAt(r.id, publishAt);
    r.removedFiles.forEach(uploads.remove);
    // alt metinleri güncelle (mevcut fotoğraflar)
    for (const x of plan.filter((y) => y.id)) db.prepare('UPDATE player_photos SET alt = ? WHERE id = ? AND player_id = ?').run(x.alt, x.id, r.id);
    log(id ? 'oyuncu güncellendi' : 'oyuncu eklendi', 'player', r.id, `${d.first_name} ${d.last_name}`);
    const dest = `/yonetim/oyuncular/${r.id}?m=kaydedildi`;
    if (wantsJson(req)) return json(res, { ok: true, id: r.id, redirect: dest });
    return redirect(res, dest);
  } catch (e) {
    written.forEach(uploads.remove);
    throw e;
  }
}

function respondPlayerError(req, res, errors) {
  if (wantsJson(req)) return json(res, { ok: false, errors }, 400);
  throw new HttpError(400, errors.join(' '));
}

module.exports = { handle };
