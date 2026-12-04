// SEO yardımcıları: başlık/açıklama kuralları, Schema.org (JSON-LD), sitemap.xml ve robots.txt üretimi.
// Gerçek alan adı tanımlı değilse hiçbir mutlak adres üretilmez (örnek/localhost adresi kullanılmaz).
const { baseUrl } = require('./models/settings');
const players = require('./models/players');
const { esc } = require('./util');

const clip = (s, n) => {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 20)).replace(/[,.;:\-–\s]+$/, '') + '…';
};

const abs = (cfg, p) => { const b = baseUrl(cfg); return b ? b + p : ''; };

/** Her sayfa için başlık + açıklama (anahtar kelimeler doğal biçimde başlık/açıklama/H1 içinde). */
function pageMeta(cfg, key, extra = {}) {
  const brand = cfg.agencyName;
  const M = {
    home: {
      title: cfg.homeTitle || `${brand} | Cast Ajansı ve Oyuncu Menajerliği`,
      description: cfg.description,
    },
    players: {
      title: `Oyuncularımız | Profesyonel Oyuncu Kadrosu – ${brand}`,
      description: `${brand} oyuncu kadrosu: film, dizi ve reklam yapımları için fotoğraflı oyuncu profilleri, özgeçmiş, boy-kilo ve yetenek bilgileri.`,
    },
    about: {
      title: `Hakkımızda | Cast ve Menajerlik Ajansı – ${brand}`,
      description: `${brand} hakkında: vizyonumuz, misyonumuz, çalışma alanlarımız ve oyunculara sunduğumuz cast ve menajerlik hizmetleri.`,
    },
    contact: {
      title: `İletişim | ${brand}`,
      description: `${brand} ile iletişime geçin: proje, cast talebi veya oyuncu önerisi için telefon, e-posta ve iletişim formu.`,
    },
    apply: {
      title: `Oyuncu Başvurusu | Oyuncu Olmak İçin Başvurun – ${brand}`,
      description: `${brand} oyuncu başvuru formu: fotoğraf ve özgeçmişinizle online başvurun, başvurunuz ekibimizce değerlendirilsin.`,
    },
    request: {
      title: `Proje Talebi | Cast ve Oyuncu Talebi – ${brand}`,
      description: `${brand} için proje talebi formu: film, dizi ve reklam projeleriniz için aradığınız oyuncu profillerini iletin.`,
    },
    posts: {
      title: `Haberler ve Duyurular | ${brand}`,
      description: `${brand} haberleri: set haberleri, yeni yüzler ve ajansımızdan duyurular.`,
    },
    shortlist: {
      title: `Oyuncu Seçkisi | ${brand}`,
      description: `${brand} oyuncu seçkisi.`,
    },
    kvkk: {
      title: `KVKK Aydınlatma Metni | ${brand}`,
      description: `${brand} kişisel verilerin korunması (KVKK) aydınlatma metni.`,
    },
  };
  return { title: clip(M[key].title, 70), description: clip(M[key].description, 160), ...extra };
}

function playerMeta(cfg, p) {
  const name = `${p.firstName} ${p.lastName}`;
  const title = p.seoTitle || `${name} | Oyuncu Profili – ${cfg.agencyName}`;
  const facts = [p.gender, p.ageRange ? `${p.ageRange} yaş` : '', p.height, p.hair && `${p.hair} saç`, p.eyes && `${p.eyes} göz`].filter(Boolean).join(', ');
  const auto = `${name}${facts ? ' – ' + facts : ''}. ${p.tagline ? p.tagline.replace(/[.!?]+$/, '') + '. ' : ''}${cfg.agencyName} oyuncu profili: fotoğraflar, özgeçmiş, eğitim ve projeler.`;
  return { title: clip(title, 70), description: clip(p.seoDescription || auto, 160) };
}

// --- Schema.org
const ld = (cfg, b) => ({ '@context': 'https://schema.org', ...b });

function orgNode(cfg) {
  const b = baseUrl(cfg);
  const sameAs = [cfg.instagramUrl].filter(Boolean);
  return {
    '@type': 'Organization',
    '@id': b ? `${b}/#organization` : undefined,
    name: cfg.agencyName,
    description: cfg.description,
    ...(b ? { url: b + '/', logo: { '@type': 'ImageObject', url: b + '/images/logo-512.png', width: 512, height: 512 } } : {}),
    ...(cfg.email ? { email: cfg.email } : {}),
    ...(cfg.phone ? { telephone: cfg.phone } : {}),
    ...(cfg.address ? { address: { '@type': 'PostalAddress', streetAddress: cfg.address.replace(/\s*\n\s*/g, ', '), addressCountry: 'TR' } } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
}

function breadcrumb(cfg, trail) {
  const b = baseUrl(cfg);
  if (!b) return null;
  return ld(cfg, {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: b + path })),
  });
}

function schemaFor(cfg, key, extra = {}) {
  const b = baseUrl(cfg);
  const out = [];
  if (key === 'home') {
    out.push(ld(cfg, orgNode(cfg)));
    if (b) out.push(ld(cfg, { '@type': 'WebSite', '@id': b + '/#website', url: b + '/', name: cfg.agencyName, inLanguage: 'tr-TR', publisher: { '@id': b + '/#organization' } }));
  } else if (key === 'players') {
    const bc = breadcrumb(cfg, [['Ana Sayfa', '/'], ['Oyuncularımız', '/oyuncularimiz/']]);
    if (bc) out.push(bc);
    if (b && extra.players && extra.players.length) {
      out.push(ld(cfg, { '@type': 'ItemList', itemListElement: extra.players.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${b}/oyuncular/${p.slug}/`, name: `${p.firstName} ${p.lastName}` })) }));
    }
  } else if (key === 'about' || key === 'contact') {
    if (b) {
      out.push(ld(cfg, { '@type': key === 'about' ? 'AboutPage' : 'ContactPage', url: b + (key === 'about' ? '/hakkimizda/' : '/iletisim/'), name: extra.title, inLanguage: 'tr-TR', isPartOf: { '@id': b + '/#website' } }));
      out.push(breadcrumb(cfg, [['Ana Sayfa', '/'], [key === 'about' ? 'Hakkımızda' : 'İletişim', key === 'about' ? '/hakkimizda/' : '/iletisim/']]));
    }
    if (key === 'contact') out.push(ld(cfg, orgNode(cfg)));
  } else if (key === 'player') {
    const p = extra.p;
    const url = b ? `${b}/oyuncular/${p.slug}/` : undefined;
    const person = {
      '@type': 'Person',
      name: `${p.firstName} ${p.lastName}`,
      givenName: p.firstName, familyName: p.lastName,
      jobTitle: 'Oyuncu',
      ...(p.gender === 'Kadın' ? { gender: 'https://schema.org/Female' } : p.gender === 'Erkek' ? { gender: 'https://schema.org/Male' } : {}),
      ...(p.heightCm ? { height: { '@type': 'QuantitativeValue', value: p.heightCm, unitCode: 'CMT' } } : {}),
      ...(p.weightKg ? { weight: { '@type': 'QuantitativeValue', value: p.weightKg, unitCode: 'KGM' } } : {}),
      ...(p.languages.length ? { knowsLanguage: p.languages.map((l) => l.name) } : {}),
      ...(p.skills.length ? { knowsAbout: p.skills } : {}),
      ...(p.tagline ? { description: p.tagline } : {}),
      ...(b && p.photos[0] ? { image: `${b}/medya/foto/${p.photos[0].id}` } : {}),
      ...(b ? { worksFor: { '@id': b + '/#organization' } } : {}),
    };
    // NOT: doğum tarihi, telefon, e-posta ve notlar schema'ya ASLA eklenmez.
    out.push(ld(cfg, { '@type': 'ProfilePage', ...(url ? { url } : {}), name: extra.title, inLanguage: 'tr-TR', ...(p.updatedAt ? { dateModified: p.updatedAt.replace(' ', 'T') + 'Z' } : {}), mainEntity: person }));
    const bc = breadcrumb(cfg, [['Ana Sayfa', '/'], ['Oyuncularımız', '/oyuncularimiz/'], [person.name, `/oyuncular/${p.slug}/`]]);
    if (bc) out.push(bc);
  }
  return out.filter(Boolean);
}

// --- sitemap.xml / robots.txt
const lastmod = (s) => (s ? String(s).slice(0, 10) : undefined);

function sitemapXml(cfg) {
  const b = baseUrl(cfg);
  if (!b) return null;
  const pl = players.listPublished();
  const newest = pl.reduce((m, p) => (p.updatedAt > m ? p.updatedAt : m), '');
  const url = (loc, { mod, freq, prio, images = [] } = {}) =>
    `  <url>\n    <loc>${esc(b + loc)}</loc>\n${mod ? `    <lastmod>${mod}</lastmod>\n` : ''}${freq ? `    <changefreq>${freq}</changefreq>\n` : ''}${prio ? `    <priority>${prio}</priority>\n` : ''}${images.map((i) => `    <image:image><image:loc>${esc(b + i.loc)}</image:loc>${i.title ? `<image:title>${esc(i.title)}</image:title>` : ''}</image:image>\n`).join('')}  </url>`;
  const rows = [
    url('/', { mod: lastmod(newest), freq: 'weekly', prio: '1.0' }),
    url('/oyuncularimiz/', { mod: lastmod(newest), freq: 'weekly', prio: '0.9' }),
    ...pl.map((p) => url(`/oyuncular/${p.slug}/`, { mod: lastmod(p.updatedAt), freq: 'monthly', prio: '0.8', images: p.photos.slice(0, 10).map((ph) => ({ loc: `/medya/foto/${ph.id}`, title: `${p.firstName} ${p.lastName}` })) })),
    url('/hakkimizda/', { freq: 'yearly', prio: '0.6' }),
    ...(cfg.applicationsOpen ? [url('/basvuru/', { freq: 'yearly', prio: '0.6' })] : []),
    ...(require('./models/posts').countPublished() ? [url('/haberler/', { freq: 'weekly', prio: '0.6' }), ...require('./models/posts').listPublished().map((x) => url(`/haberler/${x.slug}/`, { mod: lastmod(x.updated_at), freq: 'monthly', prio: '0.6' }))] : []),
    url('/proje-talebi/', { freq: 'yearly', prio: '0.6' }),
    url('/iletisim/', { freq: 'yearly', prio: '0.6' }),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${rows.join('\n')}\n</urlset>\n`;
}

function robotsTxt(cfg) {
  const b = baseUrl(cfg);
  return [
    '# NAR CASTING & MENAJERLİK',
    'User-agent: *',
    'Allow: /',
    '# Yönetim paneli ve kişisel veri içeren yollar taranmaz (ayrıca noindex başlığı da gönderilir)',
    'Disallow: /yonetim/',
    'Disallow: /tesekkurler/',
    'Disallow: /seckim/',
    'Disallow: /medya/cv/',
    '',
    b ? `Sitemap: ${b}/sitemap.xml` : '# Sitemap satırı, Site İçeriği > Site adresi (alan adı) girilince otomatik eklenir.',
    '',
  ].join('\n');
}

/** Sitemap'te yer alacak adres sayısı (SEO paneli için). */
const sitemapCount = (cfg) => 4 + (cfg.applicationsOpen ? 1 : 0) + players.listPublished().length;

module.exports = { clip, abs, pageMeta, playerMeta, schemaFor, sitemapXml, robotsTxt, sitemapCount };
