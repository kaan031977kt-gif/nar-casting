// Herkese açık sayfa şablonları (Aşama 1 tasarımı korunur; veriler veritabanından gelir).
const { esc, nl2br } = require('../util');
const seo = require('../seo');
const { baseUrl } = require('../models/settings');
const pad = (n) => String(n).padStart(2, '0');

const NAV = [
  { key: 'home', label: 'Ana Sayfa', href: '/' },
  { key: 'players', label: 'Oyuncularımız', href: '/oyuncularimiz/' },
  { key: 'about', label: 'Hakkımızda', href: '/hakkimizda/' },
  { key: 'apply', label: 'Başvuru', href: '/basvuru/' },
  { key: 'contact', label: 'İletişim', href: '/iletisim/' },
  { key: 'shortlist', label: 'Seçkim', href: '/seckim/', badge: true },
];

const fullName = (p) => `${p.firstName} ${p.lastName}`;
const photo = (ph) => `/medya/foto/${ph.id}`;
const thumb = (ph) => `/medya/foto/${ph.id}/k`;

function layout({ cfg, urlPath, title, description, body, active, jsonld, noindex, ogImage, ogType = 'website', ogAlt, scripts = [] }) {
  const base = baseUrl(cfg); // '' = alan adı henüz tanımlı değil → mutlak adres üretilmez
  const url = base ? base + urlPath : '';
  const ogPath = ogImage || '/images/og-default.png';
  const og = base ? base + ogPath : '';
  const posts = require('../models/posts');
  const navItems = posts.countPublished() > 0 ? NAV.slice(0, 3).concat([{ key: 'posts', label: 'Haberler', href: '/haberler/' }], NAV.slice(3)) : NAV;
  const nav = navItems.map((n) => `<li><a href="${n.href}"${n.key === active ? ' aria-current="page"' : ''}>${esc(n.label)}${n.badge ? ' <span class="navcount" data-shortlist-count hidden>0</span>' : ''}</a></li>`).join('');
  // JSON-LD: </script> kırılmasını önlemek için "<" kaçırılır
  const ld = (jsonld || []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n');
  const socials = [['Instagram', cfg.instagramUrl, cfg.instagramHandle], ['TikTok', cfg.tiktokUrl], ['Facebook', cfg.facebookUrl], ['X', cfg.xUrl]]
    .filter(([, u]) => u)
    .map(([n, u, h]) => `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(n === 'Instagram' && h ? h : n)}</a>`)
    .join('');
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1'}">
<meta name="theme-color" content="#0a0a0b">
${url ? `<link rel="canonical" href="${esc(url)}">` : ''}
${cfg.gscMetaToken ? `<meta name="google-site-verification" content="${esc(cfg.gscMetaToken)}">` : ''}
<meta property="og:type" content="${esc(ogType)}">
<meta property="og:locale" content="tr_TR">
<meta property="og:site_name" content="${esc(cfg.agencyName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${url ? `<meta property="og:url" content="${esc(url)}">` : ''}
${og ? `<meta property="og:image" content="${esc(og)}">\n<meta property="og:image:alt" content="${esc(ogAlt || cfg.agencyName)}">` : ''}
<meta name="twitter:card" content="${og ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
${og ? `<meta name="twitter:image" content="${esc(og)}">` : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-48.png" sizes="48x48" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="stylesheet" href="/css/style.css">
<script src="/js/boot.js"></script>
<script src="/js/main.js" defer></script>
${scripts.map((x) => `<script src="${x}" defer></script>`).join('\n')}
${ld}
</head>
<body>
<div class="progress" aria-hidden="true"></div>
<a class="skip" href="#icerik">İçeriğe geç</a>
<header class="site-header">
  <div class="wrap header__bar">
    <a class="brand" href="/" aria-label="${esc(cfg.agencyName)} - Ana Sayfa">
      <img class="brand__logo" src="/images/logo-mark.png" width="35" height="46" alt="">
      <span class="brand__name">${esc(cfg.agencyName)}</span>
    </a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">
      <span class="sr-only">Menüyü aç/kapat</span>
      <span class="nav-toggle__bars" aria-hidden="true"></span>
    </button>
    <nav id="site-nav" class="site-nav" aria-label="Ana menü"><ul>${nav}</ul></nav>
    <a class="admin-link" href="/yonetim/" rel="nofollow">Yönetici girişi</a>
  </div>
</header>
<main id="icerik">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer__grid">
    <div>
      <img class="footer__logo" src="/images/logo-full.png" width="900" height="473" alt="${esc(cfg.agencyName)} logosu" loading="lazy" decoding="async">
      <p class="footer__brand">${esc(cfg.agencyName)}</p>
      <p class="footer__text">${esc(cfg.tagline)}</p>
    </div>
    <nav aria-label="Alt menü"><ul class="footer__nav">${navItems.map((n) => `<li><a href="${n.href}">${esc(n.label)}</a></li>`).join('')}<li><a href="/kvkk/">KVKK Aydınlatma</a></li></ul></nav>
    <div class="footer__contact">
      ${cfg.email ? `<a href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a>` : ''}
      ${cfg.phone ? `<a href="tel:${esc(cfg.phone.replace(/[^+\d]/g, ''))}">${esc(cfg.phone)}</a>` : ''}
      ${cfg.address ? `<span class="footer__addr">${nl2br(cfg.address)}</span>` : ''}
      ${socials ? `<span class="footer__social">${socials}</span>` : ''}
    </div>
  </div>
  <div class="wrap footer__legal">
    <span>© ${new Date().getFullYear()} ${esc(cfg.agencyName)}. Tüm hakları saklıdır.</span>
  </div>
</footer>
${cfg.whatsapp ? `<a class="wa" href="https://wa.me/${esc(cfg.whatsapp)}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp ile yazın"><span>WhatsApp</span></a>` : ''}
</body>
</html>
`;
}

/** "25-30" / "28" biçimindeki yaş aralığını [en az, en çok] olarak döndürür. */
function ageBounds(r) {
  const m = /^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/.exec(String(r || '').trim());
  if (!m) return ['', ''];
  return [m[1], m[2] || m[1]];
}

const shortlistBtn = (p) => `<button type="button" class="pick" data-shortlist="${esc(p.slug)}" aria-pressed="false" aria-label="${esc(fullName(p))} oyuncusunu seçkime ekle" title="Seçkime ekle"><span aria-hidden="true">+</span></button>`;

function playerCard(p, i) {
  const eager = i < 4;
  const cover = p.photos[0];
  const meta = [p.gender, p.ageRange ? `${p.ageRange} yaş` : ''].filter(Boolean).join(' · ');
  const [amin, amax] = ageBounds(p.ageRange);
  return `<li class="players__item" data-gender="${esc(p.gender)}" data-city="${esc(p.city)}" data-amin="${amin}" data-amax="${amax}" data-h="${p.heightCm || ''}" data-name="${esc(fullName(p).toLocaleLowerCase('tr'))}">
  <a class="card" href="/oyuncular/${esc(p.slug)}/" aria-label="${esc(fullName(p))} profilini görüntüle">
    <div class="card__frame">
      <img src="${esc(thumb(cover))}" width="640" height="800" alt="${esc(fullName(p))} portre fotoğrafı"${eager ? ' fetchpriority="' + (i < 2 ? 'high' : 'auto') + '"' : ' loading="lazy"'} decoding="async">
    </div>
    <span class="card__index" aria-hidden="true">${pad(i + 1)}</span>
    <div class="card__caption">
      <h3 class="card__name">${esc(p.firstName)} <span>${esc(p.lastName)}</span></h3>
      <p class="card__meta">${esc(meta)}</p>
    </div>
  </a>
  ${shortlistBtn(p)}
</li>`;
}

const playersGrid = (players) =>
  players.length
    ? `<ul class="players" role="list">${players.map(playerCard).join('\n')}</ul>`
    : '<p class="empty">Yakında yeni profiller eklenecek.</p>';

function rosterRow(p, i) {
  const cover = p.photos[0];
  const meta = [p.gender, p.ageRange ? `${p.ageRange} yaş` : ''].filter(Boolean).join(' · ');
  const group = p.gender === 'Kadın' ? 'kadin' : p.gender === 'Erkek' ? 'erkek' : 'diger';
  return `<li class="roster__row" data-group="${group}" data-new="${p.isNew ? '1' : '0'}">
  <a href="/oyuncular/${esc(p.slug)}/" aria-label="${esc(fullName(p))} profilini görüntüle">
    <span class="roster__idx" aria-hidden="true">${pad(i + 1)}</span>
    <span class="roster__name">${esc(p.firstName)} <em>${esc(p.lastName)}</em>${p.isNew ? '<span class="roster__badge">Yeni yüz</span>' : ''}</span>
    <span class="roster__city">${esc(p.city)}</span>
    <span class="roster__meta">${esc(meta)}</span>
    <img class="roster__thumb" src="${esc(thumb(cover))}" width="96" height="120" alt="" loading="lazy" decoding="async">
  </a>
</li>`;
}

/** "Proje adı | Yapım / marka | Yıl" satırlarını ayrıştırır. */
function parseProjects(lines) {
  return (Array.isArray(lines) ? lines : []).map((l) => {
    const [title = '', client = '', year = ''] = String(l).split('|').map((x) => x.trim());
    return { title, client, year };
  }).filter((x) => x.title);
}

function homePage({ cfg, players }) {
  const lead = cfg.heroLead || cfg.description;
  const women = players.filter((p) => p.gender === 'Kadın').length;
  const men = players.filter((p) => p.gender === 'Erkek').length;
  const fresh = players.filter((p) => p.isNew).length;
  const featuredAll = players.filter((p) => p.featured);
  const featured = (featuredAll.length ? featuredAll : players).slice(0, 8);
  const slidePool = players.filter((p) => p.isNew && p.photos.length);
  if (cfg.heroOrder === 'newest') slidePool.sort((a, b) => b.id - a.id);
  const slides = slidePool.slice(0, Math.min(10, Math.max(1, Number(cfg.heroMax) || 6)));
  const heroMs = Math.round(Math.min(15, Math.max(3, Number(cfg.heroInterval) || 6.5)) * 1000);
  const reelEmbed = cfg.showreelUrl ? embedUrl(cfg.showreelUrl) : null;
  const projects = parseProjects(cfg.projects);
  const partners = Array.isArray(cfg.partners) ? cfg.partners : [];
  const areas = ['Film', 'Dizi', 'Reklam', 'Dijital', 'Tiyatro'];
  const ticker = areas.concat(areas).map((a) => `<span>${esc(a)}</span>`).join('');
  const pillars = [
    ['Temsil', 'Oyuncunun profilini, portfolyosunu ve iletişimini yönetir; uygun projelerde adını öne çıkarırız.'],
    ['Gelişim', 'Fotoğraf, özgeçmiş ve showreel hazırlığında yön gösterir, kariyer adımlarında yanında oluruz.'],
    ['Casting', 'Yapımcı ve yönetmenin aradığı karaktere uygun oyuncuları seçer, seçmeleri organize ederiz.'],
  ];
  const body = `
<section class="hero hero--split">
  <div class="hero__bg" aria-hidden="true"></div>
  ${slides.length ? `<div class="hero__slides" data-interval="${heroMs}" role="group" aria-roledescription="slayt gösterisi" aria-label="Yeni yüzler">${slides.map((p, i) => `<figure class="hero__slide${i === 0 ? ' is-active' : ''}">
      <img src="${esc(photo(p.photos[0]))}" srcset="${esc(thumb(p.photos[0]))} 640w, ${esc(photo(p.photos[0]))} 1600w" sizes="(max-width: 960px) 100vw, 50vw" width="1600" height="2000" alt="${esc(fullName(p))} portre fotoğrafı"${i === 0 ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">
      <figcaption><a href="/oyuncular/${esc(p.slug)}/"><span>Yeni yüz</span> ${esc(fullName(p))}</a></figcaption>
    </figure>`).join('')}</div>` : ''}
  <div class="wrap hero__grid">
    <div class="hero__inner">
      <p class="eyebrow">Cast · Menajerlik · Film · Dizi · Reklam</p>
      <h1 class="hero__title">${esc(cfg.heroTitle)}</h1>
      <p class="hero__lead">${esc(lead)}</p>
      <ul class="hero__cats" role="list">
        <li><a href="#oyuncular" data-filter="kadin"><span>01</span> Kadın <small>${pad(women)}</small></a></li>
        <li><a href="#oyuncular" data-filter="erkek"><span>02</span> Erkek <small>${pad(men)}</small></a></li>
        <li><a href="#oyuncular" data-filter="yeni"><span>03</span> Yeni yüz <small>${pad(fresh)}</small></a></li>
      </ul>
      <a class="btn" href="#oyuncular">Tüm oyuncuları görün <span aria-hidden="true">↓</span></a>
    </div>
  </div>
  <div class="wrap hero__meta" aria-hidden="true">
    <span>${pad(players.length)} oyuncu</span><span>Film — Dizi — Reklam</span>
  </div>
</section>
<div class="ticker" aria-hidden="true"><div class="ticker__track">${ticker}${ticker}</div></div>

<section class="section" id="hakkimizda" aria-labelledby="hak-baslik">
  <div class="wrap">
    <div class="section__head reveal"><p class="eyebrow">Ne yapıyoruz</p><h2 id="hak-baslik" class="section__title">Temsil, gelişim ve casting.</h2></div>
    <ul class="pillars" role="list">${pillars.map(([t, d], i) => `<li class="pillars__item reveal"><span class="pillars__num">${pad(i + 1)}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></li>`).join('')}</ul>
    <p class="note"><a class="link" href="/hakkimizda/">Ajansımız hakkında daha fazlası →</a></p>
  </div>
</section>

${players.length ? `<section class="section section--alt" id="one-cikanlar" aria-labelledby="oc-baslik">
  <div class="wrap">
    <div class="section__head reveal"><p class="eyebrow">Seçki</p><h2 id="oc-baslik" class="section__title">Öne çıkan oyuncular</h2></div>
    ${playersGrid(featured)}
  </div>
</section>` : ''}

<section class="section" id="oyuncular" aria-labelledby="oyuncular-baslik">
  <div class="wrap">
    <div class="section__head reveal"><p class="eyebrow">Kadro</p><h2 id="oyuncular-baslik" class="section__title">Oyuncu kadrosu</h2></div>
    ${players.length ? `<div class="filters" role="group" aria-label="Kadroyu filtrele">
      <button type="button" class="filters__btn is-active" data-filter="all" aria-pressed="true">Tümü <small>${pad(players.length)}</small></button>
      <button type="button" class="filters__btn" data-filter="kadin" aria-pressed="false">Kadın <small>${pad(women)}</small></button>
      <button type="button" class="filters__btn" data-filter="erkek" aria-pressed="false">Erkek <small>${pad(men)}</small></button>
      <button type="button" class="filters__btn" data-filter="yeni" aria-pressed="false">Yeni yüz <small>${pad(fresh)}</small></button>
    </div>
    <ul class="roster" role="list">${players.map(rosterRow).join('\n')}</ul>` : '<p class="empty">Yakında yeni profiller eklenecek.</p>'}
  </div>
</section>

${reelEmbed ? `<section class="section" id="showreel" aria-labelledby="reel-baslik"><div class="wrap"><div class="section__head reveal"><p class="eyebrow">Showreel</p><h2 id="reel-baslik" class="section__title">Tanıtım filmi</h2></div><div class="video"><iframe src="${esc(reelEmbed)}" title="${esc(cfg.agencyName)} tanıtım filmi" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></div></section>` : ''}

${projects.length ? `<section class="section section--alt" id="projeler" aria-labelledby="pr-baslik">
  <div class="wrap">
    <div class="section__head reveal"><p class="eyebrow">Referanslar</p><h2 id="pr-baslik" class="section__title">Seçilmiş projeler</h2></div>
    <ul class="entries entries--wide">${projects.map((x) => `<li class="reveal"><span class="entries__year">${esc(x.year)}</span><span class="entries__title">${esc(x.title)}</span><span class="entries__place">${esc(x.client)}</span></li>`).join('')}</ul>
  </div>
</section>` : ''}

${partners.length ? `<section class="section" id="ortaklar" aria-labelledby="ort-baslik">
  <div class="wrap">
    <div class="section__head reveal"><p class="eyebrow">Birlikte çalıştıklarımız</p><h2 id="ort-baslik" class="section__title">İş ortakları</h2></div>
    <ul class="partners" role="list">${partners.map((x) => `<li class="reveal">${esc(x)}</li>`).join('')}</ul>
  </div>
</section>` : ''}

<section class="cta-band" id="iletisim-bandi">
  <div class="wrap">
    <h2>Birlikte çalışalım.</h2>
    <p class="note">Projeniz için oyuncu mu arıyorsunuz, yoksa oyuncu olarak mı başvurmak istiyorsunuz?</p>
    <p class="cta-band__actions"><a class="btn btn--solid" href="/proje-talebi/">Proje talebi gönderin</a>${cfg.applicationsOpen ? ' <a class="btn" href="/basvuru/">Oyuncu başvurusu</a>' : ''}</p>
  </div>
</section>`;
  const m = seo.pageMeta(cfg, 'home');
  return layout({ cfg, urlPath: '/', title: m.title, description: m.description, body, active: 'home', jsonld: seo.schemaFor(cfg, 'home'), ogAlt: cfg.agencyName });
}

function playersPage({ cfg, players }) {
  const cities = [...new Set(players.map((p) => p.city).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const genders = [...new Set(players.map((p) => p.gender).filter(Boolean))];
  const opt = (arr) => arr.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  const filters = players.length > 1 ? `
    <form class="pfilter" data-pfilter role="search" aria-label="Oyuncuları filtrele" novalidate>
      <button type="button" class="btn btn--sm pfilter__toggle" data-pfilter-toggle aria-expanded="false">Filtrele</button>
      <label class="pfilter__f pfilter__f--q"><span>Ad ara</span><input type="search" name="q" maxlength="60" autocomplete="off" placeholder="Ad veya soyad"></label>
      ${genders.length > 1 ? `<label class="pfilter__f"><span>Cinsiyet</span><select name="gender"><option value="">Tümü</option>${opt(genders)}</select></label>` : ''}
      ${cities.length > 1 ? `<label class="pfilter__f"><span>Şehir</span><select name="city"><option value="">Tümü</option>${opt(cities)}</select></label>` : ''}
      <label class="pfilter__f pfilter__f--n"><span>Yaş</span><span class="pfilter__pair"><input type="number" name="amin" min="1" max="99" inputmode="numeric" placeholder="en az" aria-label="En az yaş"><input type="number" name="amax" min="1" max="99" inputmode="numeric" placeholder="en çok" aria-label="En çok yaş"></span></label>
      <label class="pfilter__f pfilter__f--n"><span>Boy (cm)</span><span class="pfilter__pair"><input type="number" name="hmin" min="50" max="250" inputmode="numeric" placeholder="en az" aria-label="En az boy"><input type="number" name="hmax" min="50" max="250" inputmode="numeric" placeholder="en çok" aria-label="En çok boy"></span></label>
      <button class="btn btn--sm pfilter__reset" type="reset">Temizle</button>
      <p class="pfilter__count" data-pcount aria-live="polite"></p>
    </form>
    <p class="empty" data-pempty hidden>Bu ölçütlere uyan oyuncu bulunamadı. Filtreleri değiştirmeyi deneyin.</p>` : '';
  const body = `
<section class="page-head">
  <div class="wrap">
    <p class="eyebrow">Portfolyo</p>
    <h1 class="page-head__title">Oyuncularımız</h1>
    <p class="page-head__lead">Film, dizi ve reklam yapımları için oyuncu portfolyomuz. Bir profili açmak için fotoğrafa tıklayın; beğendiklerinizi <strong>+</strong> ile seçkinize ekleyip bağlantı veya PDF olarak paylaşabilirsiniz.</p>
  </div>
</section>
<section class="section section--tight">
  <div class="wrap">${filters}${playersGrid(players)}</div>
</section>`;
  const m = seo.pageMeta(cfg, 'players');
  return layout({ cfg, urlPath: '/oyuncularimiz/', title: m.title, description: m.description, body, active: 'players', jsonld: seo.schemaFor(cfg, 'players', { players }), scripts: ['/js/filters.js'] });
}

/** Seçki sayfası: yalnızca yayındaki oyuncuların herkese açık bilgileri gösterilir. */
function shortlistPage({ cfg, players, slugs }) {
  const qs = slugs.length ? '?o=' + slugs.join(',') : '';
  const contactLine = [cfg.phone, cfg.email].filter(Boolean).map(esc).join(' · ');
  const body = `
<section class="page-head">
  <div class="wrap">
    <p class="eyebrow">Seçki</p>
    <h1 class="page-head__title">Oyuncu <em>seçkisi</em></h1>
    <p class="page-head__lead">${players.length ? `${players.length} oyuncu seçildi. Bu sayfanın bağlantısını paylaşabilir veya PDF olarak kaydedebilirsiniz.` : 'Seçkiniz henüz boş. Oyuncular sayfasında beğendiğiniz profillerin üzerindeki <strong>+</strong> düğmesine basın.'}</p>
  </div>
</section>
<section class="section section--tight">
  <div class="wrap">
    <div class="seckim__actions" data-seckim-actions${players.length ? '' : ' hidden'}>
      <button class="btn btn--solid" type="button" data-seckim-print>PDF olarak kaydet / yazdır</button>
      <button class="btn" type="button" data-seckim-copy>Bağlantıyı kopyala</button>
      <a class="btn" href="/proje-talebi/${esc(qs)}">Bu seçki için proje talebi gönder</a>
      <button class="btn btn--ghost" type="button" data-seckim-clear>Seçkiyi temizle</button>
    </div>
    <p class="note" data-seckim-msg role="status" hidden></p>
    ${players.length ? `<ol class="seckim" data-seckim-list>${players.map((p, i) => {
      const cover = p.photos[0];
      const rows = [['Cinsiyet', p.gender], ['Yaş', p.ageRange ? p.ageRange + ' yaş' : ''], ['Boy', p.height], ['Kilo', p.weight], ['Şehir', p.city], ['Saç', p.hair], ['Göz', p.eyes]].filter(([, v]) => v);
      return `<li class="seckim__item" data-slug="${esc(p.slug)}">
        <a class="seckim__photo" href="/oyuncular/${esc(p.slug)}/"><img src="${esc(thumb(cover))}" width="320" height="400" alt="${esc(fullName(p))} portre fotoğrafı" loading="${i < 6 ? 'eager' : 'lazy'}"></a>
        <div class="seckim__body">
          <h2 class="seckim__name"><a href="/oyuncular/${esc(p.slug)}/">${esc(p.firstName)} <em>${esc(p.lastName)}</em></a></h2>
          ${p.tagline ? `<p class="seckim__tag">${esc(p.tagline)}</p>` : ''}
          <dl class="seckim__dl">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
          <button type="button" class="btn btn--ghost btn--sm seckim__rm" data-seckim-remove="${esc(p.slug)}">Seçkiden çıkar</button>
        </div>
      </li>`;
    }).join('')}</ol>
    <p class="seckim__foot">${esc(cfg.agencyName)}${contactLine ? ' · ' + contactLine : ''}</p>` : ''}
  </div>
</section>`;
  const m = seo.pageMeta(cfg, 'shortlist');
  return layout({ cfg, urlPath: '/seckim/', title: m.title, description: m.description, body, active: 'shortlist', noindex: true, scripts: ['/js/shortlist.js'] });
}

/** 3B galeri demosu: gerçek yayındaki oyuncular; az sayıda varsa halka dolsun diye tekrarlanır. */
function demo3dPage({ cfg, players }) {
  const base = players.filter((p) => p.photos.length);
  let ring = [];
  if (base.length) while (ring.length < 10) ring = ring.concat(base);
  ring = ring.slice(0, Math.max(10, base.length));
  const cards = ring.map((p, i) => `<a class="d3__card" href="/oyuncular/${esc(p.slug)}/" aria-label="${esc(fullName(p))} profilini aç"><img src="${esc(thumb(p.photos[0]))}" width="320" height="400" alt="${esc(fullName(p))}" ${i < 4 ? '' : 'loading="lazy"'}><span>${esc(fullName(p))}</span></a>`).join('');
  const body = `<link rel="stylesheet" href="/css/demo3d.css">
<section class="d3" aria-label="3B oyuncu galerisi">
  <span class="d3__tag">3B demo · taslak</span>
  <div class="d3__title"><h1>Kameranın aradığı <em>yüzler</em></h1><p>Sürükle · çevir · profile git</p></div>
  <div class="d3__floor" aria-hidden="true"></div>
  <div class="d3__scene"><div class="d3__ring">${cards}</div></div>
  <p class="d3__hint">Fare / parmakla sürükleyin · tekerlek ve ← → tuşları da çalışır</p>
</section>`;
  return layout({ cfg, urlPath: '/3d/', title: '3B galeri demosu | ' + cfg.agencyName, description: '3B oyuncu galerisi demosu.', body, active: '', noindex: true, scripts: ['/js/demo3d.js'] });
}

const fmtPostDate = (d) => (d ? new Date(String(d).replace(' ', 'T') + 'Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' }) : '');
const paragraphs = (t) => String(t || '').split(/\n{2,}/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${nl2br(x)}</p>`).join('\n');

function postsPage({ cfg, list }) {
  const body = `
<section class="page-head"><div class="wrap">
  <p class="eyebrow">Haberler</p><h1 class="page-head__title">Haberler ve <em>duyurular</em></h1>
  <p class="page-head__lead">Set haberleri, yeni yüzler ve ajansımızdan duyurular.</p>
</div></section>
<section class="section section--tight"><div class="wrap">
  ${list.length ? `<ul class="posts" role="list">${list.map((x) => `<li class="posts__item"><a href="/haberler/${esc(x.slug)}/"><time datetime="${esc(String(x.published_at).slice(0, 10))}">${esc(fmtPostDate(x.published_at))}</time><h2>${esc(x.title)}</h2>${x.excerpt ? `<p>${esc(x.excerpt)}</p>` : ''}<span class="posts__more">Devamını oku →</span></a></li>`).join('')}</ul>` : '<p class="empty">Henüz haber yok.</p>'}
</div></section>`;
  const m = seo.pageMeta(cfg, 'posts');
  return layout({ cfg, urlPath: '/haberler/', title: m.title, description: m.description, body, active: 'posts' });
}

function postPage({ cfg, post }) {
  const desc = seo.clip(post.excerpt || String(post.body).replace(/\s+/g, ' '), 160);
  const body = `
<article class="section section--tight post"><div class="wrap wrap--narrow">
  <nav class="crumbs" aria-label="Sayfa yolu"><a href="/haberler/">← Tüm haberler</a></nav>
  <time class="post__date" datetime="${esc(String(post.published_at).slice(0, 10))}">${esc(fmtPostDate(post.published_at))}</time>
  <h1 class="page-head__title">${esc(post.title)}</h1>
  ${post.excerpt ? `<p class="page-head__lead">${esc(post.excerpt)}</p>` : ''}
  <div class="post__body">${paragraphs(post.body)}</div>
</div></article>`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'Article', headline: post.title, datePublished: String(post.published_at).replace(' ', 'T') + 'Z', dateModified: String(post.updated_at).replace(' ', 'T') + 'Z', description: desc, publisher: { '@type': 'Organization', name: cfg.agencyName } }];
  return layout({ cfg, urlPath: `/haberler/${post.slug}/`, title: seo.clip(`${post.title} | ${cfg.agencyName}`, 70), description: desc, body, active: 'posts', ogType: 'article', jsonld });
}

const REQUEST_TYPES = ['Film', 'Dizi', 'Reklam filmi', 'Klip', 'Tiyatro', 'Diğer'];

function requestPage({ cfg, token, errors, values = {}, picked = [] }) {
  const v = (k) => esc(values[k] || '');
  const body = `
<section class="page-head">
  <div class="wrap">
    <p class="eyebrow">Yapımcılar için</p>
    <h1 class="page-head__title">Proje <em>talebi</em></h1>
    <p class="page-head__lead">Projeniz ve aradığınız rolleri paylaşın; uygun oyuncu profilleriyle size dönüş yapalım.</p>
  </div>
</section>
<section class="section section--tight">
  <div class="wrap contact">
    <form class="form" method="post" action="/proje-talebi/" novalidate>
      ${alerts({ errors })}
      <input type="hidden" name="_t" value="${esc(token)}">
      <input type="hidden" name="o" value="${esc(picked.map((p) => p.slug).join(','))}">
      <div class="hp" aria-hidden="true"><label>Bu alanı boş bırakın<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
      ${picked.length ? `<p class="note">Seçkinizdeki oyuncular talebe eklenecek: <strong>${picked.map((p) => esc(fullName(p))).join(', ')}</strong></p>` : ''}
      <div class="field"><label for="r-name">Ad Soyad</label><input id="r-name" name="name" type="text" autocomplete="name" maxlength="100" required value="${v('name')}"></div>
      <div class="field"><label for="r-company">Yapım şirketi / ajans / marka</label><input id="r-company" name="company" type="text" autocomplete="organization" maxlength="120" value="${v('company')}"></div>
      <div class="field"><label for="r-email">E-posta</label><input id="r-email" name="email" type="email" autocomplete="email" maxlength="254" required value="${v('email')}"></div>
      <div class="field"><label for="r-phone">Telefon</label><input id="r-phone" name="phone" type="tel" autocomplete="tel" maxlength="24" value="${v('phone')}"></div>
      <div class="field"><label for="r-type">Proje türü</label><select id="r-type" name="project_type"><option value="">Seçiniz</option>${REQUEST_TYPES.map((t) => `<option${values.project_type === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div class="field"><label for="r-title">Proje adı (varsa)</label><input id="r-title" name="project_title" type="text" maxlength="120" value="${v('project_title')}"></div>
      <div class="field"><label for="r-roles">Aranan roller</label><textarea id="r-roles" name="roles" rows="3" maxlength="1500" required placeholder="Örn. cinsiyet, yaş aralığı, karakter özellikleri">${v('roles')}</textarea></div>
      <div class="field"><label for="r-desc">Proje hakkında bilgi</label><textarea id="r-desc" name="description" rows="4" maxlength="3000">${v('description')}</textarea></div>
      <div class="field"><label for="r-date">Tahmini çekim başlangıç tarihi</label><input id="r-date" name="shoot_start" type="date" value="${v('shoot_start')}"></div>
      <div class="field"><label for="r-budget">Bütçe bilgisi (isteğe bağlı)</label><input id="r-budget" name="budget" type="text" maxlength="120" value="${v('budget')}"></div>
      <label class="check"><input type="checkbox" name="consent" value="1" required><span>Talebimin yanıtlanabilmesi için kişisel verilerimin işlenmesini, <a href="/kvkk/" target="_blank">KVKK Aydınlatma Metni</a> kapsamında kabul ediyorum.</span></label>
      <button class="btn btn--solid" type="submit">Talebi gönder</button>
    </form>
  </div>
</section>`;
  const m = seo.pageMeta(cfg, 'request');
  return layout({ cfg, urlPath: '/proje-talebi/', title: m.title, description: m.description, body, active: 'contact', noindex: !!(errors && errors.length) });
}

const dlRow = (label, value) => (value ? `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>` : '');

function creditGroup(label, items) {
  if (!items || !items.length) return '';
  return `<div class="credits__group">
    <h4 class="credits__label">${esc(label)}</h4>
    <ul class="credits__list">${items
      .map((c) => `<li><span class="credits__year">${esc(c.year)}</span><span class="credits__title">${esc(c.title)}</span><span class="credits__role">${esc(c.detail)}${c.note ? ' · ' + esc(c.note) : ''}</span></li>`)
      .join('')}</ul>
  </div>`;
}

function entryList(items) {
  if (!items || !items.length) return '<p class="note">Bilgi eklenmemiş.</p>';
  return `<ul class="entries">${items
    .map((e) => `<li><span class="entries__year">${esc(e.year)}</span><span class="entries__title">${esc(e.title)}</span><span class="entries__place">${esc(e.detail)}</span></li>`)
    .join('')}</ul>`;
}

/** YouTube / Vimeo bağlantısını güvenli gömme adresine çevirir; tanınmazsa null. */
function embedUrl(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, '');
    let id;
    if (h === 'youtu.be') id = u.pathname.slice(1);
    else if (h === 'youtube.com' || h === 'm.youtube.com') id = u.pathname.startsWith('/embed/') ? u.pathname.split('/')[2] : u.pathname.startsWith('/shorts/') ? u.pathname.split('/')[2] : u.searchParams.get('v');
    if (id && /^[\w-]{11}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
    if (h === 'vimeo.com') {
      const m = /^\/(\d{6,12})/.exec(u.pathname);
      if (m) return `https://player.vimeo.com/video/${m[1]}`;
    }
  } catch { /* geçersiz */ }
  return null;
}

function playerPage({ cfg, p, prev, next }) {
  const name = fullName(p);
  const cover = p.photos[0];
  const gallery = p.photos
    .map((ph, k) => `<li><a class="gallery__item" href="${esc(photo(ph))}" data-lightbox data-alt="${esc(name)} — fotoğraf ${k + 1}">
        <img src="${esc(thumb(ph))}" width="640" height="800" alt="${esc(ph.alt || name + ' — fotoğraf ' + (k + 1))}" loading="lazy" decoding="async">
      </a></li>`)
    .join('');
  const credits = [creditGroup('Film', p.credits.film), creditGroup('Dizi', p.credits.dizi), creditGroup('Reklam', p.credits.reklam), creditGroup('Tiyatro', p.credits.tiyatro)].join('');
  const embed = p.showreelUrl ? embedUrl(p.showreelUrl) : null;
  const eyebrow = [p.gender, p.ageRange ? `${p.ageRange} yaş` : ''].filter(Boolean).join(' · ');
  const body = `
<article class="profile">
  <div class="wrap profile__top">
    <div class="profile__cover">
      <a class="profile__cover-link" href="${esc(photo(cover))}" data-lightbox data-alt="${esc(name)} — kapak fotoğrafı">
        <img src="${esc(photo(cover))}" width="800" height="1000" alt="${esc(name)} — kapak fotoğrafı" fetchpriority="high" decoding="async">
      </a>
    </div>
    <div class="profile__info">
      <nav class="crumbs" aria-label="Sayfa yolu"><a href="/oyuncularimiz/">← Tüm oyuncular</a></nav>
      <p class="eyebrow">${esc(eyebrow)}</p>
      <h1 class="profile__name">${esc(p.firstName)} <span>${esc(p.lastName)}</span></h1>
      ${p.tagline ? `<p class="profile__tagline">${esc(p.tagline)}</p>` : ''}
      ${p.bio ? `<p class="profile__bio">${nl2br(p.bio)}</p>` : ''}
      <p class="profile__pick"><button type="button" class="btn btn--sm" data-shortlist="${esc(p.slug)}" data-label="1" aria-pressed="false">+ Seçkime ekle</button> <a class="btn btn--ghost btn--sm" href="/seckim/">Seçkimi gör</a></p>
      <dl class="stats">
        ${dlRow('Yaş aralığı', p.ageRange ? p.ageRange + ' yaş' : '')}
        ${dlRow('Boy', p.height)}
        ${dlRow('Kilo', p.weight)}
        ${dlRow('Vücut yapısı', p.build)}
        ${dlRow('Saç', p.hair)}
        ${dlRow('Göz', p.eyes)}
      </dl>
      ${p.languages.length ? `<div class="profile__block"><h2 class="block__title">Yabancı diller</h2><ul class="langs">${p.languages.map((l) => `<li><strong>${esc(l.name)}</strong><span>${esc(l.level)}</span></li>`).join('')}</ul></div>` : ''}
      ${p.skills.length ? `<div class="profile__block"><h2 class="block__title">Yetenekler</h2><ul class="tags">${p.skills.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
      ${p.specialSkills.length ? `<div class="profile__block"><h2 class="block__title">Özel yetenekler</h2><ul class="tags tags--accent">${p.specialSkills.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
      <div class="profile__links">
        ${p.hasCv ? `<a class="btn btn--small" href="/medya/cv/${p.id}" target="_blank" rel="noopener">CV'yi indir (PDF)</a>` : ''}
        ${p.showreelUrl && !embed ? `<a class="btn btn--small" href="${esc(p.showreelUrl)}" target="_blank" rel="noopener noreferrer">Tanıtım videosu</a>` : ''}
      </div>
    </div>
  </div>
  ${embed ? `<section class="section section--tight" aria-labelledby="video-baslik"><div class="wrap"><div class="section__head"><p class="eyebrow">Showreel</p><h2 id="video-baslik" class="section__title">Tanıtım videosu</h2></div><div class="video"><iframe src="${esc(embed)}" title="${esc(name)} tanıtım videosu" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></div></section>` : ''}

  <section class="section" aria-labelledby="galeri-baslik">
    <div class="wrap">
      <div class="section__head"><p class="eyebrow">${pad(p.photos.length)} fotoğraf</p><h2 id="galeri-baslik" class="section__title">Fotoğraf galerisi</h2></div>
      <ul class="gallery" role="list">${gallery}</ul>
    </div>
  </section>

  <section class="section section--alt" aria-labelledby="cv-baslik">
    <div class="wrap cv">
      <div class="section__head"><p class="eyebrow">Özgeçmiş</p><h2 id="cv-baslik" class="section__title">CV</h2></div>
      <div class="cv__grid">
        <div class="cv__col">
          <h3 class="block__title">Oyunculuk eğitimi</h3>
          ${entryList(p.education)}
          <h3 class="block__title">Kurslar ve eğitimler</h3>
          ${entryList(p.courses)}
        </div>
        <div class="cv__col">
          <h3 class="block__title">Projeler</h3>
          <div class="credits">${credits || '<p class="note">Proje bilgisi eklenmemiş.</p>'}</div>
          ${p.experience.length ? `<h3 class="block__title">Oyunculuk deneyimi</h3>${entryList(p.experience)}` : ''}
        </div>
      </div>
    </div>
  </section>

  ${prev && next ? `<nav class="wrap pager" aria-label="Diğer oyuncular">
    <a class="pager__link" href="/oyuncular/${esc(prev.slug)}/" rel="prev"><span>Önceki</span><strong>${esc(fullName(prev))}</strong></a>
    <a class="pager__link pager__link--next" href="/oyuncular/${esc(next.slug)}/" rel="next"><span>Sonraki</span><strong>${esc(fullName(next))}</strong></a>
  </nav>` : ''}
</article>`;
  const m = seo.playerMeta(cfg, p);
  return layout({ cfg, urlPath: `/oyuncular/${p.slug}/`, title: m.title, description: m.description, body, active: 'players', jsonld: seo.schemaFor(cfg, 'player', { p, title: m.title }), ogImage: photo(cover), ogType: 'profile', ogAlt: `${name} — oyuncu profili` });
}

function aboutPage({ cfg }) {
  const areas = [
    ['Film', 'Sinema yapımları için rol önerileri ve oyuncu seçimi.'],
    ['Dizi', 'Dizi projelerinde ana, yan ve konuk oyuncu eşleştirmesi.'],
    ['Reklam', 'Marka filmleri için uygun yüz ve karakter bulma.'],
    ['Tiyatro', 'Sahne yapımları için oyuncu yönlendirme.'],
  ];
  const body = `
<section class="page-head">
  <div class="wrap">
    <p class="eyebrow">Hakkımızda</p>
    <h1 class="page-head__title">Doğru yüzü, <em>doğru hikâyeyle</em> buluşturuyoruz.</h1>
  </div>
</section>
<section class="section section--tight">
  <div class="wrap about">
    <div class="about__block reveal"><span class="about__num">01</span><h2>Ajansımız</h2><p>${nl2br(cfg.aboutAgency)}</p></div>
    <div class="about__block reveal"><span class="about__num">02</span><h2>Vizyonumuz</h2><p>${nl2br(cfg.aboutVision)}</p></div>
    <div class="about__block reveal"><span class="about__num">03</span><h2>Misyonumuz</h2><p>${nl2br(cfg.aboutMission)}</p></div>
  </div>
</section>
<section class="section section--alt">
  <div class="wrap">
    <div class="section__head reveal"><p class="eyebrow">Alanlarımız</p><h2 class="section__title">Çalışma alanlarımız</h2></div>
    <ul class="areas" role="list">${areas.map(([t, d]) => `<li class="areas__item reveal"><h3>${esc(t)}</h3><p>${esc(d)}</p></li>`).join('')}</ul>
  </div>
</section>
<section class="section">
  <div class="wrap services">
    <div class="section__head reveal"><p class="eyebrow">Hizmetler</p><h2 class="section__title">Oyuncularımıza sunduğumuz hizmetler</h2></div>
    <ul class="services__list">${cfg.services.map((s, i) => `<li class="reveal"><span>${pad(i + 1)}</span>${esc(s)}</li>`).join('')}</ul>
  </div>
</section>`;
  const m = seo.pageMeta(cfg, 'about');
  return layout({ cfg, urlPath: '/hakkimizda/', title: m.title, description: m.description, body, active: 'about', jsonld: seo.schemaFor(cfg, 'about', { title: m.title }) });
}

function alerts({ errors, ok }) {
  return `${ok ? `<div class="alert alert--ok" role="status">${esc(ok)}</div>` : ''}${errors && errors.length ? `<div class="alert alert--err" role="alert"><strong>Lütfen şunları düzeltin:</strong><ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}`;
}

function contactPage({ cfg, token, errors, ok, values = {} }) {
  const v = (k) => esc(values[k] || '');
  const body = `
<section class="page-head">
  <div class="wrap">
    <p class="eyebrow">İletişim</p>
    <h1 class="page-head__title">Bizimle <em>iletişime</em> geçin.</h1>
    <p class="page-head__lead">Proje, oyuncu önerisi veya başvuru için bize yazın.</p>
  </div>
</section>
<section class="section section--tight">
  <div class="wrap contact">
    <div class="contact__info">
      <dl class="contact__list">
        ${cfg.phone ? `<div><dt>Telefon</dt><dd><a href="tel:${esc(cfg.phone.replace(/[^+\d]/g, ''))}">${esc(cfg.phone)}</a></dd></div>` : ''}
        ${cfg.whatsapp ? `<div><dt>WhatsApp</dt><dd><a href="https://wa.me/${esc(cfg.whatsapp)}" target="_blank" rel="noopener noreferrer">Mesaj yazın</a></dd></div>` : ''}
        ${cfg.email ? `<div><dt>E-posta</dt><dd><a href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a></dd></div>` : ''}
        ${cfg.address ? `<div><dt>Adres</dt><dd>${nl2br(cfg.address)}</dd></div>` : ''}
        ${cfg.instagramUrl ? `<div><dt>Instagram</dt><dd><a href="${esc(cfg.instagramUrl)}" target="_blank" rel="noopener">${esc(cfg.instagramHandle || cfg.instagramUrl)}</a></dd></div>` : ''}
        ${!cfg.phone && !cfg.email && !cfg.address ? '<div><dt>İletişim</dt><dd>Lütfen formu kullanın.</dd></div>' : ''}
      </dl>
    </div>
    <form class="form" method="post" action="/iletisim/" novalidate>
      ${alerts({ errors, ok })}
      <input type="hidden" name="_t" value="${esc(token)}">
      <div class="hp" aria-hidden="true"><label>Bu alanı boş bırakın<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
      <div class="field"><label for="f-name">Ad Soyad</label><input id="f-name" name="name" type="text" autocomplete="name" maxlength="100" required value="${v('name')}"></div>
      <div class="field"><label for="f-email">E-posta</label><input id="f-email" name="email" type="email" autocomplete="email" maxlength="254" required value="${v('email')}"></div>
      <div class="field"><label for="f-phone">Telefon</label><input id="f-phone" name="phone" type="tel" autocomplete="tel" maxlength="24" value="${v('phone')}"></div>
      <div class="field"><label for="f-message">Mesaj</label><textarea id="f-message" name="message" rows="6" maxlength="3000" required>${v('message')}</textarea></div>
      <label class="check"><input type="checkbox" name="consent" value="1" required><span>Mesajımın yanıtlanabilmesi için kişisel verilerimin işlenmesini, <a href="/kvkk/" target="_blank">KVKK Aydınlatma Metni</a> kapsamında kabul ediyorum.</span></label>
      <button class="btn btn--solid" type="submit">Mesajı gönder</button>
    </form>
  </div>
</section>`;
  const m = seo.pageMeta(cfg, 'contact');
  return layout({ cfg, urlPath: '/iletisim/', title: m.title, description: m.description, body, active: 'contact', noindex: !!(errors && errors.length), jsonld: seo.schemaFor(cfg, 'contact', { title: m.title }) });
}

function applyPage({ cfg, token, errors, ok, values = {} }) {
  const v = (k) => esc(values[k] || '');
  const opts = (name, list) => list.map((o) => `<option value="${esc(o)}"${values[name] === o ? ' selected' : ''}>${esc(o)}</option>`).join('');
  const body = `
<section class="page-head">
  <div class="wrap">
    <p class="eyebrow">Oyuncu başvurusu</p>
    <h1 class="page-head__title">Aramıza <em>katılın.</em></h1>
    <p class="page-head__lead">Formu doldurun; başvurunuz ekibimiz tarafından incelenir. Başvurular otomatik olarak yayınlanmaz, yalnızca onay sonrası ve izninizle profil oluşturulur.</p>
  </div>
</section>
<section class="section section--tight">
  <div class="wrap">
  ${cfg.applicationsOpen ? `
    <form class="form form--wide" method="post" action="/basvuru/" enctype="multipart/form-data" novalidate>
      ${alerts({ errors, ok })}
      <input type="hidden" name="_t" value="${esc(token)}">
      <div class="hp" aria-hidden="true"><label>Bu alanı boş bırakın<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
      <div class="form__group"><h2>Kişisel bilgiler</h2></div>
      <div class="field"><label for="a-name">Ad Soyad *</label><input id="a-name" name="full_name" type="text" maxlength="100" required autocomplete="name" value="${v('full_name')}"></div>
      <div class="field__row">
        <div class="field"><label for="a-birth">Doğum tarihi *</label><input id="a-birth" name="birth_date" type="date" required value="${v('birth_date')}"></div>
        <div class="field"><label for="a-phone">Telefon *</label><input id="a-phone" name="phone" type="tel" maxlength="24" required autocomplete="tel" value="${v('phone')}"></div>
      </div>
      <div class="field"><label for="a-email">E-posta *</label><input id="a-email" name="email" type="email" maxlength="254" required autocomplete="email" value="${v('email')}"></div>
      <div class="field__row">
        <div class="field"><label for="a-height">Boy (cm)</label><input id="a-height" name="height_cm" type="number" inputmode="numeric" min="50" max="250" value="${v('height_cm')}"></div>
        <div class="field"><label for="a-weight">Kilo (kg)</label><input id="a-weight" name="weight_kg" type="number" inputmode="numeric" min="20" max="300" value="${v('weight_kg')}"></div>
      </div>
      <div class="form__group"><h2>Eğitim ve deneyim</h2></div>
      <div class="field"><label for="a-edu">Eğitim (oyunculuk eğitimi, okul, kurslar)</label><textarea id="a-edu" name="education" rows="4" maxlength="2000">${v('education')}</textarea></div>
      <div class="field"><label for="a-exp">Oyunculuk deneyimi ve projeler</label><textarea id="a-exp" name="experience" rows="4" maxlength="2000">${v('experience')}</textarea></div>
      <div class="field"><label for="a-skills">Yetenekler (dil, dans, spor, enstrüman…)</label><textarea id="a-skills" name="skills" rows="3" maxlength="1500">${v('skills')}</textarea></div>
      <div class="form__group"><h2>Fotoğraf ve özgeçmiş</h2></div>
      <div class="field"><label for="a-photos">Fotoğraflar * (en fazla 5; JPG, PNG, WebP; her biri en fazla 8 MB)</label><input id="a-photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple required><span class="hint">Yüz ve boy fotoğrafınızı, makyajsız/doğal bir çekimle ekleyin.</span></div>
      <div class="field"><label for="a-cv">CV (PDF, en fazla 5 MB)</label><input id="a-cv" name="cv" type="file" accept="application/pdf"></div>
      <div class="form__group"><h2>18 yaşından küçükler için</h2><p class="note">Başvuran 18 yaşından küçükse veli/vasi bilgisi zorunludur.</p></div>
      <div class="field__row">
        <div class="field"><label for="a-gname">Veli / vasi ad soyad</label><input id="a-gname" name="guardian_name" type="text" maxlength="100" value="${v('guardian_name')}"></div>
        <div class="field"><label for="a-gphone">Veli / vasi telefon</label><input id="a-gphone" name="guardian_phone" type="tel" maxlength="24" value="${v('guardian_phone')}"></div>
      </div>
      <div class="form__group"><h2>Onaylar</h2></div>
      <label class="check"><input type="checkbox" name="consent_info" value="1" required><span><a href="/kvkk/" target="_blank">KVKK Aydınlatma Metni</a>'ni okudum ve anladım. *</span></label>
      <label class="check"><input type="checkbox" name="consent_processing" value="1" required><span>Başvurumun değerlendirilmesi amacıyla fotoğraf, özgeçmiş ve iletişim dahil kişisel verilerimin işlenmesine açık rıza veriyorum. *</span></label>
      <label class="check"><input type="checkbox" name="consent_publish" value="1"><span>Başvurum kabul edilirse fotoğraf ve profil bilgilerimin (iletişim bilgilerim hariç) ajans web sitesinde yayınlanmasına izin veriyorum. (İsteğe bağlı)</span></label>
      <button class="btn btn--solid" type="submit">Başvuruyu gönder</button>
      <p class="note">* ile işaretli alanlar zorunludur.</p>
    </form>` : `<p class="empty">Başvurular şu anda kapalıdır.</p>`}
  </div>
</section>`;
  const m = seo.pageMeta(cfg, 'apply');
  return layout({ cfg, urlPath: '/basvuru/', title: m.title, description: m.description, body, active: 'apply', noindex: !!(errors && errors.length), scripts: ['/js/imgopt.js', '/js/apply.js'] });
}

function thanksPage({ cfg, title, text }) {
  const body = `<section class="page-head page-head--center"><div class="wrap"><p class="eyebrow">Teşekkürler</p><h1 class="page-head__title">${esc(title)}</h1><p class="page-head__lead">${esc(text)}</p><a class="btn" href="/">Ana sayfaya dön</a></div></section>`;
  return layout({ cfg, urlPath: '/tesekkurler/', title: `${title} — ${cfg.agencyName}`, description: title, body, active: '', noindex: true });
}

function kvkkPage({ cfg }) {
  const body = `<section class="page-head"><div class="wrap"><p class="eyebrow">KVKK</p><h1 class="page-head__title">Aydınlatma Metni</h1></div></section>
<section class="section section--tight"><div class="wrap prose">${cfg.kvkkText.split(/\n\n+/).map((p) => `<p>${nl2br(p)}</p>`).join('')}</div></section>`;
  const m = seo.pageMeta(cfg, 'kvkk');
  return layout({ cfg, urlPath: '/kvkk/', title: m.title, description: m.description, body, active: '' });
}

function notFoundPage({ cfg }) {
  const body = `<section class="page-head page-head--center"><div class="wrap"><p class="eyebrow">404</p><h1 class="page-head__title">Sayfa bulunamadı.</h1><p class="page-head__lead">Aradığınız sayfa taşınmış veya hiç var olmamış olabilir.</p><a class="btn" href="/">Ana sayfaya dön</a></div></section>`;
  return layout({ cfg, urlPath: '/404', title: `Sayfa bulunamadı — ${cfg.agencyName}`, description: 'Sayfa bulunamadı.', body, active: '', noindex: true });
}

module.exports = { postsPage, postPage, demo3dPage, homePage, playersPage, shortlistPage, requestPage, playerPage, REQUEST_TYPES, aboutPage, contactPage, applyPage, thanksPage, kvkkPage, notFoundPage, embedUrl };
