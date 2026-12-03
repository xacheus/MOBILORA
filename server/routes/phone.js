/**
 * MOVENTRA — phone number verification (SMS OTP).
 *
 *   POST /api/phone/request  { phone }        → send a 6-digit code
 *   POST /api/phone/verify   { phone, code }  → consume the code, mark verified
 *   GET  /api/phone/status                    → own verification state + SMS config
 *
 * Security:
 *   • Codes are stored hashed (sha256), 10-minute expiry, max 5 attempts,
 *     single-use; each new request supersedes outstanding codes.
 *   • Rate limits: 3 per phone / 10 min, 10 per IP / hour.
 *   • Sending is provider-agnostic (see lib/sms.js). Without configured
 *     credentials the endpoint answers 503 with an actionable message — the
 *     platform never fakes a delivered code.
 */
import { Router } from 'express';
import crypto from 'node:crypto';
import { db, logAudit } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/ratelimit.js';
import { normalizePhone } from '../lib/phone.js';
import { sendSms, smsConfigured, ConfigError } from '../lib/sms.js';

const router = Router();
const CODE_TTL_MIN = 10;
const MAX_ATTEMPTS = 5;

const hash = (code, salt) => crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
const genCode = () => String(crypto.randomInt(100000, 999999));

/* POST /api/phone/request */
router.post(
  '/request',
  rateLimit({ windowMs: 10 * 60_000, max: 3, key: (req) => normalizePhone(req.body?.phone) || req.ip, name: 'verification codes' }),
  rateLimit({ windowMs: 60 * 60_000, max: 10, name: 'verification codes' }),
  async (req, res, next) => {
    try {
      const phone = normalizePhone(req.body?.phone);
      if (!phone) return res.status(400).json({ error: 'Enter a valid phone number (e.g. 0977123456 or +260977123456).' });

      const userId = req.user?.id ?? db.prepare('SELECT id FROM users WHERE phone = ?').get(phone)?.id ?? null;
      const salt = crypto.randomBytes(16).toString('hex');
      const code = genCode();

      // Supersede outstanding codes for this phone, then store the new one.
      db.prepare(`UPDATE phone_verifications SET consumed = 1 WHERE phone = ? AND consumed = 0`).run(phone);
      db.prepare(`INSERT INTO phone_verifications (user_id, phone, code_hash, purpose, expires_at)
                  VALUES (?, ?, ?, 'identity', datetime('now', ?))`)
        .run(userId, phone, `${salt}:${hash(code, salt)}`, `+${CODE_TTL_MIN} minutes`);

      // Send synchronously so failures surface to the caller (502) rather than
      // leaving the user waiting on a code that never arrives.
      await sendSms(phone, `MOVENTRA verification code: ${code} (valid ${CODE_TTL_MIN} minutes). Never share this code.`);

      logAudit(userId, 'phone.code_requested', 'user', userId, { phone });
      res.json({ ok: true, phone, expires_in_minutes: CODE_TTL_MIN, sms_configured: true });
    } catch (e) {
      if (e instanceof ConfigError) {
        return res.status(503).json({ error: e.message, config_required: true });
      }
      if (e?.message?.startsWith('SMS')) {
        return res.status(502).json({ error: `Could not send the SMS: ${e.message}` });
      }
      next(e);
    }
  }
);

/* POST /api/phone/verify */
router.post(
  '/verify',
  rateLimit({ windowMs: 10 * 60_000, max: 10, name: 'code verifications' }),
  (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    const code = String(req.body?.code || '').trim();
    if (!phone || !/^\d{6}$/.test(code))
      return res.status(400).json({ error: 'Enter the 6-digit code sent to your phone.' });

    const row = db
      .prepare(`SELECT * FROM phone_verifications
                WHERE phone = ? AND consumed = 0 AND expires_at > datetime('now')
                ORDER BY id DESC LIMIT 1`)
      .get(phone);
    if (!row) return res.status(400).json({ error: 'No active code for this number. Request a new one.' });

    const [salt, stored] = row.code_hash.split(':');
    if (hash(code, salt) !== stored) {
      const attempts = row.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) {
        db.prepare('UPDATE phone_verifications SET consumed = 1 WHERE id = ?').run(row.id);
        return res.status(429).json({ error: 'Too many wrong attempts. Request a new code.' });
      }
      db.prepare('UPDATE phone_verifications SET attempts = ? WHERE id = ?').run(attempts, row.id);
      return res.status(400).json({ error: `Incorrect code. ${MAX_ATTEMPTS - attempts} attempt(s) left.` });
    }

    db.prepare(`UPDATE phone_verifications SET consumed = 1 WHERE id = ?`).run(row.id);
    // Mark verification on the account that owns (or matches) this number.
    const userId = row.user_id ?? req.user?.id ?? db.prepare('SELECT id FROM users WHERE phone = ?').get(phone)?.id ?? null;
    if (userId) db.prepare('UPDATE users SET phone_verified = 1 WHERE id = ?').run(userId);
    logAudit(userId, 'phone.verified', 'user', userId, { phone });
    res.json({ ok: true, verified: true, user_id: userId });
  }
);

/* GET /api/phone/status */
router.get('/status', requireAuth, (req, res) => {
  res.json({
    phone: req.user.phone || null,
    verified: !!req.user.phone_verified,
    sms_configured: smsConfigured(),
  });
});

export default router;