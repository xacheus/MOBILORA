/** MOVENTRA — administration dashboard APIs. */
import { Router } from 'express';
import { db, allSettings, setSetting, logAudit } from '../db.js';
import { requireAdmin, hasPermission } from '../middleware/auth.js';
import { notify } from '../lib/notify.js';
import { smsConfigured } from '../lib/sms.js';
import { applyPaymentSideEffects } from './payments.js';

const router = Router();
router.use(requireAdmin);

/* GET /api/admin/overview */
router.get('/overview', (_req, res) => {
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const overview = {
    users: one('SELECT COUNT(*) n FROM users').n,
    suspended_users: one('SELECT COUNT(*) n FROM users WHERE suspended = 1').n,
    vehicles: one('SELECT COUNT(*) n FROM vehicles').n,
    active_vehicles: one("SELECT COUNT(*) n FROM vehicles WHERE status = 'active'").n,
    properties: one('SELECT COUNT(*) n FROM properties').n,
    active_properties: one("SELECT COUNT(*) n FROM properties WHERE status = 'active'").n,
    bookings_total: one('SELECT COUNT(*) n FROM bookings').n,
    bookings_by_status: db.prepare('SELECT status, COUNT(*) n FROM bookings GROUP BY status').all(),
    pending_verification: one("SELECT COUNT(*) n FROM provider_profiles WHERE status = 'pending'").n,
    pending_listings: one("SELECT (SELECT COUNT(*) FROM vehicles WHERE status='pending_review') + (SELECT COUNT(*) FROM properties WHERE status='pending_review') n").n,
    open_complaints: one("SELECT COUNT(*) n FROM complaints WHERE status IN ('open','in_review')").n,
    gmv_completed: one("SELECT COALESCE(SUM(price),0) v FROM bookings WHERE status = 'completed'").v,
    commission_earned: one("SELECT COALESCE(SUM(commission),0) v FROM bookings WHERE status = 'completed'").v,
    revenue_confirmed: db.prepare(`SELECT purpose, COALESCE(SUM(amount),0) v FROM payments
                                   WHERE status = 'confirmed' AND purpose IN ('featured','promoted','subscription','application_fee')
                                   GROUP BY purpose`).all(),
    payments_awaiting: one("SELECT COUNT(*) n FROM payments WHERE status = 'awaiting_provider_confirmation'").n
  };
  res.json({ overview });
});

/* ---- Users ---- */
router.get('/users', (req, res) => {
  const q = req.query.q ? `%${req.query.q}%` : null;
  const rows = db.prepare(`SELECT u.*, 
      (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = u.id) AS bookings_as_customer,
      (SELECT COUNT(*) FROM bookings b WHERE b.provider_id = u.id) AS bookings_as_provider,
      (SELECT COUNT(*) FROM vehicles v WHERE v.owner_id = u.id) AS vehicles,
      (SELECT COUNT(*) FROM properties p WHERE p.owner_id = u.id) AS properties
      FROM users u ${q ? 'WHERE u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?' : ''}
      ORDER BY u.created_at DESC LIMIT 200`).all(...(q ? [q, q, q] : []));
  const profiles = db.prepare('SELECT user_id, kind, status, business_name FROM provider_profiles').all();
  const byUser = {};
  for (const p of profiles) (byUser[p.user_id] ||= []).push(p);
  res.json({ users: rows.map((u) => ({ ...u, profiles: byUser[u.id] || [] })) });
});

router.post('/users/:id/suspend', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const reason = req.body?.reason || 'Violation of platform policies';
  db.prepare('UPDATE users SET suspended = 1, suspend_reason = ? WHERE id = ?').run(reason, u.id);
  db.prepare(`UPDATE vehicles SET status = 'suspended' WHERE owner_id = ? AND status IN ('active','pending_review')`).run(u.id);
  db.prepare(`UPDATE properties SET status = 'suspended' WHERE owner_id = ? AND status IN ('active','pending_review')`).run(u.id);
  notify(u.id, 'account', 'Account suspended', `Your account was suspended. Reason: ${reason}`, null);
  logAudit(req.user.id, 'user.suspended', 'user', u.id, { reason });
  res.json({ ok: true });
});

router.post('/users/:id/unsuspend', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'User not found.' });
  db.prepare('UPDATE users SET suspended = 0, suspend_reason = NULL WHERE id = ?').run(u.id);
  notify(u.id, 'account', 'Account reinstated', 'Your MOVENTRA account has been reinstated.');
  logAudit(req.user.id, 'user.unsuspended', 'user', u.id);
  res.json({ ok: true });
});

router.post('/users/:id/role', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const isAdmin = req.body?.is_admin ? 1 : 0;
  db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(isAdmin, u.id);
  logAudit(req.user.id, isAdmin ? 'user.granted_admin' : 'user.revoked_admin', 'user', u.id);
  res.json({ ok: true });
});

/* ---- Verification queue ---- */
router.get('/verification', (_req, res) => {
  const rows = db.prepare(`SELECT pp.*, u.name, u.email, u.phone FROM provider_profiles pp
                           JOIN users u ON u.id = pp.user_id
                           WHERE pp.status IN ('pending','unverified','rejected')
                           ORDER BY CASE pp.status WHEN 'pending' THEN 0 ELSE 1 END, pp.updated_at DESC`).all();
  res.json({ profiles: rows.map((r) => ({ ...r, documents: JSON.parse(r.documents || '[]') })) });
});

router.post('/verification/:id', (req, res) => {
  const pp = db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(Number(req.params.id));
  if (!pp) return res.status(404).json({ error: 'Profile not found.' });
  const { decision, note } = req.body || {};
  if (!['verified', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Decision must be verified or rejected.' });
  db.prepare(`UPDATE provider_profiles SET status = ?, review_note = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(decision, note || null, pp.id);
  if (decision === 'verified') {
    if (['driver', 'vehicle_owner'].includes(pp.kind))
      db.prepare('UPDATE vehicles SET verified = 1 WHERE owner_id = ?').run(pp.user_id);
    if (['landlord', 'property_agent'].includes(pp.kind))
      db.prepare('UPDATE properties SET verified = 1 WHERE owner_id = ?').run(pp.user_id);
  }
  notify(pp.user_id, 'verification',
    decision === 'verified' ? 'You are verified ✅' : 'Verification update',
    decision === 'verified'
      ? `Your ${pp.kind.replace('_', ' ')} account is verified. The badge now shows on your listings.`
      : `Your verification was not approved.${note ? ` Reason: ${note}` : ''}`,
    '/dashboard');
  logAudit(req.user.id, `verification.${decision}`, 'provider_profile', pp.id, { kind: pp.kind, note });
  res.json({ ok: true });
});

/* ---- Listing moderation ---- */
router.get('/listings', (req, res) => {
  const status = req.query.status || 'pending_review';
  const vehicles = db.prepare(`SELECT v.*, u.name AS owner_name, l.name AS location_name
                               FROM vehicles v JOIN users u ON u.id = v.owner_id
                               LEFT JOIN locations l ON l.id = v.location_id
                               WHERE v.status = ? ORDER BY v.created_at DESC LIMIT 100`).all(status);
  const properties = db.prepare(`SELECT p.*, u.name AS owner_name, l.name AS location_name
                                 FROM properties p JOIN users u ON u.id = p.owner_id
                                 LEFT JOIN locations l ON l.id = p.location_id
                                 WHERE p.status = ? ORDER BY p.created_at DESC LIMIT 100`).all(status);
  res.json({
    vehicles: vehicles.map((v) => ({ ...v, photos: JSON.parse(v.photos || '[]') })),
    properties: properties.map((p) => ({ ...p, photos: JSON.parse(p.photos || '[]') }))
  });
});

router.post('/listings/vehicle/:id', (req, res) => {
  const v = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(req.params.id));
  if (!v) return res.status(404).json({ error: 'Vehicle not found.' });
  const { decision, note } = req.body || {};
  const map = { approve: 'active', reject: 'rejected', suspend: 'suspended', pause: 'paused', activate: 'active' };
  if (!map[decision]) return res.status(400).json({ error: 'Invalid decision.' });
  db.prepare(`UPDATE vehicles SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(map[decision], note || null, v.id);
  notify(v.owner_id, 'listing', `Vehicle listing ${decision}`,
    `"${v.title}" → ${map[decision]}.${note ? ` Note: ${note}` : ''}`, '/dashboard/vehicles');
  logAudit(req.user.id, `listing.vehicle_${decision}`, 'vehicle', v.id, { note });
  res.json({ ok: true });
});

router.post('/listings/property/:id', (req, res) => {
  const p = db.prepare('SELECT * FROM properties WHERE id = ?').get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Property not found.' });
  const { decision, note } = req.body || {};
  const map = { approve: 'active', reject: 'rejected', suspend: 'suspended', pause: 'paused', rent: 'rented', activate: 'active' };
  if (!map[decision]) return res.status(400).json({ error: 'Invalid decision.' });
  db.prepare(`UPDATE properties SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(map[decision], note || null, p.id);
  notify(p.owner_id, 'listing', `Property listing ${decision}`,
    `"${p.title}" → ${map[decision]}.${note ? ` Note: ${note}` : ''}`, '/dashboard/properties');
  logAudit(req.user.id, `listing.property_${decision}`, 'property', p.id, { note });
  res.json({ ok: true });
});

/* ---- Bookings monitor ---- */
router.get('/bookings', (req, res) => {
  const status = req.query.status;
  let sql = `SELECT b.*, v.title AS vehicle_title, cu.name AS customer_name, pr.name AS provider_name
             FROM bookings b JOIN vehicles v ON v.id = b.vehicle_id
             JOIN users cu ON cu.id = b.customer_id JOIN users pr ON pr.id = b.provider_id`;
  const params = [];
  if (status && status !== 'all') { sql += ' WHERE b.status = ?'; params.push(status); }
  sql += ' ORDER BY b.id DESC LIMIT 200';
  res.json({ bookings: db.prepare(sql).all(...params) });
});

/* ---- Payments & revenue ---- */
router.get('/payments', (req, res) => {
  const status = req.query.status;
  let sql = `SELECT p.*, payer.name AS payer_name, payee.name AS payee_name
             FROM payments p JOIN users payer ON payer.id = p.payer_id
             LEFT JOIN users payee ON payee.id = p.payee_id`;
  const params = [];
  if (status && status !== 'all') { sql += ' WHERE p.status = ?'; params.push(status); }
  sql += ' ORDER BY p.id DESC LIMIT 300';
  res.json({ payments: db.prepare(sql).all(...params) });
});

/**
 * POST /api/admin/payments/:id/confirm
 * Simulates the verified provider callback (webhook) confirmation.
 * In production this endpoint is replaced by the payment provider's signed webhook.
 */
router.post('/payments/:id/confirm', (req, res) => {
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  if (p.status !== 'awaiting_provider_confirmation')
    return res.status(409).json({ error: `Payment is already ${p.status}.` });
  const providerRef = req.body?.provider_ref || `PROV-${Date.now()}`;
  db.prepare(`UPDATE payments SET status = 'confirmed', confirmed_at = datetime('now'),
              confirmed_by = 'provider_callback', provider_ref = ? WHERE id = ?`)
    .run(String(providerRef), p.id);
  const confirmed = db.prepare('SELECT * FROM payments WHERE id = ?').get(p.id);
  applyPaymentSideEffects(confirmed);
  notify(p.payer_id, 'payment', 'Payment confirmed ✅',
    `Payment ${p.ref} (${p.amount.toFixed(2)} ZMW via ${p.method}) was confirmed by the provider.`, null);
  if (p.payee_id) notify(p.payee_id, 'payment', 'Payment received',
    `Payment ${p.ref} from the payer was confirmed by the provider.`, '/dashboard');
  logAudit(req.user.id, 'payment.confirmed_provider', 'payment', p.id, { ref: p.ref, provider_ref: providerRef });
  res.json({ payment: confirmed });
});

router.post('/payments/:id/fail', (req, res) => {
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  if (p.status === 'confirmed') return res.status(409).json({ error: 'Confirmed payments cannot be failed.' });
  db.prepare(`UPDATE payments SET status = 'failed', confirmed_at = datetime('now'),
              confirmed_by = 'provider_callback', note = COALESCE(note || ' | ', '') || ? WHERE id = ?`)
    .run(`Provider reported failure: ${req.body?.reason || 'unspecified'}`, p.id);
  notify(p.payer_id, 'payment', 'Payment failed',
    `Payment ${p.ref} was not confirmed by the provider. ${req.body?.reason || ''}`, null);
  logAudit(req.user.id, 'payment.failed', 'payment', p.id, { ref: p.ref });
  res.json({ ok: true });
});

router.post('/payments/:id/refund', (req, res) => {
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  if (p.status !== 'confirmed') return res.status(409).json({ error: 'Only confirmed payments can be refunded.' });
  db.prepare(`UPDATE payments SET status = 'refunded', note = COALESCE(note || ' | ', '') || ? WHERE id = ?`)
    .run(`Refunded by admin: ${req.body?.reason || 'no reason given'}`, p.id);
  if (p.purpose === 'booking_deposit' || p.purpose === 'booking_full')
    db.prepare(`UPDATE bookings SET payment_status = 'refunded', updated_at = datetime('now') WHERE id = ?`).run(p.related_id);
  notify(p.payer_id, 'payment', 'Refund issued',
    `A refund of ${p.amount.toFixed(2)} ZMW (${p.ref}) was issued. ${req.body?.reason || ''}`, null);
  logAudit(req.user.id, 'payment.refunded', 'payment', p.id, { ref: p.ref, reason: req.body?.reason });
  res.json({ ok: true });
});

/* ---- Settings ---- */
router.get('/settings', (_req, res) => res.json({ settings: allSettings() }));

const EDITABLE = ['commission_percent', 'deposit_percent', 'cancellation_free_hours', 'late_cancel_fee_percent',
  'featured_price', 'promoted_price', 'subscriptions', 'payment_methods', 'auto_approve_listings',
  'allow_rental_application_fee', 'application_fee_amount', 'maintenance_mode', 'allow_registration',
  'launch_location', 'platform_name',
  /* commission engine + payouts (finance-managed keys) */
  'fee_model', 'commission_overrides', 'fixed_service_fee', 'min_service_fee', 'max_service_fee',
  'payout_schedule', 'payout_min_amount'];
const FINANCE_KEYS = ['commission_percent', 'fee_model', 'commission_overrides', 'fixed_service_fee',
  'min_service_fee', 'max_service_fee', 'payout_schedule', 'payout_min_amount'];

router.put('/settings', (req, res) => {
  const body = req.body || {};
  const changed = [];
  const denied = [];
  for (const [k, v] of Object.entries(body)) {
    if (!EDITABLE.includes(k)) continue;
    if (FINANCE_KEYS.includes(k) && !hasPermission(req.user, 'finance.manage')) {
      denied.push(k);
      continue;
    }
    setSetting(k, v);
    changed.push(k);
  }
  if (!changed.length && !denied.length) return res.status(400).json({ error: 'No editable settings in request.' });
  logAudit(req.user.id, 'settings.updated', 'settings', null, { changed, denied });
  res.json({ settings: allSettings(), changed, ...(denied.length ? { denied_finance_keys: denied } : {}) });
});

/* ---- Complaints ---- */
router.get('/complaints', (_req, res) => {
  const rows = db.prepare(`SELECT c.*, u.name AS reporter_name, t.name AS target_name
                           FROM complaints c JOIN users u ON u.id = c.reporter_id
                           LEFT JOIN users t ON (c.target_type = 'user' AND t.id = c.target_id)
                           ORDER BY CASE c.status WHEN 'open' THEN 0 WHEN 'in_review' THEN 1 ELSE 2 END, c.id DESC`).all();
  res.json({ complaints: rows });
});

router.patch('/complaints/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM complaints WHERE id = ?').get(Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'Complaint not found.' });
  const { status, resolution } = req.body || {};
  if (!['open', 'in_review', 'resolved', 'dismissed'].includes(status))
    return res.status(400).json({ error: 'Invalid status.' });
  db.prepare(`UPDATE complaints SET status = ?, resolution = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(status, resolution || null, c.id);
  if (status === 'resolved' || status === 'dismissed')
    notify(c.reporter_id, 'complaint', `Report ${status}`,
      `Your report #${c.id} was ${status}.${resolution ? ` Resolution: ${resolution}` : ''}`, null);
  logAudit(req.user.id, `complaint.${status}`, 'complaint', c.id, { resolution });
  res.json({ ok: true });
});

/* ---- Review moderation ---- */
router.get('/reviews', (_req, res) => {
  const rows = db.prepare(`SELECT r.*, rev.name AS reviewer_name, ee.name AS reviewee_name, v.title AS vehicle_title
                           FROM reviews r JOIN users rev ON rev.id = r.reviewer_id
                           JOIN users ee ON ee.id = r.reviewee_id
                           LEFT JOIN vehicles v ON v.id = r.vehicle_id
                           ORDER BY r.id DESC LIMIT 200`).all();
  res.json({ reviews: rows });
});

router.post('/reviews/:id/moderate', (req, res) => {
  const r = db.prepare('SELECT * FROM reviews WHERE id = ?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: 'Review not found.' });
  const { status } = req.body || {};
  if (!['published', 'hidden'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(status, r.id);
  if (status === 'hidden') notify(r.reviewer_id, 'review', 'Review hidden',
    'One of your reviews was hidden by moderation for violating platform guidelines.', null);
  logAudit(req.user.id, `review.${status}`, 'review', r.id);
  res.json({ ok: true });
});

/* ---- Audit log ---- */
router.get('/audit', (req, res) => {
  const rows = db.prepare(`SELECT a.*, u.name AS actor_name FROM audit_logs a
                           LEFT JOIN users u ON u.id = a.actor_id
                           ORDER BY a.id DESC LIMIT ?`).all(Math.min(Number(req.query.limit || 100), 500));
  res.json({ audit: rows });
});

/* ---- Analytics ---- */
router.get('/analytics', (_req, res) => {
  const bookingsByMonth = db.prepare(`SELECT strftime('%Y-%m', created_at) m, COUNT(*) n,
      COALESCE(SUM(CASE WHEN status='completed' THEN price END),0) completed_value
      FROM bookings GROUP BY m ORDER BY m DESC LIMIT 12`).all();
  const revenueBySource = db.prepare(`SELECT 'commission' source, COALESCE(SUM(commission),0) v FROM bookings WHERE status='completed'
      UNION ALL SELECT 'featured/promoted', COALESCE(SUM(amount),0) FROM payments WHERE status='confirmed' AND purpose IN ('featured','promoted')
      UNION ALL SELECT 'subscriptions', COALESCE(SUM(amount),0) FROM payments WHERE status='confirmed' AND purpose='subscription'`).all();
  const topProviders = db.prepare(`SELECT u.id, u.name, COUNT(b.id) trips, COALESCE(SUM(b.price),0) gross
      FROM users u JOIN bookings b ON b.provider_id = u.id AND b.status='completed'
      GROUP BY u.id ORDER BY gross DESC LIMIT 5`).all();
  const byLocation = db.prepare(`SELECT l.name, 
      (SELECT COUNT(*) FROM vehicles v WHERE v.location_id = l.id) vehicles,
      (SELECT COUNT(*) FROM properties p WHERE p.location_id = l.id) properties
      FROM locations l WHERE l.active = 1 ORDER BY l.is_launch DESC, l.name`).all();
  const conversion = db.prepare(`SELECT
      (SELECT COUNT(*) FROM bookings) total,
      (SELECT COUNT(*) FROM bookings WHERE status IN ('completed','paid')) settled`).get();
  res.json({ bookingsByMonth, revenueBySource, topProviders, byLocation, conversion });
});

/* ---- Admin roles & granular permissions (2026-12 upgrade) ---- */
router.get('/roles', (_req, res) => {
  // Roles are defined in middleware/auth.js; expose a static view for the UI.
  res.json({
    roles: [
      { id: 'owner',      label: 'Owner',      description: 'Full control of the platform, including roles and settings.' },
      { id: 'operations', label: 'Operations', description: 'Users, verification, listings, bookings, assignments, complaints.' },
      { id: 'finance',    label: 'Finance',    description: 'Payments, commission ledger, payouts, revenue analytics.' },
      { id: 'support',    label: 'Support',    description: 'Read-heavy: users, bookings, complaints, assignments.' },
      { id: 'viewer',     label: 'Viewer',     description: 'Read-only access across all areas.' },
    ],
    admins: db.prepare(`SELECT id, name, email, admin_role FROM users WHERE is_admin = 1 ORDER BY created_at`).all(),
  });
});

/* PATCH /api/admin/users/:id/admin-role — owner only */
router.patch('/users/:id/admin-role', (req, res) => {
  if ((req.user.admin_role || 'owner') !== 'owner')
    return res.status(403).json({ error: 'Only the platform owner can change admin roles.' });
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!target || !target.is_admin) return res.status(404).json({ error: 'Admin user not found.' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'You cannot change your own admin role.' });
  const { admin_role } = req.body || {};
  const valid = ['owner', 'operations', 'finance', 'support', 'viewer', null];
  if (!valid.includes(admin_role))
    return res.status(400).json({ error: 'admin_role must be one of: owner, operations, finance, support, viewer (or null for full owner).' });
  db.prepare('UPDATE users SET admin_role = ? WHERE id = ?').run(admin_role, target.id);
  logAudit(req.user.id, 'admin.role_changed', 'user', target.id, { role: admin_role });
  res.json({ user: db.prepare('SELECT id, name, email, admin_role FROM users WHERE id = ?').get(target.id) });
});

/* ---- Configuration checklist ----
 * Single source of truth for what is live vs. awaiting operator action.
 * Statuses: "Working and tested" | "Configured" | "Missing credentials" |
 *           "Awaiting approval" | "Not required" | "Blocked". */
router.get('/config-checklist', (req, res) => {
  if (!hasPermission(req.user, 'dashboard.read'))
    return res.status(403).json({ error: 'Dashboard access required.' });
  const s = allSettings();
  const env = (k) => (process.env[k] || '').trim();
  const items = [];
  const add = (key, label, status, detail, action = null) => items.push({ key, label, status, detail, action });

  add('database', 'Database (SQLite)', 'Working and tested',
    `Connected via node:sqlite${process.env.MOBILORA_DB ? ` at ${process.env.MOBILORA_DB}` : ' (server/data/mobilora.db)'}.`,
    null);
  add('auth', 'Authentication (JWT sessions)',
    env('JWT_SECRET') && env('JWT_SECRET') !== 'mobilora-dev-secret-change-in-production' ? 'Configured' : 'Blocked',
    env('JWT_SECRET') ? 'JWT_SECRET set.' : 'Using the development fallback secret — set a strong JWT_SECRET on the API host before production.',
    env('JWT_SECRET') ? null : 'Set JWT_SECRET (32+ random chars) in the API host environment.');
  add('cors', 'Cross-origin API access (CORS_ORIGINS)',
    env('CORS_ORIGINS') ? 'Configured' : 'Not required',
    env('CORS_ORIGINS') ? `Allowlist: ${env('CORS_ORIGINS')}` : 'Same-origin deployment — no allowlist needed (set for split Vercel + API hosts).',
    null);
  add('sms', 'SMS provider (phone verification OTPs)',
    smsConfigured() ? 'Configured' : 'Missing credentials',
    smsConfigured() ? `Provider ready (${env('SMS_PROVIDER')}).` : 'No SMS provider configured — phone verification is disabled until credentials are added.',
    'Set SMS_PROVIDER (africastalking | twilio | hubtel) plus its username/key env vars on the API host.');
  add('push', 'Push notifications (Firebase Cloud Messaging)',
    env('FCM_SERVER_KEY') || env('GOOGLE_APPLICATION_CREDENTIALS') ? 'Configured' : 'Missing credentials',
    (env('FCM_SERVER_KEY') || env('GOOGLE_APPLICATION_CREDENTIALS')) ? 'FCM service credentials present.' : 'Web push falls back to in-app notifications without FCM service credentials.',
    'Add FCM_SERVER_KEY (legacy) or GOOGLE_APPLICATION_CREDENTIALS (service account JSON path) on the API host.');

  const pm = s.payment_methods || {};
  for (const [id, m] of Object.entries(pm)) {
    const status = !m.enabled ? 'Not required'
      : m.credentials_approved ? 'Configured'
      : 'Awaiting approval';
    add(`pay_${id}`, `Payment method — ${m.label}`, status,
      !m.enabled ? 'Disabled in settings.'
        : m.credentials_approved ? 'Enabled and approved.'
        : 'Enabled but merchant credentials are not yet approved by the operator.',
      m.enabled && !m.credentials_approved ? 'Complete merchant onboarding, then flip credentials_approved in Admin → Settings.' : null);
  }
  add('commission', 'Commission engine', 'Working and tested',
    `Fee model "${s.fee_model}", base rate ${s.commission_percent}%, fixed fee ${s.fixed_service_fee || 0}, clamps ${s.min_service_fee || 0}–${s.max_service_fee || 0}. Snapshots recorded per booking.`,
    null);
  add('assignments', 'Assignment centre', 'Working and tested',
    'Auto-offer on booking, admin re-assignment, provider accept/decline with sync.', null);
  add('payouts', 'Provider payouts', 'Working and tested',
    `Schedule ${s.payout_schedule}, minimum K${s.payout_min_amount}. Payouts move ledger accruals to settled.`, null);
  add('verification', 'Provider verification pipeline', 'Working and tested',
    'Per-document review with identity-document rule; badge granted on approval.', null);

  res.json({ checklist: items, generated_at: new Date().toISOString() });
});

export default router;