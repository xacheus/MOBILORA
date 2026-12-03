/**
 * MOBILORA — payments.
 *
 * IMPORTANT (per product policy): a payment is NEVER marked 'confirmed'
 * merely because the user submitted it. Confirmation requires verified
 * provider evidence:
 *   - Mobile money / card / bank: an inbound provider confirmation
 *     (webhook in production; in this sandbox, an admin "simulate provider
 *     callback" action that records the provider reference).
 *   - Cash: the provider explicitly confirms receipt of cash.
 * Until then the payment stays 'awaiting_provider_confirmation'.
 */
import { Router } from 'express';
import { db, getSetting, ref, logAudit } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notify } from '../lib/notify.js';

const router = Router();

const METHODS = ['airtel_momo', 'mtn_momo', 'bank_transfer', 'card', 'cash'];

function addDays(days) {
  const d = new Date(Date.now() + days * 864e5);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/** Side effects applied once a payment is confirmed by the provider. */
export function applyPaymentSideEffects(payment) {
  if (payment.purpose === 'booking_deposit') {
    db.prepare(`UPDATE bookings SET payment_status = 'deposit_paid', updated_at = datetime('now') WHERE id = ?`)
      .run(payment.related_id);
    const b = db.prepare('SELECT ref FROM bookings WHERE id = ?').get(payment.related_id);
    if (b) notify(payment.payer_id, 'payment', 'Deposit confirmed',
      `Your deposit for booking ${b.ref} was confirmed. Safe travels!`, `/bookings/${payment.related_id}`);
  } else if (payment.purpose === 'booking_full') {
    db.prepare(`UPDATE bookings SET payment_status = 'paid', updated_at = datetime('now') WHERE id = ?`)
      .run(payment.related_id);
    const b = db.prepare('SELECT ref FROM bookings WHERE id = ?').get(payment.related_id);
    if (b) notify(payment.payer_id, 'payment', 'Payment confirmed',
      `Full payment for booking ${b.ref} was confirmed.`, `/bookings/${payment.related_id}`);
  } else if (payment.purpose === 'featured' || payment.purpose === 'promoted') {
    const col = payment.related_type === 'vehicle' ? 'vehicles' : 'properties';
    const row = db.prepare(`SELECT * FROM ${col} WHERE id = ?`).get(payment.related_id);
    if (row) {
      const base = row.featured_until && row.featured_until > new Date().toISOString().slice(0, 19).replace('T', ' ')
        ? new Date(row.featured_until) : new Date();
      const until = addDays(Math.ceil((new Date(base).getTime() - Date.now()) / 864e5) + 7);
      db.prepare(`UPDATE ${col} SET featured_until = ?, updated_at = datetime('now') WHERE id = ?`)
        .run(until, payment.related_id);
      notify(row.owner_id, 'payment', 'Listing is now featured ⭐',
        `Your listing "${row.title}" is featured for 7 days.`, '/dashboard');
    }
  } else if (payment.purpose === 'subscription') {
    const plan = payment.note; // plan key stored in note at creation time
    if (plan) {
      db.prepare(`INSERT INTO subscriptions (user_id, plan, payment_id, expires_at) VALUES (?, ?, ?, ?)`)
        .run(payment.payer_id, plan, payment.id, addDays(30));
      notify(payment.payer_id, 'payment', 'Subscription active',
        `Your subscription is active for 30 days.`, '/dashboard');
    }
  }
}

/* POST /api/payments — initiate a payment (never auto-confirmed) */
router.post('/', requireAuth, (req, res) => {
  const { purpose, related_type, related_id, method, amount, phone, note } = req.body || {};
  if (!METHODS.includes(method)) return res.status(400).json({ error: 'Choose a valid payment method.' });
  const methods = getSetting('payment_methods', {});
  const cfg = methods[method];
  if (!cfg?.enabled) return res.status(400).json({ error: `${method} is not enabled on this platform.` });
  if (!['cash', 'bank_transfer'].includes(method) && !cfg.credentials_approved)
    return res.status(400).json({ error: `${cfg.label} is temporarily unavailable — provider credentials are not yet approved.` });

  let finalAmount = Number(amount);
  let relatedType = related_type || null;
  let relatedId = related_id ? Number(related_id) : null;
  let payeeId = null;

  // Amounts for known purposes are server-computed, never trusted from the client.
  if (purpose === 'booking_deposit' || purpose === 'booking_full') {
    const b = db.prepare('SELECT * FROM bookings WHERE id = ?').get(relatedId);
    if (!b) return res.status(400).json({ error: 'Booking not found.' });
    if (![b.customer_id, b.provider_id].includes(req.user.id))
      return res.status(403).json({ error: 'Not your booking.' });
    finalAmount = purpose === 'booking_deposit' ? b.deposit : b.price - b.deposit;
    if (finalAmount <= 0) return res.status(400).json({ error: 'Nothing to pay for this booking.' });
    relatedType = 'booking'; payeeId = b.provider_id;
  } else if (purpose === 'featured' || purpose === 'promoted') {
    const col = related_type === 'vehicle' ? 'vehicles' : 'properties';
    const row = db.prepare(`SELECT * FROM ${col} WHERE id = ?`).get(relatedId);
    if (!row) return res.status(400).json({ error: 'Listing not found.' });
    if (row.owner_id !== req.user.id && !req.user.is_admin)
      return res.status(403).json({ error: 'Not your listing.' });
    const base = purpose === 'featured' ? getSetting('featured_price', 250) : getSetting('promoted_price', 150);
    finalAmount = Number(base) * Number(req.body?.weeks || 1);
    payeeId = row.owner_id;
  } else if (purpose === 'subscription') {
    const plans = getSetting('subscriptions', {});
    const planCfg = plans[note];
    if (!planCfg) return res.status(400).json({ error: 'Unknown subscription plan.' });
    finalAmount = Number(planCfg.price);
    note = undefined; // plan key moves into note column after creation
  } else if (purpose === 'application_fee') {
    if (!getSetting('allow_rental_application_fee', false))
      return res.status(400).json({ error: 'Rental application fees are not currently enabled (legal review pending).' });
    finalAmount = Number(getSetting('application_fee_amount', 50));
  } else {
    return res.status(400).json({ error: 'Unknown payment purpose.' });
  }

  if (!(finalAmount > 0)) return res.status(400).json({ error: 'Invalid amount.' });

  const paymentRef = ref('PAY');
  const info = db.prepare(`INSERT INTO payments (ref, payer_id, payee_id, purpose, related_type, related_id,
                                                 method, amount, phone, note)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(paymentRef, req.user.id, payeeId, purpose, relatedType, relatedId, method, finalAmount,
         phone || req.user.phone || null,
         purpose === 'subscription' ? req.body.plan : (note || null));
  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(info.lastInsertRowid);
  logAudit(req.user.id, 'payment.initiated', 'payment', payment.id, { ref: paymentRef, purpose, method, amount: finalAmount });

  // Cash: provider can confirm receipt. Others: awaiting provider confirmation.
  if (method === 'cash' && payeeId) {
    notify(payeeId, 'payment', 'Cash payment expected 💵',
      `${req.user.name} will pay ${finalAmount.toFixed(2)} ZMW in cash (${paymentRef}). Confirm when received.`, '/dashboard/payments');
  }
  res.status(201).json({ payment, message: method === 'cash'
    ? 'Recorded. The provider will confirm when they receive the cash.'
    : 'Sent to the payment provider. It will be confirmed once the provider verifies it.' });
});

/* GET /api/payments/mine */
router.get('/mine', requireAuth, (req, res) => {
  const rows = db.prepare(`SELECT p.*, u.name AS payer_name FROM payments p JOIN users u ON u.id = p.payer_id
                           WHERE p.payer_id = ? OR p.payee_id = ? ORDER BY p.id DESC LIMIT 200`)
    .all(req.user.id, req.user.id);
  res.json({ payments: rows });
});

/* POST /api/payments/:id/confirm-cash — provider confirms cash received */
router.post('/:id/confirm-cash', requireAuth, (req, res) => {
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Payment not found.' });
  if (p.payee_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'Only the payee can confirm cash.' });
  if (p.method !== 'cash') return res.status(400).json({ error: 'This is not a cash payment.' });
  if (p.status === 'confirmed') return res.status(409).json({ error: 'Already confirmed.' });
  db.prepare(`UPDATE payments SET status = 'confirmed', confirmed_at = datetime('now'),
              confirmed_by = ?, provider_ref = ? WHERE id = ?`)
    .run(`user:${req.user.id}`, `CASH-${p.ref.slice(4)}`, p.id);
  applyPaymentSideEffects(db.prepare('SELECT * FROM payments WHERE id = ?').get(p.id));
  logAudit(req.user.id, 'payment.confirmed_cash', 'payment', p.id, { ref: p.ref });
  notify(p.payer_id, 'payment', 'Cash payment confirmed',
    `The provider confirmed your cash payment ${p.ref} of ${p.amount.toFixed(2)} ZMW.`, null);
  res.json({ payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(p.id) });
});

export default router;