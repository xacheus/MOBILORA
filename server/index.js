/**
 * MOVENTRA — Smart Transport & Property Marketplace
 * Server entry point: Express API + static client (PWA) + uploads.
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, allSettings } from './db.js';
import { attachUser } from './middleware/auth.js';
import { UPLOAD_ROOT } from './middleware/upload.js';

import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import vehicleRoutes from './routes/vehicles.js';
import propertyRoutes from './routes/properties.js';
import bookingRoutes from './routes/bookings.js';
import rentalRoutes from './routes/rentals.js';
import messageRoutes, { notifRouter } from './routes/messages.js';
import reviewRoutes from './routes/reviews.js';
import favoriteRoutes from './routes/favorites.js';
import paymentRoutes from './routes/payments.js';
import dashboardRoutes from './routes/dashboard.js';
import adminRoutes from './routes/admin.js';
import complaintRoutes from './routes/complaints.js';
import documentRoutes from './routes/documents.js';
import financeRoutes from './routes/finance.js';
import assignmentRoutes from './routes/assignments.js';
import verificationRoutes from './routes/verification.js';
import phoneRoutes from './routes/phone.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'client', 'dist');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.set('trust proxy', 1); // correct req.secure/IP behind Railway/Render/Fly proxies

/* ---- CORS for split deployments (Vercel frontend + separate API host) ----
 * Set CORS_ORIGINS to a comma-separated allowlist, e.g.
 *   CORS_ORIGINS=https://mobilora.vercel.app,https://mobilora-git.vercel.app
 * Unset = same-origin only (local dev via the Vite proxy, single-host deploys). */
const CORS_ORIGINS = (process.env.CORS_ORIGINS || '')
  .split(',').map((s) => s.trim()).filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && CORS_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.status(204).end();
  }
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(cookieFallback());
app.use(attachUser);

/* Basic security headers (good enough for same-origin PWA in sandbox; harden at edge in prod) */
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

/* ---- API ---- */
app.use('/api/auth', authRoutes);
app.use('/api', publicRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/rentals', rentalRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/notifications', notifRouter);
app.use('/api/reviews', reviewRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/verification', verificationRoutes);
app.use('/api/phone', phoneRoutes);

/* Public uploads (listing photos) */
app.use('/uploads', express.static(UPLOAD_ROOT, {
  maxAge: '7d',
  setHeaders(res, filePath) {
    if (filePath.includes(`${path.sep}documents${path.sep}`)) res.setHeader('Cache-Control', 'no-store');
  }
}));
// Documents must NEVER be served from the public /uploads mount:
app.use('/uploads/documents', (_req, res) => res.status(403).json({ error: 'Private document.' }));

/* Health & meta */
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'moventra', time: new Date().toISOString() }));

/* ---- Client (built PWA) ---- */
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, {
    index: false,
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html') || filePath.includes('sw.js') || filePath.includes('manifest'))
        res.setHeader('Cache-Control', 'no-cache');
      else res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
    res.sendFile(path.join(DIST, 'index.html'));
  });
} else {
  app.get('*', (_req, res) =>
    res.status(503).send('MOVENTRA client is not built yet. Run: npm run build'));
}

/* Error handler */
app.use((err, _req, res, _next) => {
  console.error('[mobilora]', err.message);
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  res.status(status).json({ error: err.message || 'Server error.' });
});

/* Minimal cookie parser (no extra dependency): supports our single httpOnly cookie. */
function cookieFallback() {
  return (req, _res, next) => {
    req.cookies = {};
    const header = req.headers.cookie;
    if (header) {
      for (const part of header.split(';')) {
        const idx = part.indexOf('=');
        if (idx > -1) req.cookies[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
    next();
  };
}

app.listen(PORT, '0.0.0.0', () => {
  const s = allSettings();
  console.log(`\n  🚚 🏠  ${s.platform_name} — Smart Transport & Property Marketplace`);
  console.log(`  Launch market: ${s.launch_location}`);
  console.log(`  API ready on http://0.0.0.0:${PORT}`);
  console.log(`  Client dist ${fs.existsSync(DIST) ? 'served ✅' : 'MISSING — run npm run build ⚠️'}\n`);
});