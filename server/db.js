// Kalıcı veritabanı: SQLite (Node'un yerleşik node:sqlite modülü).
// Şema, sıralı "migration"larla yönetilir: yeni özellik = yeni migration eklemek.
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

const MIGRATIONS = [
  {
    version: 1,
    sql: `
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  ip_hash TEXT,
  user_agent TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE players (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT '',
  birth_date TEXT,
  age_range TEXT NOT NULL DEFAULT '',
  height_cm INTEGER,
  weight_kg INTEGER,
  hair TEXT NOT NULL DEFAULT '',
  eyes TEXT NOT NULL DEFAULT '',
  build TEXT NOT NULL DEFAULT '',
  tagline TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  showreel_url TEXT NOT NULL DEFAULT '',
  cv_file TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','hidden')),
  publish_consent INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  contact_phone TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_notes TEXT NOT NULL DEFAULT '',
  source_application_id INTEGER,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_players_status ON players(status, sort_order, id);

CREATE TABLE player_photos (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  file TEXT NOT NULL,
  thumb TEXT NOT NULL,
  alt TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_photos_player ON player_photos(player_id, position);

-- Esnek kayıt tablosu: eğitim, kurs, deneyim, projeler, yetenek, dil... (kind ile ayrılır)
CREATE TABLE player_items (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  year TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_items_player ON player_items(player_id, kind, position);

CREATE TABLE applications (
  id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','pending','accepted','rejected')),
  full_name TEXT NOT NULL,
  birth_date TEXT,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  height_cm INTEGER,
  weight_kg INTEGER,
  education TEXT NOT NULL DEFAULT '',
  experience TEXT NOT NULL DEFAULT '',
  skills TEXT NOT NULL DEFAULT '',
  guardian_name TEXT NOT NULL DEFAULT '',
  guardian_phone TEXT NOT NULL DEFAULT '',
  cv_file TEXT,
  consent_info_at TEXT NOT NULL,
  consent_processing_at TEXT NOT NULL,
  consent_publish_at TEXT,
  consent_text_version TEXT NOT NULL DEFAULT '',
  ip_hash TEXT,
  admin_note TEXT NOT NULL DEFAULT '',
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  player_id INTEGER REFERENCES players(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_applications_status ON applications(status, created_at);
CREATE TABLE application_photos (
  id INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  file TEXT NOT NULL,
  thumb TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  consent_at TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_messages_read ON messages(is_read, created_at);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entity_id INTEGER,
  detail TEXT NOT NULL DEFAULT '',
  ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_audit_created ON audit_log(created_at);
`,
  },
  {
    version: 2,
    sql: `
ALTER TABLE players ADD COLUMN seo_title TEXT NOT NULL DEFAULT '';
ALTER TABLE players ADD COLUMN seo_description TEXT NOT NULL DEFAULT '';
-- Profil adresi değişince eski adres 301 ile yeni adrese yönlenir (SEO değeri korunur)
CREATE TABLE slug_redirects (
  old_slug TEXT PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE
);
`,
  },
  {
    version: 3,
    sql: `
ALTER TABLE players ADD COLUMN city TEXT NOT NULL DEFAULT '';
ALTER TABLE players ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN is_new INTEGER NOT NULL DEFAULT 0;
`,
  },
  {
    version: 4,
    sql: `
-- Yapımcı proje talepleri (ayrı form)
CREATE TABLE project_requests (
  id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','offered','closed')),
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  project_type TEXT NOT NULL DEFAULT '',
  project_title TEXT NOT NULL DEFAULT '',
  roles TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  shoot_start TEXT NOT NULL DEFAULT '',
  budget TEXT NOT NULL DEFAULT '',
  shortlist TEXT NOT NULL DEFAULT '',
  consent_at TEXT NOT NULL,
  ip_hash TEXT,
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_project_requests_status ON project_requests(status, created_at);
-- Başvurulara tarihçeli yönetici notları
CREATE TABLE application_notes (
  id INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_app_notes ON application_notes(application_id, id);
`,
  },
  {
    version: 5,
    sql: `
ALTER TABLE players ADD COLUMN publish_at TEXT;
-- Haberler / blog
CREATE TABLE posts (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_posts_status ON posts(status, published_at);
`,
  },
];

fs.mkdirSync(config.DATA_DIR, { recursive: true });
fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(config.DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))');

const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
for (const m of MIGRATIONS) {
  if (applied.has(m.version)) continue;
  db.exec('BEGIN');
  try {
    db.exec(m.sql);
    db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(m.version);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** Birden fazla yazma işlemini tek atomik işlem olarak çalıştırır. */
function transaction(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = { db, transaction };
