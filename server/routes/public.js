/** MOVENTRA — locations & public settings. */
import { Router } from 'express';
import { db, allSettings } from '../db.js';

const router = Router();

/* GET /api/locations (also available at /api/public/locations) */
router.get('/locations', (_req, res) => {
  const rows = db.prepare('SELECT * FROM locations WHERE active = 1 ORDER BY is_launch DESC, name ASC').all();
  res.json({ locations: rows });
});

/* GET /api/public/settings — non-sensitive platform settings used by the UI */
router.get('/settings', (_req, res) => {
  const s = allSettings();
  res.json({
    platform_name: s.platform_name,
    launch_location: s.launch_location,
    featured_price: s.featured_price,
    promoted_price: s.promoted_price,
    subscriptions: s.subscriptions,
    // Only expose methods whose provider credentials are approved, or cash/bank (offline-confirmed).
    payment_methods: Object.fromEntries(
      Object.entries(s.payment_methods || {}).map(([k, v]) => [k, { ...v, available: v.enabled && v.credentials_approved }])
    ),
    deposit_percent: s.deposit_percent,
    cancellation_free_hours: s.cancellation_free_hours,
    late_cancel_fee_percent: s.late_cancel_fee_percent,
    allow_rental_application_fee: s.allow_rental_application_fee,
    application_fee_amount: s.application_fee_amount
  });
});

export default router;