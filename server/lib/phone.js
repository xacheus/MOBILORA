/**
 * MOVENTRA — phone number normalisation.
 *
 * All stored phone numbers are normalised to E.164 (+countrycode…). Zambia is
 * the launch market, so local formats are interpreted as +260. Anything that
 * cannot be parsed confidently is rejected (null) rather than guessed.
 */

const E164_RE = /^\+\d{9,15}$/;

/**
 * @param {string} raw user-entered phone (any common format)
 * @returns {string|null} E.164 string, or null when unparseable
 */
export function normalizePhone(raw) {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;

  const hadPlus = s.startsWith('+');
  const digits = s.replace(/\D/g, '');
  if (!digits) return null;

  let e164 = null;
  if (hadPlus) {
    e164 = `+${digits}`;
  } else if (digits.startsWith('00')) {
    e164 = `+${digits.slice(2)}`;
  } else if (digits.startsWith('260')) {
    e164 = `+${digits}`;                       // already includes country code
  } else if (digits.startsWith('0') && digits.length >= 10) {
    e164 = `+260${digits.slice(1)}`;           // local trunk format 097… → +26097…
  } else if (digits.length === 9) {
    e164 = `+260${digits}`;                    // bare Zambian mobile
  } else {
    // Unknown shape but plausibly international (≥11 digits, no ZM prefix logic)
    if (digits.length >= 11 && digits.length <= 15) e164 = `+${digits}`;
  }

  return E164_RE.test(e164 || '') ? e164 : null;
}

/** Loose sanity check used at registration: something phone-like was entered. */
export function phoneLooksValid(raw) {
  return normalizePhone(raw) !== null;
}