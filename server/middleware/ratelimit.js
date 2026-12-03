/**
 * MOVENTRA — lightweight in-memory rate limiter (no external deps).
 *
 * Fixed-window counter per (bucket, identity). Suitable for a single-process
 * Node deployment; behind multiple instances use a shared store instead.
 * Buckets are cleaned up periodically so memory stays flat.
 */

const buckets = new Map(); // key → { count, resetAt }

const SWEEP_EVERY_MS = 60_000;
let lastSweep = Date.now();

function sweep(now) {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}

/**
 * @param {object} opts
 * @param {number} opts.windowMs  window size in ms
 * @param {number} opts.max       max requests per window per identity
 * @param {(req) => string} [opts.key] identity extractor (default: IP)
 * @param {string} [opts.name]    label for the 429 message
 */
export function rateLimit({ windowMs, max, key, name = 'this action' }) {
  return (req, res, next) => {
    const now = Date.now();
    sweep(now);
    const identity = key ? key(req) : (req.ip || req.socket?.remoteAddress || 'unknown');
    const bucketKey = `${name}|${identity}`;
    let entry = buckets.get(bucketKey);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(bucketKey, entry);
    }
    entry.count += 1;

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({ error: `Too many attempts for ${name}. Try again in ${retrySec}s.` });
    }
    next();
  };
}

/** Test helper: wipe all counters. */
export function _resetRateLimits() {
  buckets.clear();
}