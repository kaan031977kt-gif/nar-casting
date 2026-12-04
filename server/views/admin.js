// Yönetim paneli şablonları. Satır içi script/stil yok (CSP uyumlu); etkileşim /js/admin.js içinde.
const { esc, nl2br, fmtDateTime, fmtDate, ageFromBirth } = require('../util');
const { can, ROLES } = require('../auth');

const FLASH = {
  kaydedildi: ['ok', 'Değişiklikler kaydedildi.'],
  silindi: ['ok', 'Kayıt silindi.'],
  durum: ['ok', 'Durum güncellendi.'],
  sifre: ['ok', 'Şifreniz güncellendi. Diğer oturumlar kapatıldı.'],
  karar: ['ok', 'Karar kaydedildi.'],
  oyuncu: ['ok', 'Başvurudan taslak oyuncu profili oluşturuldu. Kontrol edip yayınlayabilirsiniz.'],
  hata: ['err', 'İşlem tamamlanamadı.'],
  izin: ['err', 'Bu işlem için yetkiniz yok.'],
};

const STATUS = { draft: ['Taslak', 'muted'], published: ['Yayında', 'ok'], hidden: ['Gizli', 'warn'] };
const APP_STATUS = { new: ['Yeni', 'info'], pending: ['Görüşüldü', 'warn'], accepted: ['Kadroya alındı', 'ok'], rejected: ['Red', 'err'] };
const REQ_STATUS = { new: ['Yeni', 'info'], reviewing: ['İncelemede', 'warn'], offered: ['Teklif verildi', 'ok'], closed: ['Kapandı', 'muted'] };
const badge = (map, k) => `<span class="badge badge--${map[k][1]}">${esc(map[k][0])}</span>`;

const MENU = [
  ['dash', '/yonetim/', 'Genel Bakış', 'dashboard.view'],
  ['players', '/yonetim/oyuncular/', 'Oyuncular', 'players.view'],
  ['apps', '/yonetim/basvurular/', 'Başvurular', 'applications.view'],
  ['reqs', '/yonetim/proje-talepleri/', 'Proje Talepleri', 'messages.view'],
  ['posts', '/yonetim/haberler/', 'Haberler', 'content.manage'],
  ['msgs', '/yonetim/mesajlar/', 'Mesajlar', 'messages.view'],
  ['content', '/yonetim/icerik/', 'Site İçeriği', 'content.manage'],
  ['seo', '/yonetim/seo/', 'SEO & Google', 'content.manage'],
  ['log', '/yonetim/log/', 'İşlem Kayıtları', '*'],
  ['account', '/yonetim/hesap/', 'Hesabım', 'dashboard.view'],
];

function shell({ title, body, bare }) {
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)} — Yönetim</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/css/admin.css">
<script src="/js/boot.js"></script>
<script src="/js/imgopt.js" defer></script>
<script src="/js/admin.js" defer></script>
</head>
<body class="${bare ? 'bare' : ''}">
${body}
</body>
</html>
`;
}

function layout({ cfg, user, csrf, active, title, body, flash, counts = {} }) {
  const f = flash && FLASH[flash];
  const menu = MENU.filter(([, , , perm]) => (perm === '*' ? user.role === 'admin' : can(user, perm)))
    .map(([key, href, label]) => {
      const n = key === 'apps' ? counts.newApps : key === 'msgs' ? counts.unread : key === 'reqs' ? counts.newReqs : 0;
      return `<li><a href="${href}"${key === active ? ' aria-current="page"' : ''}>${esc(label)}${n ? `<span class="pill">${n}</span>` : ''}</a></li>`;
    }).join('');
  return shell({
    title,
    body: `
<div class="app">
  <aside class="side" id="side">
    <div class="side__brand"><img class="brand__logo" src="/images/logo-mark.png" width="26" height="34" alt=""><span>${esc(cfg.agencyName)}</span><small>Yönetim Paneli</small></div>
    <nav aria-label="Yönetim menüsü"><ul>${menu}</ul></nav>
    <div class="side__foot"><a href="/" target="_blank" rel="noopener">Siteyi görüntüle ↗</a></div>
  </aside>
  <div class="scrim" data-side-close></div>
  <div class="main">
    <header class="top">
      <button class="top__menu" type="button" data-side-toggle aria-label="Menüyü aç/kapat"><span></span></button>
      <h1 class="top__title">${esc(title)}</h1>
      <div class="top__user">
        <span class="top__who"><strong>${esc(user.name || user.email)}</strong><small>${esc(ROLES[user.role] ? ROLES[user.role].label : user.role)}</small></span>
        <form method="post" action="/yonetim/cikis"><input type="hidden" name="_csrf" value="${esc(csrf)}"><button class="btn btn--ghost" type="submit">Çıkış</button></form>
      </div>
    </header>
    <main class="content">
      ${f ? `<div class="alert alert--${f[0]}" role="status">${esc(f[1])}</div>` : ''}
      ${body}
    </main>
  </div>
</div>`,
  });
}

// ---------- Giriş / kurulum
function loginPage({ cfg, token, error }) {
  return shell({
    title: 'Giriş',
    bare: true,
    body: `<div class="auth"><div class="auth__box">
  <p class="auth__brand"><img class="brand__logo" src="/images/logo-mark.png" width="26" height="34" alt="">${esc(cfg.agencyName)}</p>
  <h1>Yönetici girişi</h1>
  ${error ? `<div class="alert alert--err" role="alert">${esc(error)}</div>` : ''}
  <form method="post" action="/yonetim/giris" autocomplete="on">
    <input type="hidden" name="_t" value="${esc(token)}">
    <label class="f"><span>E-posta</span><input type="email" name="email" required autocomplete="username" maxlength="254" autofocus></label>
    <label class="f"><span>Şifre</span><input type="password" name="password" required autocomplete="current-password" maxlength="200"></label>
    <button class="btn btn--solid btn--block" type="submit">Giriş yap</button>
  </form>
  <p class="auth__note"><a href="/">← Siteye dön</a></p>
</div></div>`,
  });
}

function setupPage({ cfg, token, setupToken, error, values = {} }) {
  return shell({
    title: 'İlk kurulum',
    bare: true,
    body: `<div class="auth"><div class="auth__box">
  <p class="auth__brand"><img class="brand__logo" src="/images/logo-mark.png" width="26" height="34" alt="">${esc(cfg.agencyName)}</p>
  <h1>İlk yönetici hesabı</h1>
  <p class="auth__note">Bu sayfa yalnızca henüz hiç yönetici yokken açılır. Şifreniz güvenli şekilde özetlenerek saklanır; hiçbir dosyaya düz metin yazılmaz.</p>
  ${error ? `<div class="alert alert--err" role="alert">${esc(error)}</div>` : ''}
  <form method="post" action="/yonetim/kurulum">
    <input type="hidden" name="_t" value="${esc(token)}"><input type="hidden" name="setup" value="${esc(setupToken)}">
    <label class="f"><span>Ad Soyad</span><input type="text" name="name" required maxlength="100" autocomplete="name" value="${esc(values.name || '')}"></label>
    <label class="f"><span>E-posta</span><input type="email" name="email" required maxlength="254" autocomplete="username" value="${esc(values.email || '')}"></label>
    <label class="f"><span>Şifre (en az 10 karakter, harf ve rakam)</span><input type="password" name="password" required minlength="10" maxlength="200" autocomplete="new-password"></label>
    <label class="f"><span>Şifre (tekrar)</span><input type="password" name="password2" required minlength="10" maxlength="200" autocomplete="new-password"></label>
    <button class="btn btn--solid btn--block" type="submit">Hesabı oluştur</button>
  </form>
</div></div>`,
  });
}

// ---------- Genel bakış
function dashboard(ctx, d) {
  const card = (label, value, href, sub = '') => `<a class="stat" href="${href}"><span class="stat__v">${value}</span><span class="stat__l">${esc(label)}</span>${sub ? `<span class="stat__s">${esc(sub)}</span>` : ''}</a>`;
  const body = `
<div class="stats">
  ${card('Yayındaki oyuncu', d.players.published, '/yonetim/oyuncular/?durum=published')}
  ${card('Taslak / gizli', d.players.draft + d.players.hidden, '/yonetim/oyuncular/?durum=draft', `${d.players.draft} taslak · ${d.players.hidden} gizli`)}
  ${card('Yeni başvuru', d.apps.new || 0, '/yonetim/basvurular/?durum=new', `${d.apps.pending || 0} görüşüldü`)}
  ${card('Yeni proje talebi', (d.reqs && d.reqs.new) || 0, '/yonetim/proje-talepleri/?durum=new')}
  ${card('Okunmamış mesaj', d.unread, '/yonetim/mesajlar/')}
</div>
<div class="grid2">
  <section class="panel"><div class="panel__head"><h2>Son başvurular</h2><a href="/yonetim/basvurular/">Tümü</a></div>
    ${d.recentApps.length ? `<table class="tbl"><tbody>${d.recentApps.map((a) => `<tr><td><a href="/yonetim/basvurular/${a.id}">${esc(a.full_name)}</a></td><td>${badge(APP_STATUS, a.status)}</td><td class="muted">${fmtDateTime(a.created_at)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Henüz başvuru yok.</p>'}
  </section>
  <section class="panel"><div class="panel__head"><h2>Son mesajlar</h2><a href="/yonetim/mesajlar/">Tümü</a></div>
    ${d.recentMsgs.length ? `<table class="tbl"><tbody>${d.recentMsgs.map((m) => `<tr><td><a href="/yonetim/mesajlar/${m.id}">${esc(m.name)}</a>${m.is_read ? '' : ' <span class="dot" title="Okunmadı"></span>'}</td><td class="muted trunc">${esc(m.message.slice(0, 60))}</td><td class="muted">${fmtDateTime(m.created_at)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Henüz mesaj yok.</p>'}
  </section>
</div>
<section class="panel"><div class="panel__head"><h2>Hızlı işlemler</h2></div>
  <div class="actions">
    ${can(ctx.user, 'players.manage') ? '<a class="btn btn--solid" href="/yonetim/oyuncular/yeni">+ Yeni oyuncu ekle</a>' : ''}
    <a class="btn" href="/yonetim/basvurular/?durum=new">Yeni başvurular</a>
    ${can(ctx.user, 'content.manage') ? '<a class="btn" href="/yonetim/icerik/">Site içeriğini düzenle</a>' : ''}
  </div>
</section>`;
  return layout({ ...ctx, active: 'dash', title: 'Genel Bakış', body });
}

// ---------- Oyuncu listesi
function playersList(ctx, { list, q, durum }) {
  const manage = can(ctx.user, 'players.manage');
  const rows = list.map((p, i) => {
    const cover = p.photos[0];
    return `<tr>
  <td class="tbl__thumb">${cover ? `<img src="/yonetim/dosya/oyuncu-foto/${cover.id}/k" alt="" width="48" height="60" loading="lazy">` : '<span class="noimg">—</span>'}</td>
  <td><a href="/yonetim/oyuncular/${p.id}"><strong>${esc(p.first_name)} ${esc(p.last_name)}</strong></a><br><small class="muted">${esc(p.gender)}${p.age_range ? ' · ' + esc(p.age_range) + ' yaş' : ''}</small></td>
  <td>${badge(STATUS, p.status)}</td>
  <td class="muted">${p.photos.length} foto</td>
  <td class="tbl__act">
    <a class="btn btn--sm" href="/yonetim/oyuncular/${p.id}">Düzenle</a>
    ${p.status === 'published' ? `<a class="btn btn--sm btn--ghost" href="/oyuncular/${esc(p.slug)}/" target="_blank" rel="noopener">Sitede gör</a>` : ''}
    ${manage ? `<form method="post" action="/yonetim/oyuncular/${p.id}/sira" class="inline"><input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><button class="btn btn--sm btn--ghost" name="yon" value="up" title="Yukarı taşı" aria-label="Yukarı taşı">↑</button><button class="btn btn--sm btn--ghost" name="yon" value="down" title="Aşağı taşı" aria-label="Aşağı taşı">↓</button></form>` : ''}
  </td></tr>`;
  }).join('');
  const body = `
<div class="toolbar">
  <form method="get" class="toolbar__search"><input type="search" name="q" value="${esc(q)}" placeholder="İsimle ara…" aria-label="Ara"><select name="durum" aria-label="Durum"><option value="">Tüm durumlar</option>${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}"${durum === k ? ' selected' : ''}>${l}</option>`).join('')}</select><button class="btn" type="submit">Filtrele</button></form>
  ${manage ? '<a class="btn btn--solid" href="/yonetim/oyuncular/yeni">+ Yeni oyuncu</a>' : ''}
</div>
<section class="panel">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Oyuncu</th><th>Durum</th><th>Fotoğraf</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="empty">Kayıt bulunamadı.</p>'}</section>
<p class="note">Sıra, sitedeki oyuncu sırasını belirler (yukarıdaki oyuncular önce görünür).</p>`;
  return layout({ ...ctx, active: 'players', title: 'Oyuncular', body });
}

// ---------- Oyuncu formu
const inp = (name, label, val, attrs = '') => `<label class="f"><span>${label}</span><input name="${name}" value="${esc(val ?? '')}" ${attrs}></label>`;

function playerForm(ctx, { p, errors }) {
  const isNew = !p.id;
  const data = {
    items: (p.items || []).map(({ kind, title, detail, year, note }) => ({ kind, title, detail, year, note })),
    photos: (p.photos || []).map((x) => ({ id: x.id, alt: x.alt })),
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/&/g, '\\u0026');
  const age = ageFromBirth(p.birth_date);
  const body = `
${errors && errors.length ? `<div class="alert alert--err" role="alert"><strong>Kaydedilemedi:</strong><ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
<div class="alert alert--err" id="form-errors" role="alert" hidden></div>
<form id="player-form" class="pform" method="post" action="/yonetim/oyuncular/kaydet" enctype="multipart/form-data" data-csrf="${esc(ctx.csrf)}" novalidate>
  <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
  <input type="hidden" name="id" value="${p.id || ''}">
  <script type="application/json" id="player-data">${json}</script>

  <section class="panel"><div class="panel__head"><h2>Temel bilgiler</h2></div>
    <div class="cols">
      ${inp('first_name', 'Ad *', p.first_name, 'required maxlength="60"')}
      ${inp('last_name', 'Soyad *', p.last_name, 'required maxlength="60"')}
      <label class="f"><span>Cinsiyet</span><select name="gender"><option value=""></option>${['Kadın', 'Erkek', 'Diğer'].map((g) => `<option${p.gender === g ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
      ${inp('birth_date', 'Doğum tarihi (sitede gösterilmez)', p.birth_date, 'type="date" max="' + new Date().toISOString().slice(0, 10) + '"')}
      ${inp('age_range', 'Yaş aralığı (sitede görünür)', p.age_range, 'maxlength="12" placeholder="ör. 25-30"')}
      ${inp('height_cm', 'Boy (cm)', p.height_cm, 'type="number" min="50" max="250"')}
      ${inp('weight_kg', 'Kilo (kg)', p.weight_kg, 'type="number" min="20" max="300"')}
      ${inp('build', 'Vücut yapısı', p.build, 'maxlength="40" placeholder="ör. Atletik"')}
      ${inp('hair', 'Saç rengi', p.hair, 'maxlength="40"')}
      ${inp('eyes', 'Göz rengi', p.eyes, 'maxlength="40"')}
      ${inp('city', 'Şehir (sitede görünür)', p.city, 'maxlength="40" placeholder="ör. İstanbul"')}
    </div>
    ${age !== null ? `<p class="hint">Doğum tarihinden hesaplanan yaş: <strong>${age}</strong>. Yaş aralığı boş bırakılırsa otomatik oluşturulur.</p>` : ''}
    ${inp('tagline', 'Kısa tanıtım cümlesi', p.tagline, 'maxlength="160"')}
    <label class="f"><span>Kısa biyografi</span><textarea name="bio" rows="5" maxlength="3000">${esc(p.bio || '')}</textarea></label>
    ${inp('showreel_url', 'Tanıtım videosu / showreel bağlantısı (YouTube veya Vimeo)', p.showreel_url, 'type="url" maxlength="300" placeholder="https://www.youtube.com/watch?v=…"')}
  </section>

  <section class="panel"><div class="panel__head"><h2>Fotoğraflar</h2><span class="muted">İlk fotoğraf kapak olur</span></div>
    <div class="drop" id="photo-drop"><label class="btn" for="photo-input">+ Fotoğraf ekle</label><input id="photo-input" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden><span class="muted">JPG, PNG veya WebP. Fotoğraflar tarayıcıda otomatik küçültülüp WebP'ye çevrilir. Sürükleyerek sıralayabilirsiniz.</span></div>
    <ul class="photos" id="photo-list" data-existing-base="/yonetim/dosya/oyuncu-foto/"></ul>
    <p class="hint" id="photo-summary"></p>
  </section>

  <section class="panel"><div class="panel__head"><h2>Özgeçmiş (CV)</h2></div>
    <div id="items-root"></div>
    <div class="cols">
      <div class="f"><span>CV dosyası (PDF, en fazla 5 MB)</span><input type="file" name="cv" accept="application/pdf">
      ${p.cv_file ? `<label class="check"><input type="checkbox" name="remove_cv" value="1"> Mevcut CV'yi kaldır</label><a class="hint" href="/yonetim/dosya/oyuncu-cv/${p.id}" target="_blank" rel="noopener">Mevcut CV'yi aç</a>` : ''}</div>
    </div>
  </section>

  <section class="panel"><div class="panel__head"><h2>Özel iletişim bilgileri</h2><span class="badge badge--warn">Yalnızca yönetim panelinde görünür</span></div>
    <div class="cols">
      ${inp('contact_phone', 'Telefon', p.contact_phone, 'type="tel" maxlength="24"')}
      ${inp('contact_email', 'E-posta', p.contact_email, 'type="email" maxlength="254"')}
    </div>
    <label class="f"><span>Özel notlar (sitede asla gösterilmez)</span><textarea name="contact_notes" rows="3" maxlength="2000">${esc(p.contact_notes || '')}</textarea></label>
  </section>

  <section class="panel"><div class="panel__head"><h2>Yayın durumu</h2></div>
    <div class="cols">
      <label class="f"><span>Durum</span><select name="status">${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}"${(p.status || 'published') === k ? ' selected' : ''}>${l}${k === 'published' ? ' (sitede görünür)' : k === 'hidden' ? ' (geçici olarak kaldırıldı)' : ''}</option>`).join('')}</select></label>
      <label class="f"><span>Otomatik yayın tarihi (Taslak iken; Türkiye saati, boşsa zamanlama yok). Yayın izni ve fotoğraf gerekir.</span><input type="datetime-local" name="publish_at" value="${esc(require('../models/players').toLocalInput(p.publish_at))}"></label>
      <label class="check"><input type="checkbox" name="is_featured" value="1"${p.is_featured ? ' checked' : ''}> Ana sayfada öne çıkar</label>
      <label class="check"><input type="checkbox" name="is_new" value="1"${p.is_new ? ' checked' : ''}> "Yeni yüz" olarak göster</label>
      <label class="check"><input type="checkbox" name="publish_consent" value="1"${p.publish_consent === 0 ? '' : ' checked'}> Oyuncunun profil yayınlama izni alındı</label>
    </div>
    <p class="hint">Yayında olan profil, sitemap.xml'e otomatik eklenir; gizli/taslak profiller eklenmez.</p>
  </section>

  <section class="panel"><div class="panel__head"><h2>Google (SEO) ayarları</h2><span class="muted">İsteğe bağlı — boş bırakırsanız otomatik oluşur</span></div>
    ${p.slug ? `<label class="f"><span>Profil adresi (URL)</span><input name="slug" value="${esc(p.slug)}" maxlength="80" pattern="[a-z0-9]+(-[a-z0-9]+)*" aria-describedby="slug-hint"></label><p class="hint" id="slug-hint">Yalnızca küçük harf, rakam ve tire. Adres: <code>/oyuncular/<strong>${esc(p.slug)}</strong>/</code>. Değiştirirseniz eski adres otomatik olarak yenisine yönlendirilir.</p>` : '<p class="hint">Profil adresi (URL), kayıttan sonra isimden otomatik oluşturulur; sonra buradan değiştirebilirsiniz.</p>'}
    <label class="f"><span>SEO başlığı (Google'da görünen başlık, en fazla ~60 karakter)</span><input name="seo_title" value="${esc(p.seo_title || '')}" maxlength="70" placeholder="${esc((p.first_name ? p.first_name + ' ' + p.last_name : 'Ad Soyad') + ' | Oyuncu Profili – ' + ctx.cfg.agencyName)}"></label>
    <label class="f"><span>SEO açıklaması (Google'daki kısa metin, en fazla ~155 karakter)</span><textarea name="seo_description" rows="2" maxlength="170" placeholder="Boş bırakılırsa boy, yaş, kısa tanıtım ve ajans adından otomatik üretilir.">${esc(p.seo_description || '')}</textarea></label>
    <p class="hint">Özel iletişim bilgileri, doğum tarihi ve notlar hiçbir koşulda Google'a verilen sayfalarda, sitemap'te veya yapılandırılmış veride yer almaz.</p>
  </section>

  <div class="sticky-actions">
    <button class="btn btn--solid" type="submit" id="save-btn">${isNew ? 'Oyuncuyu oluştur' : 'Değişiklikleri kaydet'}</button>
    <a class="btn btn--ghost" href="/yonetim/oyuncular/">Vazgeç</a>
    <span class="muted" id="save-status" role="status" aria-live="polite"></span>
  </div>
</form>
${!isNew && can(ctx.user, 'players.manage') ? `
<section class="panel panel--danger"><div class="panel__head"><h2>Tehlikeli bölge</h2></div>
  <form method="post" action="/yonetim/oyuncular/${p.id}/sil" data-confirm="${esc(p.first_name + ' ' + p.last_name)} kalıcı olarak silinsin mi? Fotoğrafları ve CV dosyası da silinir; bu işlem geri alınamaz.">
    <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
    <p class="hint">Silmek yerine durumu "Gizli" yaparak profili geçici olarak kaldırabilirsiniz.</p>
    <button class="btn btn--danger" type="submit">Oyuncuyu kalıcı olarak sil</button>
  </form>
</section>` : ''}`;
  return layout({ ...ctx, active: 'players', title: isNew ? 'Yeni oyuncu' : `${p.first_name} ${p.last_name}`, body });
}

// ---------- Başvurular
function applicationsList(ctx, { list, durum, counts }) {
  const tabs = [['', 'Tümü'], ['new', 'Yeni'], ['pending', 'Görüşüldü'], ['accepted', 'Kadroya alındı'], ['rejected', 'Red']]
    .map(([k, l]) => `<a class="tab${durum === k ? ' is-on' : ''}" href="/yonetim/basvurular/${k ? '?durum=' + k : ''}">${l}${k && counts[k] ? ` <span class="pill">${counts[k]}</span>` : ''}</a>`).join('');
  const rows = list.map((a) => `<tr>
  <td class="tbl__thumb">${a.cover_photo_id ? `<img src="/yonetim/dosya/basvuru-foto/${a.cover_photo_id}/k" alt="" width="48" height="60" loading="lazy">` : ''}</td>
  <td><a href="/yonetim/basvurular/${a.id}"><strong>${esc(a.full_name)}</strong></a><br><small class="muted">${esc(a.email)}</small></td>
  <td>${a.birth_date ? ageFromBirth(a.birth_date) + ' yaş' : ''}</td><td>${badge(APP_STATUS, a.status)}</td><td class="muted">${fmtDateTime(a.created_at)}</td>
  <td class="tbl__act"><a class="btn btn--sm" href="/yonetim/basvurular/${a.id}">İncele</a></td></tr>`).join('');
  const body = `<div class="tabs">${tabs}</div>
<section class="panel">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Başvuran</th><th>Yaş</th><th>Durum</th><th>Tarih</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="empty">Bu filtrede başvuru yok.</p>'}</section>`;
  return layout({ ...ctx, active: 'apps', title: 'Başvurular', body });
}

function applicationDetail(ctx, a) {
  const manage = can(ctx.user, 'applications.manage');
  const age = ageFromBirth(a.birth_date);
  const row = (l, v) => (v || v === 0 ? `<div><dt>${esc(l)}</dt><dd>${v}</dd></div>` : '');
  const body = `
<p><a href="/yonetim/basvurular/">← Tüm başvurular</a></p>
<div class="grid2">
  <section class="panel"><div class="panel__head"><h2>${esc(a.full_name)}</h2>${badge(APP_STATUS, a.status)}</div>
    <dl class="dl">
      ${row('Doğum tarihi', a.birth_date ? `${esc(fmtDate(a.birth_date))} (${age} yaş)` : '')}
      ${row('Telefon', `<a href="tel:${esc(a.phone.replace(/[^+\d]/g, ''))}">${esc(a.phone)}</a>`)}
      ${row('E-posta', `<a href="mailto:${esc(a.email)}">${esc(a.email)}</a>`)}
      ${row('Boy', a.height_cm ? a.height_cm + ' cm' : '')}${row('Kilo', a.weight_kg ? a.weight_kg + ' kg' : '')}
      ${row('Eğitim', nl2br(a.education))}${row('Deneyim', nl2br(a.experience))}${row('Yetenekler', nl2br(a.skills))}
      ${a.guardian_name ? row('Veli / vasi', `${esc(a.guardian_name)} · ${esc(a.guardian_phone)}`) : ''}
      ${row('CV', a.cv_file ? `<a href="/yonetim/dosya/basvuru-cv/${a.id}" target="_blank" rel="noopener">CV'yi aç (PDF)</a>` : '')}
      ${row('Başvuru tarihi', esc(fmtDateTime(a.created_at)))}
    </dl>
    <h3 class="sub">Onaylar (KVKK)</h3>
    <ul class="consents">
      <li>Aydınlatma metni okundu: ${esc(fmtDateTime(a.consent_info_at))}</li>
      <li>Kişisel veri işleme rızası: ${esc(fmtDateTime(a.consent_processing_at))}</li>
      <li>Site yayını izni: ${a.consent_publish_at ? esc(fmtDateTime(a.consent_publish_at)) : '<strong>Verilmedi</strong>'}</li>
      <li class="muted">Metin sürümü: ${esc(a.consent_text_version)}</li>
    </ul>
  </section>
  <section class="panel"><div class="panel__head"><h2>Fotoğraflar</h2></div>
    <ul class="photos photos--ro">${a.photos.map((p) => `<li><a href="/yonetim/dosya/basvuru-foto/${p.id}" target="_blank" rel="noopener"><img src="/yonetim/dosya/basvuru-foto/${p.id}/k" alt="Başvuru fotoğrafı ${p.position + 1}" loading="lazy"></a></li>`).join('')}</ul>
  </section>
</div>
${manage ? `<section class="panel"><div class="panel__head"><h2>Karar</h2></div>
  ${a.player_id ? `<p>Bu başvurudan oyuncu profili oluşturuldu: <a href="/yonetim/oyuncular/${a.player_id}">profili aç</a></p>` : ''}
  <form method="post" action="/yonetim/basvurular/${a.id}/karar">
    <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
    <label class="f"><span>Yönetici notu (yalnızca panelde görünür)</span><textarea name="note" rows="3" maxlength="2000">${esc(a.admin_note)}</textarea></label>
    <div class="actions">
      <button class="btn btn--solid" name="karar" value="accepted" type="submit"${a.player_id ? ' disabled' : ''}>Kabul et ve taslak profil oluştur</button>
      <button class="btn" name="karar" value="pending" type="submit">Görüşüldü olarak işaretle</button>
      <button class="btn btn--danger" name="karar" value="rejected" type="submit">Reddet</button>
    </div>
    <p class="hint">Kabul edilen başvuru otomatik yayınlanmaz: önce <strong>taslak</strong> profil oluşturulur, siz kontrol edip yayınlarsınız.${a.consent_publish_at ? '' : ' Bu başvuruda site yayını izni verilmemiş; yayınlamadan önce oyuncudan izin alın.'}</p>
  </form>
  <h3 class="sub">Not geçmişi</h3>
  <form method="post" action="/yonetim/basvurular/${a.id}/not" class="mt"><input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
    <label class="f"><span>Yeni not ekle</span><textarea name="note" rows="2" maxlength="2000"></textarea></label>
    <button class="btn btn--sm" type="submit">Notu ekle</button></form>
  ${(a.notes || []).length ? `<ul class="consents">${a.notes.map((n) => `<li><strong>${esc(fmtDateTime(n.created_at))}</strong> · <span class="muted">${esc(n.user_email)}</span><br>${nl2br(n.note)}</li>`).join('')}</ul>` : '<p class="muted">Henüz not yok.</p>'}
  <form method="post" action="/yonetim/basvurular/${a.id}/sil" data-confirm="Bu başvuru ve dosyaları kalıcı olarak silinsin mi?" class="mt"><input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><button class="btn btn--ghost btn--sm" type="submit">Başvuruyu sil (KVKK talebi)</button></form>
</section>` : ''}`;
  return layout({ ...ctx, active: 'apps', title: 'Başvuru', body });
}

// ---------- Haberler
function postsList(ctx, list) {
  const rows = list.map((x) => `<tr><td><a href="/yonetim/haberler/${x.id}"><strong>${esc(x.title)}</strong></a><br><small class="muted">/haberler/${esc(x.slug)}/</small></td>
  <td>${x.status === 'published' ? '<span class="badge badge--ok">Yayında</span>' : '<span class="badge badge--muted">Taslak</span>'}</td>
  <td class="muted">${fmtDateTime(x.published_at || x.updated_at)}</td><td class="tbl__act"><a class="btn btn--sm" href="/yonetim/haberler/${x.id}">Düzenle</a></td></tr>`).join('');
  const body = `<p><a class="btn btn--solid" href="/yonetim/haberler/yeni">Yeni haber</a></p>
<section class="panel">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Başlık</th><th>Durum</th><th>Tarih</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="empty">Henüz haber yok. Set haberleri ve duyurularınızı buradan yayınlayabilirsiniz.</p>'}</section>`;
  return layout({ ...ctx, active: 'posts', title: 'Haberler', body });
}

function postForm(ctx, { post, errors }) {
  const p = post || {};
  const body = `<p><a href="/yonetim/haberler/">← Tüm haberler</a></p>
${errors && errors.length ? `<div class="alert alert--err" role="alert"><ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
<form method="post" action="/yonetim/haberler/kaydet">
  <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><input type="hidden" name="id" value="${esc(p.id || '')}">
  <section class="panel"><div class="panel__head"><h2>${p.id ? 'Haberi düzenle' : 'Yeni haber'}</h2></div>
    <label class="f"><span>Başlık</span><input name="title" maxlength="140" required value="${esc(p.title || '')}"></label>
    <label class="f"><span>Adres (boşsa başlıktan üretilir)</span><input name="slug" maxlength="90" value="${esc(p.slug || '')}"></label>
    <label class="f"><span>Kısa özet (liste ve Google için)</span><textarea name="excerpt" rows="2" maxlength="300">${esc(p.excerpt || '')}</textarea></label>
    <label class="f"><span>Metin (paragraflar arasında boş satır bırakın; HTML kullanılmaz)</span><textarea name="body" rows="14" maxlength="20000">${esc(p.body || '')}</textarea></label>
    <label class="f"><span>Durum</span><select name="status"><option value="draft"${p.status !== 'published' ? ' selected' : ''}>Taslak</option><option value="published"${p.status === 'published' ? ' selected' : ''}>Yayında</option></select></label>
    <div class="actions"><button class="btn btn--solid" type="submit">Kaydet</button></div>
  </section>
</form>
${p.id ? `<form method="post" action="/yonetim/haberler/${p.id}/sil" data-confirm="Bu haber kalıcı olarak silinsin mi?"><input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><button class="btn btn--danger btn--sm" type="submit">Haberi sil</button></form>` : ''}`;
  return layout({ ...ctx, active: 'posts', title: p.id ? 'Haber' : 'Yeni haber', body });
}

// ---------- Proje talepleri
function requestsList(ctx, { list, durum, counts }) {
  const tabs = [['', 'Tümü'], ['new', 'Yeni'], ['reviewing', 'İncelemede'], ['offered', 'Teklif verildi'], ['closed', 'Kapandı']]
    .map(([k, l]) => `<a class="tab${durum === k ? ' is-on' : ''}" href="/yonetim/proje-talepleri/${k ? '?durum=' + k : ''}">${l}${k && counts[k] ? ` <span class="pill">${counts[k]}</span>` : ''}</a>`).join('');
  const rows = list.map((r) => `<tr>
  <td><a href="/yonetim/proje-talepleri/${r.id}"><strong>${esc(r.name)}</strong></a><br><small class="muted">${esc(r.company || r.email)}</small></td>
  <td>${esc(r.project_title || r.project_type)}</td><td>${badge(REQ_STATUS, r.status)}</td><td class="muted">${fmtDateTime(r.created_at)}</td>
  <td class="tbl__act"><a class="btn btn--sm" href="/yonetim/proje-talepleri/${r.id}">Aç</a></td></tr>`).join('');
  const body = `<div class="tabs">${tabs}</div>
<section class="panel">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Talep eden</th><th>Proje</th><th>Durum</th><th>Tarih</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="empty">Bu filtrede proje talebi yok.</p>'}</section>`;
  return layout({ ...ctx, active: 'reqs', title: 'Proje talepleri', body });
}

function requestDetail(ctx, r) {
  const manage = can(ctx.user, 'messages.manage');
  const row = (l, v) => (v ? `<div><dt>${esc(l)}</dt><dd>${v}</dd></div>` : '');
  const body = `<p><a href="/yonetim/proje-talepleri/">← Tüm proje talepleri</a></p>
<section class="panel"><div class="panel__head"><h2>${esc(r.project_title || r.project_type || 'Proje talebi')}</h2>${badge(REQ_STATUS, r.status)}</div>
  <dl class="dl">
    ${row('Talep eden', esc(r.name))}${row('Şirket / yapım', esc(r.company))}
    ${row('E-posta', `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>`)}
    ${row('Telefon', r.phone ? `<a href="tel:${esc(r.phone.replace(/[^+\d]/g, ''))}">${esc(r.phone)}</a>` : '')}
    ${row('Proje türü', esc(r.project_type))}${row('Aranan roller', nl2br(r.roles))}${row('Açıklama', nl2br(r.description))}
    ${row('Çekim başlangıcı', esc(r.shoot_start))}${row('Bütçe aralığı', esc(r.budget))}${row('İlgilendiği oyuncular', esc(r.shortlist))}
    ${row('Talep tarihi', esc(fmtDateTime(r.created_at)))}
  </dl>
  ${manage ? `<form method="post" action="/yonetim/proje-talepleri/${r.id}/durum" class="mt"><input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
    <label class="f"><span>Yönetici notu (yalnızca panelde görünür)</span><textarea name="note" rows="3" maxlength="2000">${esc(r.admin_note)}</textarea></label>
    <div class="actions">${Object.entries(REQ_STATUS).map(([k, [l]]) => `<button class="btn${k === r.status ? ' btn--solid' : ''}" name="durum" value="${k}" type="submit">${esc(l)}</button>`).join('')}</div></form>
  <form method="post" action="/yonetim/proje-talepleri/${r.id}/sil" data-confirm="Bu proje talebi kalıcı olarak silinsin mi?" class="mt"><input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><button class="btn btn--danger btn--sm" type="submit">Sil</button></form>` : ''}
</section>`;
  return layout({ ...ctx, active: 'reqs', title: 'Proje talebi', body });
}

// ---------- Mesajlar
function messagesList(ctx, list) {
  const body = `<section class="panel">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Gönderen</th><th>Mesaj</th><th>Tarih</th><th></th></tr></thead><tbody>${list.map((m) => `<tr${m.is_read ? '' : ' class="unread"'}>
  <td><a href="/yonetim/mesajlar/${m.id}"><strong>${esc(m.name)}</strong></a><br><small class="muted">${esc(m.email)}</small></td>
  <td class="trunc">${esc(m.message.slice(0, 90))}</td><td class="muted">${fmtDateTime(m.created_at)}</td>
  <td class="tbl__act"><a class="btn btn--sm" href="/yonetim/mesajlar/${m.id}">Aç</a></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Henüz mesaj yok.</p>'}</section>`;
  return layout({ ...ctx, active: 'msgs', title: 'Mesajlar', body });
}

function messageDetail(ctx, m) {
  const manage = can(ctx.user, 'messages.manage');
  const body = `<p><a href="/yonetim/mesajlar/">← Tüm mesajlar</a></p>
<section class="panel"><div class="panel__head"><h2>${esc(m.name)}</h2><span class="muted">${esc(fmtDateTime(m.created_at))}</span></div>
  <dl class="dl"><div><dt>E-posta</dt><dd><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></dd></div>${m.phone ? `<div><dt>Telefon</dt><dd><a href="tel:${esc(m.phone.replace(/[^+\d]/g, ''))}">${esc(m.phone)}</a></dd></div>` : ''}</dl>
  <div class="msg">${nl2br(m.message)}</div>
  ${manage ? `<div class="actions mt">
    <form method="post" action="/yonetim/mesajlar/${m.id}/okundu"><input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><input type="hidden" name="deger" value="${m.is_read ? 0 : 1}"><button class="btn" type="submit">${m.is_read ? 'Okunmadı olarak işaretle' : 'Okundu olarak işaretle'}</button></form>
    <form method="post" action="/yonetim/mesajlar/${m.id}/sil" data-confirm="Bu mesaj kalıcı olarak silinsin mi?"><input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><button class="btn btn--danger" type="submit">Sil</button></form>
  </div>` : ''}
</section>`;
  return layout({ ...ctx, active: 'msgs', title: 'Mesaj', body });
}

// ---------- Site içeriği
function contentPage(ctx, cfg0, errors) {
  const lines = (v) => (Array.isArray(v) ? v.join('\n') : v);
  const cfg = { ...cfg0, services: lines(cfg0.services), partners: lines(cfg0.partners), projects: lines(cfg0.projects) };
  const t = (name, label, rows = 3, max = 2000) => `<label class="f"><span>${label}</span><textarea name="${name}" rows="${rows}" maxlength="${max}">${esc(cfg[name] || '')}</textarea></label>`;
  const body = `
${errors && errors.length ? `<div class="alert alert--err" role="alert"><ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
<form method="post" action="/yonetim/icerik/">
  <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
  <section class="panel"><div class="panel__head"><h2>Marka ve ana sayfa</h2></div>
    ${inp('agencyName', 'Ajans adı', cfg.agencyName, 'required maxlength="80"')}
    ${inp('tagline', 'Slogan / alt başlık', cfg.tagline, 'maxlength="120"')}
    ${inp('heroTitle', 'Ana sayfa başlığı', cfg.heroTitle, 'maxlength="120"')}
    ${t('heroLead', 'Ana sayfa giriş metni (boşsa açıklama kullanılır)', 3, 400)}
    ${t('description', 'Site açıklaması (arama motorları için)', 3, 300)}
    ${inp('siteUrl', 'Site adresi / alan adı (ör. https://alanadiniz.com) — Google ayarları bununla çalışır', cfg.siteUrl, 'type="url" maxlength="200" placeholder="https://"')}
    ${inp('homeTitle', 'Ana sayfa Google başlığı (boşsa otomatik)', cfg.homeTitle, 'maxlength="70"')}
    ${inp('showreelUrl', 'Ana sayfa showreel videosu (YouTube veya Vimeo bağlantısı; boşsa bölüm görünmez)', cfg.showreelUrl, 'type="url" maxlength="300" placeholder="https://"')}
    <div class="cols">
      ${inp('heroInterval', 'Hero slayt geçiş süresi (saniye, 3-15)', cfg.heroInterval, 'type="number" min="3" max="15" step="0.5"')}
      ${inp('heroMax', 'Hero\'da gösterilecek en çok yeni yüz (1-10)', cfg.heroMax, 'type="number" min="1" max="10"')}
      <label class="f"><span>Hero slayt sırası</span><select name="heroOrder"><option value="order"${cfg.heroOrder !== 'newest' ? ' selected' : ''}>Oyuncular sayfasındaki sıra</option><option value="newest"${cfg.heroOrder === 'newest' ? ' selected' : ''}>En yeni eklenen önce</option></select></label>
    </div>
    <label class="check"><input type="checkbox" name="applicationsOpen" value="1"${cfg.applicationsOpen ? ' checked' : ''}> Oyuncu başvuruları açık</label>
  </section>
  <section class="panel"><div class="panel__head"><h2>İletişim bilgileri</h2></div>
    <div class="cols">
      ${inp('phone', 'Telefon', cfg.phone, 'maxlength="30"')}
      ${inp('email', 'E-posta', cfg.email, 'type="email" maxlength="254"')}
      ${inp('whatsapp', 'WhatsApp numarası (boşsa düğme görünmez)', cfg.whatsapp, 'maxlength="30" placeholder="0532 111 22 33"')}
      ${inp('instagramHandle', 'Instagram kullanıcı adı', cfg.instagramHandle, 'maxlength="60" placeholder="@kullaniciadi"')}
      ${inp('instagramUrl', 'Instagram bağlantısı', cfg.instagramUrl, 'type="url" maxlength="200"')}
      ${inp('tiktokUrl', 'TikTok bağlantısı', cfg.tiktokUrl, 'type="url" maxlength="200"')}
      ${inp('facebookUrl', 'Facebook bağlantısı', cfg.facebookUrl, 'type="url" maxlength="200"')}
      ${inp('xUrl', 'X (Twitter) bağlantısı', cfg.xUrl, 'type="url" maxlength="200"')}
    </div>
    ${t('address', 'Adres', 3, 400)}
  </section>
  <section class="panel"><div class="panel__head"><h2>Hakkımızda sayfası</h2></div>
    ${t('aboutAgency', 'Ajansımız', 4)}${t('aboutVision', 'Vizyonumuz', 3)}${t('aboutMission', 'Misyonumuz', 3)}
    ${t('services', 'Hizmetler (her satıra bir hizmet)', 6, 1500)}
  </section>
  <section class="panel"><div class="panel__head"><h2>Referanslar ve iş ortakları (ana sayfa)</h2></div>
    <div class="alert alert--warn">Bu bölümler yalnızca buraya gerçek bilgi girdiğinizde ana sayfada görünür. Sahte veya örnek içerik girmeyin; yalnızca yayınlama hakkınız olan projeleri ve markaları yazın.</div>
    ${t('projects', 'Seçilmiş projeler (her satıra bir proje: Proje adı | Yapım veya marka | Yıl)', 6, 2400)}
    ${t('partners', 'İş ortakları / çalıştığımız yapımlar (her satıra bir isim)', 5, 2000)}
  </section>
  <section class="panel"><div class="panel__head"><h2>KVKK aydınlatma metni</h2></div>
    <div class="alert alert--warn">Bu metin örnek bir taslaktır. Yayına almadan önce bir hukuk danışmanına inceletin ve ajansınızın gerçek bilgileriyle (unvan, adres, saklama süresi vb.) güncelleyin.</div>
    ${t('kvkkText', 'Aydınlatma metni (paragrafları boş satırla ayırın)', 14, 8000)}
    <label class="check"><input type="checkbox" name="kvkkBump" value="1"> Metin önemli ölçüde değişti: sürüm numarasını artır (şu an: ${esc(cfg.kvkkVersion)})</label>
  </section>
  <div class="sticky-actions"><button class="btn btn--solid" type="submit">Kaydet</button></div>
</form>`;
  return layout({ ...ctx, active: 'content', title: 'Site İçeriği', body });
}

// ---------- Hesap ve kayıtlar
function accountPage(ctx, errors) {
  const body = `${errors && errors.length ? `<div class="alert alert--err" role="alert"><ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
<section class="panel"><div class="panel__head"><h2>Hesap</h2></div>
  <dl class="dl"><div><dt>E-posta</dt><dd>${esc(ctx.user.email)}</dd></div><div><dt>Rol</dt><dd>${esc(ROLES[ctx.user.role] ? ROLES[ctx.user.role].label : ctx.user.role)}</dd></div></dl></section>
<section class="panel"><div class="panel__head"><h2>Şifre değiştir</h2></div>
  <form method="post" action="/yonetim/hesap/" class="narrow">
    <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
    <label class="f"><span>Mevcut şifre</span><input type="password" name="current" required autocomplete="current-password" maxlength="200"></label>
    <label class="f"><span>Yeni şifre (en az 10 karakter, harf ve rakam)</span><input type="password" name="password" required minlength="10" autocomplete="new-password" maxlength="200"></label>
    <label class="f"><span>Yeni şifre (tekrar)</span><input type="password" name="password2" required minlength="10" autocomplete="new-password" maxlength="200"></label>
    <button class="btn btn--solid" type="submit">Şifreyi güncelle</button>
  </form></section>`;
  return layout({ ...ctx, active: 'account', title: 'Hesabım', body });
}

function auditPage(ctx, rows) {
  const body = `<section class="panel">${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Tarih</th><th>Kullanıcı</th><th>İşlem</th><th>Ayrıntı</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="muted">${esc(fmtDateTime(r.created_at))}</td><td>${esc(r.user_email)}</td><td>${esc(r.action)}</td><td class="muted">${esc(r.entity)}${r.entity_id ? ' #' + r.entity_id : ''} ${esc(r.detail)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Kayıt yok.</p>'}</section>`;
  return layout({ ...ctx, active: 'log', title: 'İşlem Kayıtları', body });
}


// ---------- SEO & Google
function seoPage(ctx, d) {
  const b = d.base;
  const row = (ok, label, detail) => `<tr><td class="seo__ok">${ok === true ? '<span class="badge badge--ok">Tamam</span>' : ok === false ? '<span class="badge badge--err">Eksik</span>' : '<span class="badge badge--warn">Dikkat</span>'}</td><td><strong>${esc(label)}</strong><br><small class="muted">${detail}</small></td></tr>`;
  const issues = d.issues.length ? `<ul>${d.issues.map((i) => `<li><a href="/yonetim/oyuncular/${i.id}">${esc(i.name)}</a>: ${esc(i.msg)}</li>`).join('')}</ul>` : '<span class="muted">Sorun yok.</span>';
  const body = `
${d.errors && d.errors.length ? `<div class="alert alert--err" role="alert"><ul>${d.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
${b ? '' : `<div class="alert alert--warn" role="alert"><strong>Alan adı henüz girilmedi.</strong> Google için gerekli adresler (canonical, sitemap, paylaşım görselleri) gerçek alan adı olmadan üretilmez. <a href="/yonetim/icerik/">Site İçeriği</a> sayfasındaki "Site adresi" alanına alan adınızı (ör. https://alanadiniz.com) yazın.</div>`}
<section class="panel"><div class="panel__head"><h2>Durum kontrolü</h2></div>
  <table class="tbl"><tbody>
    ${row(!!b, 'Alan adı tanımlı', b ? esc(b) : 'Tanımlı değil')}
    ${row(!!b, 'sitemap.xml', b ? `<a href="/sitemap.xml" target="_blank" rel="noopener">${esc(b)}/sitemap.xml</a> — ${d.urlCount} adres (${d.published} yayındaki oyuncu profili dahil)` : 'Alan adı girilince oluşur')}
    ${row(true, 'robots.txt', '<a href="/robots.txt" target="_blank" rel="noopener">/robots.txt</a> — tüm siteye izin verir; yönetim paneli, teşekkür sayfaları ve CV dosyaları taranmaz')}
    ${row(true, 'Google taramasını engelleyen ayar', 'Herkese açık sayfalarda noindex yok; robots.txt sitenin tamamına izin veriyor. Yönetim paneli ve CV dosyaları ayrıca noindex başlığı gönderir.')}
    ${row(d.gscConfigured ? true : null, 'Search Console doğrulaması', d.gscConfigured ? 'Doğrulama kodu/dosyası tanımlı' : 'İsteğe bağlı: aşağıdaki yöntemlerden birini kullanın')}
    ${row(d.issues.length ? null : true, 'Oyuncu profilleri', issues)}
  </tbody></table>
</section>
<section class="panel"><div class="panel__head"><h2>Google Search Console doğrulama bilgileri</h2></div>
  <form method="post" action="/yonetim/seo/">
    <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
    <p class="hint">Search Console'da mülkü eklerken Google size bir kod verir. Aşağıdaki iki yöntemden <strong>yalnızca birini</strong> doldurmanız yeterlidir (DNS yöntemini seçerseniz buraya bir şey girmeyin).</p>
    ${inp('gscMetaToken', 'Yöntem A — HTML etiketi: content="…" içindeki kod', ctx.cfg.gscMetaToken, 'maxlength="100" autocomplete="off" placeholder="ör. aBcD1234…"')}
    ${inp('gscFileName', 'Yöntem B — HTML dosyası: dosya adı', ctx.cfg.gscFileName, 'maxlength="60" autocomplete="off" placeholder="ör. google1234567890abcdef.html"')}
    <button class="btn btn--solid" type="submit">Kaydet</button>
  </form>
</section>
<section class="panel"><div class="panel__head"><h2>Adım adım: Search Console ve sitemap gönderimi</h2></div>
  <ol class="steps">
    <li>Siteyi gerçek alan adıyla yayına alın (HTTPS) ve <a href="/yonetim/icerik/">Site İçeriği</a>'nde "Site adresi"ni girin.</li>
    <li><strong>search.google.com/search-console</strong> adresine Google hesabınızla girin (ücretsiz).</li>
    <li>"Mülk ekle" → <strong>URL öneki</strong> seçin → <code>${b ? esc(b + '/') : 'https://alanadiniz.com/'}</code> yazın.</li>
    <li>Doğrulama yöntemi olarak <strong>HTML etiketi</strong> ya da <strong>HTML dosyası</strong> seçin. Google'ın verdiği kodu/dosya adını yukarıdaki forma yapıştırıp kaydedin, sonra Search Console'da "Doğrula"ya basın. (Alan adı sağlayıcınıza erişiminiz varsa "Alan adı" mülkü + DNS TXT kaydı da kullanılabilir; bu durumda buraya bir şey girmeniz gerekmez.)</li>
    <li>Soldaki menüden <strong>Site Haritaları</strong>'nı açın, kutuya <code>sitemap.xml</code> yazıp <strong>Gönder</strong>'e basın. Durum "Başarılı" olmalı.</li>
    <li><strong>URL Denetimi</strong>'ne ana sayfa adresinizi yapıştırıp "Dizine eklenmesini iste"yi seçebilirsiniz (isteğe bağlı, indekslemeyi hızlandırır).</li>
    <li>Yeni oyuncu eklediğinizde sitemap kendiliğinden güncellenir; tekrar göndermeniz gerekmez. Google'ın dizine eklemesi genelde birkaç gün ile birkaç hafta sürer.</li>
  </ol>
  <p class="hint">Not: Bu adımlar kendi Google hesabınızla yapılır; sizin adınıza Search Console'a giriş yapılamaz.</p>
</section>`;
  return layout({ ...ctx, active: 'seo', title: 'SEO & Google', body });
}

module.exports = {
  postsList, postForm, requestsList, requestDetail, seoPage, loginPage, setupPage, dashboard, playersList, playerForm, applicationsList, applicationDetail, messagesList, messageDetail, contentPage, accountPage, auditPage, layout };
