/** MOVENTRA — reviews & ratings (after completed trips). */
import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notify } from '../lib/notify.js';

const router = Router();

/* POST /api/reviews — customer reviews a completed booking */
router.post('/', requireAuth, (req, res) => {
  const { booking_id, rating, comment } = req.body || {};
  const b = db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(booking_id));
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  if (b.customer_id !== req.user.id) return res.status(403).json({ error: 'Only the customer can review this trip.' });
  if (b.status !== 'completed') return res.status(409).json({ error: 'You can review a trip after it is completed.' });
  const existing = db.prepare('SELECT id FROM reviews WHERE booking_id = ?').get(b.id);
  if (existing) return res.status(409).json({ error: 'You already reviewed this trip.' });
  const r = Number(rating);
  if (!(r >= 1 && r <= 5)) return res.status(400).json({ error: 'Rating must be between 1 and 5.' });

  const info = db.prepare('INSERT INTO reviews (booking_id, reviewer_id, reviewee_id, vehicle_id, rating, comment) VALUES (?, ?, ?, ?, ?, ?)')
    .run(b.id, req.user.id, b.provider_id, b.vehicle_id, r, comment?.trim() || null);
  const review = db.prepare('SELECT * FROM reviews WHERE id = ?').get(info.lastInsertRowid);
  notify(b.provider_id, 'review', 'New review ⭐', `${req.user.name} rated your service ${r}/5.`, '/dashboard/reviews');
  logAudit(req.user.id, 'review.created', 'review', review.id, { booking: b.ref, rating: r });
  res.status(201).json({ review });
});

/* GET /api/reviews/user/:id — public reviews of a user */
router.get('/user/:id', (req, res) => {
  const rows = db.prepare(`SELECT r.id, r.rating, r.comment, r.created_at, u.name AS reviewer_name,
                                  v.title AS vehicle_title
                           FROM reviews r JOIN users u ON u.id = r.reviewer_id
                           LEFT JOIN vehicles v ON v.id = r.vehicle_id
                           WHERE r.reviewee_id = ? AND r.status = 'published'
                           ORDER BY r.created_at DESC LIMIT 50`).all(Number(req.params.id));
  res.json({ reviews: rows });
});

export default router;