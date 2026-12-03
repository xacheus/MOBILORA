/** MOVENTRA — vehicle listings (transport marketplace). */
import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireProviderKind } from '../middleware/auth.js';
import { uploadListingPhoto, listingPhotoUrl } from '../middleware/upload.js';

const router = Router();

export const VEHICLE_CATEGORIES = [
  { id: 'car_hire', label: 'Cars for hire', icon: 'car' },
  { id: 'private_with_driver', label: 'Private car + driver', icon: 'car' },
  { id: 'taxi', label: 'Taxi', icon: 'taxi' },
  { id: 'airport_transfer', label: 'Airport transfer', icon: 'plane' },
  { id: 'intercity', label: 'Town-to-town', icon: 'route' },
  { id: 'pickup', label: 'Pickup trucks', icon: 'truck' },
  { id: 'van', label: 'Vans', icon: 'van' },
  { id: 'truck', label: 'Trucks & heavy duty', icon: 'truck' },
  { id: 'goods', label: 'Goods transportation', icon: 'package' },
  { id: 'furniture', label: 'Furniture & household', icon: 'sofa' },
  { id: 'building_materials', label: 'Building materials', icon: 'bricks' },
  { id: 'parcel', label: 'Parcel & package', icon: 'parcel' },
  { id: 'event', label: 'Event transport', icon: 'party' }
];

function ratingFor(userId) {
  const row = db
    .prepare(`SELECT ROUND(AVG(rating),2) avg, COUNT(*) n FROM reviews
              WHERE reviewee_id = ? AND status = 'published'`)
    .get(userId);
  return { rating: row?.avg ?? null, reviews: row?.n ?? 0 };
}

function decorate(v, viewerId) {
  const owner = db.prepare('SELECT id, name, phone, is_admin FROM users WHERE id = ?').get(v.owner_id);
  const { rating, reviews } = ratingFor(v.owner_id);
  const photos = JSON.parse(v.photos || '[]');
  const fav = viewerId
    ? !!db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND kind=\'vehicle\' AND item_id=?').get(viewerId, v.id)
    : false;
  return {
    ...v,
    photos,
    owner_name: owner?.name ?? 'MOVENTRA provider',
    owner_phone: owner?.phone ?? null,
    owner_rating: rating,
    owner_reviews: reviews,
    is_featured: !!(v.featured_until && v.featured_until > datetimeNow()),
    is_favorite: fav
  };
}
const datetimeNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

/* GET /api/vehicles — search & filter */
router.get('/', (req, res) => {
  const { location, category, q, min, max, sort, mine } = req.query;
  const where = ["v.status = 'active'"];
  const params = [];
  if (location && location !== 'all') { where.push('v.location_id = ?'); params.push(Number(location)); }
  if (category && category !== 'all') { where.push('v.category = ?'); params.push(category); }
  if (q) { where.push('(v.title LIKE ? OR v.make LIKE ? OR v.model LIKE ? OR v.description LIKE ?)');
    const like = `%${q}%`; params.push(like, like, like, like); }
  if (min) { where.push('v.price >= ?'); params.push(Number(min)); }
  if (max) { where.push('v.price <= ?'); params.push(Number(max)); }
  if (mine === '1' && req.user) { where.length = 0; where.push('v.owner_id = ?'); params.push(req.user.id); }

  const orderBy = sort === 'price_asc' ? 'v.price ASC'
    : sort === 'price_desc' ? 'v.price DESC'
    : sort === 'newest' ? 'v.created_at DESC'
    : `CASE WHEN v.featured_until IS NOT NULL AND v.featured_until > '${datetimeNow()}' THEN 0 ELSE 1 END, v.created_at DESC`;

  const rows = db
    .prepare(`SELECT v.*, l.name AS location_name, l.district, l.province
              FROM vehicles v LEFT JOIN locations l ON l.id = v.location_id
              WHERE ${where.join(' AND ')} ORDER BY ${orderBy} LIMIT 100`)
    .all(...params);
  res.json({ vehicles: rows.map((v) => decorate(v, req.user?.id)), count: rows.length });
});

/* GET /api/vehicles/:id */
router.get('/:id', (req, res) => {
  const v = db
    .prepare(`SELECT v.*, l.name AS location_name, l.district, l.province
              FROM vehicles v LEFT JOIN locations l ON l.id = v.location_id WHERE v.id = ?`)
    .get(Number(req.params.id));
  if (!v) return res.status(404).json({ error: 'Vehicle not found.' });
  const isOwner = req.user && v.owner_id === req.user.id;
  if (v.status !== 'active' && !isOwner && !req.user?.is_admin)
    return res.status(404).json({ error: 'This listing is not available.' });

  const owner = db.prepare('SELECT id, name, phone, created_at, home_location FROM users WHERE id = ?').get(v.owner_id);
  const provider = v.provider_id
    ? db.prepare('SELECT kind, business_name, about, status, service_areas FROM provider_profiles WHERE id = ?').get(v.provider_id)
    : null;
  const { rating, reviews } = ratingFor(v.owner_id);
  const recentReviews = db
    .prepare(`SELECT r.*, u.name AS reviewer_name FROM reviews r JOIN users u ON u.id = r.reviewer_id
              WHERE r.reviewee_id = ? AND r.status = 'published' ORDER BY r.created_at DESC LIMIT 10`)
    .all(v.owner_id);
  const others = db
    .prepare(`SELECT v.id, v.title, v.category, v.price, v.photos, l.name AS location_name
              FROM vehicles v LEFT JOIN locations l ON l.id = v.location_id
              WHERE v.owner_id = ? AND v.id != ? AND v.status = 'active' LIMIT 4`)
    .all(v.owner_id, v.id);

  res.json({
    vehicle: {
      ...decorate(v, req.user?.id),
      owner: { id: owner.id, name: owner.name, phone: v.category ? owner.phone : null, member_since: owner.created_at },
      provider,
      rating,
      review_count: reviews,
      recent_reviews: recentReviews,
      is_owner: isOwner || !!req.user?.is_admin
    },
    others: others.map((o) => ({ ...o, photos: JSON.parse(o.photos || '[]') }))
  });
});

/* POST /api/vehicles — create listing (drivers / vehicle owners) */
router.post('/', requireAuth, requireProviderKind('driver', 'vehicle_owner'), (req, res) => {
  const { title, category, make, model, year, plate, seats, load_capacity, description,
          location_id, price, price_unit = 'trip' } = req.body || {};
  if (!title || String(title).trim().length < 5) return res.status(400).json({ error: 'Give your listing a clear title.' });
  if (!VEHICLE_CATEGORIES.some((c) => c.id === category)) return res.status(400).json({ error: 'Choose a valid vehicle category.' });
  if (!(Number(price) > 0)) return res.status(400).json({ error: 'Set a price greater than zero.' });
  if (!location_id) return res.status(400).json({ error: 'Choose where this vehicle operates.' });
  if (!['trip', 'day', 'km', 'hour'].includes(price_unit)) return res.status(400).json({ error: 'Invalid price unit.' });

  const profile = db
    .prepare(`SELECT id FROM provider_profiles WHERE user_id = ? AND kind IN ('driver','vehicle_owner')
              ORDER BY CASE status WHEN 'verified' THEN 0 ELSE 1 END LIMIT 1`)
    .get(req.user.id);

  const auto = db.prepare(`SELECT value FROM settings WHERE key = 'auto_approve_listings'`).get();
  const status = auto && JSON.parse(auto.value) ? 'active' : 'pending_review';

  const info = db
    .prepare(`INSERT INTO vehicles (owner_id, provider_id, title, category, make, model, year, plate, seats,
              load_capacity, description, location_id, price, price_unit, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(req.user.id, profile?.id ?? null, String(title).trim(), category, make || null, model || null,
         year ? Number(year) : null, plate ? String(plate).toUpperCase().trim() : null,
         seats ? Number(seats) : null, load_capacity || null, description || null,
         Number(location_id), Number(price), price_unit, status);

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(info.lastInsertRowid);
  logAudit(req.user.id, 'vehicle.created', 'vehicle', vehicle.id, { category, status });
  if (status === 'pending_review') {
    for (const a of db.prepare('SELECT id FROM users WHERE is_admin=1').all()) {
      db.prepare(`INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'listing', ?, ?, ?)`)
        .run(a.id, 'New vehicle listing', `${req.user.name} submitted "${vehicle.title}" for review.`, '/admin/listings');
    }
  }
  res.status(201).json({ vehicle: decorate(vehicle, req.user.id) });
});

/* PATCH /api/vehicles/:id */
router.patch('/:id', requireAuth, (req, res) => {
  const v = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(req.params.id));
  if (!v) return res.status(404).json({ error: 'Vehicle not found.' });
  if (v.owner_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'You can only edit your own listings.' });

  const allowed = ['title', 'category', 'make', 'model', 'year', 'plate', 'seats', 'load_capacity',
                   'description', 'location_id', 'price', 'price_unit', 'status'];
  const sets = [], params = [];
  for (const k of allowed) {
    if (req.body[k] !== undefined) { sets.push(`${k} = ?`); params.push(req.body[k]); }
  }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' });
  // Owners cannot self-approve: force re-review when a rejected/paused listing is edited.
  if (v.owner_id === req.user.id && !req.user.is_admin && req.body.status && !['active', 'paused'].includes(req.body.status))
    req.body.status = 'pending_review';
  db.prepare(`UPDATE vehicles SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`)
    .run(...params, v.id);
  const updated = db
    .prepare(`SELECT v.*, l.name AS location_name FROM vehicles v LEFT JOIN locations l ON l.id=v.location_id WHERE v.id=?`)
    .get(v.id);
  res.json({ vehicle: decorate(updated, req.user.id) });
});

/* POST /api/vehicles/:id/photos */
router.post('/:id/photos', requireAuth, uploadListingPhoto.array('files', 10), (req, res) => {
  const v = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(req.params.id));
  if (!v) return res.status(404).json({ error: 'Vehicle not found.' });
  if (v.owner_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'You can only edit your own listings.' });
  if (!req.files?.length) return res.status(400).json({ error: 'No images received.' });
  const photos = JSON.parse(v.photos || '[]');
  for (const f of req.files) photos.push(listingPhotoUrl(f));
  db.prepare(`UPDATE vehicles SET photos = ?, updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(photos), v.id);
  res.json({ photos });
});

/* DELETE /api/vehicles/:id/photos/:index */
router.delete('/:id/photos/:index', requireAuth, (req, res) => {
  const v = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(req.params.id));
  if (!v) return res.status(404).json({ error: 'Vehicle not found.' });
  if (v.owner_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'You can only edit your own listings.' });
  const photos = JSON.parse(v.photos || '[]');
  const idx = Number(req.params.index);
  if (idx < 0 || idx >= photos.length) return res.status(400).json({ error: 'Bad photo index.' });
  photos.splice(idx, 1);
  db.prepare(`UPDATE vehicles SET photos = ?, updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(photos), v.id);
  res.json({ photos });
});

/* DELETE /api/vehicles/:id */
router.delete('/:id', requireAuth, (req, res) => {
  const v = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(req.params.id));
  if (!v) return res.status(404).json({ error: 'Vehicle not found.' });
  if (v.owner_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'You can only remove your own listings.' });
  const active = db.prepare(`SELECT COUNT(*) n FROM bookings WHERE vehicle_id = ? AND status IN ('pending','accepted','in_progress')`).get(v.id);
  if (active.n > 0 && !req.user.is_admin)
    return res.status(409).json({ error: 'This vehicle has active bookings. Cancel or complete them first.' });
  db.prepare('DELETE FROM vehicles WHERE id = ?').run(v.id);
  logAudit(req.user.id, 'vehicle.deleted', 'vehicle', v.id, { title: v.title });
  res.json({ ok: true });
});

export default router;