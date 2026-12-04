// Oyuncu veri erişimi. Genel (public) sorgular özel alanları (doğum tarihi, iletişim, notlar) ASLA döndürmez.
const { db, transaction } = require('../db');
const uploads = require('../uploads');
const { ageFromBirth } = require('../util');

const ITEM_KINDS = ['education', 'course', 'film', 'dizi', 'reklam', 'tiyatro', 'skill', 'special_skill', 'language', 'experience'];

const PUBLIC_COLS = `id, slug, first_name, last_name, gender, age_range, height_cm, weight_kg, hair, eyes, build, tagline, bio, showreel_url, cv_file, status, sort_order, seo_title, seo_description, city, is_featured, is_new, updated_at`;

function attach(rows) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const marks = ids.map(() => '?').join(',');
  const photos = db.prepare(`SELECT * FROM player_photos WHERE player_id IN (${marks}) ORDER BY position, id`).all(...ids);
  const items = db.prepare(`SELECT * FROM player_items WHERE player_id IN (${marks}) ORDER BY position, id`).all(...ids);
  return rows.map((r) => ({
    ...r,
    photos: photos.filter((p) => p.player_id === r.id),
    items: items.filter((i) => i.player_id === r.id),
  }));
}

const itemsOf = (p, kind) => p.items.filter((i) => i.kind === kind);

/** Şablonların kullandığı genel oyuncu biçimi. */
function toPublic(p) {
  return {
    id: p.id,
    slug: p.slug,
    firstName: p.first_name,
    lastName: p.last_name,
    gender: p.gender,
    city: p.city || '',
    featured: !!p.is_featured,
    isNew: !!p.is_new,
    ageRange: p.age_range,
    heightCm: p.height_cm || null,
    weightKg: p.weight_kg || null,
    height: p.height_cm ? `${p.height_cm} cm` : '',
    weight: p.weight_kg ? `${p.weight_kg} kg` : '',
    hair: p.hair,
    eyes: p.eyes,
    build: p.build,
    tagline: p.tagline,
    bio: p.bio,
    showreelUrl: p.showreel_url,
    seoTitle: p.seo_title,
    seoDescription: p.seo_description,
    updatedAt: p.updated_at,
    hasCv: !!p.cv_file,
    photos: p.photos.map((x) => ({ id: x.id, alt: x.alt })),
    education: itemsOf(p, 'education'),
    courses: itemsOf(p, 'course'),
    experience: itemsOf(p, 'experience'),
    credits: { film: itemsOf(p, 'film'), dizi: itemsOf(p, 'dizi'), reklam: itemsOf(p, 'reklam'), tiyatro: itemsOf(p, 'tiyatro') },
    skills: itemsOf(p, 'skill').map((i) => i.title),
    specialSkills: itemsOf(p, 'special_skill').map((i) => i.title),
    languages: itemsOf(p, 'language').map((i) => ({ name: i.title, level: i.detail })),
  };
}

// Zamanlanmış yayın. Saat dilimi: Türkiye (UTC+3, yaz saati uygulaması yok).
const TZ_MS = 3 * 3600 * 1000;
const toLocalInput = (utc) => (utc ? new Date(Date.parse(String(utc).replace(' ', 'T') + 'Z') + TZ_MS).toISOString().slice(0, 16) : '');
const fromLocalInput = (s) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s || '') && !isNaN(Date.parse(s + ':00Z')) ? new Date(Date.parse(s + ':00Z') - TZ_MS).toISOString().slice(0, 19).replace('T', ' ') : null);
/** Zamanı gelen taslak profilleri yayına alır (yalnızca yayın izni olan ve fotoğrafı bulunanlar). */
function autoPublish() {
  return db.prepare(
    `UPDATE players SET status = 'published', publish_at = NULL, updated_at = datetime('now')
     WHERE status = 'draft' AND publish_at IS NOT NULL AND publish_at <= datetime('now') AND publish_consent = 1
       AND EXISTS (SELECT 1 FROM player_photos ph WHERE ph.player_id = players.id)`
  ).run().changes;
}
const setPublishAt = (id, utc) => db.prepare('UPDATE players SET publish_at = ? WHERE id = ?').run(utc, id);

function listPublished() {
  autoPublish();
  const rows = db
    .prepare(`SELECT ${PUBLIC_COLS} FROM players WHERE status = 'published' ORDER BY sort_order, id`)
    .all();
  return attach(rows).filter((p) => p.photos.length).map(toPublic);
}

function getPublishedBySlug(slug) {
  autoPublish();
  const row = db.prepare(`SELECT ${PUBLIC_COLS} FROM players WHERE slug = ? AND status = 'published'`).get(slug);
  if (!row) return null;
  const [p] = attach([row]);
  return p.photos.length ? toPublic(p) : null;
}

// --- Yönetim (özel alanlar dahil)
function adminList({ q = '', status = '' } = {}) {
  const where = [];
  const args = [];
  if (status && ['draft', 'published', 'hidden'].includes(status)) { where.push('status = ?'); args.push(status); }
  if (q) { where.push("(first_name || ' ' || last_name) LIKE ? ESCAPE '\\'"); args.push('%' + q.replace(/[\\%_]/g, '\\$&') + '%'); }
  const rows = db
    .prepare(`SELECT * FROM players ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY sort_order, id`)
    .all(...args);
  return attach(rows);
}

function adminGet(id) {
  const row = db.prepare('SELECT * FROM players WHERE id = ?').get(id);
  return row ? attach([row])[0] : null;
}

function counts() {
  const c = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM players GROUP BY status').all().map((r) => [r.status, r.n]));
  return { published: c.published || 0, draft: c.draft || 0, hidden: c.hidden || 0, total: (c.published || 0) + (c.draft || 0) + (c.hidden || 0) };
}

function redirectTarget(oldSlug) {
  const r = db.prepare("SELECT p.slug FROM slug_redirects r JOIN players p ON p.id = r.player_id WHERE r.old_slug = ? AND p.status = 'published'").get(oldSlug);
  return r ? r.slug : null;
}

/** Yeni slug başka oyuncuda ya da başka oyuncunun eski adresinde kullanılıyor mu? */
function slugTaken(slug, playerId) {
  return !!db.prepare('SELECT 1 FROM players WHERE slug = ? AND id != ?').get(slug, playerId)
    || !!db.prepare('SELECT 1 FROM slug_redirects WHERE old_slug = ? AND player_id != ?').get(slug, playerId);
}

function uniqueSlug(base, exceptId = 0) {
  let slug = base || 'oyuncu';
  let n = 1;
  while (db.prepare('SELECT 1 FROM players WHERE slug = ? AND id != ?').get(slug, exceptId)) slug = `${base}-${++n}`;
  return slug;
}

/**
 * Oyuncuyu ve ilişkili kayıtlarını tek işlemde kaydeder.
 * data: alanlar; items: [{kind,title,detail,year,note}]; photoPlan: yeni sıralama [{id}|{new:index}]
 * newPhotos: [{file,thumb,alt}] (zaten diske yazılmış)
 */
function save(id, data, items, photoPlan, newPhotos, cvFile) {
  return transaction(() => {
    let pid = id;
    const f = data;
    if (!pid) {
      const slug = uniqueSlug(f.slugBase);
      const r = db.prepare(
        `INSERT INTO players (slug, first_name, last_name, gender, birth_date, age_range, height_cm, weight_kg, hair, eyes, build,
           tagline, bio, showreel_url, status, publish_consent, contact_phone, contact_email, contact_notes, source_application_id, seo_title, seo_description, sort_order)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, (SELECT COALESCE(MAX(sort_order),0)+1 FROM players))`
      ).run(slug, f.first_name, f.last_name, f.gender, f.birth_date, f.age_range, f.height_cm, f.weight_kg, f.hair, f.eyes, f.build,
        f.tagline, f.bio, f.showreel_url, f.status, f.publish_consent, f.contact_phone, f.contact_email, f.contact_notes, f.source_application_id || null, f.seo_title || '', f.seo_description || '');
      pid = Number(r.lastInsertRowid);
    } else {
      db.prepare(
        `UPDATE players SET first_name=?, last_name=?, gender=?, birth_date=?, age_range=?, height_cm=?, weight_kg=?, hair=?, eyes=?, build=?,
           tagline=?, bio=?, showreel_url=?, status=?, publish_consent=?, contact_phone=?, contact_email=?, contact_notes=?, seo_title=?, seo_description=?, updated_at=datetime('now')
         WHERE id=?`
      ).run(f.first_name, f.last_name, f.gender, f.birth_date, f.age_range, f.height_cm, f.weight_kg, f.hair, f.eyes, f.build,
        f.tagline, f.bio, f.showreel_url, f.status, f.publish_consent, f.contact_phone, f.contact_email, f.contact_notes, f.seo_title || '', f.seo_description || '', pid);
      // Profil adresi (slug) değiştiyse eski adres kalıcı yönlendirme olarak saklanır
      if (f.slug) {
        const cur = db.prepare('SELECT slug FROM players WHERE id = ?').get(pid).slug;
        if (cur !== f.slug) {
          db.prepare('INSERT OR REPLACE INTO slug_redirects (old_slug, player_id) VALUES (?, ?)').run(cur, pid);
          db.prepare('DELETE FROM slug_redirects WHERE old_slug = ?').run(f.slug);
          db.prepare('UPDATE players SET slug = ? WHERE id = ?').run(f.slug, pid);
        }
      }
    }

    db.prepare('UPDATE players SET city = ?, is_featured = ?, is_new = ? WHERE id = ?').run(f.city || '', f.is_featured ? 1 : 0, f.is_new ? 1 : 0, pid);

    // Kalemler: tümünü yeniden yaz (basit ve tutarlı)
    db.prepare('DELETE FROM player_items WHERE player_id = ?').run(pid);
    const ins = db.prepare('INSERT INTO player_items (player_id, kind, title, detail, year, note, position) VALUES (?,?,?,?,?,?,?)');
    items.forEach((it, i) => ins.run(pid, it.kind, it.title, it.detail, it.year, it.note, i));

    // Fotoğraflar: silinenleri kaldır, sırayı uygula, yenileri ekle
    const existing = db.prepare('SELECT * FROM player_photos WHERE player_id = ?').all(pid);
    const keepIds = new Set(photoPlan.filter((x) => x.id).map((x) => x.id));
    const removed = existing.filter((p) => !keepIds.has(p.id));
    for (const p of removed) db.prepare('DELETE FROM player_photos WHERE id = ?').run(p.id);
    const insPhoto = db.prepare('INSERT INTO player_photos (player_id, file, thumb, alt, position) VALUES (?,?,?,?,?)');
    const setPos = db.prepare('UPDATE player_photos SET position = ? WHERE id = ? AND player_id = ?');
    photoPlan.forEach((x, pos) => {
      if (x.id) setPos.run(pos, x.id, pid);
      else if (x.new !== undefined && newPhotos[x.new]) {
        const n = newPhotos[x.new];
        insPhoto.run(pid, n.file, n.thumb, n.alt || '', pos);
      }
    });

    let removedCv = null;
    if (cvFile === null) {
      removedCv = db.prepare('SELECT cv_file FROM players WHERE id = ?').get(pid).cv_file;
      db.prepare('UPDATE players SET cv_file = NULL WHERE id = ?').run(pid);
    } else if (cvFile) {
      removedCv = db.prepare('SELECT cv_file FROM players WHERE id = ?').get(pid).cv_file;
      db.prepare('UPDATE players SET cv_file = ? WHERE id = ?').run(cvFile, pid);
    }
    return { id: pid, removedFiles: [...removed.flatMap((p) => [p.file, p.thumb]), ...(removedCv ? [removedCv] : [])] };
  });
}

function setStatus(id, status) {
  db.prepare("UPDATE players SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
}

function remove(id) {
  const p = db.prepare('SELECT id, cv_file FROM players WHERE id = ?').get(id);
  if (!p) return false;
  const files = db.prepare('SELECT file, thumb FROM player_photos WHERE player_id = ?').all(id).flatMap((x) => [x.file, x.thumb]);
  if (p.cv_file) files.push(p.cv_file);
  db.prepare('DELETE FROM players WHERE id = ?').run(id); // fotoğraf/kalem kayıtları CASCADE ile silinir
  files.forEach(uploads.remove);
  return true;
}

function move(id, dir) {
  const rows = db.prepare('SELECT id FROM players ORDER BY sort_order, id').all().map((r) => r.id);
  const i = rows.indexOf(id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  transaction(() => rows.forEach((pid, pos) => db.prepare('UPDATE players SET sort_order = ? WHERE id = ?').run(pos, pid)));
}

const privateAge = (p) => ageFromBirth(p.birth_date);

module.exports = {
  autoPublish, setPublishAt, toLocalInput, fromLocalInput, ITEM_KINDS, listPublished, getPublishedBySlug, adminList, adminGet, counts, save, setStatus, remove, move, privateAge, uniqueSlug, redirectTarget, slugTaken };
