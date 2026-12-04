// Site içeriği ayarları (veritabanında JSON). Yönetim panelinden düzenlenir.
const { db } = require('../db');

const DEFAULTS = {
  agencyName: 'NAR CASTING & MENAJERLİK',
  tagline: 'Cast ve menajerlik ajansı',
  description:
    'NAR CASTING & MENAJERLİK; film, dizi ve reklam yapımları için profesyonel oyuncu kadrosu, cast ve menajerlik hizmeti sunar. Oyuncu portfolyomuzu inceleyin veya başvurun.',
  siteUrl: '', // gerçek alan adı belli olunca yönetim panelinden girilir (örnek adres kullanılmaz)
  homeTitle: '',
  gscMetaToken: '',
  gscFileName: '',
  heroTitle: 'Kameranın aradığı yüzler.',
  heroLead: '',
  phone: '',
  email: '',
  address: '',
  instagramHandle: '',
  instagramUrl: '',
  tiktokUrl: '',
  facebookUrl: '',
  xUrl: '',
  // Gerçek referans/ortak bilgisi girilmedikçe sitede gösterilmez (örnek içerik üretilmez)
  whatsapp: '', // yalnızca rakamlar (ülke koduyla); boşsa düğme görünmez
  showreelUrl: '', // YouTube / Vimeo; boşsa ana sayfada bölüm görünmez
  heroInterval: 6.5, // hero slayt geçiş süresi (sn)
  heroMax: 6, // hero'da en çok kaç yeni yüz
  heroOrder: 'order', // 'order' = panel sırası, 'newest' = en yeni eklenen önce
  projects: [], // her satır: Proje adı | Yapım/marka | Yıl
  partners: [],
  aboutAgency:
    'NAR CASTING & MENAJERLİK, film, dizi ve reklam yapımları için oyuncu yönetimi ve cast hizmeti sunan bir ajanstır. Yapımcılar, yönetmenler ve oyuncular arasında güvenilir, şeffaf ve verimli bir köprü kurmayı hedefler.',
  aboutVision: 'Yetenekli oyuncuların görünür olduğu, yapımların doğru isme hızlı ulaştığı modern bir cast ekosistemi oluşturmak.',
  aboutMission: 'Her oyuncuyu özgün gücüyle tanıtmak, her projeye uygun karakteri titizlikle bulmak ve sürece profesyonellikle eşlik etmek.',
  services: [
    'Profesyonel profil sayfası ve portfolyo yönetimi',
    'Yapımcı ve yönetmenlere oyuncu önerisi',
    'Seçme (audition) ve kamera denemesi organizasyonu',
    'Kariyer yönlendirme ve eğitim tavsiyesi',
    'Sözleşme ve iletişim süreçlerinde destek',
  ],
  applicationsOpen: true,
  kvkkText:
    'NAR CASTING & MENAJERLİK ("Ajans") olarak, 6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında veri sorumlusuyum.\n\n' +
    'Toplanan veriler: ad-soyad, doğum tarihi, iletişim bilgileri, fiziksel özellikler, eğitim ve deneyim bilgileri, fotoğraf ve özgeçmiş.\n\n' +
    'İşleme amacı: başvurunuzun değerlendirilmesi, uygun projelerde sizinle iletişime geçilmesi ve onayınız halinde profilinizin Ajans web sitesinde yayınlanması.\n\n' +
    'Aktarım: Verileriniz, yalnızca cast/yapım süreçleri kapsamında ve gerekli olduğu ölçüde yapımcı, yönetmen ve yapım şirketleriyle paylaşılabilir.\n\n' +
    'Haklarınız: KVKK madde 11 uyarınca verilerinizin işlenip işlenmediğini öğrenme, düzeltme, silme ve itiraz haklarına sahipsiniz. Başvurularınızı iletişim sayfamızdaki bilgiler üzerinden iletebilirsiniz.\n\n' +
    'Saklama: Başvurunuz reddedilirse veya talep ederseniz verileriniz silinir.',
  kvkkVersion: '1',
};

const cache = { map: null };

function all() {
  if (!cache.map) {
    const out = { ...DEFAULTS };
    for (const r of db.prepare('SELECT key, value FROM settings').all()) {
      if (!(r.key in DEFAULTS)) continue;
      try { out[r.key] = JSON.parse(r.value); } catch { /* bozuk kayıt: varsayılan */ }
    }
    cache.map = out;
  }
  return cache.map;
}

function setMany(obj) {
  const stmt = db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );
  for (const [k, v] of Object.entries(obj)) {
    if (k in DEFAULTS) stmt.run(k, JSON.stringify(v));
  }
  cache.map = null;
}

/** Gerçek alan adı (yalnızca origin) ya da '' (henüz tanımlanmadı). */
function baseUrl(cfg = all()) {
  try { return new URL(cfg.siteUrl).origin; } catch { return ''; }
}

module.exports = { DEFAULTS, all, setMany, baseUrl };
