/** MOVENTRA — property interactions: rental applications & viewing requests. */
import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notify } from '../lib/notify.js';

const router = Router();

/* POST /api/rentals/applications — tenant applies for a property */
router.post('/applications', requireAuth, (req, res) => {
  const { property_id, message, employment, monthly_income, household } = req.body || {};
  const p = db.prepare("SELECT * FROM properties WHERE id = ? AND status = 'active'").get(Number(property_id));
  if (!p) return res.status(404).json({ error: 'Property not found or not available.' });
  if (p.owner_id === req.user.id) return res.status(400).json({ error: 'You cannot apply for your own property.' });
  const existing = db.prepare('SELECT id FROM rental_applications WHERE property_id = ? AND applicant_id = ?').get(p.id, req.user.id);
  if (existing) return res.status(409).json({ error: 'You already applied for this property.' });

  const info = db
    .prepare(`INSERT INTO rental_applications (property_id, applicant_id, message, employment, monthly_income, household)
              VALUES (?, ?, ?, ?, ?, ?)`)
    .run(p.id, req.user.id, message || null, employment || null,
         monthly_income ? Number(monthly_income) : null, household ? Number(household) : null);
  const app = db.prepare('SELECT * FROM rental_applications WHERE id = ?').get(info.lastInsertRowid);
  notify(p.owner_id, 'rental', 'New rental application 🏠',
    `${req.user.name} applied for "${p.title}". Review it in your landlord dashboard.`, '/dashboard/rentals');
  logAudit(req.user.id, 'rental.application', 'property', p.id, { application: app.id });
  res.status(201).json({ application: app });
});

/* GET /api/rentals/applications — mine (as applicant) or received (as landlord) */
router.get('/applications', requireAuth, (req, res) => {
  const { view = 'received' } = req.query;
  let rows;
  if (view === 'sent') {
    rows = db.prepare(`SELECT a.*, p.title AS property_title, p.rent, p.town, u.name AS owner_name, u.id AS owner_id
                       FROM rental_applications a JOIN properties p ON p.id = a.property_id
                       JOIN users u ON u.id = p.owner_id WHERE a.applicant_id = ? ORDER BY a.created_at DESC`).all(req.user.id);
  } else {
    rows = db.prepare(`SELECT a.*, p.title AS property_title, p.rent, p.town, p.id AS property_id,
                              u.name AS applicant_name, u.phone AS applicant_phone
                       FROM rental_applications a JOIN properties p ON p.id = a.property_id
                       JOIN users u ON u.id = a.applicant_id
                       WHERE p.owner_id = ? ORDER BY a.created_at DESC`).all(req.user.id);
  }
  res.json({ applications: rows });
});

/* PATCH /api/rentals/applications/:id — landlord updates status */
router.patch('/applications/:id', requireAuth, (req, res) => {
  const a = db.prepare(`SELECT a.*, p.owner_id, p.title FROM rental_applications a
                        JOIN properties p ON p.id = a.property_id WHERE a.id = ?`).get(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'Application not found.' });
  if (a.owner_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'Only the landlord can manage this application.' });
  const { status, landlord_note } = req.body || {};
  const allowed = ['under_review', 'approved', 'rejected'];
  if (status === 'withdrawn') {
    if (a.applicant_id !== req.user.id) return res.status(403).json({ error: 'Only the applicant can withdraw.' });
  } else if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  db.prepare(`UPDATE rental_applications SET status = ?, landlord_note = COALESCE(?, landlord_note),
              updated_at = datetime('now') WHERE id = ?`).run(status, landlord_note || null, a.id);
  const note = { approved: 'Your rental application was approved 🎉 Contact the landlord to sign the agreement.',
                 rejected: 'Your rental application was not successful.',
                 under_review: 'Your rental application is under review.' }[status];
  if (note) notify(a.applicant_id, 'rental', `Application update — ${status.replace('_', ' ')}`, note, `/properties/${a.property_id}`);
  res.json({ application: db.prepare('SELECT * FROM rental_applications WHERE id = ?').get(a.id) });
});

/* POST /api/rentals/viewings — request a physical viewing */
router.post('/viewings', requireAuth, (req, res) => {
  const { property_id, preferred_date, preferred_time, message } = req.body || {};
  const p = db.prepare("SELECT * FROM properties WHERE id = ? AND status = 'active'").get(Number(property_id));
  if (!p) return res.status(404).json({ error: 'Property not found or not available.' });
  if (p.owner_id === req.user.id) return res.status(400).json({ error: 'You own this property.' });
  if (!preferred_date || !/^\d{4}-\d{2}-\d{2}$/.test(preferred_date))
    return res.status(400).json({ error: 'Choose a preferred viewing date.' });

  const info = db
    .prepare(`INSERT INTO viewing_requests (property_id, requester_id, preferred_date, preferred_time, message)
              VALUES (?, ?, ?, ?, ?)`)
    .run(p.id, req.user.id, preferred_date, preferred_time || null, message || null);
  const v = db.prepare('SELECT * FROM viewing_requests WHERE id = ?').get(info.lastInsertRowid);
  notify(p.owner_id, 'viewing', 'Viewing request 📅',
    `${req.user.name} wants to view "${p.title}" on ${preferred_date}${preferred_time ? ` at ${preferred_time}` : ''}.`,
    '/dashboard/rentals');
  logAudit(req.user.id, 'rental.viewing_requested', 'property', p.id, { viewing: v.id });
  res.status(201).json({ viewing: v });
});

/* GET /api/rentals/viewings — mine (sent) or received */
router.get('/viewings', requireAuth, (req, res) => {
  const { view = 'received' } = req.query;
  let rows;
  if (view === 'sent') {
    rows = db.prepare(`SELECT v.*, p.title AS property_title, p.town, u.name AS owner_name, u.id AS owner_id
                       FROM viewing_requests v JOIN properties p ON p.id = v.property_id
                       JOIN users u ON u.id = p.owner_id WHERE v.requester_id = ? ORDER BY v.created_at DESC`).all(req.user.id);
  } else {
    rows = db.prepare(`SELECT v.*, p.title AS property_title, p.town, p.id AS property_id,
                              u.name AS requester_name, u.phone AS requester_phone
                       FROM viewing_requests v JOIN properties p ON p.id = v.property_id
                       JOIN users u ON u.id = v.requester_id
                       WHERE p.owner_id = ? ORDER BY v.created_at DESC`).all(req.user.id);
  }
  res.json({ viewings: rows });
});

/* PATCH /api/rentals/viewings/:id — landlord confirms/declines/completes */
router.patch('/viewings/:id', requireAuth, (req, res) => {
  const v = db.prepare(`SELECT v.*, p.owner_id, p.title FROM viewing_requests v
                        JOIN properties p ON p.id = v.property_id WHERE v.id = ?`).get(Number(req.params.id));
  if (!v) return res.status(404).json({ error: 'Viewing request not found.' });
  const isLandlord = v.owner_id === req.user.id || req.user.is_admin;
  const isRequester = v.requester_id === req.user.id;
  const { status, owner_note } = req.body || {};
  if (!isLandlord && !isRequester) return res.status(403).json({ error: 'Not allowed.' });
  if (isRequester && status !== 'cancelled') return res.status(403).json({ error: 'Only the landlord can manage this request.' });
  const allowed = ['confirmed', 'declined', 'completed'];
  if (status !== 'cancelled' && !allowed.includes(status)) return res.status(400).json({ error: 'Invalid status.' });

  db.prepare(`UPDATE viewing_requests SET status = ?, owner_note = COALESCE(?, owner_note),
              updated_at = datetime('now') WHERE id = ?`).run(status, owner_note || null, v.id);
  if (status !== 'cancelled') {
    const msg = { confirmed: `Your viewing of "${v.title}" is confirmed for ${v.preferred_date}${v.preferred_time ? ` at ${v.preferred_time}` : ''}.`,
                  declined: `The viewing request for "${v.title}" was declined.`,
                  completed: `Thanks for viewing "${v.title}".` }[status];
    notify(v.requester_id, 'viewing', `Viewing ${status}`, msg, `/properties/${v.property_id}`);
  } else {
    notify(v.owner_id, 'viewing', 'Viewing cancelled', `${req.user.name} cancelled a viewing of "${v.title}".`, '/dashboard/rentals');
  }
  res.json({ viewing: db.prepare('SELECT * FROM viewing_requests WHERE id = ?').get(v.id) });
});

export default router;