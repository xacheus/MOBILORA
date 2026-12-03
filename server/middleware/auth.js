/** MOBILORA — auth middleware (JWT in httpOnly cookie + role guards). */
import jwt from 'jsonwebtoken';
import { db } from '../db.js';

export const JWT_SECRET = process.env.JWT_SECRET || 'mobilora-dev-secret-change-in-production';
export const COOKIE = 'mobilora_token';

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, admin: !!user.is_admin },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function setAuthCookie(res, token) {
  // Same-site deployments (API + client on one origin, e.g. local dev or a
  // single VPS) keep the stricter SameSite=Lax. Split deployments (Vercel
  // frontend + separate API host) are cross-site, so cookies must be
  // SameSite=None; Secure — which requires HTTPS (set COOKIE_SECURE=1).
  const sameSite = process.env.COOKIE_SAMESITE === 'none' ? 'none' : 'lax';
  const secure = process.env.COOKIE_SECURE === '1' || sameSite === 'none';
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite,
    secure,
    maxAge: 7 * 24 * 3600 * 1000
  });
}

export function parseToken(req) {
  let token = req.cookies?.[COOKIE];
  if (!token) {
    const h = req.headers.authorization;
    if (h?.startsWith('Bearer ')) token = h.slice(7);
  }
  if (!token) return null;
  try { return jwt.verify(token, JWT_SECRET); } catch { return null; }
}

export function publicUser(row) {
  if (!row) return null;
  const { password_hash, ...rest } = row;
  return rest;
}

/** Populate req.user when a valid token exists (never blocks). */
export function attachUser(req, _res, next) {
  const payload = parseToken(req);
  if (payload) {
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (row && !row.suspended) req.user = row;
  }
  next();
}

/** Require a logged-in user. */
export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  next();
}

/** Require admin. */
export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  if (!req.user.is_admin) return res.status(403).json({ error: 'Administrator access required.' });
  next();
}

/** Require a provider profile of one of the given kinds (any verification
 *  state). Unverified providers may still submit listings — those go through
 *  admin review first — but only *verified* profiles earn the trust badge. */
export function requireProviderKind(...kinds) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
    if (req.user.is_admin) return next();
    const rows = db
      .prepare('SELECT kind FROM provider_profiles WHERE user_id = ? AND status IN (?, ?, ?)')
      .all(req.user.id, 'verified', 'pending', 'unverified');
    const ok = rows.some((r) => kinds.includes(r.kind));
    if (!ok) return res.status(403).json({ error: `This action requires a ${kinds.join(' / ')} account type. Add one from your profile.` });
    next();
  };
}

/** Require ownership of a row (owner_id column) or admin. */
export function requireOwner(getOwnerId) {
  return async (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
    if (req.user.is_admin) return next();
    const ownerId = await getOwnerId(req);
    if (ownerId !== req.user.id) return res.status(403).json({ error: 'You can only manage your own items.' });
    next();
  };
}