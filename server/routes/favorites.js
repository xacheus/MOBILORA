/** MOBILORA — favourites (saved vehicles & properties). */
import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

/* GET /api/favorites */
router.get('/', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT kind, item_id FROM favorites WHERE user_id = ?').all(req.user.id);
  const vehicles = [], properties = [];
  for (const f of rows) {
    if (f.kind === 'vehicle') {
      const v = db.prepare(`SELECT v.id, v.title, v.category, v.price, v.photos, v.status, l.name AS location_name
                            FROM vehicles v LEFT JOIN locations l ON l.id = v.location_id WHERE v.id = ?`).get(f.item_id);
      if (v) vehicles.push({ ...v, photos: JSON.parse(v.photos || '[]') });
    } else {
      const p = db.prepare(`SELECT p.id, p.title, p.category, p.rent, p.bedrooms, p.photos, p.status, l.name AS location_name
                            FROM properties p LEFT JOIN locations l ON l.id = p.location_id WHERE p.id = ?`).get(f.item_id);
      if (p) properties.push({ ...p, photos: JSON.parse(p.photos || '[]') });
    }
  }
  res.json({ vehicles, properties });
});

/* POST /api/favorites/toggle { kind, item_id } */
router.post('/toggle', requireAuth, (req, res) => {
  const { kind, item_id } = req.body || {};
  if (!['vehicle', 'property'].includes(kind)) return res.status(400).json({ error: 'Invalid kind.' });
  const existing = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND kind = ? AND item_id = ?')
    .get(req.user.id, kind, Number(item_id));
  if (existing) {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND kind = ? AND item_id = ?')
      .run(req.user.id, kind, Number(item_id));
    return res.json({ favorite: false });
  }
  db.prepare('INSERT INTO favorites (user_id, kind, item_id) VALUES (?, ?, ?)')
    .run(req.user.id, kind, Number(item_id));
  res.json({ favorite: true });
});

export default router;