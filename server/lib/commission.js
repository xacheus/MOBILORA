/**
 * MOVENTRA — commission / service-fee engine.
 *
 * Business model (configurable, never hardcoded):
 *   • Provider quotes a BASE price (existing bookings.price column).
 *   • MOVENTRA's fee is computed from settings: percentage (global, per-category
 *     override or promo), or a fixed fee when `fixed_service_fee` > 0.
 *   • `fee_model: 'customer'`  → customer total = base + fee (recommended).
 *     `fee_model: 'provider'`  → fee is deducted from the provider's payout.
 *   • min/max service fee clamp the final fee (0 = disabled).
 *
 * Money is computed in INTEGER MINOR UNITS (ngwee, 1/100 ZMW) so rounding is
 * exact and never drifts. The rate and fee are SNAPSHOTTED onto the booking at
 * creation time, so later settings changes never alter history.
 */
import { getSetting } from '../db.js';

export const toMinor = (zmw) => Math.round(Number(zmw) * 100);
export const fromMinor = (minor) => Number(minor || 0) / 100;

const num = (v, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
};

const parseJson = (v, dflt) => {
  if (v == null) return dflt;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return dflt; }
};

/**
 * Quote the fee for a base price. Pure function of settings + inputs.
 * @param {object} o { baseZmw, category?, feeModel?, promoPercent? }
 * @returns {{model, ratePercent, baseMinor, feeMinor, customerTotalMinor, providerReceivesMinor}}
 */
export function quoteFee({ baseZmw, category = null, feeModel = null, promoPercent = null }) {
  const model = feeModel || getSetting('fee_model', 'customer') || 'customer';
  const overrides = parseJson(getSetting('commission_overrides', '{}'), {});
  const baseRate = num(getSetting('commission_percent', 10), 10);
  const overrideRate = category != null && overrides[category] != null ? num(overrides[category], null) : null;
  const rate = promoPercent != null ? num(promoPercent, baseRate)
    : overrideRate != null ? overrideRate
    : baseRate;

  const fixed = num(getSetting('fixed_service_fee', 0), 0);
  const minFee = num(getSetting('min_service_fee', 0), 0);
  const maxFee = num(getSetting('max_service_fee', 0), 0);

  const baseMinor = toMinor(baseZmw);
  let feeMinor = fixed > 0 ? toMinor(fixed) : Math.round((baseMinor * rate) / 100);
  if (feeMinor < 0) feeMinor = 0;
  if (minFee > 0) feeMinor = Math.max(feeMinor, toMinor(minFee));
  if (maxFee > 0) feeMinor = Math.min(feeMinor, toMinor(maxFee));

  if (model === 'provider') {
    return {
      model, ratePercent: rate, baseMinor, feeMinor,
      customerTotalMinor: baseMinor,
      providerReceivesMinor: Math.max(0, baseMinor - feeMinor),
    };
  }
  return {
    model, ratePercent: rate, baseMinor, feeMinor,
    customerTotalMinor: baseMinor + feeMinor,
    providerReceivesMinor: baseMinor,
  };
}

/** Human-readable one-line breakdown for UIs and notifications. */
export function breakdownText(q, cur = 'K') {
  if (q.model === 'provider') {
    return `${cur}${fromMinor(q.baseMinor).toFixed(2)} base − ${cur}${fromMinor(q.feeMinor).toFixed(2)} MOVENTRA fee = ${cur}${fromMinor(q.providerReceivesMinor).toFixed(2)} to provider`;
  }
  return `${cur}${fromMinor(q.baseMinor).toFixed(2)} base + ${cur}${fromMinor(q.feeMinor).toFixed(2)} MOVENTRA fee = ${cur}${fromMinor(q.customerTotalMinor).toFixed(2)} total`;
}