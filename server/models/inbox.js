// Başvurular, iletişim mesajları ve denetim (audit) kaydı.
const { db, transaction } = require('../db');

function audit(user, action, entity = '', entityId = null, detail = '', ipHash = '') {
  db.prepare('INSERT INTO audit_log (user_id, user_email, action, entity, entity_id, detail, ip_hash) VALUES (?,?,?,?,?,?,?)')
    .run(user ? user.id : null, user ? user.email : '', action, entity, entityId, String(detail).slice(0, 300), ipHash);
}

const recentAudit = (n = 40) => db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?').all(n);

// --- Mesajlar
function addMessage(m) {
  db.prepare('INSERT INTO messages (name, email, phone, message, consent_at, ip_hash) VALUES (?,?,?,?,datetime(\'now\'),?)')
    .run(m.name, m.email, m.phone, m.message, m.ipHash);
}
const listMessages = () => db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 500').all();
const getMessage = (id) => db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
const markMessage = (id, read) => db.prepare('UPDATE messages SET is_read = ? WHERE id = ?').run(read ? 1 : 0, id);
const deleteMessage = (id) => db.prepare('DELETE FROM messages WHERE id = ?').run(id);

// --- Başvurular
function addApplication(a, photos) {
  return transaction(() => {
    const r = db.prepare(
      `INSERT INTO applications (full_name, birth_date, phone, email, height_cm, weight_kg, education, experience, skills,
         guardian_name, guardian_phone, cv_file, consent_info_at, consent_processing_at, consent_publish_at, consent_text_version, ip_hash)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'), datetime('now'), ?, ?, ?)`
    ).run(a.full_name, a.birth_date, a.phone, a.email, a.height_cm, a.weight_kg, a.education, a.experience, a.skills,
      a.guardian_name, a.guardian_phone, a.cv_file, a.consent_publish ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, a.consent_version, a.ip_hash);
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare('INSERT INTO application_photos (application_id, file, thumb, position) VALUES (?,?,?,?)');
    photos.forEach((p, i) => ins.run(id, p.file, p.thumb, i));
    return id;
  });
}

function listApplications(status = '') {
  const rows = status && ['new', 'pending', 'accepted', 'rejected'].includes(status)
    ? db.prepare('SELECT * FROM applications WHERE status = ? ORDER BY id DESC').all(status)
    : db.prepare('SELECT * FROM applications ORDER BY id DESC').all();
  const thumbs = db.prepare('SELECT application_id, id FROM application_photos WHERE position = 0').all();
  const m = new Map(thumbs.map((t) => [t.application_id, t.id]));
  return rows.map((r) => ({ ...r, cover_photo_id: m.get(r.id) || null }));
}
const getApplication = (id) => {
  const a = db.prepare('SELECT * FROM applications WHERE id = ?').get(id);
  if (!a) return null;
  a.photos = db.prepare('SELECT * FROM application_photos WHERE application_id = ? ORDER BY position, id').all(id);
  a.notes = db.prepare('SELECT * FROM application_notes WHERE application_id = ? ORDER BY id DESC').all(id);
  return a;
};
const applicationCounts = () =>
  Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM applications GROUP BY status').all().map((r) => [r.status, r.n]));

function setApplicationStatus(id, status, note, userId) {
  db.prepare("UPDATE applications SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?")
    .run(status, note, userId, id);
}

function deleteApplication(id) {
  const photos = db.prepare('SELECT file, thumb FROM application_photos WHERE application_id = ?').all(id);
  const a = db.prepare('SELECT cv_file FROM applications WHERE id = ?').get(id);
  db.prepare('DELETE FROM applications WHERE id = ?').run(id);
  return [...photos.flatMap((p) => [p.file, p.thumb]), ...(a && a.cv_file ? [a.cv_file] : [])];
}

// --- Proje talepleri
function addProjectRequest(r) {
  return Number(db.prepare(
    `INSERT INTO project_requests (name, company, email, phone, project_type, project_title, roles, description, shoot_start, budget, shortlist, consent_at, ip_hash)
     VALUES (?,?,?,?,?,?,?,?,?,?,?, datetime('now'), ?)`
  ).run(r.name, r.company, r.email, r.phone, r.project_type, r.project_title, r.roles, r.description, r.shoot_start, r.budget, r.shortlist, r.ip_hash).lastInsertRowid);
}
const PR_STATUSES = ['new', 'reviewing', 'offered', 'closed'];
function listProjectRequests(status = '') {
  return PR_STATUSES.includes(status)
    ? db.prepare('SELECT * FROM project_requests WHERE status = ? ORDER BY id DESC LIMIT 500').all(status)
    : db.prepare('SELECT * FROM project_requests ORDER BY id DESC LIMIT 500').all();
}
const getProjectRequest = (id) => db.prepare('SELECT * FROM project_requests WHERE id = ?').get(id);
const projectRequestCounts = () =>
  Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM project_requests GROUP BY status').all().map((r) => [r.status, r.n]));
const setProjectRequestStatus = (id, status, note) => db.prepare('UPDATE project_requests SET status = ?, admin_note = ? WHERE id = ?').run(status, note, id);
const deleteProjectRequest = (id) => db.prepare('DELETE FROM project_requests WHERE id = ?').run(id);

// --- Başvuru notları (tarihçe)
const addApplicationNote = (id, user, note) => db.prepare('INSERT INTO application_notes (application_id, user_email, note) VALUES (?,?,?)').run(id, user ? user.email : '', note);
const listApplicationNotes = (id) => db.prepare('SELECT * FROM application_notes WHERE application_id = ? ORDER BY id DESC').all(id);

const unreadMessages = () => db.prepare('SELECT COUNT(*) n FROM messages WHERE is_read = 0').get().n;

module.exports = {
  audit, recentAudit, addMessage, listMessages, getMessage, markMessage, deleteMessage, unreadMessages,
  addProjectRequest, listProjectRequests, getProjectRequest, projectRequestCounts, setProjectRequestStatus, deleteProjectRequest, PR_STATUSES, addApplicationNote, listApplicationNotes,
  addApplication, listApplications, getApplication, applicationCounts, setApplicationStatus, deleteApplication,
};
