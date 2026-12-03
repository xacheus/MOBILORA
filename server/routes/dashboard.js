/** MOBILORA — provider dashboards (driver / vehicle owner / landlord / agent). */
import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

/* GET /api/dashboard/summary — everything a provider dashboard needs */
router.get('/summary', requireAuth, (req, res) => {
  const uid = req.user.id;
  const isAdmin = !!req.user.is_admin;
  const profiles = db.prepare('SELECT * FROM provider_profiles WHERE user_id = ?').all(uid);
  const kinds = new Set(profiles.map((p) => p.kind));
  const isTransport = isAdmin || kinds.has('driver') || kinds.has('vehicle_owner');
  const isProperty = isAdmin || kinds.has('landlord') || kinds.has('property_agent');

  const out = { profiles, is_transport: isTransport, is_property: isProperty, subscription: null };

  const sub = db.prepare(`SELECT s.*, p.amount AS price FROM subscriptions s LEFT JOIN payments p ON p.id = s.payment_id
                          WHERE s.user_id = ? AND s.status = 'active' AND s.expires_at > datetime('now')
                          ORDER BY s.expires_at DESC LIMIT 1`).get(uid);
  out.subscription = sub || null;

  if (isTransport) {
    const vehicles = db.prepare('SELECT id, title, status, price, photos FROM vehicles WHERE owner_id = ?').all(uid);
    out.vehicles = {
      total: vehicles.length,
      active: vehicles.filter((v) => v.status === 'active').length,
      pending: vehicles.filter((v) => v.status === 'pending_review').length,
      paused: vehicles.filter((v) => v.status === 'paused').length
    };
    out.upcoming = db.prepare(`SELECT b.id, b.ref, b.pickup, b.destination, b.trip_date, b.trip_time, b.status,
                                      v.title AS vehicle_title
                               FROM bookings b JOIN vehicles v ON v.id = b.vehicle_id
                               WHERE b.provider_id = ? AND b.status IN ('pending','accepted')
                               ORDER BY b.trip_date ASC LIMIT 8`).all(uid);
    const rev = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(price),0) gross, COALESCE(SUM(commission),0) commission
                            FROM bookings WHERE provider_id = ? AND status = 'completed'`).get(uid);
    out.earnings = { trips: rev.n, gross: rev.gross, commission: rev.commission, net: Math.round((rev.gross - rev.commission) * 100) / 100 };
    const rt = db.prepare(`SELECT ROUND(AVG(rating),2) avg, COUNT(*) n FROM reviews WHERE reviewee_id = ? AND status='published'`).get(uid);
    out.rating = { avg: rt.avg, count: rt.n };
    out.monthly = db.prepare(`SELECT strftime('%Y-%m', completed_at) m, COUNT(*) n, SUM(price) gross, SUM(commission) commission
                              FROM bookings WHERE provider_id = ? AND status='completed' AND completed_at >= date('now','-6 months')
                              GROUP BY m ORDER BY m`).all(uid);
  }

  if (isProperty) {
    const props = db.prepare('SELECT id, title, status, rent, views, photos FROM properties WHERE owner_id = ?').all(uid);
    out.properties = {
      total: props.length,
      active: props.filter((p) => p.status === 'active').length,
      pending: props.filter((p) => p.status === 'pending_review').length,
      rented: props.filter((p) => p.status === 'rented').length,
      total_views: props.reduce((s, p) => s + p.views, 0),
      monthly_rent_book: props.filter((p) => p.status === 'rented' || p.status === 'active').reduce((s, p) => s + p.rent, 0)
    };
    out.pending_applications = db.prepare(`SELECT COUNT(*) n FROM rental_applications a JOIN properties p ON p.id=a.property_id
                                           WHERE p.owner_id = ? AND a.status IN ('submitted','under_review')`).get(uid).n;
    out.pending_viewings = db.prepare(`SELECT COUNT(*) n FROM viewing_requests v JOIN properties p ON p.id=v.property_id
                                       WHERE p.owner_id = ? AND v.status = 'pending'`).get(uid).n;
    out.top_properties = db.prepare(`SELECT id, title, views, rent, status FROM properties WHERE owner_id = ?
                                     ORDER BY views DESC LIMIT 5`).all(uid);
  }

  res.json(out);
});

/* GET /api/dashboard/earnings?months=6 — completed-trip earnings for transport providers */
router.get('/earnings', requireAuth, (req, res) => {
  const uid = req.user.id;
  const rows = db.prepare(`SELECT strftime('%Y-%m', completed_at) AS month, COUNT(*) AS trips,
                  COALESCE(SUM(price),0) AS gross, COALESCE(SUM(commission),0) AS commission
           FROM bookings WHERE provider_id = ? AND status = 'completed'
             AND completed_at >= date('now', ?)
           GROUP BY month ORDER BY month`).all(uid, `-${Number(req.query.months || 6)} months`);
  res.json({ earnings: rows });
});

/* GET /api/dashboard/reviews */
router.get('/reviews', requireAuth, (req, res) => {
  const rows = db.prepare(`SELECT r.*, u.name AS reviewer_name, v.title AS vehicle_title
                           FROM reviews r JOIN users u ON u.id = r.reviewer_id
                           LEFT JOIN vehicles v ON v.id = r.vehicle_id
                           WHERE r.reviewee_id = ? AND r.status = 'published'
                           ORDER BY r.created_at DESC LIMIT 50`).all(req.user.id);
  res.json({ reviews: rows });
});

export default router;