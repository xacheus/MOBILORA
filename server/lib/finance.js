/**
 * MOVENTRA — finance library: commission accrual, provider balances, payouts.
 *
 * Lifecycle of a completed booking:
 *   1. accrueCommission(booking)  → commission_ledger row (kind 'service_fee'),
 *      status 'accrued'. Idempotent: a booking accrues at most once unless a
 *      prior accrual was reversed.
 *   2. Provider requests a payout (routes/finance.js) → payouts row 'requested'.
 *   3. Finance approves ('approved') then marks paid ('paid'); on payment the
 *      ledger rows covering the settled window become 'settled' and link to
 *      the payout.
 *
 * Provider balance = sum(accrued, non-reversed service fees) − sum(open payout
 * amounts requested+approved+paid). Cash bookings still accrue commission for
 * accounting; collection is tracked via payment_status.
 */
import { db, ref, logAudit } from '../db.js';
import { quoteFee, fromMinor, toMinor } from './commission.js';

/** Idempotently accrue commission for a completed booking. Returns ledger row id or null. */
export function accrueCommission(booking, { note = null } = {}) {
  if (!booking || booking.status !== 'completed') return null;
  const existing = db
    .prepare(`SELECT id FROM commission_ledger WHERE booking_id = ? AND kind = 'service_fee' AND status != 'reversed'`)
    .get(booking.id);
  if (existing) return existing.id;

  // Prefer the immutable snapshot taken at booking creation; fall back to a
  // live quote for legacy bookings created before the fee engine.
  let feeAmount = booking.service_fee;
  let feePercent = booking.fee_percent;
  if (feeAmount == null || feePercent == null) {
    const q = quoteFee({ baseZmw: booking.price, category: booking.category ?? null });
    feeAmount = fromMinor(q.feeMinor);
    feePercent = q.ratePercent;
  }

  const info = db
    .prepare(`INSERT INTO commission_ledger
        (booking_id, provider_id, kind, base_amount, fee_percent, fee_amount, fee_model, note)
        VALUES (?, ?, 'service_fee', ?, ?, ?, ?, ?)`)
    .run(booking.id, booking.provider_id, booking.price, feePercent, feeAmount,
         booking.fee_model || 'customer', note);
  return info.lastInsertRowid;
}

/** Reverse an accrual (e.g. booking cancelled after completion, or correction). */
export function reverseAccrual(bookingId, reason = null) {
  db.prepare(`UPDATE commission_ledger SET status = 'reversed', note = COALESCE(?, note)
              WHERE booking_id = ? AND kind = 'service_fee' AND status = 'accrued'`)
    .run(reason, bookingId);
}

/** Aggregated balance figures for one provider. */
export function providerBalance(providerId) {
  const accrued = db
    .prepare(`SELECT COALESCE(SUM(fee_amount),0) s FROM commission_ledger
              WHERE provider_id = ? AND kind = 'service_fee' AND status = 'accrued'`)
    .get(providerId).s;
  const settled = db
    .prepare(`SELECT COALESCE(SUM(fee_amount),0) s FROM commission_ledger
              WHERE provider_id = ? AND kind = 'service_fee' AND status = 'settled'`)
    .get(providerId).s;
  const openPayouts = db
    .prepare(`SELECT COALESCE(SUM(amount),0) s FROM payouts
              WHERE provider_id = ? AND status IN ('requested','approved')`)
    .get(providerId).s;
  const paidPayouts = db
    .prepare(`SELECT COALESCE(SUM(amount),0) s FROM payouts
              WHERE provider_id = ? AND status = 'paid'`)
    .get(providerId).s;
  return {
    accrued: round2(accrued),
    settled_paid_commission: round2(settled),
    open_payouts: round2(openPayouts),
    paid_out: round2(paidPayouts),
    /** What the provider may request right now (accrued not yet tied to a payout). */
    available: round2(Math.max(0, accrued - openPayouts)),
  };
}

/**
 * Mark a payout paid and settle ledger rows created before its period end
 * (or all open rows when no period given). Returns { settled: n }.
 */
export function settlePayout(payout, actorId) {
  const cutoff = payout.period_end || new Date().toISOString();
  const rows = db
    .prepare(`SELECT id FROM commission_ledger
              WHERE provider_id = ? AND status = 'accrued' AND kind = 'service_fee'
                AND created_at <= ?
              ORDER BY created_at ASC`)
    .all(payout.provider_id, cutoff);
  const markSettled = db.prepare(`UPDATE commission_ledger SET status = 'settled', payout_id = ?, settled_at = datetime('now') WHERE id = ?`);
  for (const r of rows) markSettled.run(payout.id, r.id);

  db.prepare(`UPDATE payouts SET status = 'paid', paid_at = datetime('now'), paid_by = ? WHERE id = ?`)
    .run(actorId, payout.id);
  logAudit(actorId, 'payout.paid', 'payout', payout.id, { ref: payout.ref, amount: payout.amount, settled_rows: rows.length });
  return { settled: rows.length };
}

export function requestPayout({ providerId, amount, method, destination, note, requestedById }) {
  const minAmount = Number(db.prepare(`SELECT value FROM settings WHERE key = 'payout_min_amount'`).get()?.value ?? 50);
  const balance = providerBalance(providerId);
  if (!(amount > 0)) amount = balance.available;
  if (amount > balance.available) {
    const err = new Error(`Requested amount exceeds the available balance (K${balance.available.toFixed(2)}).`);
    err.status = 400;
    throw err;
  }
  if (amount < minAmount) {
    const err = new Error(`Minimum payout is K${minAmount}. Current available balance: K${balance.available.toFixed(2)}.`);
    err.status = 400;
    throw err;
  }
  const info = db
    .prepare(`INSERT INTO payouts (ref, provider_id, amount, method, destination, note, requested_by)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(ref('PAY'), providerId, round2(amount), method || 'airtel_momo', destination || null, note || null, requestedById);
  logAudit(requestedById, 'payout.requested', 'payout', info.lastInsertRowid, { amount, method });
  return db.prepare('SELECT * FROM payouts WHERE id = ?').get(info.lastInsertRowid);
}

export const round2 = (n) => Math.round(Number(n) * 100) / 100;