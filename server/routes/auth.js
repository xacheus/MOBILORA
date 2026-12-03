/** MOVENTRA — auth & account routes. */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db, getSetting, logAudit } from '../db.js';
import { signToken, setAuthCookie, requireAuth, publicUser, COOKIE } from '../middleware/auth.js';
import { rateLimit } from '../middleware/ratelimit.js';
import { normalizePhone } from '../lib/phone.js';
import { uploadDocument } from '../middleware/upload.js';
import { inferDocType } from '../lib/verification.js';

const router = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* POST /api/auth/register */
router.post('/register', rateLimit({ windowMs: 15 * 60_000, max: 8, name: 'registrations' }), (req, res) => {
  if (getSetting('allow_registration', true) === false)
    return res.status(403).json({ error: 'Registration is temporarily closed.' });

  const { name, email, phone, password } = req.body || {};
  if (!name || String(name).trim().length < 2)
    return res.status(400).json({ error: 'Please enter your full name.' });
  if (!email || !EMAIL_RE.test(String(email)))
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (!password || String(password).length < 8)
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(String(email).toLowerCase().trim());
  if (exists) return res.status(409).json({ error: 'An account with this email already exists.' });

  // Phone is stored normalised to E.164 (Zambian formats interpreted as +260).
  let phoneE164 = null;
  if (phone && String(phone).trim()) {
    phoneE164 = normalizePhone(phone);
    if (!phoneE164) return res.status(400).json({ error: 'That phone number does not look valid. Use a format like 0977123456 or +260977123456.' });
  }

  const hash = bcrypt.hashSync(String(password), 10);
  const info = db
    .prepare('INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?)')
    .run(String(name).trim(), String(email).toLowerCase().trim(), phoneE164, hash);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  logAudit(user.id, 'user.register', 'user', user.id);
  setAuthCookie(res, signToken(user));
  res.status(201).json({ user: publicUser(user) });
});

/* POST /api/auth/login */
router.post('/login', rateLimit({ windowMs: 5 * 60_000, max: 15, name: 'sign-ins' }), (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).toLowerCase().trim());
  if (!user || !bcrypt.compareSync(String(password), user.password_hash))
    return res.status(401).json({ error: 'Invalid email or password.' });
  if (user.suspended)
    return res.status(403).json({ error: `This account is suspended. ${user.suspend_reason || ''}`.trim() });
  setAuthCookie(res, signToken(user));
  res.json({ user: publicUser(user) });
});

/* POST /api/auth/logout */
router.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

/* GET /api/auth/me — full session payload */
router.get('/me', (req, res) => {
  if (!req.user) return res.json({ user: null, profiles: [], admin: false });
  const profiles = db.prepare('SELECT * FROM provider_profiles WHERE user_id = ?').all(req.user.id);
  const subscription = db
    .prepare(`SELECT * FROM subscriptions WHERE user_id = ? AND status = 'active' AND expires_at > datetime('now')
              ORDER BY expires_at DESC LIMIT 1`)
    .get(req.user.id);
  res.json({ user: publicUser(req.user), profiles, subscription, admin: !!req.user.is_admin });
});

/* PATCH /api/auth/profile */
router.patch('/profile', requireAuth, (req, res) => {
  const { name, phone, home_location } = req.body || {};
  if (name !== undefined) {
    if (String(name).trim().length < 2) return res.status(400).json({ error: 'Name is too short.' });
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(name).trim(), req.user.id);
  }
  if (phone !== undefined) {
    // Changing the phone number invalidates previous verification.
    let nextPhone = null;
    if (phone && String(phone).trim()) {
      nextPhone = normalizePhone(phone);
      if (!nextPhone) return res.status(400).json({ error: 'That phone number does not look valid.' });
    }
    const changed = (nextPhone || null) !== (req.user.phone || null);
    db.prepare('UPDATE users SET phone = ?, phone_verified = ? WHERE id = ?')
      .run(nextPhone, changed ? 0 : (req.user.phone_verified ?? 0), req.user.id);
  }
  if (home_location !== undefined)
    db.prepare('UPDATE users SET home_location = ? WHERE id = ?').run(home_location || null, req.user.id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: publicUser(user) });
});

/* POST /api/auth/password */
router.post('/password', requireAuth, (req, res) => {
  const { current, next } = req.body || {};
  if (!bcrypt.compareSync(String(current || ''), req.user.password_hash))
    return res.status(400).json({ error: 'Current password is incorrect.' });
  if (!next || String(next).length < 8)
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(next), 10), req.user.id);
  logAudit(req.user.id, 'user.password_changed', 'user', req.user.id);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Provider profiles (driver / vehicle owner / landlord / agent)       */
/* ------------------------------------------------------------------ */
const KINDS = ['driver', 'vehicle_owner', 'landlord', 'property_agent'];

/* POST /api/auth/profiles  { kind, business_name, about, service_areas } */
router.post('/profiles', requireAuth, (req, res) => {
  const { kind, business_name, about, service_areas } = req.body || {};
  if (!KINDS.includes(kind)) return res.status(400).json({ error: 'Unknown account type.' });
  const exists = db.prepare('SELECT id FROM provider_profiles WHERE user_id = ? AND kind = ?').get(req.user.id, kind);
  if (exists) return res.status(409).json({ error: 'You already have this account type.' });
  const info = db
    .prepare(`INSERT INTO provider_profiles (user_id, kind, business_name, about, service_areas)
              VALUES (?, ?, ?, ?, ?)`)
    .run(req.user.id, kind, business_name || null, about || null, service_areas || null);
  const profile = db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(info.lastInsertRowid);
  logAudit(req.user.id, 'profile.created', 'provider_profile', profile.id, { kind });
  res.status(201).json({ profile });
});

/* PATCH /api/auth/profiles/:id */
router.patch('/profiles/:id', requireAuth, (req, res) => {
  const profile = db
    .prepare('SELECT * FROM provider_profiles WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  const { business_name, about, service_areas, id_number } = req.body || {};
  db.prepare(`UPDATE provider_profiles SET
      business_name = COALESCE(?, business_name),
      about = COALESCE(?, about),
      service_areas = COALESCE(?, service_areas),
      id_number = COALESCE(?, id_number),
      updated_at = datetime('now')
    WHERE id = ?`)
    .run(business_name ?? null, about ?? null, service_areas ?? null, id_number ?? null, profile.id);
  res.json({ profile: db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(profile.id) });
});

/* POST /api/auth/profiles/:id/documents — verification documents (private) */
router.post('/profiles/:id/documents', requireAuth, uploadDocument.array('files', 6), (req, res) => {
  const profile = db
    .prepare('SELECT * FROM provider_profiles WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  if (!req.files?.length) return res.status(400).json({ error: 'Attach at least one document (NRC, licence, certificate…).' });

  const docs = JSON.parse(profile.documents || '[]');
  const insertDoc = db.prepare(`INSERT INTO provider_documents
      (profile_id, user_id, doc_type, label, filename, mime, size) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  for (const f of req.files) {
    docs.push({ name: f.originalname, path: `/uploads/documents/${f.filename}`, uploadedAt: new Date().toISOString() });
    insertDoc.run(profile.id, req.user.id, inferDocType(f.originalname), f.originalname,
      f.filename, f.mimetype, f.size);
  }
  db.prepare(`UPDATE provider_profiles SET documents = ?, status = 'pending', review_note = NULL,
              updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(docs), profile.id);
  // Notify all admins
  const admins = db.prepare('SELECT id FROM users WHERE is_admin = 1').all();
  for (const a of admins) {
    db.prepare(`INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'verification', ?, ?, ?)`)
      .run(a.id, 'Verification request', `${req.user.name} submitted documents for review (${profile.kind}).`, '/admin/verification');
  }
  logAudit(req.user.id, 'profile.documents_submitted', 'provider_profile', profile.id);
  res.json({ profile: db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(profile.id) });
});

export default router;