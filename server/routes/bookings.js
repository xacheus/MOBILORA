/** MOVENTRA — transport bookings (request → accept → trip → complete). */
import { Router } from 'express';
import { db, getSetting, ref, logAudit } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notify } from '../lib/notify.js';
import { quoteFee, fromMinor } from '../lib/commission.js';
import { accrueCommission } from '../lib/finance.js';

const router = Router();

const ACTIVE = ['pending', 'accepted', 'in_progress'];

function loadBooking(idOrRef) {
  const n = Number(idOrRef);
  return Number.isInteger(n)
    ? db.prepare('SELECT * FROM bookings WHERE id = ? OR ref = ?').get(n, String(idOrRef).toUpperCase())
    : db.prepare('SELECT * FROM bookings WHERE ref = ?').get(String(idOrRef).toUpperCase());
}

function event(bookingId, actorId, from, to, note) {
  db.prepare('INSERT INTO booking_events (booking_id, actor_id, from_status, to_status, note) VALUES (?, ?, ?, ?, ?)')
    .run(bookingId, actorId, from, to, note || null);
}

function decorate(b) {
  const v = db.prepare(`SELECT v.id, v.title, v.category, v.photos, v.location_id, l.name AS location_name
                        FROM vehicles v LEFT JOIN locations l ON l.id = v.location_id WHERE v.id = ?`).get(b.vehicle_id);
  const customer = db.prepare('SELECT id, name, phone FROM users WHERE id = ?').get(b.customer_id);
  const provider = db.prepare('SELECT id, name, phone FROM users WHERE id = ?').get(b.provider_id);
  const review = db.prepare('SELECT id, rating FROM reviews WHERE booking_id = ?').get(b.id);
  const assignment = db.prepare('SELECT id, status, assigned_by, created_at, responded_at FROM assignments WHERE booking_id = ? ORDER BY id DESC LIMIT 1').get(b.id);
  return { ...b, photos: JSON.parse(v?.photos || '[]'), vehicle: v ? { ...v, photos: JSON.parse(v.photos) } : null,
           customer, provider, has_review: !!review, assignment };
}

/* POST /api/bookings — customer requests a booking */
router.post('/', requireAuth, (req, res) => {
  const { vehicle_id, pickup, destination, trip_date, trip_time, passengers = 1, cargo_notes, notes } = req.body || {};
  const v = db.prepare("SELECT * FROM vehicles WHERE id = ? AND status = 'active'").get(Number(vehicle_id));
  if (!v) return res.status(404).json({ error: 'Vehicle not found or not available.' });
  if (v.owner_id === req.user.id) return res.status(400).json({ error: 'You cannot book your own vehicle.' });
  if (!pickup?.trim() || !destination?.trim()) return res.status(400).json({ error: 'Pickup and destination are required.' });
  if (!trip_date || !/^\d{4}-\d{2}-\d{2}$/.test(trip_date)) return res.status(400).json({ error: 'Choose a valid travel date.' });
  if (trip_date < new Date().toISOString().slice(0, 10)) return res.status(400).json({ error: 'Travel date cannot be in the past.' });
  const conflict = db.prepare(`SELECT ref FROM bookings WHERE vehicle_id = ? AND trip_date = ?
                               AND status IN ('pending','accepted','in_progress')`).get(v.id, trip_date);
  if (conflict) return res.status(409).json({ error: 'This vehicle already has a booking on that date.' });

  const price = Number(v.price);
  const depositPct = Number(getSetting('deposit_percent', 30)) || 0;
  const deposit = v.price_unit === 'trip' ? Math.round(price * depositPct) / 100 : 0;
  const bookingRef = ref('MOB');

  // Fee engine: snapshot the commission on the booking so later settings
  // changes never alter this booking's economics.
  const q = quoteFee({ baseZmw: price, category: v.category });
  const feeModel = q.model;
  const serviceFee = fromMinor(q.feeMinor);
  const customerTotal = fromMinor(q.customerTotalMinor);
  const providerReceives = fromMinor(q.providerReceivesMinor);

  const info = db
    .prepare(`INSERT INTO bookings (ref, customer_id, vehicle_id, provider_id, pickup, destination,
              trip_date, trip_time, passengers, cargo_notes, notes, price, deposit,
              fee_model, fee_percent, service_fee, customer_total, provider_receives, assigned_provider_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(bookingRef, req.user.id, v.id, v.owner_id, pickup.trim(), destination.trim(), trip_date,
         trip_time || null, Number(passengers) || 1, cargo_notes || null, notes || null, price, deposit,
         feeModel, q.ratePercent, serviceFee, customerTotal, providerReceives, v.owner_id);

  const b = db.prepare('SELECT * FROM bookings WHERE id = ?').get(info.lastInsertRowid);
  event(b.id, req.user.id, null, 'pending', 'Booking requested');

  // Assignment centre: auto-offer to the vehicle owner.
  db.prepare(`INSERT INTO assignments (booking_id, provider_id, assigned_by) VALUES (?, ?, NULL)`).run(b.id, v.owner_id);

  notify(v.owner_id, 'booking', 'New booking request',
    `${req.user.name} requested ${b.ref} — ${pickup} → ${destination} on ${trip_date}.`, `/dashboard/jobs`);
  logAudit(req.user.id, 'booking.created', 'booking', b.id, { ref: b.ref, vehicle: v.title, price, service_fee: serviceFee });
  res.status(201).json({ booking: decorate(b), quote: { service_fee: serviceFee, customer_total: customerTotal, rate_percent: q.ratePercent } });
});

/* GET /api/bookings — my bookings (customer + provider views) */
router.get('/', requireAuth, (req, res) => {
  const { role = 'customer', status } = req.query;
  const col = role === 'provider' ? 'provider_id' : 'customer_id';
  let sql = `SELECT * FROM bookings WHERE ${col} = ?`;
  const params = [req.user.id];
  if (status && status !== 'all') { sql += ' AND status = ?'; params.push(status); }
  sql += ' ORDER BY created_at DESC LIMIT 200';
  const rows = db.prepare(sql).all(...params).map(decorate);
  res.json({ bookings: rows, count: rows.length });
});

/* GET /api/bookings/:idOrRef */
router.get('/:idOrRef', requireAuth, (req, res) => {
  const b = loadBooking(req.params.idOrRef);
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  if (![b.customer_id, b.provider_id].includes(req.user.id) && !req.user.is_admin)
    return res.status(403).json({ error: 'You cannot view this booking.' });
  const events = db
    .prepare(`SELECT e.*, u.name AS actor_name FROM booking_events e LEFT JOIN users u ON u.id = e.actor_id
              WHERE e.booking_id = ? ORDER BY e.created_at ASC`)
    .all(b.id);
  const payments = db.prepare('SELECT id, ref, purpose, method, amount, status, created_at, confirmed_at FROM payments WHERE related_type = ? AND related_id = ? ORDER BY created_at DESC')
    .all('booking', b.id);
  res.json({ booking: decorate(b), events, payments });
});

/* POST /api/bookings/:id/accept — provider accepts */
router.post('/:id/accept', requireAuth, (req, res) => {
  const b = loadBooking(req.params.id);
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  if (b.provider_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'Only the provider can accept this booking.' });
  if (b.status !== 'pending') return res.status(409).json({ error: `This booking is already ${b.status}.` });
  db.prepare(`UPDATE bookings SET status = 'accepted', updated_at = datetime('now') WHERE id = ?`).run(b.id);
  event(b.id, req.user.id, 'pending', 'accepted', 'Provider accepted');
  // Keep the assignment centre in sync.
  db.prepare(`UPDATE assignments SET status = 'accepted', responded_at = datetime('now'), updated_at = datetime('now')
              WHERE booking_id = ? AND status IN ('offered','accepted')`).run(b.id);
  notify(b.customer_id, 'booking', 'Booking accepted ✅',
    `Your booking ${b.ref} was accepted. ${b.deposit > 0 ? `Pay the ${b.deposit.toFixed(2)} ZMW deposit to confirm.` : 'Confirm payment with the provider.'}`,
    `/bookings/${b.id}`);
  logAudit(req.user.id, 'booking.accepted', 'booking', b.id, { ref: b.ref });
  res.json({ booking: decorate(db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id)) });
});

/* POST /api/bookings/:id/reject */
router.post('/:id/reject', requireAuth, (req, res) => {
  const b = loadBooking(req.params.id);
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  if (b.provider_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'Only the provider can reject this booking.' });
  if (b.status !== 'pending') return res.status(409).json({ error: `This booking is already ${b.status}.` });
  const reason = req.body?.reason || null;
  db.prepare(`UPDATE bookings SET status = 'rejected', updated_at = datetime('now') WHERE id = ?`).run(b.id);
  event(b.id, req.user.id, 'pending', 'rejected', reason);
  db.prepare(`UPDATE assignments SET status = 'cancelled', updated_at = datetime('now')
              WHERE booking_id = ? AND status IN ('offered','accepted')`).run(b.id);
  notify(b.customer_id, 'booking', 'Booking declined',
    `Your booking ${b.ref} was declined by the provider.${reason ? ` Reason: ${reason}` : ''}`, `/bookings/${b.id}`);
  logAudit(req.user.id, 'booking.rejected', 'booking', b.id, { ref: b.ref, reason });
  res.json({ booking: decorate(db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id)) });
});

/* POST /api/bookings/:id/start — provider starts the trip */
router.post('/:id/start', requireAuth, (req, res) => {
  const b = loadBooking(req.params.id);
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  if (b.provider_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'Only the provider can start this trip.' });
  if (b.status !== 'accepted') return res.status(409).json({ error: 'Booking must be accepted first.' });
  db.prepare(`UPDATE bookings SET status = 'in_progress', updated_at = datetime('now') WHERE id = ?`).run(b.id);
  event(b.id, req.user.id, 'accepted', 'in_progress', 'Trip started');
  notify(b.customer_id, 'booking', 'Trip started 🚗', `Your trip ${b.ref} is now in progress.`, `/bookings/${b.id}`);
  res.json({ booking: decorate(db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id)) });
});

/* POST /api/bookings/:id/complete — provider completes the trip */
router.post('/:id/complete', requireAuth, (req, res) => {
  const b = loadBooking(req.params.id);
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  if (b.provider_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'Only the provider can complete this trip.' });
  if (!['accepted', 'in_progress'].includes(b.status))
    return res.status(409).json({ error: `Cannot complete a booking that is ${b.status}.` });

  // Commission: prefer the snapshot taken at booking creation; legacy bookings
  // fall back to the current global rate. Either way an idempotent ledger
  // accrual is written for the finance team.
  let commission;
  let pct = b.fee_percent;
  if (b.service_fee != null && b.service_fee > 0) {
    commission = b.service_fee;
  } else {
    pct = Number(getSetting('commission_percent', 10)) || 0;
    commission = Math.round(b.price * pct) / 100;
    db.prepare(`UPDATE bookings SET fee_percent = ?, service_fee = ?, commission = ? WHERE id = ?`)
      .run(pct, commission, commission, b.id);
  }
  db.prepare(`UPDATE bookings SET status = 'completed', completed_at = datetime('now'),
              commission = ?, payment_status = CASE WHEN payment_status IN ('paid','deposit_paid') THEN payment_status ELSE 'unpaid' END,
              updated_at = datetime('now') WHERE id = ?`).run(commission, b.id);
  const completed = db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id);
  accrueCommission(completed);
  db.prepare(`UPDATE assignments SET status = 'completed', updated_at = datetime('now')
              WHERE booking_id = ? AND status IN ('accepted','offered')`).run(b.id);
  event(b.id, req.user.id, b.status, 'completed', `Trip completed. Commission ${pct ?? '?'}% = ${commission.toFixed(2)} ZMW`);
  notify(b.customer_id, 'booking', 'Trip completed',
    `Trip ${b.ref} completed. Please leave a review for your driver!`, `/bookings/${b.id}`);
  logAudit(req.user.id, 'booking.completed', 'booking', b.id, { ref: b.ref, commission });
  res.json({ booking: decorate(db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id)) });
});

/* POST /api/bookings/:id/cancel — either party, policy-aware */
router.post('/:id/cancel', requireAuth, (req, res) => {
  const b = loadBooking(req.params.id);
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  if (![b.customer_id, b.provider_id].includes(req.user.id) && !req.user.is_admin)
    return res.status(403).json({ error: 'You cannot cancel this booking.' });
  if (!ACTIVE.includes(b.status) && b.status !== 'accepted')
    return res.status(409).json({ error: `A ${b.status} booking cannot be cancelled.` });
  if (b.status === 'completed') return res.status(409).json({ error: 'Completed bookings cannot be cancelled.' });

  const reason = req.body?.reason || null;
  const freeHours = Number(getSetting('cancellation_free_hours', 24)) || 24;
  const latePct = Number(getSetting('late_cancel_fee_percent', 10)) || 0;

  // Late-cancellation fee applies only when provider already accepted & trip is close.
  let lateFee = 0;
  if (b.status !== 'pending') {
    const tripStart = new Date(`${b.trip_date}T${b.trip_time || '08:00'}:00`);
    const hoursAway = (tripStart.getTime() - Date.now()) / 36e5;
    if (hoursAway < freeHours) lateFee = Math.round(b.price * latePct) / 100;
  }
  const actor = req.user.id === b.customer_id ? 'customer' : 'provider';
  db.prepare(`UPDATE bookings SET status = 'cancelled', cancelled_by = ?, cancel_reason = ?, updated_at = datetime('now')
              WHERE id = ?`).run(req.user.id, reason, b.id);
  db.prepare(`UPDATE assignments SET status = 'cancelled', updated_at = datetime('now')
              WHERE booking_id = ? AND status IN ('offered','accepted')`).run(b.id);
  event(b.id, req.user.id, b.status, 'cancelled', `${actor} cancelled${reason ? `: ${reason}` : ''}${lateFee ? ` (late fee ${lateFee.toFixed(2)} ZMW)` : ''}`);
  const other = actor === 'customer' ? b.provider_id : b.customer_id;
  notify(other, 'booking', 'Booking cancelled',
    `Booking ${b.ref} was cancelled by the ${actor}.${reason ? ` Reason: ${reason}` : ''}`, `/bookings/${b.id}`);
  logAudit(req.user.id, 'booking.cancelled', 'booking', b.id, { ref: b.ref, actor, lateFee });
  res.json({ booking: decorate(db.prepare('SELECT * FROM bookings WHERE id = ?').get(b.id)), late_fee: lateFee });
});

export default router;