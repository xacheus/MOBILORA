/** MOBILORA — fraud reports & complaints from any signed-in user. */
import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

/* POST /api/complaints { target_type, target_id, reason, details } */
router.post('/', requireAuth, (req, res) => {
  const { target_type, target_id, reason, details } = req.body || {};
  const types = ['user', 'vehicle', 'property', 'booking', 'review'];
  if (!types.includes(target_type)) return res.status(400).json({ error: 'Invalid report type.' });
  if (!reason || String(reason).trim().length < 5)
    return res.status(400).json({ error: 'Please describe the problem (min 5 characters).' });

  const info = db.prepare('INSERT INTO complaints (reporter_id, target_type, target_id, reason, details) VALUES (?, ?, ?, ?, ?)')
    .run(req.user.id, target_type, target_id ? Number(target_id) : null, String(reason).trim(), details || null);
  for (const a of db.prepare('SELECT id FROM users WHERE is_admin=1').all()) {
    db.prepare(`INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'complaint', ?, ?, ?)`)
      .run(a.id, 'New fraud report 🚨', `${req.user.name} reported a ${target_type.replace('_', ' ')}.`, '/admin/complaints');
  }
  logAudit(req.user.id, 'complaint.filed', 'complaint', info.lastInsertRowid, { target_type, target_id });
  res.status(201).json({ ok: true, message: 'Report submitted. Our trust & safety team will review it.' });
});

/* GET /api/complaints/mine */
router.get('/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM complaints WHERE reporter_id = ? ORDER BY id DESC').all(req.user.id);
  res.json({ complaints: rows });
});

export default router;