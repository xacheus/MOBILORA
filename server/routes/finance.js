/**
 * MOVENTRA — finance routes: fee quotes, commission ledger, provider payouts.
 *
 *   POST /api/finance/quote            → fee breakdown for a base price (auth)
 *   GET  /api/finance/summary          → platform totals (finance.read)
 *   GET  /api/finance/ledger           → ledger rows (finance.read, or provider's own)
 *   GET  /api/finance/balance          → own provider balance
 *   GET  /api/finance/payouts          → all payouts (finance.read) or own
 *   POST /api/finance/payouts          → request payout (provider)
 *   POST /api/finance/payouts/:id/approve | /pay | /reject | /cancel
 */
import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireAdmin, hasPermission } from '../middleware/auth.js';
import { quoteFee, fromMinor, breakdownText } from '../lib/commission.js';
import { providerBalance, settlePayout, requestPayout, round2 } from '../lib/finance.js';
import { notify } from '../lib/notify.js';

const router = Router();
const can = (req, perm) => hasPermission(req.user, perm);

/* POST /api/finance/quote — { price, category?, fee_model? } */
router.post('/quote', requireAuth, (req, res) => {
  const price = Number(req.body?.price);
  if (!Number.isFinite(price) || price <= 0) return res.status(400).json({ error: 'Enter a valid price.' });
  const q = quoteFee({
    baseZmw: price,
    category: req.body?.category ?? null,
    feeModel: req.body?.fee_model ?? null,
  });
  res.json({
    quote: {
      model: q.model,
      rate_percent: q.ratePercent,
      base: fromMinor(q.baseMinor),
      service_fee: fromMinor(q.feeMinor),
      customer_total: fromMinor(q.customerTotalMinor),
      provider_receives: fromMinor(q.providerReceivesMinor),
      breakdown: breakdownText(q),
    },
  });
});

/* GET /api/finance/summary — platform commission totals */
router.get('/summary', requireAuth, requireAdmin, (req, res) => {
  if (!can(req, 'finance.read')) return res.status(403).json({ error: 'Finance access required.' });
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status IN ('accrued','settled') THEN fee_amount ELSE 0 END),0) AS accrued_total,
      COALESCE(SUM(CASE WHEN status = 'settled' THEN fee_amount ELSE 0 END),0)              AS settled_total,
      COALESCE(SUM(CASE WHEN status = 'reversed' THEN fee_amount ELSE 0 END),0)             AS reversed_total,
      COUNT(*) AS rows_total
    FROM commission_ledger WHERE kind = 'service_fee'`).get();
  const byMonth = db.prepare(`
    SELECT substr(created_at, 1, 7) AS month,
           ROUND(SUM(fee_amount), 2) AS fee,
           COUNT(*) AS bookings
    FROM commission_ledger
    WHERE kind = 'service_fee' AND status != 'reversed'
    GROUP BY month ORDER BY month DESC LIMIT 12`).all();
  const payouts = db.prepare(`
    SELECT status, COUNT(*) AS n, COALESCE(SUM(amount),0) AS total
    FROM payouts GROUP BY status`).all();
  const revenue = {
    ...totals,
    payouts_by_status: Object.fromEntries(payouts.map((p) => [p.status, { count: p.n, total: round2(p.total) }])),
    outstanding_payouts: round2(
      payouts.filter((p) => ['requested', 'approved'].includes(p.status)).reduce((s, p) => s + p.total, 0)
    ),
  };
  res.json({ revenue, by_month: byMonth });
});

/* GET /api/finance/ledger — finance sees all; providers see only their own */
router.get('/ledger', requireAuth, (req, res) => {
  const isFinance = can(req, 'finance.read');
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  let sql = `SELECT l.*, u.name AS provider_name, b.ref AS booking_ref
             FROM commission_ledger l
             LEFT JOIN users u ON u.id = l.provider_id
             LEFT JOIN bookings b ON b.id = l.booking_id`;
  const params = [];
  if (!isFinance) {
    sql += ' WHERE l.provider_id = ?';
    params.push(req.user.id);
  } else if (req.query.provider_id) {
    sql += ' WHERE l.provider_id = ?';
    params.push(Number(req.query.provider_id));
  }
  if (req.query.status) {
    sql += sql.includes('WHERE') ? ' AND l.status = ?' : ' WHERE l.status = ?';
    params.push(String(req.query.status));
  }
  sql += ' ORDER BY l.created_at DESC LIMIT ?';
  params.push(limit);
  res.json({ ledger: db.prepare(sql).all(...params) });
});

/* GET /api/finance/balance — own provider balance */
router.get('/balance', requireAuth, (req, res) => {
  res.json({ balance: providerBalance(req.user.id) });
});

/* GET /api/finance/payouts */
router.get('/payouts', requireAuth, (req, res) => {
  const isFinance = can(req, 'finance.read');
  let sql = `SELECT p.*, u.name AS provider_name FROM payouts p
             LEFT JOIN users u ON u.id = p.provider_id`;
  const params = [];
  if (!isFinance) { sql += ' WHERE p.provider_id = ?'; params.push(req.user.id); }
  sql += ' ORDER BY p.created_at DESC LIMIT 200';
  res.json({ payouts: db.prepare(sql).all(...params) });
});

/* POST /api/finance/payouts — provider requests payout */
router.post('/payouts', requireAuth, (req, res) => {
  const { amount, method, destination, note } = req.body || {};
  try {
    const payout = requestPayout({
      providerId: req.user.id,
      amount: amount != null && amount !== '' ? Number(amount) : null,
      method, destination, note,
      requestedById: req.user.id,
    });
    const admins = db.prepare('SELECT id FROM users WHERE is_admin = 1').all();
    for (const a of admins) {
      notify(a.id, 'finance', 'Payout requested',
        `${req.user.name} requested a payout of K${payout.amount.toFixed(2)} (${payout.method}).`, '/admin/finance');
    }
    res.status(201).json({ payout });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

/* POST /api/finance/payouts/:id/approve | /pay | /reject | /cancel */
router.post('/payouts/:id/:action(approve|pay|reject|cancel)', requireAuth, requireAdmin, (req, res) => {
  if (!can(req, 'payouts.manage') && !can(req, 'finance.manage'))
    return res.status(403).json({ error: 'Your admin role cannot manage payouts.' });
  const payout = db.prepare('SELECT * FROM payouts WHERE id = ?').get(Number(req.params.id));
  if (!payout) return res.status(404).json({ error: 'Payout not found.' });
  const { action } = req.params;

  if (action === 'approve') {
    if (payout.status !== 'requested') return res.status(409).json({ error: `Payout is already ${payout.status}.` });
    db.prepare(`UPDATE payouts SET status = 'approved', approved_at = datetime('now'), approved_by = ? WHERE id = ?`)
      .run(req.user.id, payout.id);
    notify(payout.provider_id, 'finance', 'Payout approved ✅',
      `Your payout ${payout.ref} (K${payout.amount.toFixed(2)}) was approved and is queued for transfer.`, '/dashboard/earnings');
    logAudit(req.user.id, 'payout.approved', 'payout', payout.id);
    return res.json({ payout: db.prepare('SELECT * FROM payouts WHERE id = ?').get(payout.id) });
  }
  if (action === 'pay') {
    if (!['requested', 'approved'].includes(payout.status))
      return res.status(409).json({ error: `Cannot pay a ${payout.status} payout.` });
    const result = settlePayout(payout, req.user.id);
    if (req.body?.reference) db.prepare('UPDATE payouts SET reference = ? WHERE id = ?').run(String(req.body.reference), payout.id);
    notify(payout.provider_id, 'finance', 'Payout sent 💸',
      `Your payout ${payout.ref} (K${payout.amount.toFixed(2)}) has been sent via ${payout.method}.`, '/dashboard/earnings');
    logAudit(req.user.id, 'payout.pay', 'payout', payout.id, result);
    return res.json({ payout: db.prepare('SELECT * FROM payouts WHERE id = ?').get(payout.id), settled_ledger_rows: result.settled });
  }
  if (action === 'reject') {
    if (payout.status !== 'requested') return res.status(409).json({ error: `Cannot reject a ${payout.status} payout.` });
    db.prepare(`UPDATE payouts SET status = 'rejected', note = COALESCE(?, note) WHERE id = ?`)
      .run(req.body?.reason || null, payout.id);
    notify(payout.provider_id, 'finance', 'Payout rejected',
      `Your payout ${payout.ref} was rejected.${req.body?.reason ? ` Reason: ${req.body.reason}` : ''}`, '/dashboard/earnings');
    logAudit(req.user.id, 'payout.rejected', 'payout', payout.id, { reason: req.body?.reason });
    return res.json({ payout: db.prepare('SELECT * FROM payouts WHERE id = ?').get(payout.id) });
  }
  // cancel — provider or finance cancels an open request
  if (!['requested', 'approved'].includes(payout.status))
    return res.status(409).json({ error: `Cannot cancel a ${payout.status} payout.` });
  if (payout.provider_id !== req.user.id && !can(req, 'finance.manage'))
    return res.status(403).json({ error: 'Only the provider or finance can cancel this request.' });
  db.prepare(`UPDATE payouts SET status = 'cancelled' WHERE id = ?`).run(payout.id);
  logAudit(req.user.id, 'payout.cancelled', 'payout', payout.id);
  return res.json({ payout: db.prepare('SELECT * FROM payouts WHERE id = ?').get(payout.id) });
});

export default router;