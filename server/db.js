/**
 * MOVENTRA — database layer (SQLite via Node's built-in node:sqlite).
 * Zero native dependencies; the file lives in server/data/mobilora.db
 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const DB_PATH = process.env.MOBILORA_DB || path.join(DATA_DIR, 'mobilora.db');

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

/* ------------------------------------------------------------------ */
/* Schema                                                              */
/* ------------------------------------------------------------------ */
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT,
  password_hash TEXT NOT NULL,
  avatar        TEXT,
  home_location INTEGER REFERENCES locations(id),
  is_admin      INTEGER NOT NULL DEFAULT 0,
  suspended     INTEGER NOT NULL DEFAULT 0,
  suspend_reason TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

/* Providers attach extra roles to one account: driver, vehicle_owner,
   landlord, property_agent. Verification is tracked per profile. */
CREATE TABLE IF NOT EXISTS provider_profiles (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('driver','vehicle_owner','landlord','property_agent')),
  business_name TEXT,
  about         TEXT,
  service_areas TEXT,               -- comma separated location names
  id_number     TEXT,               -- NRC
  status        TEXT NOT NULL DEFAULT 'unverified'
                CHECK (status IN ('unverified','pending','verified','rejected')),
  documents     TEXT NOT NULL DEFAULT '[]',  -- JSON: [{name, path, uploadedAt}]
  review_note   TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, kind)
);

CREATE TABLE IF NOT EXISTS locations (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL,
  district  TEXT,
  province  TEXT,
  country   TEXT NOT NULL DEFAULT 'Zambia',
  is_launch INTEGER NOT NULL DEFAULT 0,
  active    INTEGER NOT NULL DEFAULT 1
);

/* ---- Transport marketplace ---- */
CREATE TABLE IF NOT EXISTS vehicles (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id   INTEGER REFERENCES provider_profiles(id) ON DELETE SET NULL,
  title         TEXT NOT NULL,
  category      TEXT NOT NULL,
  make          TEXT,
  model         TEXT,
  year          INTEGER,
  plate         TEXT,
  seats         INTEGER,
  load_capacity TEXT,               -- e.g. "2 tonnes"
  description   TEXT,
  location_id   INTEGER REFERENCES locations(id),
  price         REAL NOT NULL,      -- base price (trip / day) in ZMW
  price_unit    TEXT NOT NULL DEFAULT 'trip' CHECK (price_unit IN ('trip','day','km','hour')),
  photos        TEXT NOT NULL DEFAULT '[]',
  status        TEXT NOT NULL DEFAULT 'pending_review'
                CHECK (status IN ('pending_review','active','rejected','paused','suspended')),
  admin_note    TEXT,
  verified      INTEGER NOT NULL DEFAULT 0,
  featured_until TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_vehicles_loc   ON vehicles(location_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_cat   ON vehicles(category);
CREATE INDEX IF NOT EXISTS idx_vehicles_owner ON vehicles(owner_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_st    ON vehicles(status);

CREATE TABLE IF NOT EXISTS bookings (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref           TEXT NOT NULL UNIQUE,          -- e.g. MOB-K3D8QZ2
  customer_id   INTEGER NOT NULL REFERENCES users(id),
  vehicle_id    INTEGER NOT NULL REFERENCES vehicles(id),
  provider_id   INTEGER NOT NULL REFERENCES users(id),  -- vehicle owner
  pickup        TEXT NOT NULL,
  destination   TEXT NOT NULL,
  trip_date     TEXT NOT NULL,
  trip_time     TEXT,
  passengers    INTEGER NOT NULL DEFAULT 1,
  cargo_notes   TEXT,
  notes         TEXT,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','accepted','rejected','cancelled',
                                  'in_progress','completed','no_show')),
  price         REAL NOT NULL,                 -- quoted total (ZMW)
  deposit       REAL NOT NULL DEFAULT 0,
  commission    REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'unpaid'
                CHECK (payment_status IN ('unpaid','deposit_paid','paid','refunded')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at  TEXT,
  cancelled_by  INTEGER REFERENCES users(id),
  cancel_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_provider ON bookings(provider_id);
CREATE INDEX IF NOT EXISTS idx_bookings_vehicle  ON bookings(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status   ON bookings(status);

CREATE TABLE IF NOT EXISTS booking_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id  INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  actor_id    INTEGER REFERENCES users(id),
  from_status TEXT,
  to_status   TEXT NOT NULL,
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

/* ---- Property marketplace ---- */
CREATE TABLE IF NOT EXISTS properties (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id   INTEGER REFERENCES provider_profiles(id) ON DELETE SET NULL,
  title         TEXT NOT NULL,
  category      TEXT NOT NULL,
  description   TEXT,
  rent          REAL NOT NULL,        -- monthly rent ZMW
  deposit       REAL NOT NULL DEFAULT 0,
  location_id   INTEGER REFERENCES locations(id),
  town          TEXT,
  address       TEXT,
  bedrooms      INTEGER NOT NULL DEFAULT 0,
  bathrooms     INTEGER,
  facilities    TEXT NOT NULL DEFAULT '[]',  -- JSON array of strings
  photos        TEXT NOT NULL DEFAULT '[]',
  status        TEXT NOT NULL DEFAULT 'pending_review'
                CHECK (status IN ('pending_review','active','rejected','rented','paused','suspended')),
  admin_note    TEXT,
  available_from TEXT,
  contact_visible INTEGER NOT NULL DEFAULT 1,
  verified      INTEGER NOT NULL DEFAULT 0,
  featured_until TEXT,
  views         INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_props_loc  ON properties(location_id);
CREATE INDEX IF NOT EXISTS idx_props_cat  ON properties(category);
CREATE INDEX IF NOT EXISTS idx_props_rent ON properties(rent);
CREATE INDEX IF NOT EXISTS idx_props_own  ON properties(owner_id);
CREATE INDEX IF NOT EXISTS idx_props_st   ON properties(status);

CREATE TABLE IF NOT EXISTS rental_applications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  applicant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message     TEXT,
  employment  TEXT,
  monthly_income REAL,
  household   INTEGER,
  status      TEXT NOT NULL DEFAULT 'submitted'
              CHECK (status IN ('submitted','under_review','approved','rejected','withdrawn')),
  landlord_note TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (property_id, applicant_id)
);

CREATE TABLE IF NOT EXISTS viewing_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preferred_date TEXT NOT NULL,
  preferred_time TEXT,
  message     TEXT,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','confirmed','declined','completed','cancelled')),
  owner_note  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('vehicle','property')),
  item_id     INTEGER NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, kind, item_id)
);

/* ---- Communication ---- */
CREATE TABLE IF NOT EXISTS conversations (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_type   TEXT NOT NULL DEFAULT 'general'
                 CHECK (subject_type IN ('general','booking','property','application')),
  subject_id     INTEGER,
  participant_a  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  participant_b  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (participant_a, participant_b, subject_type, subject_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       INTEGER NOT NULL REFERENCES users(id),
  body            TEXT NOT NULL,
  read_at         TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT,
  link       TEXT,
  read_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read_at);

/* FCM web-push tokens (one row per browser/device per user). */
CREATE TABLE IF NOT EXISTS push_tokens (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token      TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_tokens(user_id);

/* ---- Trust: reviews, reports ---- */
CREATE TABLE IF NOT EXISTS reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id  INTEGER NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  reviewer_id INTEGER NOT NULL REFERENCES users(id),
  reviewee_id INTEGER NOT NULL REFERENCES users(id),
  vehicle_id  INTEGER REFERENCES vehicles(id),
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT,
  status      TEXT NOT NULL DEFAULT 'published'
              CHECK (status IN ('published','hidden')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS complaints (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL CHECK (target_type IN ('user','vehicle','property','booking','review')),
  target_id   INTEGER,
  reason      TEXT NOT NULL,
  details     TEXT,
  status      TEXT NOT NULL DEFAULT 'open'
              CHECK (status IN ('open','in_review','resolved','dismissed')),
  resolution  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

/* ---- Money ---- */
/* A payment is only ever marked 'confirmed' after provider confirmation
   (webhook in production, or an explicit admin simulation in sandbox). */
CREATE TABLE IF NOT EXISTS payments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref           TEXT NOT NULL UNIQUE,
  payer_id      INTEGER NOT NULL REFERENCES users(id),
  payee_id      INTEGER REFERENCES users(id),
  purpose       TEXT NOT NULL CHECK (purpose IN ('booking_deposit','booking_full','service_fee',
                                                 'subscription','featured','promoted','application_fee','other')),
  related_type  TEXT,
  related_id    INTEGER,
  method        TEXT NOT NULL CHECK (method IN ('airtel_momo','mtn_momo','bank_transfer','card','cash')),
  amount        REAL NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'ZMW',
  status        TEXT NOT NULL DEFAULT 'awaiting_provider_confirmation'
                CHECK (status IN ('awaiting_provider_confirmation','confirmed','failed','refunded')),
  provider_ref  TEXT,
  phone         TEXT,
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at  TEXT,
  confirmed_by  TEXT
);
CREATE INDEX IF NOT EXISTS idx_payments_payer ON payments(payer_id);
CREATE INDEX IF NOT EXISTS idx_payments_stat  ON payments(status);

CREATE TABLE IF NOT EXISTS subscriptions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan       TEXT NOT NULL CHECK (plan IN ('driver_pro','company_pro','landlord_pro','agent_pro')),
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled','expired')),
  payment_id INTEGER REFERENCES payments(id),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id    INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   INTEGER,
  details     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit ON audit_logs(created_at);

/* ------------------------------------------------------------------ */
/* Platform operations layer (2026-12 upgrade — additive only)        */
/* ------------------------------------------------------------------ */

/* Structured verification pipeline: one row per uploaded document, with an
   independent review outcome. provider_profiles.documents (legacy JSON list)
   stays in sync for the existing admin UI, but this table is the source of
   truth for per-document decisions. */
CREATE TABLE IF NOT EXISTS provider_documents (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id  INTEGER NOT NULL REFERENCES provider_profiles(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doc_type    TEXT NOT NULL DEFAULT 'other'
              CHECK (doc_type IN ('nrc','drivers_licence','vehicle_logbook','certificate',
                                  'police_clearance','business_reg','bank_statement','other')),
  label       TEXT,
  filename    TEXT NOT NULL,          -- stored under server/uploads/documents (gated serving)
  mime        TEXT,
  size        INTEGER,
  status      TEXT NOT NULL DEFAULT 'submitted'
              CHECK (status IN ('submitted','approved','rejected','superseded')),
  review_note TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_pdocs_user ON provider_documents(user_id);
CREATE INDEX IF NOT EXISTS idx_pdocs_stat ON provider_documents(status);

/* Assignment centre: every transport booking gets an assignment row (auto
   offered to the vehicle owner on creation; admin can re-assign). Providers
   accept/decline; the booking status and assignment stay in sync. */
CREATE TABLE IF NOT EXISTS assignments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id  INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  provider_id INTEGER NOT NULL REFERENCES users(id),
  status      TEXT NOT NULL DEFAULT 'offered'
              CHECK (status IN ('offered','accepted','declined','reassigned','cancelled','completed')),
  assigned_by INTEGER REFERENCES users(id),   -- null = system auto-assignment
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  responded_at TEXT,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_assign_booking ON assignments(booking_id);
CREATE INDEX IF NOT EXISTS idx_assign_provider ON assignments(provider_id, status);

/* Commission ledger: one accrual per completed booking (idempotent), plus
   adjustments. Settlement links accruals to payouts. */
CREATE TABLE IF NOT EXISTS commission_ledger (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id   INTEGER REFERENCES bookings(id) ON DELETE CASCADE,
  provider_id  INTEGER REFERENCES users(id),
  kind         TEXT NOT NULL DEFAULT 'service_fee'
               CHECK (kind IN ('service_fee','late_cancel','promo_credit','adjustment','payout_correction')),
  base_amount  REAL NOT NULL DEFAULT 0,       -- ZMW the fee was computed on
  fee_percent  REAL,
  fee_amount   REAL NOT NULL DEFAULT 0,       -- ZMW owed to MOVENTRA
  fee_model    TEXT,
  status       TEXT NOT NULL DEFAULT 'accrued'
               CHECK (status IN ('accrued','settled','reversed')),
  payout_id    INTEGER,                       -- logical FK to payouts.id (SQLite cannot ALTER-add FKs; enforced in app code)
  note         TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  settled_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_ledger_provider ON commission_ledger(provider_id, status);
CREATE INDEX IF NOT EXISTS idx_ledger_booking ON commission_ledger(booking_id);
CREATE INDEX IF NOT EXISTS idx_ledger_payout ON commission_ledger(payout_id);

/* Provider settlements: balance owed to a provider, paid out on request. */
CREATE TABLE IF NOT EXISTS payouts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ref           TEXT NOT NULL UNIQUE,
  provider_id   INTEGER NOT NULL REFERENCES users(id),
  amount        REAL NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'ZMW',
  method        TEXT NOT NULL DEFAULT 'airtel_momo'
                CHECK (method IN ('airtel_momo','mtn_momo','bank_transfer','cash')),
  destination   TEXT,                          -- phone / account, normalised
  status        TEXT NOT NULL DEFAULT 'requested'
                CHECK (status IN ('requested','approved','paid','rejected','cancelled')),
  period_start  TEXT,
  period_end    TEXT,
  reference     TEXT,                          -- bank/momo receipt
  note          TEXT,
  requested_by  INTEGER REFERENCES users(id),
  approved_by   INTEGER REFERENCES users(id),
  paid_by       INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  approved_at   TEXT,
  paid_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_payouts_provider ON payouts(provider_id, status);

/* Phone verification: short-lived OTP challenges. Code is stored hashed. */
CREATE TABLE IF NOT EXISTS phone_verifications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
  phone       TEXT NOT NULL,                  -- E.164
  code_hash   TEXT NOT NULL,
  purpose     TEXT NOT NULL DEFAULT 'login' CHECK (purpose IN ('login','phone_change','identity')),
  attempts    INTEGER NOT NULL DEFAULT 0,
  consumed    INTEGER NOT NULL DEFAULT 0,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_phonev_phone ON phone_verifications(phone, consumed);

/* Promo codes: fee discounts, optionally per category. */
CREATE TABLE IF NOT EXISTS promo_codes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,
  percent_off REAL NOT NULL DEFAULT 0,        -- percentage points off the fee rate
  category    TEXT,                           -- null = all categories
  max_uses    INTEGER,
  uses        INTEGER NOT NULL DEFAULT 0,
  valid_from  TEXT,
  valid_until TEXT,
  active      INTEGER NOT NULL DEFAULT 1,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
export function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return row.value; }
}

export function setSetting(key, value) {
  db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(key, JSON.stringify(value));
}

export function allSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const r of rows) { try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; } }
  return out;
}

export function ref(prefix = 'MOB') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // unambiguous
  let s = '';
  for (let i = 0; i < 7; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return `${prefix}-${s}`;
}

export function logAudit(actorId, action, entityType = null, entityId = null, details = null) {
  db.prepare(`INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details)
              VALUES (?, ?, ?, ?, ?)`)
    .run(actorId, action, entityType, entityId, details ? JSON.stringify(details) : null);
}

export const DEFAULT_SETTINGS = {
  platform_name: 'MOVENTRA',
  launch_location: 'Chama District, Zambia',
  commission_percent: 10,             // on completed transport bookings
  /* --- commission engine (2026-12 upgrade) ---
     fee_model 'customer': customer pays base + fee (total = base + fee).
     fee_model 'provider': fee is deducted from the provider's payout.      */
  fee_model: 'customer',
  commission_overrides: {},           // { "matatu": 8, "truck": 12 } — per-category percent
  fixed_service_fee: 0,               // ZMW flat fee; when > 0 it replaces the percentage
  min_service_fee: 0,                 // clamp (0 = disabled)
  max_service_fee: 0,                 // clamp (0 = disabled)
  payout_schedule: 'weekly',          // weekly | fortnightly | monthly
  payout_min_amount: 50,              // ZMW — minimum payout request
  deposit_percent: 30,                // suggested deposit share
  cancellation_free_hours: 24,        // free cancellation window
  late_cancel_fee_percent: 10,        // fee charged on late cancellations
  featured_price: 250,                // ZMW / week featured listing
  promoted_price: 150,                // ZMW / week promoted listing
  subscriptions: {
    driver_pro: { price: 99,  label: 'Driver Pro',        perks: 'Unlimited vehicles, priority search placement' },
    company_pro: { price: 249, label: 'Transport Company', perks: 'Fleet management, corporate contracts access' },
    landlord_pro: { price: 79, label: 'Landlord Pro',      perks: 'Unlimited listings, performance analytics' },
    agent_pro: { price: 149,  label: 'Agent Pro',          perks: 'Manage many owners, featured credits' }
  },
  payment_methods: {
    airtel_momo:    { enabled: true,  credentials_approved: false, label: 'Airtel Money' },
    mtn_momo:       { enabled: true,  credentials_approved: false, label: 'MTN MoMo' },
    bank_transfer:  { enabled: true,  credentials_approved: true,  label: 'Bank Transfer (Zanaco/FNB/Absa)' },
    card:           { enabled: false, credentials_approved: false, label: 'Card (PayCamp/DPO)' },
    cash:           { enabled: true,  credentials_approved: true,  label: 'Cash (pay on completion)' }
  },
  auto_approve_listings: false,       // when false, admin reviews new listings
  allow_rental_application_fee: false,// only where legally permitted
  application_fee_amount: 50,
  maintenance_mode: false,
  allow_registration: true
};

// Ensure defaults exist without overwriting admin changes
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  const exists = db.prepare('SELECT 1 FROM settings WHERE key = ?').get(k);
  if (!exists) setSetting(k, v);
}

// One-time rebrand migration (2026-12): MOBILORA → MOVENTRA.
// Only touches the stored platform name and seeded demo display names — no schema or data loss.
// Note: settings values are JSON-encoded, so match the quoted form too.
try {
  db.prepare("UPDATE settings SET value = '\"MOVENTRA\"' WHERE key = 'platform_name' AND value IN ('MOBILORA', '\"MOBILORA\"')").run();
  db.prepare("UPDATE users SET name = 'MOVENTRA Admin' WHERE email = 'admin@mobilora.zm' AND name = 'MOBILORA Admin'").run();
} catch { /* non-fatal */ }

/* ------------------------------------------------------------------ */
/* Additive column migrations (2026-12 platform upgrade)              */
/* SQLite lacks ADD COLUMN IF NOT EXISTS and ALTER COLUMN — we only    */
/* ADD new nullable/defaulted columns (never modify existing ones, so  */
/* no table rebuild is required and all existing data is preserved).   */
/* ------------------------------------------------------------------ */
function addColumnIfMissing(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
}

addColumnIfMissing('users', 'phone_verified', 'INTEGER NOT NULL DEFAULT 0');
addColumnIfMissing('users', 'admin_role', 'TEXT');   // null for legacy admins = full owner
addColumnIfMissing('provider_profiles', 'verified_at', 'TEXT');
addColumnIfMissing('provider_profiles', 'verified_by', 'INTEGER');
addColumnIfMissing('provider_profiles', 'commission_override', 'REAL');
// Fee snapshots (set at booking creation, immutable afterwards):
addColumnIfMissing('bookings', 'fee_model', 'TEXT');
addColumnIfMissing('bookings', 'fee_percent', 'REAL');
addColumnIfMissing('bookings', 'service_fee', 'REAL NOT NULL DEFAULT 0');
addColumnIfMissing('bookings', 'customer_total', 'REAL');
addColumnIfMissing('bookings', 'provider_receives', 'REAL');
addColumnIfMissing('bookings', 'assigned_provider_id', 'INTEGER');

/* Backfill provider_documents from the legacy provider_profiles.documents JSON
   so pre-upgrade (and seeded) profiles have document-level review history.
   Per-profile guard keeps this idempotent and safe alongside new uploads.
   Mirrors inferDocType() in lib/verification.js (db.js cannot import it —
   lib/verification imports db). */
try {
  const inferType = (filename = '') => {
    const s = String(filename).toLowerCase();
    if (/\bnrc\b|national.?id|identity/.test(s)) return 'nrc';
    if (/licen[sc]e|driv/.test(s)) return 'drivers_licence';
    if (/logbook|vehicle.*reg|reg.*book/.test(s)) return 'vehicle_logbook';
    if (/police|clearance/.test(s)) return 'police_clearance';
    if (/certificat|diploma|college/.test(s)) return 'certificate';
    if (/business|pacra|registration|cert.*inc/.test(s)) return 'business_reg';
    if (/bank|statement/.test(s)) return 'bank_statement';
    return 'other';
  };
  const profiles = db.prepare(`SELECT p.id, p.user_id, p.documents, p.status FROM provider_profiles p
                               WHERE p.documents IS NOT NULL AND p.documents != '[]'`).all();
  const hasDoc = db.prepare('SELECT 1 FROM provider_documents WHERE profile_id = ? LIMIT 1');
  const insDoc = db.prepare(`INSERT INTO provider_documents (profile_id, user_id, doc_type, label, filename, status)
                             VALUES (?, ?, ?, ?, ?, ?)`);
  for (const p of profiles) {
    if (hasDoc.get(p.id)) continue;
    let docs = [];
    try { docs = JSON.parse(p.documents || '[]'); } catch { continue; }
    const status = p.status === 'verified' ? 'approved' : p.status === 'rejected' ? 'rejected' : 'submitted';
    for (const d of docs) {
      const name = d.name || d.path || 'document';
      const filename = String(d.path || '').split('/').pop() || name;
      insDoc.run(p.id, p.user_id, inferType(name), name, filename, status);
    }
  }
} catch { /* non-fatal: backfill is best-effort */ }