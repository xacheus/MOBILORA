/** MOBILORA — property listings (rental marketplace). */
import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireProviderKind } from '../middleware/auth.js';
import { uploadListingPhoto, listingPhotoUrl } from '../middleware/upload.js';

const router = Router();

export const PROPERTY_CATEGORIES = [
  { id: 'single_room', label: 'Single room', bedrooms: 0 },
  { id: 'self_contained', label: 'Self-contained', bedrooms: 0 },
  { id: 'bedsitter', label: 'Bedsitter', bedrooms: 0 },
  { id: 'one_bedroom', label: '1-bedroom house', bedrooms: 1 },
  { id: 'two_bedroom', label: '2-bedroom house', bedrooms: 2 },
  { id: 'three_bedroom', label: '3-bedroom house', bedrooms: 3 },
  { id: 'family_house', label: 'Family house', bedrooms: 3 },
  { id: 'apartment', label: 'Apartment', bedrooms: 2 },
  { id: 'student', label: 'Student accommodation', bedrooms: 1 },
  { id: 'shop', label: 'Shop / commercial', bedrooms: 0 },
  { id: 'office', label: 'Office', bedrooms: 0 },
  { id: 'warehouse', label: 'Warehouse', bedrooms: 0 },
  { id: 'guest_house', label: 'Guest house / lodge', bedrooms: 3 },
  { id: 'land', label: 'Land for sale/lease', bedrooms: 0 }
];

const FACILITIES = [
  'Borehole', 'Mains water', 'Prepaid meter', 'Solar power', 'Standing fence', 'Tiled floors',
  'Carport', 'Garage', 'Near market', 'Near school', 'Near road', '24h security', 'Water tank',
  'Toilet & shower', 'Kitchen', 'Balcony', 'Garden', 'Furnished', 'WiFi ready', 'Parking'
];

function ratingFor(userId) {
  const row = db.prepare(`SELECT ROUND(AVG(rating),2) avg, COUNT(*) n FROM reviews
                          WHERE reviewee_id = ? AND status = 'published'`).get(userId);
  return { rating: row?.avg ?? null, reviews: row?.n ?? 0 };
}
const datetimeNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

function decorate(p, viewerId) {
  const owner = db.prepare('SELECT id, name, phone FROM users WHERE id = ?').get(p.owner_id);
  const { rating, reviews } = ratingFor(p.owner_id);
  return {
    ...p,
    photos: JSON.parse(p.photos || '[]'),
    facilities: JSON.parse(p.facilities || '[]'),
    owner_name: owner?.name ?? 'MOBILORA partner',
    owner_phone: p.contact_visible ? owner?.phone ?? null : null,
    owner_rating: rating,
    owner_reviews: reviews,
    is_featured: !!(p.featured_until && p.featured_until > datetimeNow()),
    is_favorite: viewerId
      ? !!db.prepare("SELECT 1 FROM favorites WHERE user_id=? AND kind='property' AND item_id=?").get(viewerId, p.id)
      : false
  };
}

/* GET /api/properties — search & filter */
router.get('/', (req, res) => {
  const { location, category, q, max_rent, min_rent, bedrooms, sort, mine, town } = req.query;
  const where = ["p.status = 'active'"];
  const params = [];
  if (location && location !== 'all') { where.push('p.location_id = ?'); params.push(Number(location)); }
  if (town) { where.push('p.town LIKE ?'); params.push(`%${town}%`); }
  if (category && category !== 'all') { where.push('p.category = ?'); params.push(category); }
  if (q) { where.push('(p.title LIKE ? OR p.description LIKE ? OR p.town LIKE ? OR p.address LIKE ?)');
    const like = `%${q}%`; params.push(like, like, like, like); }
  if (min_rent) { where.push('p.rent >= ?'); params.push(Number(min_rent)); }
  if (max_rent) { where.push('p.rent <= ?'); params.push(Number(max_rent)); }
  if (bedrooms && bedrooms !== 'any') {
    if (bedrooms === '4plus') where.push('p.bedrooms >= 4');
    else where.push('p.bedrooms = ?');
    if (bedrooms !== '4plus') params.push(Number(bedrooms));
  }
  if (mine === '1' && req.user) { where.length = 0; where.push('p.owner_id = ?'); params.push(req.user.id); }

  const orderBy = sort === 'rent_asc' ? 'p.rent ASC'
    : sort === 'rent_desc' ? 'p.rent DESC'
    : sort === 'newest' ? 'p.created_at DESC'
    : `CASE WHEN p.featured_until IS NOT NULL AND p.featured_until > '${datetimeNow()}' THEN 0 ELSE 1 END, p.created_at DESC`;

  const rows = db
    .prepare(`SELECT p.*, l.name AS location_name, l.district, l.province
              FROM properties p LEFT JOIN locations l ON l.id = p.location_id
              WHERE ${where.join(' AND ')} ORDER BY ${orderBy} LIMIT 100`)
    .all(...params);
  res.json({ properties: rows.map((p) => decorate(p, req.user?.id)), count: rows.length });
});

/* GET /api/properties/facilities — suggestion list for forms */
router.get('/facilities', (_req, res) => res.json({ facilities: FACILITIES }));

/* GET /api/properties/:id */
router.get('/:id', (req, res) => {
  const p = db
    .prepare(`SELECT p.*, l.name AS location_name, l.district, l.province
              FROM properties p LEFT JOIN locations l ON l.id = p.location_id WHERE p.id = ?`)
    .get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Property not found.' });
  const isOwner = req.user && p.owner_id === req.user.id;
  if (p.status !== 'active' && !isOwner && !req.user?.is_admin)
    return res.status(404).json({ error: 'This listing is not available.' });

  if (!isOwner && !req.user?.is_admin) {
    db.prepare('UPDATE properties SET views = views + 1 WHERE id = ?').run(p.id);
  }
  const owner = db.prepare('SELECT id, name, phone, created_at FROM users WHERE id = ?').get(p.owner_id);
  const provider = p.provider_id
    ? db.prepare('SELECT kind, business_name, about, status, service_areas FROM provider_profiles WHERE id = ?').get(p.provider_id)
    : null;
  const { rating, reviews } = ratingFor(p.owner_id);
  const myApplication = req.user
    ? db.prepare('SELECT * FROM rental_applications WHERE property_id = ? AND applicant_id = ?').get(p.id, req.user.id)
    : null;
  const myViewing = req.user
    ? db.prepare("SELECT * FROM viewing_requests WHERE property_id = ? AND requester_id = ? ORDER BY created_at DESC LIMIT 1").get(p.id, req.user.id)
    : null;
  const others = db
    .prepare(`SELECT p.id, p.title, p.category, p.rent, p.bedrooms, p.photos, l.name AS location_name
              FROM properties p LEFT JOIN locations l ON l.id = p.location_id
              WHERE p.owner_id = ? AND p.id != ? AND p.status = 'active' LIMIT 4`)
    .all(p.owner_id, p.id);

  res.json({
    property: {
      ...decorate(p, req.user?.id),
      owner: { id: owner.id, name: owner.name, phone: p.contact_visible ? owner.phone : null, member_since: owner.created_at },
      provider, rating, review_count: reviews,
      is_owner: isOwner || !!req.user?.is_admin,
      my_application: myApplication,
      my_viewing: myViewing
    },
    others: others.map((o) => ({ ...o, photos: JSON.parse(o.photos || '[]') }))
  });
});

/* POST /api/properties */
router.post('/', requireAuth, requireProviderKind('landlord', 'property_agent'), (req, res) => {
  const { title, category, description, rent, deposit = 0, location_id, town, address,
          bedrooms = 0, bathrooms = null, facilities = [], available_from, contact_visible = 1 } = req.body || {};
  if (!title || String(title).trim().length < 5) return res.status(400).json({ error: 'Give your listing a clear title.' });
  if (!PROPERTY_CATEGORIES.some((c) => c.id === category)) return res.status(400).json({ error: 'Choose a valid property type.' });
  if (!(Number(rent) > 0)) return res.status(400).json({ error: 'Set the monthly rent.' });
  if (!location_id) return res.status(400).json({ error: 'Choose the property location.' });

  const profile = db
    .prepare(`SELECT id FROM provider_profiles WHERE user_id = ? AND kind IN ('landlord','property_agent')
              ORDER BY CASE status WHEN 'verified' THEN 0 ELSE 1 END LIMIT 1`)
    .get(req.user.id);
  const auto = db.prepare(`SELECT value FROM settings WHERE key = 'auto_approve_listings'`).get();
  const status = auto && JSON.parse(auto.value) ? 'active' : 'pending_review';

  const info = db
    .prepare(`INSERT INTO properties (owner_id, provider_id, title, category, description, rent, deposit,
              location_id, town, address, bedrooms, bathrooms, facilities, available_from, contact_visible, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(req.user.id, profile?.id ?? null, String(title).trim(), category, description || null,
         Number(rent), Number(deposit) || 0, Number(location_id), town || null, address || null,
         Number(bedrooms) || 0, bathrooms ? Number(bathrooms) : null,
         JSON.stringify(Array.isArray(facilities) ? facilities : []), available_from || null,
         contact_visible ? 1 : 0, status);

  const property = db.prepare('SELECT * FROM properties WHERE id = ?').get(info.lastInsertRowid);
  logAudit(req.user.id, 'property.created', 'property', property.id, { category, status });
  if (status === 'pending_review') {
    for (const a of db.prepare('SELECT id FROM users WHERE is_admin=1').all()) {
      db.prepare(`INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, 'listing', ?, ?, ?)`)
        .run(a.id, 'New property listing', `${req.user.name} submitted "${property.title}" for review.`, '/admin/listings');
    }
  }
  res.status(201).json({ property: decorate(property, req.user.id) });
});

/* PATCH /api/properties/:id */
router.patch('/:id', requireAuth, (req, res) => {
  const p = db.prepare('SELECT * FROM properties WHERE id = ?').get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Property not found.' });
  if (p.owner_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'You can only edit your own listings.' });

  const allowed = ['title', 'category', 'description', 'rent', 'deposit', 'location_id', 'town',
                   'address', 'bedrooms', 'bathrooms', 'available_from', 'contact_visible', 'status'];
  const sets = [], params = [];
  for (const k of allowed) if (req.body[k] !== undefined) { sets.push(`${k} = ?`); params.push(req.body[k]); }
  if (req.body.facilities !== undefined) { sets.push('facilities = ?'); params.push(JSON.stringify(req.body.facilities || [])); }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' });
  if (p.owner_id === req.user.id && !req.user.is_admin && req.body.status && !['active', 'paused', 'rented'].includes(req.body.status))
    req.body.status = 'pending_review';
  db.prepare(`UPDATE properties SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`)
    .run(...params, p.id);
  const updated = db.prepare(`SELECT p.*, l.name AS location_name FROM properties p LEFT JOIN locations l ON l.id=p.location_id WHERE p.id=?`).get(p.id);
  res.json({ property: decorate(updated, req.user.id) });
});

/* POST /api/properties/:id/photos */
router.post('/:id/photos', requireAuth, uploadListingPhoto.array('files', 10), (req, res) => {
  const p = db.prepare('SELECT * FROM properties WHERE id = ?').get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Property not found.' });
  if (p.owner_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'You can only edit your own listings.' });
  if (!req.files?.length) return res.status(400).json({ error: 'No images received.' });
  const photos = JSON.parse(p.photos || '[]');
  for (const f of req.files) photos.push(listingPhotoUrl(f));
  db.prepare(`UPDATE properties SET photos = ?, updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(photos), p.id);
  res.json({ photos });
});

/* DELETE /api/properties/:id/photos/:index */
router.delete('/:id/photos/:index', requireAuth, (req, res) => {
  const p = db.prepare('SELECT * FROM properties WHERE id = ?').get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Property not found.' });
  if (p.owner_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'You can only edit your own listings.' });
  const photos = JSON.parse(p.photos || '[]');
  const idx = Number(req.params.index);
  if (idx < 0 || idx >= photos.length) return res.status(400).json({ error: 'Bad photo index.' });
  photos.splice(idx, 1);
  db.prepare(`UPDATE properties SET photos = ?, updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(photos), p.id);
  res.json({ photos });
});

/* DELETE /api/properties/:id */
router.delete('/:id', requireAuth, (req, res) => {
  const p = db.prepare('SELECT * FROM properties WHERE id = ?').get(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Property not found.' });
  if (p.owner_id !== req.user.id && !req.user.is_admin)
    return res.status(403).json({ error: 'You can only remove your own listings.' });
  db.prepare('DELETE FROM properties WHERE id = ?').run(p.id);
  logAudit(req.user.id, 'property.deleted', 'property', p.id, { title: p.title });
  res.json({ ok: true });
});

export default router;
export { FACILITIES };