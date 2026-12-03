/**
 * MOVENTRA — assignment centre.
 *
 * Every transport booking carries an assignment: the provider currently
 * expected to fulfil it. Auto-created (offered) when the booking is made;
 * admins can re-assign to any verified driver/owner. Providers accept or
 * decline; booking status and assignment stay in sync.
 *
 *   GET  /api/assignments                 → admin: queue (all) · provider: own (me=1)
 *   POST /api/assignments                 → admin assigns/re-assigns a booking
 *   POST /api/assignments/:id/accept      → provider (or admin) accepts
 *   POST /api/assignments/:id/decline     → provider (or admin) declines
 */
import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, hasPermission } from '../middleware/auth.js';
import { notify } from '../lib/notify.js';

const router = Router();

function loadAssignment(id) {
  return db.prepare('SELECT * FROM assignments WHERE id = ?').get(Number(id));
}

function bookingView(bookingId) {
  return db.prepare(`
    SELECT b.id, b.ref, b.status, b.trip_date, b.trip_time, b.pickup, b.destination,
           b.price, b.customer_id, b.provider_id, u.name AS customer_name,
           v.title AS vehicle_title, v.category
    FROM bookings b
    LEFT JOIN users u ON u.id = b.customer_id
    LEFT JOIN vehicles v ON v.id = b.vehicle_id
    WHERE b.id = ?`).get(bookingId);
}

/* GET /api/assignments — queue for admins, own jobs for providers */
router.get('/', requireAuth, (req, res) => {
  const isOps = req.user.is_admin && hasPermission(req.user, 'assignments.read');
  const mine = req.query.me === '1';

  if (!isOps && !mine) {
    // Providers without ops rights see only their own assignments.
    const rows = db.prepare(`
      SELECT a.*, b.ref, b.status AS booking_status, b.trip_date, b.trip_time,
             b.pickup, b.destination, b.price,
             cu.name AS customer_name, v.title AS vehicle_title, v.category
      FROM assignments a
      JOIN bookings b ON b.id = a.booking_id
      LEFT JOIN users cu ON cu.id = b.customer_id
      LEFT JOIN vehicles v ON v.id = b.vehicle_id
      WHERE a.provider_id = ?
      ORDER BY a.created_at DESC LIMIT 200`).all(req.user.id);
    return res.json({ assignments: rows, view: 'mine' });
  }

  let sql = `
    SELECT a.*, b.ref, b.status AS booking_status, b.trip_date, b.trip_time,
           b.pickup, b.destination, b.price,
           cu.name AS customer_name, p.name AS provider_name,
           v.title AS vehicle_title, v.category
    FROM assignments a
    JOIN bookings b ON b.id = a.booking_id
    LEFT JOIN users cu ON cu.id = b.customer_id
    LEFT JOIN users p  ON p.id  = a.provider_id
    LEFT JOIN vehicles v ON v.id = b.vehicle_id`;
  const conds = [];
  const params = [];
  if (req.query.status && req.query.status !== 'all') { conds.push('a.status = ?'); params.push(String(req.query.status)); }
  if (conds.length) sql += ' WHERE ' + conds.join(' AND ');
  sql += ' ORDER BY a.created_at DESC LIMIT 300';
  res.json({ assignments: db.prepare(sql).all(...params), view: 'admin' });
});

/* POST /api/assignments — admin assigns or re-assigns a booking */
router.post('/', requireAuth, (req, res) => {
  if (!req.user.is_admin || !hasPermission(req.user, 'assignments.manage'))
    return res.status(403).json({ error: 'Assignment management requires operations access.' });

  const { booking_id, provider_id, note } = req.body || {};
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(booking_id));
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (['cancelled', 'rejected', 'completed', 'no_show'].includes(booking.status))
    return res.status(409).json({ error: `A ${booking.status} booking cannot be assigned.` });

  const provider = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(provider_id));
  if (!provider || provider.suspended) return res.status(400).json({ error: 'Choose an active provider.' });

  // Provider must hold a provider profile (any verification state — unverified
  // providers may operate but never earn the badge).
  const profile = db
    .prepare(`SELECT kind, status FROM provider_profiles WHERE user_id = ? AND kind IN ('driver','vehicle_owner')`)
    .get(provider.id);
  if (!profile) return res.status(400).json({ error: 'That user has no driver / vehicle-owner profile.' });

  const isReassign = booking.provider_id !== provider.id;
  if (isReassign) {
    // Close out the previous open assignment and move the booking.
    db.prepare(`UPDATE assignments SET status = 'reassigned', responded_at = datetime('now'), updated_at = datetime('now')
                WHERE booking_id = ? AND status IN ('offered','accepted')`).run(booking.id);
    db.prepare(`UPDATE bookings SET provider_id = ?, assigned_provider_id = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(provider.id, provider.id, booking.id);
    notify(booking.provider_id, 'assignment', 'Booking reassigned',
      `Booking ${booking.ref} was reassigned to another provider by MOVENTRA operations.`, '/dashboard/bookings');
  } else if (!booking.assigned_provider_id) {
    db.prepare(`UPDATE bookings SET assigned_provider_id = ? WHERE id = ?`).run(provider.id, booking.id);
  }

  // Any earlier still-open offer to this provider is superseded.
  db.prepare(`UPDATE assignments SET status = 'cancelled', updated_at = datetime('now')
              WHERE booking_id = ? AND provider_id = ? AND status = 'offered'`).run(booking.id, provider.id);

  const info = db
    .prepare(`INSERT INTO assignments (booking_id, provider_id, assigned_by, note) VALUES (?, ?, ?, ?)`)
    .run(booking.id, provider.id, req.user.id, note || null);

  if (booking.status === 'pending') {
    notify(provider.id, 'assignment', 'New booking assigned 🚚',
      `You were assigned booking ${booking.ref} — ${booking.pickup} → ${booking.destination} on ${booking.trip_date}. Accept to confirm.`,
      '/dashboard/jobs');
  } else {
    notify(provider.id, 'assignment', 'Booking re-assigned to you',
      `Booking ${booking.ref} (${booking.status}) is now assigned to you.`, '/dashboard/jobs');
  }
  notify(booking.customer_id, 'assignment', 'Booking updated',
    `Your booking ${booking.ref} is being handled by ${provider.name}.`, `/bookings/${booking.id}`);
  logAudit(req.user.id, isReassign ? 'assignment.reassigned' : 'assignment.created', 'assignment', info.lastInsertRowid,
    { booking: booking.ref, provider: provider.name });

  res.status(201).json({
    assignment: db.prepare('SELECT * FROM assignments WHERE id = ?').get(info.lastInsertRowid),
    booking: bookingView(booking.id),
  });
});

/* POST /api/assignments/:id/accept */
router.post('/:id/accept', requireAuth, (req, res) => {
  const a = loadAssignment(req.params.id);
  if (!a) return res.status(404).json({ error: 'Assignment not found.' });
  const isAssignee = a.provider_id === req.user.id;
  if (!isAssignee && !(req.user.is_admin && hasPermission(req.user, 'assignments.manage')))
    return res.status(403).json({ error: 'Only the assigned provider can accept this job.' });
  if (a.status !== 'offered') return res.status(409).json({ error: `This assignment is already ${a.status}.` });

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(a.booking_id);
  db.prepare(`UPDATE assignments SET status = 'accepted', responded_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
    .run(a.id);
  // Keep booking flow in sync (provider-accept step).
  if (booking.status === 'pending') {
    db.prepare(`UPDATE bookings SET status = 'accepted', updated_at = datetime('now') WHERE id = ?`).run(booking.id);
    db.prepare(`INSERT INTO booking_events (booking_id, actor_id, from_status, to_status, note)
                VALUES (?, ?, 'pending', 'accepted', 'Assignment accepted')`).run(booking.id, req.user.id);
    notify(booking.customer_id, 'booking', 'Booking accepted ✅',
      `Your booking ${booking.ref} was accepted. ${booking.deposit > 0 ? `Pay the ${booking.deposit.toFixed(2)} ZMW deposit to confirm.` : 'Confirm payment with the provider.'}`,
      `/bookings/${booking.id}`);
  }
  notify(booking.customer_id, 'assignment', 'Provider confirmed',
    `${req.user.name} confirmed booking ${booking.ref}.`, `/bookings/${booking.id}`);
  logAudit(req.user.id, 'assignment.accepted', 'assignment', a.id, { booking: booking.ref });
  res.json({ assignment: db.prepare('SELECT * FROM assignments WHERE id = ?').get(a.id), booking: bookingView(booking.id) });
});

/* POST /api/assignments/:id/decline */
router.post('/:id/decline', requireAuth, (req, res) => {
  const a = loadAssignment(req.params.id);
  if (!a) return res.status(404).json({ error: 'Assignment not found.' });
  const isAssignee = a.provider_id === req.user.id;
  if (!isAssignee && !(req.user.is_admin && hasPermission(req.user, 'assignments.manage')))
    return res.status(403).json({ error: 'Only the assigned provider can decline this job.' });
  if (!['offered', 'accepted'].includes(a.status))
    return res.status(409).json({ error: `This assignment is already ${a.status}.` });

  const reason = req.body?.reason || null;
  db.prepare(`UPDATE assignments SET status = 'declined', note = COALESCE(?, note), responded_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
    .run(reason, a.id);
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(a.booking_id);

  if (a.status === 'accepted' && booking.status === 'accepted') {
    // A provider backing out of an accepted booking must not leave it stranded:
    // flag it back to pending for re-assignment and tell the customer.
    db.prepare(`UPDATE bookings SET status = 'pending', updated_at = datetime('now') WHERE id = ?`).run(booking.id);
    db.prepare(`INSERT INTO booking_events (booking_id, actor_id, from_status, to_status, note)
                VALUES (?, ?, 'accepted', 'pending', 'Provider declined after accepting — awaiting re-assignment')`).run(booking.id, req.user.id);
    notify(booking.customer_id, 'booking', 'Booking being re-assigned',
      `The provider for ${booking.ref} had to step back. MOVENTRA is re-assigning your booking.`, `/bookings/${booking.id}`);
  }
  const admins = db.prepare('SELECT id FROM users WHERE is_admin = 1').all();
  for (const adm of admins) {
    notify(adm.id, 'assignment', 'Assignment declined',
      `${req.user.name} declined assignment for ${booking.ref}.${reason ? ` Reason: ${reason}` : ''}`, '/admin/assignments');
  }
  logAudit(req.user.id, 'assignment.declined', 'assignment', a.id, { booking: booking.ref, reason });
  res.json({ assignment: db.prepare('SELECT * FROM assignments WHERE id = ?').get(a.id), booking: bookingView(booking.id) });
});

export default router;