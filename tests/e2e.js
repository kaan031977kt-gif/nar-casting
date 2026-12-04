// Uçtan uca testler: gerçek HTTP sunucusu + gerçek SQLite + gerçek dosya yükleme. Geçici veri klasörü kullanır.
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nar-e2e-'));
const config = require('../server/config');
const auth = require('../server/auth');
const { db } = require('../server/db');
const { server } = require('../server/index');

let passed = 0, failed = 0;
const failures = [];
function ok(cond, name, extra = '') {
  if (cond) { passed++; console.log('  ✓', name); } else { failed++; failures.push(name); console.log('  ✗', name, extra); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Test dosyaları
function png(w, h, seed = 0) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = (x * 7 + seed) & 255; raw[o + 1] = (y * 5) & 255; raw[o + 2] = seed; } }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const PDF_JS = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\n%%EOF\n');

// --- HTTP istemcisi (çerez kavanozlu)
let base;
class Client {
  constructor() { this.cookies = {}; }
  async req(method, url, { body, headers = {}, form, multipart } = {}) {
    const h = { ...headers };
    const ck = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (ck) h.Cookie = ck;
    let payload = body;
    if (form) { payload = new URLSearchParams(form).toString(); h['Content-Type'] = 'application/x-www-form-urlencoded'; }
    if (multipart) { const b = 'X' + crypto.randomBytes(8).toString('hex'); payload = buildMultipart(b, multipart.fields, multipart.files); h['Content-Type'] = 'multipart/form-data; boundary=' + b; }
    const r = await fetch(base + url, { method, headers: h, body: payload, redirect: 'manual' });
    for (const c of r.headers.getSetCookie ? r.headers.getSetCookie() : []) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v === '' || /Max-Age=0/i.test(c)) delete this.cookies[kv.slice(0, i)]; else this.cookies[kv.slice(0, i)] = v; }
    const buf = Buffer.from(await r.arrayBuffer());
    return { status: r.status, headers: r.headers, text: buf.toString('utf8'), buf, location: r.headers.get('location') };
  }
  get(u, o) { return this.req('GET', u, o); }
  post(u, o) { return this.req('POST', u, o); }
}
function buildMultipart(boundary, fields = {}, files = []) {
  const parts = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  for (const f of files) { parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${f.field}"; filename="${f.name}"\r\nContent-Type: ${f.type}\r\n\r\n`)); parts.push(f.data); parts.push(Buffer.from('\r\n')); }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(parts);
}
const csrfOf = (c) => { const s = auth.getSession({ headers: { cookie: Object.entries(c.cookies).map(([k, v]) => `${k}=${v}`).join('; ') } }); return s ? auth.csrfToken(s) : ''; };
const j = (r) => { try { return JSON.parse(r.text); } catch { return {}; } };

async function adminSavePlayer(c, fields, photoCount = 1, extraFiles = [], plan) {
  const files = [];
  const pl = [];
  for (let i = 0; i < photoCount; i++) { files.push({ field: 'photo_' + i, name: 'f.png', type: 'image/png', data: png(40, 50, i + 1) }, { field: 'thumb_' + i, name: 't.png', type: 'image/png', data: png(20, 25, i + 1) }); pl.push({ new: i }); }
  return c.post('/yonetim/oyuncular/kaydet', {
    headers: { Accept: 'application/json', 'X-Requested-With': 'fetch' },
    multipart: { fields: { _csrf: csrfOf(c), items_json: '[]', photos_json: JSON.stringify(plan || pl), ...fields }, files: [...files, ...extraFiles] },
  });
}

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  const anon = new Client();
  const admin = new Client();

  console.log('\n[1] Herkese açık sayfalar ve güvenlik başlıkları');
  const home = await anon.get('/');
  ok(home.status === 200 && home.text.includes('NAR CASTING &amp; MENAJERLİK'), 'Ana sayfa açılıyor, marka görünüyor');
  ok(/script-src 'self'/.test(home.headers.get('content-security-policy') || ''), 'CSP başlığı var');
  ok(home.headers.get('x-content-type-options') === 'nosniff' && home.headers.get('x-frame-options') === 'DENY', 'nosniff + X-Frame-Options');
  ok(!/<script>[^<]/.test(home.text) && !/ style="/.test(home.text), 'Sayfada satır içi script/stil yok (CSP uyumlu)');
  ok(!/rel="canonical"/.test(home.text) && !/localhost|example\.|127\.0\.0\.1/.test(home.text.replace(/example@/g, '')), 'Alan adı yokken canonical/örnek/localhost adresi üretilmez');
  ok((await anon.get('/sitemap.xml')).status === 404, 'Alan adı yokken sitemap.xml üretilmez (404, açıklayıcı mesaj)');
  const robots0 = (await anon.get('/robots.txt')).text;
  ok(/Allow: \//.test(robots0) && !/^Disallow:\s*\/\s*$/m.test(robots0) && !/^Sitemap:/m.test(robots0), 'robots.txt tüm siteye izin verir; alan adı yokken Sitemap satırı yok');
  for (const u of ['/oyuncularimiz/', '/hakkimizda/', '/iletisim/', '/basvuru/', '/kvkk/', '/robots.txt']) ok((await anon.get(u)).status === 200, `GET ${u} → 200`);
  ok((await anon.get('/olmayan-sayfa/')).status === 404, '404 sayfası');

  console.log('\n[2] Yetkisiz erişim (giriş yokken)');
  for (const u of ['/yonetim/', '/yonetim/oyuncular/', '/yonetim/basvurular/', '/yonetim/mesajlar/', '/yonetim/icerik/', '/yonetim/log/', '/yonetim/dosya/oyuncu-foto/1', '/yonetim/dosya/basvuru-cv/1', '/yonetim/oyuncular/yeni']) {
    const r = await anon.get(u); ok(r.status === 303 && /\/yonetim\/(giris|kurulum)/.test(r.location), `GET ${u} → girişe yönlendirir`);
  }
  const unauthPost = await anon.post('/yonetim/oyuncular/kaydet', { multipart: { fields: { first_name: 'X' }, files: [] }, headers: { Accept: 'application/json', 'X-Requested-With': 'fetch' } });
  ok(unauthPost.status === 401, 'Oturumsuz oyuncu kaydetme → 401', String(unauthPost.status));
  ok((await anon.post('/yonetim/oyuncular/1/sil', { form: {} })).status === 303, 'Oturumsuz silme engellenir');
  ok(db.prepare('SELECT COUNT(*) n FROM players').get().n === 0, 'Yetkisiz denemeler veri oluşturmadı');

  console.log('\n[3] İlk yönetici kurulumu');
  const tok = auth.getSetupToken();
  ok(!!tok, 'Kurulum jetonu üretildi');
  ok((await anon.get('/yonetim/kurulum?token=yanlis')).status === 403, 'Yanlış jetonla kurulum sayfası reddedilir');
  ok((await anon.get('/yonetim/kurulum?token=' + tok)).status === 200, 'Doğru jetonla kurulum sayfası açılır');
  await sleep(50);
  const setupForm = (over) => ({ _t: auth.formToken('setup'), setup: tok, name: 'Test Yönetici', email: 'yonetici@example.com', password: 'GucluSifre2026', password2: 'GucluSifre2026', ...over });
  ok((await anon.post('/yonetim/kurulum', { form: setupForm({ password: 'kisa1', password2: 'kisa1' }) })).status === 400, 'Zayıf şifre reddedilir');
  ok((await anon.post('/yonetim/kurulum', { form: setupForm({ setup: 'yanlis' }) })).status === 403, 'Yanlış kurulum jetonuyla hesap açılamaz');
  const created = await admin.post('/yonetim/kurulum', { form: setupForm() });
  ok(created.status === 303 && admin.cookies.nar_sid, 'Yönetici oluşturuldu ve oturum açıldı');
  const u = db.prepare('SELECT * FROM users').get();
  ok(u && u.password_hash.startsWith('scrypt$') && !u.password_hash.includes('GucluSifre2026'), 'Şifre scrypt ile özetlenmiş (düz metin yok)');
  ok(fs.readFileSync(config.DB_FILE).indexOf('GucluSifre2026') === -1, 'Şifre veritabanı dosyasında düz metin olarak yok');
  ok((await anon.get('/yonetim/kurulum?token=' + tok)).status === 303, 'Kurulum sayfası artık kapalı');
  const sess = db.prepare('SELECT * FROM sessions').get();
  ok(sess && !Object.values(admin.cookies).includes(sess.token_hash) && sess.token_hash.length === 64, 'Oturum jetonu veritabanında yalnızca özet olarak tutulur');

  console.log('\n[4] Giriş / çıkış / oturum');
  const dash = await admin.get('/yonetim/');
  ok(dash.status === 200 && dash.text.includes('Genel Bakış'), 'Panel açılıyor');
  const csrf = csrfOf(admin);
  ok((await admin.post('/yonetim/cikis', { form: {} })).status === 403, 'CSRF jetonsuz çıkış reddedilir');
  ok((await admin.post('/yonetim/cikis', { form: { _csrf: csrf } })).status === 303, 'Çıkış yapılır');
  ok((await admin.get('/yonetim/')).status === 303, 'Çıkıştan sonra panele erişilemez');
  const login = async (c, email, password) => c.post('/yonetim/giris', { form: { _t: auth.formToken('login'), email, password } });
  ok((await login(admin, 'yonetici@example.com', 'yanlis-sifre-1')).status === 401, 'Yanlış şifre → 401');
  ok((await login(admin, 'yok@example.com', 'GucluSifre2026')).status === 401, 'Olmayan kullanıcı → 401 (aynı mesaj)');
  const li = await login(admin, 'yonetici@example.com', 'GucluSifre2026');
  ok(li.status === 303 && (li.headers.getSetCookie().join(';').match(/HttpOnly/) && li.headers.getSetCookie().join(';').match(/SameSite=Lax/)), 'Doğru giriş; çerez HttpOnly + SameSite=Lax');
  ok((await admin.get('/yonetim/')).status === 200, 'Giriş sonrası panel açılır');
  const sc = li.headers.getSetCookie().join(';'); ok(!/Secure/.test(sc), 'HTTP yerel çalışmada Secure işareti yok (HTTPS’te otomatik eklenir)');

  console.log('\n[5] CSRF ve kaynak denetimi');
  const noCsrf = await admin.post('/yonetim/oyuncular/kaydet', { multipart: { fields: { first_name: 'A', last_name: 'B' }, files: [] }, headers: { Accept: 'application/json', 'X-Requested-With': 'fetch' } });
  ok(noCsrf.status === 403, 'CSRF jetonsuz oyuncu kaydı reddedilir');
  const badOrigin = await admin.post('/yonetim/icerik/', { form: { _csrf: csrfOf(admin) }, headers: { Origin: 'https://evil.example' } });
  ok(badOrigin.status === 403, 'Yabancı Origin ile POST reddedilir');

  console.log('\n[6] Oyuncu ekleme (fotoğraf + CV + kalemler)');
  const items = [{ kind: 'education', title: 'Oyunculuk Atölyesi', detail: 'Test Okulu', year: '2020' }, { kind: 'film', title: 'Deneme Film', detail: 'Baş rol', year: '2024', note: '' }, { kind: 'skill', title: 'Binicilik' }, { kind: 'language', title: 'İngilizce', detail: 'İyi' }, { kind: 'hacker', title: 'bilinmeyen tür' }];
  const add = await adminSavePlayer(admin, { first_name: 'Ece', last_name: 'Yıldız', gender: 'Kadın', birth_date: '1996-05-12', height_cm: '168', weight_kg: '55', hair: 'Kahve', eyes: 'Ela', tagline: 'Test oyuncusu', bio: 'Kısa biyografi <b>etiket</b>', showreel_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', status: 'published', publish_consent: '1', contact_phone: '0555 111 22 33', contact_email: 'ece.gizli@example.com', contact_notes: 'GIZLI-NOT', items_json: JSON.stringify(items) }, 2, [{ field: 'cv', name: 'cv.pdf', type: 'application/pdf', data: PDF }]);
  const addj = j(add);
  ok(add.status === 200 && addj.ok && addj.id, 'Oyuncu oluşturuldu', add.text.slice(0, 200));
  const pid = addj.id;
  const row = db.prepare('SELECT * FROM players WHERE id = ?').get(pid);
  ok(row && row.slug === 'ece-yildiz' && row.status === 'published', 'Veritabanına yazıldı; slug otomatik');
  ok(row.age_range && /^\d+-\d+$/.test(row.age_range), 'Yaş aralığı doğum tarihinden otomatik türetildi: ' + row.age_range);
  ok(db.prepare('SELECT COUNT(*) n FROM player_photos WHERE player_id = ?').get(pid).n === 2, '2 fotoğraf kaydedildi');
  ok(db.prepare('SELECT COUNT(*) n FROM player_items WHERE player_id = ?').get(pid).n === 4, 'Geçerli 4 kalem kaydedildi; bilinmeyen tür atıldı');
  const page = await anon.get('/oyuncular/ece-yildiz/');
  ok(page.status === 200 && page.text.includes('Ece') && page.text.includes('Deneme Film') && page.text.includes('Binicilik'), 'Profil sayfası sitede yayında ve içerik görünüyor');
  ok(!page.text.includes('ece.gizli@example.com') && !page.text.includes('0555 111 22 33') && !page.text.includes('GIZLI-NOT') && !page.text.includes('1996'), 'Özel bilgiler (doğum tarihi, iletişim, notlar) herkese açık sayfada YOK');
  ok(page.text.includes('&lt;b&gt;etiket&lt;/b&gt;') && !page.text.includes('<b>etiket</b>'), 'Kullanıcı girdisi HTML olarak kaçırılıyor (XSS yok)');
  ok(page.text.includes('youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'YouTube bağlantısı güvenli gömme adresine çevrildi');
  ok((await anon.get('/oyuncularimiz/')).text.includes('Ece'), 'Oyuncu listesinde görünüyor');
  const photos = db.prepare('SELECT * FROM player_photos WHERE player_id = ? ORDER BY position').all(pid);
  ok((await anon.get('/medya/foto/' + photos[0].id)).status === 200 && (await anon.get('/medya/foto/' + photos[0].id + '/k')).status === 200, 'Yayındaki fotoğraf ve küçük sürümü herkese açık');
  ok((await anon.get('/medya/cv/' + pid)).headers.get('content-type') === 'application/pdf', 'CV yayında indirilebilir (PDF)');
  const adminForm = await admin.get('/yonetim/oyuncular/' + pid);
  ok(adminForm.status === 200 && adminForm.text.includes('ece.gizli@example.com') && adminForm.text.includes('GIZLI-NOT'), 'Özel bilgiler yalnızca yönetim formunda görünüyor');
  ok((await admin.get('/yonetim/dosya/oyuncu-foto/' + photos[0].id)).status === 200, 'Yönetici fotoğrafı görüntüleyebilir');

  console.log('\n[7] Oyuncu düzenleme, sıralama, silme, gizleme');
  const second = photos[1].id, first = photos[0].id;
  const edit = await adminSavePlayer(admin, { id: String(pid), first_name: 'Ece', last_name: 'Yıldızoğlu', gender: 'Kadın', status: 'published', publish_consent: '1', items_json: JSON.stringify([{ kind: 'skill', title: 'Dans' }]) }, 1, [], [{ id: second }, { new: 0 }]);
  ok(j(edit).ok, 'Oyuncu güncellendi', edit.text.slice(0, 200));
  const after = db.prepare('SELECT * FROM player_photos WHERE player_id = ? ORDER BY position').all(pid);
  ok(after.length === 2 && after[0].id === second && !after.some((p) => p.id === first), 'Fotoğraf silindi, sıra değişti, yenisi eklendi');
  ok(!fs.existsSync(path.join(config.UPLOAD_DIR, photos[0].file)), 'Silinen fotoğrafın dosyası diskten kaldırıldı');
  ok((await anon.get('/medya/foto/' + first)).status === 404, 'Silinen fotoğraf artık erişilemez');
  ok(db.prepare('SELECT COUNT(*) n FROM player_items WHERE player_id = ?').get(pid).n === 1, 'Kalemler güncellendi');
  ok(db.prepare('SELECT slug FROM players WHERE id = ?').get(pid).slug === 'ece-yildiz', 'Profil adresi (slug) düzenlemede değişmez');
  ok(db.prepare('SELECT last_name FROM players WHERE id = ?').get(pid).last_name === 'Yıldızoğlu', 'Soyad güncellendi');
  ok((await admin.post(`/yonetim/oyuncular/${pid}/durum`, { form: { _csrf: csrfOf(admin), durum: 'hidden' } })).status === 303, 'Durum "gizli" yapıldı');
  ok((await anon.get('/oyuncular/ece-yildiz/')).status === 404, 'Gizli oyuncunun sayfası herkese kapalı');
  ok((await anon.get('/medya/foto/' + second)).status === 404 && (await anon.get('/medya/cv/' + pid)).status === 404, 'Gizli oyuncunun fotoğraf/CV dosyaları da kapalı');
  ok(!(await anon.get('/oyuncularimiz/')).text.includes('Yıldızoğlu'), 'Gizli oyuncu listede görünmez');
  ok((await admin.get('/yonetim/dosya/oyuncu-foto/' + second)).status === 200, 'Yönetici gizli oyuncunun fotoğrafını yine görür');
  await admin.post(`/yonetim/oyuncular/${pid}/durum`, { form: { _csrf: csrfOf(admin), durum: 'published' } });
  ok((await anon.get('/oyuncular/ece-yildiz/')).status === 200, 'Yeniden yayınlandı');

  console.log('\n[8] Yükleme güvenliği ve doğrulama');
  const bad = async (name, files, fields = {}, want) => { const r = await adminSavePlayer(admin, { first_name: 'Hata', last_name: 'Testi', status: 'draft', ...fields }, 0, files); const jj = j(r); ok(r.status === 400 && !jj.ok && (!want || jj.errors.join(' ').includes(want)), name, r.text.slice(0, 160)); };
  await bad('Sahte "png" (metin) reddedilir', [{ field: 'photo_0', name: 'x.png', type: 'image/png', data: Buffer.from('bu bir resim degil, düz metin yeterince uzun olsun') }, { field: 'thumb_0', name: 't.png', type: 'image/png', data: png(10, 10) }], { photos_json: '[{"new":0}]' }, 'JPG, PNG');
  await bad('SVG yükleme reddedilir', [{ field: 'photo_0', name: 'x.svg', type: 'image/svg+xml', data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>'.padEnd(40)) }, { field: 'thumb_0', name: 't.png', type: 'image/png', data: png(10, 10) }], { photos_json: '[{"new":0}]' }, 'JPG, PNG');
  await bad('8 MB üstü görsel reddedilir', [{ field: 'photo_0', name: 'b.png', type: 'image/png', data: Buffer.concat([png(10, 10), Buffer.alloc(9 * 1024 * 1024)]) }, { field: 'thumb_0', name: 't.png', type: 'image/png', data: png(10, 10) }], { photos_json: '[{"new":0}]' }, '8 MB');
  await bad('Yanlış türde CV (exe) reddedilir', [{ field: 'cv', name: 'x.pdf', type: 'application/pdf', data: Buffer.from('MZ\x90\x00 bu bir exe') }], {}, 'PDF');
  await bad('JavaScript içeren PDF reddedilir', [{ field: 'cv', name: 'x.pdf', type: 'application/pdf', data: PDF_JS }], {}, 'Etkin içerik');
  await bad('Ad zorunlu', [], { first_name: '' }, 'Ad zorunlu');
  await bad('Geçersiz video bağlantısı (javascript:) reddedilir', [], { showreel_url: 'javascript:alert(1)' }, 'Video');
  await bad('Geçersiz boy reddedilir', [], { height_cm: '9999' }, 'Boy');
  await bad('Fotoğrafsız yayınlama reddedilir', [], { status: 'published' }, 'fotoğraf');
  await bad('Başka oyuncunun fotoğrafı plana eklenemez', [], { photos_json: JSON.stringify([{ id: 999999 }]) }, 'ait değil');
  ok(db.prepare("SELECT COUNT(*) n FROM players WHERE first_name = 'Hata'").get().n === 0, 'Hatalı denemelerde veritabanına kayıt düşmedi');
  const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : [];
  const onDisk = walk(path.join(config.UPLOAD_DIR, 'players')).length;
  const inDb = db.prepare('SELECT COUNT(*) n FROM player_photos').get().n * 2 + db.prepare('SELECT COUNT(*) n FROM players WHERE cv_file IS NOT NULL').get().n;
  ok(onDisk === inDb, 'Diskteki oyuncu dosyaları = veritabanındaki kayıtlar (yetim dosya yok)', `disk ${onDisk} / db ${inDb}`);

  console.log('\n[9] Dosya yolu / sızıntı denemeleri');
  for (const u of ['/data/secret.key', '/..%2fdata%2fsecret.key', '/%2e%2e/server/config.js', '/server/config.js', '/medya/foto/../../secret.key', '/js/..%2f..%2fdata%2fnar.sqlite', '/uploads/players']) {
    const r = await anon.get(u); ok(r.status !== 200 || !/KEY|scrypt|SQLite format/.test(r.text), `Sızıntı yok: ${u} → ${r.status}`);
  }
  ok((await anon.get('/medya/foto/abc')).status === 404, 'Geçersiz medya kimliği → 404');

  console.log('\n[10] Başvuru sistemi (KVKK, onay, otomatik yayın yok)');
  const appForm = (over = {}) => ({ _t: auth.formToken('apply'), full_name: 'Mert Kaya', birth_date: '1999-03-04', phone: '0532 000 11 22', email: 'mert@example.com', height_cm: '180', weight_kg: '75', education: 'Konservatuvar\nAtölye', experience: 'Kısa film', skills: 'Dans, Gitar', consent_info: '1', consent_processing: '1', consent_publish: '1', ...over });
  const appFiles = (n = 2) => Array.from({ length: n }, (_, i) => ({ field: 'photos', name: `p${i}.png`, type: 'image/png', data: png(30, 40, i + 9) }));
  const sendApp = (c, fields, files, wait = true) => c.post('/basvuru/', { multipart: { fields, files } });
  const early = appForm(); const tooFast = await sendApp(anon, early, appFiles());
  ok(tooFast.status === 400 && tooFast.text.includes('çok hızlı'), 'Çok hızlı gönderilen (bot) form reddedilir');
  await sleep(3200);
  ok((await sendApp(anon, appForm({ _t: auth.formToken('apply') }), appFiles())).status === 400, 'Jeton süresi dolmamış (taze) forma da hız kuralı uygulanır');
  const oldTok = auth.formToken('apply'); await sleep(3200);
  ok((await sendApp(anon, appForm({ _t: oldTok, website: 'http://spam' }), appFiles())).status === 400, 'Honeypot dolu form reddedilir');
  const noConsent = await sendApp(anon, appForm({ _t: oldTok, consent_processing: '' }), appFiles());
  ok(noConsent.status === 400 && noConsent.text.includes('açık rıza'), 'Açık rıza olmadan başvuru alınmaz');
  ok((await sendApp(anon, appForm({ _t: oldTok, consent_info: '' }), appFiles())).status === 400, 'Aydınlatma onayı olmadan başvuru alınmaz');
  ok((await sendApp(anon, appForm({ _t: oldTok }), [])).status === 400, 'Fotoğrafsız başvuru reddedilir');
  ok((await sendApp(anon, appForm({ _t: oldTok, email: 'gecersiz' }), appFiles())).status === 400, 'Geçersiz e-posta reddedilir');
  ok((await sendApp(anon, appForm({ _t: oldTok, birth_date: '2012-01-01' }), appFiles())).status === 400, '18 yaş altı için veli bilgisi zorunlu');
  ok((await sendApp(anon, appForm({ _t: oldTok }), [{ field: 'photos', name: 'x.png', type: 'image/png', data: Buffer.from('sahte resim sahte resim sahte resim') }])).status === 400, 'Sahte görselli başvuru reddedilir');
  const okApp = await sendApp(anon, appForm({ _t: oldTok }), [...appFiles(2), { field: 'cv', name: 'cv.pdf', type: 'application/pdf', data: PDF }]);
  ok(okApp.status === 303 && okApp.location === '/tesekkurler/basvuru/', 'Geçerli başvuru kabul edildi', okApp.text.slice(0, 200));
  const app = db.prepare('SELECT * FROM applications').get();
  ok(app && app.status === 'new' && app.consent_info_at && app.consent_processing_at && app.consent_publish_at, 'Başvuru DB’de; onay zamanları kaydedildi');
  ok(db.prepare('SELECT COUNT(*) n FROM application_photos WHERE application_id = ?').get(app.id).n === 2, 'Başvuru fotoğrafları kaydedildi');
  ok(!(await anon.get('/oyuncularimiz/')).text.includes('Mert'), 'Başvuru sitede otomatik YAYINLANMADI');
  const appPhoto = db.prepare('SELECT id FROM application_photos LIMIT 1').get();
  ok((await anon.get('/medya/foto/' + appPhoto.id)).status === 404, 'Başvuru fotoğrafı herkese kapalı (public medya rotasında yok)');
  ok((await anon.get('/yonetim/dosya/basvuru-foto/' + appPhoto.id)).status === 303, 'Başvuru fotoğrafı oturumsuz erişilemez');
  const list = await admin.get('/yonetim/basvurular/');
  ok(list.status === 200 && list.text.includes('Mert Kaya'), 'Başvuru yönetim panelinde listeleniyor');
  const det = await admin.get('/yonetim/basvurular/' + app.id);
  ok(det.status === 200 && det.text.includes('mert@example.com') && det.text.includes('KVKK'), 'Başvuru detayı ve KVKK onayları görünüyor');
  ok((await admin.get('/yonetim/dosya/basvuru-foto/' + appPhoto.id)).status === 200 && (await admin.get('/yonetim/dosya/basvuru-cv/' + app.id)).status === 200, 'Yönetici başvuru dosyalarını görebilir');
  await admin.post(`/yonetim/basvurular/${app.id}/karar`, { form: { _csrf: csrfOf(admin), karar: 'pending', note: 'Aranacak' } });
  ok(db.prepare('SELECT status, admin_note FROM applications WHERE id = ?').get(app.id).status === 'pending', 'Beklemeye alındı + not kaydedildi');
  const acc = await admin.post(`/yonetim/basvurular/${app.id}/karar`, { form: { _csrf: csrfOf(admin), karar: 'accepted', note: '' } });
  ok(acc.status === 303 && /\/yonetim\/oyuncular\/\d+/.test(acc.location), 'Kabul edildi → taslak oyuncu oluşturuldu');
  const np = db.prepare('SELECT * FROM players WHERE source_application_id = ?').get(app.id);
  ok(np && np.status === 'draft' && np.contact_email === 'mert@example.com', 'Oluşan oyuncu TASLAK; iletişim bilgisi özel alanda');
  ok(db.prepare('SELECT COUNT(*) n FROM player_photos WHERE player_id = ?').get(np.id).n === 2 && !!np.cv_file, 'Başvuru fotoğrafları ve CV oyuncuya kopyalandı');
  ok((await anon.get('/oyuncular/' + np.slug + '/')).status === 404, 'Taslak profil sitede görünmez (yalnızca admin onayı ve yayınıyla)');
  await admin.post(`/yonetim/basvurular/${app.id}/karar`, { form: { _csrf: csrfOf(admin), karar: 'accepted', note: '' } });
  ok(db.prepare('SELECT COUNT(*) n FROM players WHERE source_application_id = ?').get(app.id).n === 1, 'Aynı başvurudan ikinci kez oyuncu oluşmaz');
  await admin.post(`/yonetim/oyuncular/${np.id}/durum`, { form: { _csrf: csrfOf(admin), durum: 'published' } });
  ok((await anon.get('/oyuncular/' + np.slug + '/')).status === 200, 'Admin yayınlayınca profil yayında');
  // reddetme
  const tok2 = auth.formToken('apply'); await sleep(3200);
  await sendApp(anon, appForm({ _t: tok2, full_name: 'Red Adayı', email: 'red@example.com' }), appFiles(1));
  const app2 = db.prepare("SELECT * FROM applications WHERE full_name = 'Red Adayı'").get();
  await admin.post(`/yonetim/basvurular/${app2.id}/karar`, { form: { _csrf: csrfOf(admin), karar: 'rejected', note: 'Uygun değil' } });
  ok(db.prepare('SELECT status FROM applications WHERE id = ?').get(app2.id).status === 'rejected' && db.prepare("SELECT COUNT(*) n FROM players WHERE source_application_id = ?").get(app2.id).n === 0, 'Reddedilen başvurudan oyuncu oluşmaz');
  const files2 = db.prepare('SELECT file FROM application_photos WHERE application_id = ?').all(app2.id).map((r) => r.file);
  await admin.post(`/yonetim/basvurular/${app2.id}/sil`, { form: { _csrf: csrfOf(admin) } });
  ok(!db.prepare('SELECT 1 FROM applications WHERE id = ?').get(app2.id) && files2.every((f) => !fs.existsSync(path.join(config.UPLOAD_DIR, f))), 'Başvuru silme (KVKK) kaydı ve dosyaları kaldırır');

  console.log('\n[11] İletişim mesajları');
  const ct = auth.formToken('contact'); await sleep(3200);
  const msg = await anon.post('/iletisim/', { form: { _t: ct, name: 'Ayşe Demir', email: 'ayse@example.com', phone: '', message: 'Merhaba, proje için yazıyorum.', consent: '1' } });
  ok(msg.status === 303, 'İletişim formu gönderildi');
  const m1 = db.prepare('SELECT * FROM messages').get();
  ok(m1 && m1.name === 'Ayşe Demir' && m1.is_read === 0, 'Mesaj veritabanına yazıldı');
  ok((await anon.post('/iletisim/', { form: { _t: ct, name: 'A B', email: 'a@b.co', message: 'mesaj mesaj', consent: '' } })).status === 400, 'KVKK onayı olmadan mesaj alınmaz');
  ok((await admin.get('/yonetim/mesajlar/')).text.includes('Ayşe Demir'), 'Mesaj panelde listeleniyor');
  await admin.get('/yonetim/mesajlar/' + m1.id);
  ok(db.prepare('SELECT is_read FROM messages WHERE id = ?').get(m1.id).is_read === 1, 'Açılan mesaj okundu olur');
  await admin.post(`/yonetim/mesajlar/${m1.id}/sil`, { form: { _csrf: csrfOf(admin) } });
  ok(db.prepare('SELECT COUNT(*) n FROM messages').get().n === 0, 'Mesaj silindi');

  console.log('\n[12] Site içeriği düzenleme');
  const cs = await admin.post('/yonetim/icerik/', { form: { _csrf: csrfOf(admin), agencyName: 'NAR CASTING & MENAJERLİK', tagline: 'Yeni slogan', heroTitle: 'Yeni başlık', heroLead: '', description: 'NAR CASTING & MENAJERLİK; film, dizi ve reklam yapımları için profesyonel oyuncu kadrosu ve menajerlik hizmeti sunar.', siteUrl: 'https://example.com', applicationsOpen: '1', phone: '0212 000 00 00', email: 'info@example.com', address: 'İstanbul', instagramHandle: '@nar', instagramUrl: 'https://instagram.com/nar', aboutAgency: 'Ajans metni', aboutVision: 'Vizyon', aboutMission: 'Misyon', services: 'Hizmet A\nHizmet B', kvkkText: 'KVKK metni' } });
  ok(cs.status === 303, 'İçerik kaydedildi');
  const ip = await anon.get('/iletisim/'); const ap = await anon.get('/hakkimizda/');
  ok(ip.text.includes('0212 000 00 00') && ip.text.includes('info@example.com') && ap.text.includes('Hizmet B') && ap.text.includes('Ajans metni'), 'İletişim ve Hakkımızda sayfaları güncellendi');
  ok((await admin.post('/yonetim/icerik/', { form: { _csrf: csrfOf(admin), agencyName: '', siteUrl: 'javascript:1', kvkkText: 'x' } })).status === 400, 'Geçersiz içerik reddedilir');

  console.log('\n[13] Şifre değiştirme ve deneme sınırı');
  const cp = await admin.post('/yonetim/hesap/', { form: { _csrf: csrfOf(admin), current: 'yanlis', password: 'YeniSifre2027x', password2: 'YeniSifre2027x' } });
  ok(cp.status === 400, 'Mevcut şifre yanlışsa değiştirilmez');
  const other = new Client(); await login(other, 'yonetici@example.com', 'GucluSifre2026');
  ok((await admin.post('/yonetim/hesap/', { form: { _csrf: csrfOf(admin), current: 'GucluSifre2026', password: 'YeniSifre2027x', password2: 'YeniSifre2027x' } })).status === 303, 'Şifre değiştirildi');
  ok((await other.get('/yonetim/')).status === 303, 'Şifre değişince diğer oturumlar kapanır');
  ok((await login(new Client(), 'yonetici@example.com', 'GucluSifre2026')).status === 401 && (await login(new Client(), 'yonetici@example.com', 'YeniSifre2027x')).status === 303, 'Eski şifre geçersiz, yeni şifre geçerli');
  let last; for (let i = 0; i < 8; i++) last = await login(new Client(), 'brute@example.com', 'x' + i);
  ok(last.status === 429, 'Tekrarlı yanlış girişte hız sınırı (429)');

  console.log('\n[14] Rol / izin altyapısı');
  const uid = await auth.createUser({ email: 'izleyici@example.com', name: 'İzleyici', password: 'IzleyiciSifre123', role: 'viewer' });
  const viewer = new Client(); await login(viewer, 'izleyici@example.com', 'IzleyiciSifre123');
  ok((await viewer.get('/yonetim/oyuncular/')).status === 200, 'İzleyici listeleri görebilir');
  ok((await viewer.get('/yonetim/oyuncular/yeni')).status === 403, 'İzleyici oyuncu ekleyemez (sunucu tarafı 403)');
  ok((await viewer.get('/yonetim/icerik/')).status === 403 && (await viewer.get('/yonetim/log/')).status === 403, 'İzleyici içerik/log sayfalarına giremez');
  ok((await viewer.post(`/yonetim/oyuncular/${pid}/sil`, { form: { _csrf: csrfOf(viewer) } })).status === 403 && !!db.prepare('SELECT 1 FROM players WHERE id = ?').get(pid), 'İzleyici oyuncu silemez');

  console.log('\n[15] Oyuncu silme ve kalıcılık');
  const files = db.prepare('SELECT file, thumb FROM player_photos WHERE player_id = ?').all(pid).flatMap((r) => [r.file, r.thumb]);
  const cvf = db.prepare('SELECT cv_file FROM players WHERE id = ?').get(pid).cv_file;
  ok((await admin.post(`/yonetim/oyuncular/${pid}/sil`, { form: { _csrf: csrfOf(admin) } })).status === 303, 'Oyuncu silindi');
  ok(!db.prepare('SELECT 1 FROM players WHERE id = ?').get(pid) && db.prepare('SELECT COUNT(*) n FROM player_photos WHERE player_id = ?').get(pid).n === 0 && db.prepare('SELECT COUNT(*) n FROM player_items WHERE player_id = ?').get(pid).n === 0, 'Oyuncu + fotoğraf + kalem kayıtları ilişkili şekilde silindi');
  ok(files.every((f) => !fs.existsSync(path.join(config.UPLOAD_DIR, f))) && (!cvf || !fs.existsSync(path.join(config.UPLOAD_DIR, cvf))), 'Oyuncunun tüm dosyaları diskten silindi');
  ok((await anon.get('/oyuncular/ece-yildiz/')).status === 404, 'Silinen profil 404');
  // Kalıcılık: yeni bağlantıyla dosyayı baştan oku
  const { DatabaseSync } = require('node:sqlite');
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const fresh = new DatabaseSync(config.DB_FILE);
  ok(fresh.prepare('SELECT COUNT(*) n FROM users').get().n === 2 && fresh.prepare('SELECT COUNT(*) n FROM applications').get().n === 1 && fresh.prepare("SELECT COUNT(*) n FROM players WHERE slug LIKE 'mert%'").get().n === 1, 'Veriler diskteki SQLite dosyasında kalıcı (yeniden bağlanınca okunuyor)');
  fresh.close();
  ok(db.prepare('SELECT COUNT(*) n FROM audit_log').get().n > 10, 'İşlem kayıtları (audit log) tutuluyor');
  ok((await admin.get('/yonetim/log/')).text.includes('oyuncu silindi'), 'İşlem kayıtları panelde görünüyor');

  console.log('\n[16] Yedekleme');
  const { execFileSync } = require('child_process');
  const out = execFileSync(process.execPath, ['--no-warnings', path.join(__dirname, '..', 'scripts', 'backup.js')], { env: { ...process.env }, encoding: 'utf8' });
  const bdir = fs.readdirSync(config.BACKUP_DIR)[0];
  ok(bdir && fs.existsSync(path.join(config.BACKUP_DIR, bdir, 'nar.sqlite')) && fs.statSync(path.join(config.BACKUP_DIR, bdir, 'nar.sqlite')).size > 1000, 'Yedek alındı (tutarlı veritabanı kopyası)', out);


  console.log('\n[17] SEO / Google altyapısı');
  const http = require('http');
  const rawGet = (u, h = {}) => new Promise((res2, rej) => http.get(base + u, { headers: h }, (r) => { const ch = []; r.on('data', (c) => ch.push(c)); r.on('end', () => res2({ status: r.statusCode, headers: r.headers, buf: Buffer.concat(ch) })); }).on('error', rej));
  const jsonld = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
  const meta = (html, name, attr = 'name') => (new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`).exec(html) || [])[1];
  const unesc = (x) => (x || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  // Alan adı: [12]'de https://example.com girildi (yalnızca test veritabanında)
  const mk = async (fields, n = 1) => j(await adminSavePlayer(admin, { first_name: 'Seo', last_name: 'Deneme', gender: 'Erkek', status: 'published', publish_consent: '1', birth_date: '1990-01-01', height_cm: '180', contact_phone: '0555 999 88 77', contact_email: 'seo.gizli@example.com', contact_notes: 'GIZLI-SEO-NOT', ...fields }, n));
  const p1 = await mk({ tagline: 'Sahne ve ekran oyuncusu' });
  const p2 = await mk({ first_name: 'Gizli', last_name: 'Taslak', status: 'draft' });
  const p3 = await mk({ first_name: 'Gizlenmis', last_name: 'Oyuncu', status: 'hidden' });
  ok(p1.ok && p2.ok && p3.ok, 'SEO test oyuncuları oluşturuldu');
  const slug1 = db.prepare('SELECT slug FROM players WHERE id = ?').get(p1.id).slug;
  let sm = (await anon.get('/sitemap.xml'));
  ok(sm.status === 200 && /application\/xml/.test(sm.headers.get('content-type')), 'sitemap.xml üretiliyor (alan adı girilince)');
  ok(sm.text.includes('<loc>https://example.com/</loc>') && sm.text.includes('<loc>https://example.com/oyuncularimiz/</loc>') && sm.text.includes('<loc>https://example.com/hakkimizda/</loc>') && sm.text.includes('<loc>https://example.com/iletisim/</loc>') && sm.text.includes('<loc>https://example.com/basvuru/</loc>'), 'Sitemap tüm ana sayfaları içerir');
  ok(sm.text.includes(`<loc>https://example.com/oyuncular/${slug1}/</loc>`), 'Yayındaki oyuncu profili sitemap\'e otomatik eklendi');
  ok(!sm.text.includes('gizli-taslak') && !sm.text.includes('gizlenmis-oyuncu'), 'Taslak ve gizli profiller sitemap\'te YOK');
  ok(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(sm.text) && sm.text.includes('<image:loc>https://example.com/medya/foto/'), 'Sitemap lastmod ve görsel (image:image) bilgisi içerir');
  ok(!/GIZLI-SEO|seo\.gizli|0555 999|1990-01-01|tesekkurler|yonetim/.test(sm.text), 'Sitemap\'te özel bilgi / yönetim / teşekkür adresi yok');
  ok(sm.text.startsWith('<?xml') && (sm.text.match(/<url>/g) || []).length === (sm.text.match(/<\/url>/g) || []).length, 'Sitemap XML yapısı tutarlı');
  const before = (sm.text.match(/<url>/g) || []).length;
  const p4 = await mk({ first_name: 'Yeni', last_name: 'Profil', tagline: 'Yeni eklendi' });
  sm = await anon.get('/sitemap.xml');
  ok((sm.text.match(/<url>/g) || []).length === before + 1 && sm.text.includes('/oyuncular/yeni-profil/'), 'Panelden eklenen yeni oyuncu otomatik olarak sitemap\'e girdi');
  await admin.post(`/yonetim/oyuncular/${p4.id}/durum`, { form: { _csrf: csrfOf(admin), durum: 'hidden' } });
  ok(!(await anon.get('/sitemap.xml')).text.includes('/oyuncular/yeni-profil/'), 'Gizlenen profil sitemap\'ten çıktı');
  const robots = (await anon.get('/robots.txt')).text;
  ok(robots.includes('Sitemap: https://example.com/sitemap.xml') && /Disallow: \/yonetim\//.test(robots) && /Disallow: \/medya\/cv\//.test(robots) && !/Disallow:\s*\/\s*$/m.test(robots) && !/Disallow: \/medya\/?\s*$/m.test(robots), 'robots.txt: Sitemap + yönetim/CV engelli; site ve görseller taranabilir');

  // Sayfa başlıkları / açıklamaları
  const pages = { '/': 'home', '/oyuncularimiz/': 'players', '/hakkimizda/': 'about', '/iletisim/': 'contact', '/basvuru/': 'apply', [`/oyuncular/${slug1}/`]: 'player' };
  const titles = new Set();
  for (const [u, key] of Object.entries(pages)) {
    const r = await anon.get(u); const t = unesc((/<title>(.*?)<\/title>/.exec(r.text) || [])[1]); const d = unesc(meta(r.text, 'description'));
    titles.add(t);
    ok(t.length >= 20 && t.length <= 70 && d.length >= 70 && d.length <= 160, `${key}: başlık (${t.length}) ve açıklama (${d.length}) uygun uzunlukta`, `${t} | ${d}`);
    ok((/rel="canonical" href="https:\/\/example\.com([^"]*)"/.exec(r.text) || [])[1] === u && meta(r.text, 'og:url', 'property') === 'https://example.com' + u, `${key}: canonical ve og:url doğru`);
    ok(/index, follow/.test(meta(r.text, 'robots')) && !r.headers.get('x-robots-tag'), `${key}: indekslemeye açık (noindex yok)`);
    ok(meta(r.text, 'og:image', 'property') && meta(r.text, 'og:image', 'property').startsWith('https://example.com/') && meta(r.text, 'twitter:card') === 'summary_large_image' && meta(r.text, 'og:title', 'property') && meta(r.text, 'og:description', 'property') && meta(r.text, 'twitter:image'), `${key}: Open Graph + Twitter kartı etiketleri tam`);
    let blocks; try { blocks = jsonld(r.text); } catch { blocks = null; }
    ok(blocks && (blocks.length >= 1 || key === 'apply') && blocks.every((b) => b['@context'] === 'https://schema.org'), `${key}: Schema.org JSON-LD geçerli JSON`);
  }
  ok(titles.size === Object.keys(pages).length, 'Tüm sayfaların başlıkları birbirinden farklı');
  const homeLd = jsonld((await anon.get('/')).text);
  ok(homeLd.some((b) => b['@type'] === 'Organization' && b.name === 'NAR CASTING & MENAJERLİK' && b.logo) && homeLd.some((b) => b['@type'] === 'WebSite'), 'Ana sayfa: Organization (logo) + WebSite şeması');
  const pg = await anon.get(`/oyuncular/${slug1}/`); const pld = jsonld(pg.text);
  const profile = pld.find((b) => b['@type'] === 'ProfilePage');
  ok(profile && profile.mainEntity['@type'] === 'Person' && profile.mainEntity.height.value === 180 && pld.some((b) => b['@type'] === 'BreadcrumbList'), 'Oyuncu sayfası: ProfilePage > Person + BreadcrumbList');
  ok(!/GIZLI-SEO|seo\.gizli|0555 999|1990|birthDate|telephone|email/.test(JSON.stringify(profile)) && !/GIZLI-SEO|seo\.gizli|0555 999|1990-01-01/.test(pg.text), 'Oyuncu şemasında/sayfasında doğum tarihi, telefon, e-posta, not YOK');
  ok(/\/medya\/foto\/\d+$/.test(meta(pg.text, 'og:image', 'property')) && meta(pg.text, 'og:type', 'property') === 'profile', 'Oyuncu paylaşım görseli = kendi kapak fotoğrafı (og:type profile)');
  const og = await rawGet('/images/og-default.png');
  ok(og.status === 200 && og.headers['content-type'] === 'image/png' && og.buf.readUInt32BE(16) === 1200 && og.buf.readUInt32BE(20) === 630, 'Varsayılan paylaşım görseli 1200×630 PNG olarak sunuluyor');
  ok((await rawGet('/site.webmanifest')).status === 200 && (await rawGet('/apple-touch-icon.png')).status === 200 && (await rawGet('/favicon-48.png')).status === 200, 'Manifest ve favicon/ikonlar sunuluyor');

  // Oyuncuya özel SEO başlığı, açıklaması, URL
  const ed = j(await adminSavePlayer(admin, { id: String(p1.id), first_name: 'Seo', last_name: 'Deneme', gender: 'Erkek', status: 'published', publish_consent: '1', seo_title: 'Özel Başlık Seo Deneme Oyuncu', seo_description: 'Elle yazılmış özel Google açıklaması: Seo Deneme profesyonel oyuncu profili ve özgeçmişi burada.', slug: 'seo-deneme-ozel' }, 0, [], [{ id: db.prepare('SELECT id FROM player_photos WHERE player_id = ?').get(p1.id).id }]));
  ok(ed.ok, 'Oyuncu SEO alanları ve profil adresi kaydedildi', JSON.stringify(ed));
  const np1 = await anon.get('/oyuncular/seo-deneme-ozel/');
  ok(np1.status === 200 && unesc((/<title>(.*?)<\/title>/.exec(np1.text) || [])[1]) === 'Özel Başlık Seo Deneme Oyuncu' && np1.text.includes('Elle yazılmış özel Google açıklaması'), 'Oyuncuya özel SEO başlığı/açıklaması sayfada kullanılıyor');
  const old = await anon.get(`/oyuncular/${slug1}/`);
  ok(old.status === 301 && old.location === '/oyuncular/seo-deneme-ozel/', 'Eski profil adresi yeni adrese 301 ile yönleniyor');
  ok((await anon.get('/sitemap.xml')).text.includes('/oyuncular/seo-deneme-ozel/') && !(await anon.get('/sitemap.xml')).text.includes(`/oyuncular/${slug1}/`), 'Sitemap yeni adresi içeriyor');
  const dup = await adminSavePlayer(admin, { id: String(p1.id), first_name: 'Seo', last_name: 'Deneme', status: 'published', slug: 'yeni-profil' }, 0, [], [{ id: db.prepare('SELECT id FROM player_photos WHERE player_id = ?').get(p1.id).id }]);
  ok(dup.status === 400 && j(dup).errors.join(' ').includes('kullanılıyor'), 'Başka oyuncunun adresi alınamaz');
  const badSlug = await adminSavePlayer(admin, { id: String(p1.id), first_name: 'Seo', last_name: 'Deneme', status: 'published', slug: 'Gecersiz Adres!' }, 0, [], [{ id: db.prepare('SELECT id FROM player_photos WHERE player_id = ?').get(p1.id).id }]);
  ok(badSlug.status === 400, 'Geçersiz profil adresi reddedilir');

  // Arama motorundan gizlenmesi gerekenler
  for (const u of ['/yonetim/giris', '/yonetim/', '/yonetim/oyuncular/', '/yonetim/seo/']) {
    const r = await admin.get(u); ok(/noindex/.test(r.headers.get('x-robots-tag') || ''), `${u}: X-Robots-Tag noindex`);
  }
  const lg = await anon.get('/yonetim/giris'); ok(/noindex/.test(lg.headers.get('x-robots-tag') || '') && /noindex/.test(lg.text), 'Giriş sayfası: header + meta noindex');
  ok(/noindex/.test(meta((await anon.get('/tesekkurler/basvuru/')).text, 'robots')), 'Teşekkür sayfaları noindex');
  const cvPlayer = j(await adminSavePlayer(admin, { first_name: 'Cv', last_name: 'Sahibi', status: 'published' }, 1, [{ field: 'cv', name: 'c.pdf', type: 'application/pdf', data: PDF }]));
  const cvr = await anon.get('/medya/cv/' + cvPlayer.id);
  ok(cvr.status === 200 && /noindex/.test(cvr.headers.get('x-robots-tag') || ''), 'CV PDF dosyaları noindex (kişisel veri Google\'a girmez)');
  const phId = db.prepare('SELECT id FROM player_photos WHERE player_id = ?').get(cvPlayer.id).id;
  ok(!/noindex/.test((await anon.get('/medya/foto/' + phId)).headers.get('x-robots-tag') || ''), 'Yayındaki oyuncu fotoğrafları görsel aramaya açık');

  // Search Console
  const gs = (f2) => admin.post('/yonetim/seo/', { form: { _csrf: csrfOf(admin), ...f2 } });
  ok((await gs({ gscMetaToken: 'kısa<script>', gscFileName: '' })).status === 400, 'Geçersiz doğrulama kodu reddedilir (enjeksiyon yok)');
  ok((await gs({ gscMetaToken: '', gscFileName: '../../etc/passwd' })).status === 400, 'Geçersiz doğrulama dosya adı reddedilir');
  ok((await gs({ gscMetaToken: 'AbCdEf0123456789_-AbCdEf0123456789', gscFileName: 'google0123456789abcdef.html' })).status === 303, 'Search Console doğrulama bilgisi kaydedildi');
  ok((await anon.get('/')).text.includes('<meta name="google-site-verification" content="AbCdEf0123456789_-AbCdEf0123456789">'), 'Doğrulama meta etiketi sayfa <head> içinde');
  const gf = await anon.get('/google0123456789abcdef.html');
  ok(gf.status === 200 && gf.text === 'google-site-verification: google0123456789abcdef.html', 'Doğrulama HTML dosyası köke servis ediliyor');
  ok((await anon.get('/google9999999999.html')).status === 404, 'Tanımsız doğrulama dosyası 404');
  const seoPg = await admin.get('/yonetim/seo/');
  ok(seoPg.status === 200 && seoPg.text.includes('Durum kontrolü') && seoPg.text.includes('sitemap.xml') && seoPg.text.includes('Site Haritaları'), 'Panelde SEO & Google sayfası (durum + adım adım yönergeler)');
  ok((await viewer.get('/yonetim/seo/')).status === 403, 'İzleyici rolü SEO ayarlarına erişemez');
  ok((await admin.post('/yonetim/icerik/', { form: { _csrf: csrfOf(admin), agencyName: 'NAR CASTING & MENAJERLİK', siteUrl: 'http://localhost:3000', kvkkText: 'x', applicationsOpen: '1' } })).status === 400, 'localhost adresi alan adı olarak kabul edilmez');

  // Performans
  const gzHome = await rawGet('/', { 'Accept-Encoding': 'gzip' }), plainHome = await rawGet('/', {});
  ok(gzHome.headers['content-encoding'] === 'gzip' && gzHome.buf.length < plainHome.buf.length * 0.6, `HTML gzip sıkıştırılıyor (${plainHome.buf.length} → ${gzHome.buf.length} bayt)`);
  const gzCss = await rawGet('/css/style.css', { 'Accept-Encoding': 'gzip' });
  ok(gzCss.headers['content-encoding'] === 'gzip' && /max-age=\d+/.test(gzCss.headers['cache-control']) && !!gzCss.headers.etag, 'CSS gzip + önbellek başlıkları + ETag');
  const et = await rawGet('/css/style.css', { 'If-None-Match': gzCss.headers.etag });
  ok(et.status === 304, 'ETag ile 304 (tekrar indirme yok)');
  ok(/max-age=604800/.test((await rawGet('/images/og-default.png')).headers['cache-control']), 'Görseller 7 gün önbelleğe alınır');


  console.log('\n[Aşama 4] Yeni nesil ana sayfa');
  const homeBefore = (await anon.get('/')).text;
  ok(!homeBefore.includes('id="projeler"') && !homeBefore.includes('id="ortaklar"'), 'Gerçek referans/ortak girilmedikçe bu bölümler HİÇ görünmüyor (örnek içerik yok)');
  const nehir = await adminSavePlayer(admin, { first_name: 'Nehir', last_name: 'Ay', gender: 'Kadın', age_range: '22-26', status: 'published', publish_consent: '1', city: 'Ankara', is_featured: '1', is_new: '1', contact_notes: 'GIZLI-NOT-4' });
  ok(nehir.status === 200, 'Şehir/öne çıkar/yeni yüz alanlarıyla oyuncu kaydedildi');
  const homeNew = (await anon.get('/')).text;
  ok(homeNew.includes('id="oyuncular"') && homeNew.includes('roster__row') && homeNew.includes('Ankara'), 'Kadro listesinde oyuncu ve şehri görünüyor');
  ok(homeNew.includes('data-new="1"') && homeNew.includes('Yeni yüz') && homeNew.includes('data-filter="kadin"'), 'Yeni yüz rozeti ve kadın/erkek/yeni yüz filtreleri var');
  ok(homeNew.includes('id="one-cikanlar"') && homeNew.includes('hero__slides') && homeNew.includes('hero__slide'), 'Öne çıkanlar bölümü ve yeni yüz hero slaytı oluştu');
  ok(!homeNew.includes('GIZLI-NOT-4'), 'Ana sayfada özel notlar yok');
  ok((homeNew.match(/class="hero__slide/g) || []).length >= 1 && !/hero__slide[^>]*>\s*<img[^>]*ece/i.test(homeNew), 'Hero slaytında yalnızca yeni yüz oyuncular var');
  const rowNew = db.prepare("SELECT city, is_featured, is_new FROM players WHERE first_name = 'Nehir'").get();
  ok(rowNew.city === 'Ankara' && rowNew.is_featured === 1 && rowNew.is_new === 1, 'Yeni alanlar veritabanında (migration v3)');
  const baseContent = { _csrf: csrfOf(admin), agencyName: 'NAR CASTING & MENAJERLİK', siteUrl: 'https://example.com', kvkkText: 'KVKK', applicationsOpen: '1', services: 'A' };
  ok((await admin.post('/yonetim/icerik/', { form: { ...baseContent, tiktokUrl: 'javascript:alert(1)' } })).status === 400, 'Geçersiz sosyal medya bağlantısı reddedilir');
  const saveC = await admin.post('/yonetim/icerik/', { form: { ...baseContent, tiktokUrl: 'https://tiktok.com/@nar', facebookUrl: 'https://facebook.com/nar', xUrl: 'https://x.com/nar', projects: 'Test Dizi | Test Yapım | 2025\nTest Reklam | Test Marka | 2026', partners: 'Ortak Bir\nOrtak İki', phone: '0212 111 11 11', address: 'Test Mah. İstanbul' } });
  ok(saveC.status === 303, 'Projeler, ortaklar ve sosyal bağlantılar kaydedildi');
  const homeFull = (await anon.get('/')).text;
  ok(homeFull.includes('id="projeler"') && homeFull.includes('Test Dizi') && homeFull.includes('Test Yapım') && homeFull.includes('2026'), 'Girilen projeler ana sayfada görünüyor');
  ok(homeFull.includes('id="ortaklar"') && homeFull.includes('Ortak İki'), 'Girilen iş ortakları ana sayfada görünüyor');
  ok(homeFull.includes('TikTok') && homeFull.includes('Facebook') && homeFull.includes('footer__addr') && homeFull.includes('tel:'), 'Alt bilgide sosyal bağlantılar, adres ve telefon');
  ok(homeFull.includes('class="progress"') && (await anon.get('/js/main.js')).text.includes('roster__row'), 'İlerleme çubuğu ve kadro filtresi betiği yayında');
  const sm4 = (await anon.get('/sitemap.xml')).text;
  ok(sm4.includes('nehir-ay'), 'Yeni oyuncu otomatik sitemap\'te');

  console.log('\n[Aşama 5A] Filtreler, seçki, proje talebi, başvuru yönetimi');
  const pg5 = (await anon.get('/oyuncularimiz/')).text;
  ok(pg5.includes('data-amin="22"') && pg5.includes('data-amax="26"') && pg5.includes('data-city="Ankara"') && pg5.includes('data-gender="Kadın"'), 'Oyuncu kartları filtre verilerini taşıyor');
  ok(pg5.includes('data-shortlist="nehir-ay"') && pg5.includes('/js/filters.js'), 'Kartta seçki düğmesi ve filtre betiği var');
  ok(!pg5.includes('GIZLI-NOT-4') && !/birth|doğum/i.test(pg5.replace(/doğum günü/gi, '')), 'Filtre verilerinde özel bilgi (doğum tarihi/not) yok');
  ok((await anon.get('/js/filters.js')).status === 200 && (await anon.get('/js/shortlist.js')).status === 200, 'Filtre ve seçki betikleri yayında');
  const sk5 = (await anon.get('/seckim/?o=nehir-ay,yok-boyle-biri,%3Cscript%3Ealert(1)%3C/script%3E')).text;
  ok(sk5.includes('Nehir') && sk5.includes('seckim__item') && !sk5.includes('<script>alert') && !sk5.includes('yok-boyle-biri'), 'Seçki sayfası yalnızca yayındaki oyuncuyu gösterir, geçersiz girdiyi yok sayar');
  ok(sk5.includes('noindex') && !sk5.includes('GIZLI-NOT-4'), 'Seçki sayfası noindex ve özel bilgi içermez');
  const skRes = await anon.get('/seckim/?o=nehir-ay');
  ok(/no-store/.test(skRes.headers.get('cache-control') || ''), 'Seçki sayfası önbelleğe alınmaz');
  const emptySk = (await anon.get('/seckim/')).text;
  ok(emptySk.includes('henüz boş'), 'Boş seçki mesajı');
  ok((await anon.get('/robots.txt')).text.includes('Disallow: /seckim/'), 'robots.txt seçki sayfasını dışarıda tutar');
  const rq5 = (await anon.get('/proje-talebi/?o=nehir-ay')).text;
  ok(rq5.includes('Aranan roller') && rq5.includes('name="o" value="nehir-ay"') && rq5.includes('Nehir Ay'), 'Proje talebi formu seçkideki oyuncuyu taşır');
  const rtok = auth.formToken('request'); await sleep(3200);
  const reqForm = (over = {}) => ({ _t: rtok, name: 'Ali Yapımcı', company: 'Test Yapım', email: 'ali@example.com', phone: '0532 111 22 33', project_type: 'Dizi', project_title: 'Deneme', roles: 'Genç kadın, 22-26 yaş', description: 'Açıklama', shoot_start: '2027-03-01', budget: 'Görüşülür', o: 'nehir-ay', consent: '1', ...over });
  ok((await anon.post('/proje-talebi/', { form: reqForm({ consent: '' }) })).status === 400, 'KVKK onayı olmadan proje talebi alınmaz');
  ok((await anon.post('/proje-talebi/', { form: reqForm({ email: 'gecersiz' }) })).status === 400, 'Geçersiz e-postalı talep reddedilir');
  ok((await anon.post('/proje-talebi/', { form: reqForm({ website: 'spam' }) })).status === 400, 'Honeypot dolu talep reddedilir');
  ok((await anon.post('/proje-talebi/', { form: reqForm({ roles: '' }) })).status === 400, 'Rol belirtilmeyen talep reddedilir');
  const rOk = await anon.post('/proje-talebi/', { form: reqForm() });
  ok(rOk.status === 303 && /tesekkurler\/proje/.test(rOk.location || ''), 'Geçerli proje talebi kabul edilir');
  const prow = db.prepare('SELECT * FROM project_requests ORDER BY id DESC LIMIT 1').get();
  ok(prow && prow.shortlist === 'Nehir Ay' && prow.status === 'new' && prow.project_type === 'Dizi', 'Talep, seçki oyuncu adlarıyla ve "yeni" durumuyla kaydedildi (migration v4)');
  const rl5 = (await admin.get('/yonetim/proje-talepleri/')).text;
  ok(rl5.includes('Ali Yapımcı') && rl5.includes('Test Yapım'), 'Yönetimde proje talepleri listelenir');
  const rd5 = (await admin.get('/yonetim/proje-talepleri/' + prow.id)).text;
  ok(rd5.includes('Genç kadın') && rd5.includes('Nehir Ay') && rd5.includes('ali@example.com'), 'Talep ayrıntısı rolleri, seçkiyi ve iletişimi gösterir');
  ok((await anon.get('/yonetim/proje-talepleri/')).status !== 200, 'Proje talepleri giriş yapmadan görülemez');
  const rs5 = await admin.post('/yonetim/proje-talepleri/' + prow.id + '/durum', { form: { _csrf: csrfOf(admin), durum: 'offered', note: 'Teklif gönderildi' } });
  ok(rs5.status === 303 && db.prepare('SELECT status, admin_note FROM project_requests WHERE id = ?').get(prow.id).status === 'offered', 'Talep durumu ve notu güncellenir');
  ok((await admin.post('/yonetim/proje-talepleri/' + prow.id + '/durum', { form: { _csrf: csrfOf(admin), durum: 'saçma' } })).status === 400, 'Geçersiz durum reddedilir');
  const appRow = db.prepare('SELECT id FROM applications ORDER BY id LIMIT 1').get();
  if (appRow) {
    const nt5 = await admin.post('/yonetim/basvurular/' + appRow.id + '/not', { form: { _csrf: csrfOf(admin), note: 'İlk görüşme yapıldı' } });
    ok(nt5.status === 303 && db.prepare('SELECT COUNT(*) n FROM application_notes WHERE application_id = ?').get(appRow.id).n >= 1, 'Başvuruya tarihçeli not eklenir');
    const ad5 = (await admin.get('/yonetim/basvurular/' + appRow.id)).text;
    ok(ad5.includes('Not geçmişi') && ad5.includes('İlk görüşme yapıldı') && ad5.includes('Görüşüldü olarak işaretle'), 'Başvuru ayrıntısında not geçmişi ve "Görüşüldü" durumu var');
  } else ok(false, 'Test için başvuru bulunamadı');
  ok((await anon.get('/sitemap.xml')).text.includes('/proje-talebi/'), 'Proje talebi sayfası sitemap\'te');

  console.log('\n[Aşama 5B] Zamanlı yayın, haberler, WhatsApp, showreel, hero ayarı');
  const bc = { _csrf: csrfOf(admin), agencyName: 'NAR CASTING & MENAJERLİK', siteUrl: 'https://example.com', kvkkText: 'KVKK', applicationsOpen: '1', services: 'A' };
  ok((await admin.post('/yonetim/icerik/', { form: { ...bc, whatsapp: '123' } })).status === 400, 'Geçersiz WhatsApp numarası reddedilir');
  ok((await admin.post('/yonetim/icerik/', { form: { ...bc, showreelUrl: 'https://evil.example/video' } })).status === 400, 'YouTube/Vimeo dışı showreel bağlantısı reddedilir');
  ok(!(await anon.get('/')).text.includes('class="wa"') && !(await anon.get('/')).text.includes('id="showreel"'), 'Numara/video girilmedikçe WhatsApp düğmesi ve showreel bölümü görünmez');
  const c5 = await admin.post('/yonetim/icerik/', { form: { ...bc, whatsapp: '0532 111 22 33', showreelUrl: 'https://youtu.be/dQw4w9WgXcQ', heroInterval: '4', heroMax: '2', heroOrder: 'newest' } });
  ok(c5.status === 303, 'WhatsApp, showreel ve hero ayarları kaydedildi');
  const h5 = (await anon.get('/')).text;
  ok(h5.includes('https://wa.me/905321112233') && h5.includes('class="wa"'), 'WhatsApp düğmesi doğru numarayla görünür (905321112233)');
  ok(h5.includes('id="showreel"') && h5.includes('youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'Ana sayfada showreel bölümü gömülü videoyla görünür');
  ok(h5.includes('data-interval="4000"') && (h5.match(/class="hero__slide/g) || []).length <= 2, 'Hero geçiş süresi ve en çok slayt sayısı ayarlardan geliyor');
  // zamanlı yayın
  const future = '2099-01-01T10:00';
  const noCons5 = await adminSavePlayer(admin, { first_name: 'Zeynep', last_name: 'Plan', gender: 'Kadın', age_range: '20-25', status: 'draft', publish_at: future });
  ok(noCons5.status === 400, 'Yayın izni olmadan zamanlı yayın reddedilir');
  const sch = await adminSavePlayer(admin, { first_name: 'Zeynep', last_name: 'Plan', gender: 'Kadın', age_range: '20-25', status: 'draft', publish_consent: '1', publish_at: future });
  ok(sch.status === 200, 'Zamanlı yayınlı taslak profil kaydedildi');
  const zr = db.prepare("SELECT id, status, publish_at FROM players WHERE first_name = 'Zeynep'").get();
  ok(zr.status === 'draft' && zr.publish_at === '2099-01-01 07:00:00', 'Tarih Türkiye saatinden UTC\'ye çevrilerek saklanır (10:00 → 07:00 UTC)');
  ok(!(await anon.get('/oyuncularimiz/')).text.includes('Zeynep'), 'Zamanı gelmemiş profil sitede görünmez');
  db.prepare("UPDATE players SET publish_at = '2020-01-01 00:00:00' WHERE id = ?").run(zr.id);
  ok((await anon.get('/oyuncularimiz/')).text.includes('Zeynep'), 'Zamanı gelen profil kendiliğinden yayına girer');
  ok(db.prepare('SELECT status, publish_at FROM players WHERE id = ?').get(zr.id).status === 'published', 'Yayına girince durum "published" olur');
  const form5 = (await admin.get('/yonetim/oyuncular/' + zr.id)).text;
  ok(form5.includes('name="publish_at"'), 'Oyuncu formunda otomatik yayın tarihi alanı var');
  // haberler
  ok(!(await anon.get('/')).text.includes('href="/haberler/"'), 'Yayında haber yokken menüde "Haberler" görünmez');
  const pf = (over = {}) => ({ _csrf: csrfOf(admin), title: 'Yeni yüzler katıldı', excerpt: 'Kadroya yeni isimler.', body: 'İlk paragraf <script>alert(1)</script>\n\nİkinci paragraf burada devam ediyor.', status: 'draft', ...over });
  ok((await admin.post('/yonetim/haberler/kaydet', { form: pf({ title: '' }) })).status === 400, 'Başlıksız haber kaydedilmez');
  const pc = await admin.post('/yonetim/haberler/kaydet', { form: pf() });
  ok(pc.status === 303, 'Taslak haber kaydedildi');
  const prow5 = db.prepare('SELECT * FROM posts ORDER BY id DESC LIMIT 1').get();
  ok((await anon.get('/haberler/' + prow5.slug + '/')).status === 404 && !(await anon.get('/haberler/')).text.includes('Yeni yüzler katıldı'), 'Taslak haber herkese açık değil');
  ok((await admin.post('/yonetim/haberler/kaydet', { form: pf({ id: prow5.id, status: 'published' }) })).status === 303, 'Haber yayınlandı');
  const pl5 = (await anon.get('/haberler/')).text, pd5 = (await anon.get('/haberler/' + prow5.slug + '/')).text;
  ok(pl5.includes('Yeni yüzler katıldı') && pl5.includes('Kadroya yeni isimler.'), 'Haber listesinde görünür');
  ok(pd5.includes('İkinci paragraf') && (pd5.match(/<p>/g) || []).length >= 2 && !pd5.includes('<script>alert') && pd5.includes('&lt;script&gt;'), 'Haber metni paragraflara bölünür, HTML kaçırılır (script çalışmaz)');
  ok(pd5.includes('"@type":"Article"') && (await anon.get('/')).text.includes('href="/haberler/"'), 'Haber için Article yapılandırılmış verisi ve menü bağlantısı var');
  ok((await anon.get('/sitemap.xml')).text.includes('/haberler/' + prow5.slug + '/'), 'Yayındaki haber sitemap\'e girer');
  ok((await admin.get('/yonetim/haberler/')).text.includes('Yeni yüzler katıldı') && (await anon.get('/yonetim/haberler/')).status !== 200, 'Yönetimde haberler listelenir, girişsiz erişilemez');
  ok((await admin.post('/yonetim/haberler/' + prow5.id + '/sil', { form: { _csrf: csrfOf(admin) } })).status === 303 && (await anon.get('/haberler/' + prow5.slug + '/')).status === 404, 'Haber silinir');

  console.log('\n[Telefon] Yönetim paneli telefonda kapalı');
  const IPH = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' };
  const AND = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' };
  const ipLogin = await anon.req('GET', '/yonetim/giris', { headers: IPH });
  ok(ipLogin.status === 403 && ipLogin.text.includes('Yalnızca bilgisayardan') && !ipLogin.text.includes('name="password"'), 'iPhone: giriş sayfası açılmaz, bilgilendirme gösterilir');
  ok((await anon.req('GET', '/yonetim/', { headers: AND })).status === 403, 'Android telefon: yönetim paneli açılmaz');
  ok((await admin.req('GET', '/yonetim/', { headers: IPH })).status === 403, 'Giriş yapılmış oturum bile telefonda panele giremez');
  ok((await anon.req('POST', '/yonetim/giris', { headers: IPH, form: { email: 'a@b.c', password: 'x' } })).status === 403, 'Telefondan giriş denemesi (POST) reddedilir');
  ok((await anon.req('GET', '/yonetim/giris', { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120' } })).status === 200, 'Bilgisayar tarayıcısında giriş sayfası normal açılır');
  ok((await anon.req('GET', '/', { headers: IPH })).status === 200, 'Herkese açık site telefonda normal açılır');
  ok((await anon.get('/oyuncularimiz/')).text.includes('data-pfilter-toggle'), 'Telefonda açılır/kapanır filtre düğmesi var');

  console.log(`\nSonuç: ${passed} geçti, ${failed} başarısız`);
  if (failed) console.log('Başarısızlar:\n - ' + failures.join('\n - '));
  server.close();
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('TEST HATASI', e); process.exit(2); });
