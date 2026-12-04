// Haberler / duyurular (blog). Yalnızca düz metin; HTML kabul edilmez.
const { db } = require('../db');
const { slugify } = require('../util');

const PUBLIC_COLS = 'id, slug, title, excerpt, body, status, published_at, updated_at';

const listPublished = () =>
  db.prepare(`SELECT ${PUBLIC_COLS} FROM posts WHERE status = 'published' ORDER BY published_at DESC, id DESC`).all();
const getPublished = (slug) => db.prepare(`SELECT ${PUBLIC_COLS} FROM posts WHERE slug = ? AND status = 'published'`).get(slug);
const countPublished = () => db.prepare("SELECT COUNT(*) n FROM posts WHERE status = 'published'").get().n;
const adminList = () => db.prepare('SELECT id, slug, title, status, published_at, updated_at FROM posts ORDER BY id DESC').all();
const adminGet = (id) => db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
const remove = (id) => db.prepare('DELETE FROM posts WHERE id = ?').run(id);

function uniqueSlug(base, exceptId = 0) {
  const root = slugify(base) || 'haber';
  let slug = root, n = 2;
  while (db.prepare('SELECT 1 FROM posts WHERE slug = ? AND id <> ?').get(slug, exceptId)) slug = `${root}-${n++}`;
  return slug;
}

function save(id, d) {
  const slug = uniqueSlug(d.slug || d.title, id);
  const publishedAt = d.status === 'published' ? (d.published_at || new Date().toISOString().slice(0, 19).replace('T', ' ')) : null;
  if (!id) {
    return Number(db.prepare('INSERT INTO posts (slug, title, excerpt, body, status, published_at) VALUES (?,?,?,?,?,?)')
      .run(slug, d.title, d.excerpt, d.body, d.status, publishedAt).lastInsertRowid);
  }
  db.prepare("UPDATE posts SET slug=?, title=?, excerpt=?, body=?, status=?, published_at=?, updated_at=datetime('now') WHERE id=?")
    .run(slug, d.title, d.excerpt, d.body, d.status, publishedAt, id);
  return id;
}

module.exports = { listPublished, getPublished, countPublished, adminList, adminGet, save, remove };
