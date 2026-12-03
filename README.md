# MOVENTRA — Smart Transport & Property Marketplace

**Launch market: Chama District, Zambia 🇿🇲 · expanding to Chipata, Lusaka, Kabwe and beyond**

MOVENTRA is a mobile-first marketplace that brings two services into one trusted platform:

1. 🚚 **Transport & vehicle booking** — cars, taxis, airport transfers, town-to-town routes, pickups, vans,
   trucks, goods, furniture moves, building materials, parcels and event transport.
2. 🏠 **Houses & properties for rent** — rooms, bedsitters, houses, apartments, student accommodation,
   shops, offices, warehouses, guest houses and land.

It is a **production-oriented full-stack application** (not a static demo): functional authentication,
role-based dashboards, listings, search, bookings, rentals, messaging, payments, moderation and analytics.

---

## Quick start

```bash
npm install          # install server + client dependencies
npm run seed -- --reset   # create the SQLite DB with demo market data
npm run build        # build the React PWA client into client/dist
npm start            # serve API + client on http://0.0.0.0:3000
```

For development with hot reload:

```bash
npm run dev          # API on :3000 + Vite dev server on :5173 (proxies /api & /uploads)
```

### Deployment

The PWA is Vercel-ready (`vercel.json` included) and designed for a **split
deployment**: static frontend on Vercel + the Express/SQLite API on any Node
host (Railway, Render, Fly, VPS). Set `VITE_API_BASE` on Vercel, and
`CORS_ORIGINS` + `COOKIE_SAMESITE=none` + `COOKIE_SECURE=1` on the API host.
Full step-by-step: **[DEPLOYMENT.md](DEPLOYMENT.md)**.

Requirements: **Node.js ≥ 22.5** (uses the built-in `node:sqlite` engine — no native compilation).

### Demo accounts (password for all: `Password123!`)

| Email | Role |
|---|---|
| `admin@mobilora.zm` | Administrator (full admin dashboard) |
| `joseph@mobilora.zm` | Driver + vehicle owner, Chama — **verified** |
| `bright@mobilora.zm` | Driver / goods transport, Chipata — verified |
| `samuel@mobilora.zm` | Transport company "Mwansa Haulage", Kabwe — verified |
| `chanda@mobilora.zm` | Driver, airport transfers, Lusaka — verified |
| `grace@mobilora.zm` | Landlord + property agent, Lusaka — verified |
| `daniel@mobilora.zm` / `peter@mobilora.zm` | Landlords (Chama / Chipata) — verified |
| `faith@mobilora.zm` | Landlord — **pending verification** (admin queue demo) |
| `patient@mobilora.zm` / `esther@mobilora.zm` | Customers |

---

## Architecture

```
├── server/                  Express API + static PWA host
│   ├── index.js             app entry, routing, security headers, SPA fallback
│   ├── db.js                SQLite schema (node:sqlite), settings, audit helper
│   ├── seed.js              demo market data (locations, users, listings, money…)
│   ├── middleware/          JWT auth (httpOnly cookie), role guards, multer uploads
│   ├── routes/
│   │   ├── auth.js          register/login/session, provider profiles, verification docs
│   │   ├── public.js        locations + public settings
│   │   ├── vehicles.js      transport listings (search, CRUD, photos)
│   │   ├── properties.js    property listings (search, CRUD, photos, facilities)
│   │   ├── bookings.js      booking lifecycle + cancellation policy + events
│   │   ├── rentals.js       rental applications & viewing requests
│   │   ├── messages.js      conversations, messages, notifications
│   │   ├── reviews.js       post-trip reviews
│   │   ├── favorites.js     saved vehicles & properties
│   │   ├── payments.js      payment initiation + provider-confirmation side effects
│   │   ├── dashboard.js     provider earnings / performance summaries
│   │   ├── admin.js         users, verification, moderation, money, settings, analytics
│   │   ├── complaints.js    fraud reports
│   │   └── documents.js     private verification-document serving
│   └── uploads/             listings (public) · documents (private, gated)
├── client/                  React 18 + Vite PWA
│   ├── src/pages/           home, search, detail, bookings, messages,
│   │                        profile, provider dashboard, landlord dashboard, admin
│   ├── src/components/      layout, cards, UI atoms (modals, uploads, toasts…)
│   └── public/              manifest, service worker, seed photography
└── vite.config.js           client root, dev proxy to API
```

**Stack:** Express · SQLite (`node:sqlite`, WAL mode) · JWT in httpOnly cookies · bcryptjs ·
multer uploads · React 18 · React Router · lucide icons · hand-rolled design system (no UI kit) ·
installable PWA (manifest + service worker, Android-packagable via Capacitor/TWA later).

---

## Feature map

### Transport marketplace
- 13 vehicle categories (cars for hire → event transport), price per trip/day/km/hour.
- Search by location, category, keyword, price range; sorting; featured-first ordering.
- Booking flow: request → provider accepts/declines → trip starts → completes.
  Every booking gets a unique reference (`MOB-XXXXXXX`) and an immutable event trail.
- Cancellation policy engine: free up to N hours before the trip (admin-configurable),
  late-cancellation fee otherwise.
- Reviews & ratings only after completed trips; provider rating shown everywhere.
- Driver/owner dashboard: vehicles CRUD, photos, availability, pricing, bookings,
  earnings (gross / commission / net, 6-month trend), reviews, subscriptions, featured boosts.

### Property marketplace
- 14 property types (single room → land), monthly rent + deposit, bedrooms/bathrooms,
  facilities chips, availability date, contact-visibility control.
- Search by location, type, max rent, bedrooms, keyword.
- Tenant actions: favourites, in-app enquiry, **viewing requests**, **rental applications**.
- Landlord/agent dashboard: listings CRUD, applications pipeline (submitted → under review →
  approved/rejected), viewing pipeline (pending → confirmed/completed/declined),
  listing performance (views, rent book).

### Accounts & trust
- One account, multiple roles: customer (implicit) + driver / vehicle owner / landlord / property agent.
- Verification workflow: upload NRC / licence / council letters (stored **privately**, admin-only)
  → admin verifies → green badge on listings and profile.
- Fraud reporting from every listing; admin complaint pipeline (open → in review → resolved/dismissed).
- Review moderation (hide/publish), audit log of all sensitive actions, suspension with reason.

### Money (policy-first)
- Methods: **Airtel Money, MTN MoMo, bank transfer, card, cash** — each individually enabled
  and gated by `credentials_approved`. A provider is only selectable at checkout after its
  credentials are approved (admin toggle). Seeded state: MTN + bank + cash live; Airtel & card gated.
- **A payment is never marked paid on the user's word.** It stays
  `awaiting_provider_confirmation` until the provider's callback confirms it (webhook in production;
  in this sandbox an explicit admin action records the provider reference). Cash is confirmed by the
  provider when received. Refunds and failures are audited.
- Revenue channels: commission on completed trips, subscriptions (4 plans), featured/promoted
  listings, application fees (off by default — "only where legally permitted").
- All prices/commissions configurable in Admin → Settings.

### Push notifications & analytics (Firebase)

The PWA integrates the Firebase web SDK (project `mobilora0`):

- **GA4 analytics** initialises in production builds only (`client/src/firebase.js`).
- **FCM web push**: users opt in from the bell menu ("Enable push notifications on
  this device"); the browser subscribes via `firebase-messaging-sw.js`, and the
  token is stored per device in `push_tokens`. Every in-app notification is also
  fanned out through **FCM HTTP v1** (`server/lib/notify.js`) using an OAuth2
  assertion signed with a service account — which lives **only on the API host**
  (`FCM_SERVICE_ACCOUNT` / `FCM_SERVICE_ACCOUNT_JSON`), never in the bundle.
- Firebase **web API keys are public by design** (Google embeds them in client
  source); protect data with Firebase Security Rules / App Check, not by hiding
  the key. Server credentials are the only secret and stay server-side.
- Degradation is graceful: without a VAPID key or permission, everything falls
  back to in-app notifications and the bell simply explains why push is off.

Required env for push: frontend `VITE_FIREBASE_VAPID_KEY` (Firebase console →
Project settings → Cloud Messaging → Web Push certificates); server
`FCM_SERVICE_ACCOUNT` (service-account JSON path or inline JSON). Without them
the app runs fully on in-app notifications.

### Administration
- Overview KPIs (users, GMV, commission, queues), user management (suspend/reinstate, admin grants),
  verification queue with private document review, listing moderation (approve/reject/suspend),
  booking monitor, payment console (confirm/fail/refund), complaints, review moderation,
  analytics (revenue by source, monthly bookings, top providers, listings by location),
  settings editor, audit log.

---

## Design system & responsive QC

The UI is built on one token-based design system (`client/src/styles.css`):

- **Colour**: warm-neutral foundation, deep-forest brand (`--brand-*`), a single
  ochre accent (`--accent-*`) reserved for trust signals (ratings, featured).
- **Type**: Inter for UI, Fraunces for editorial headings — both self-hosted
  via `@fontsource` (no CDN, no layout shift).
- **Layout**: fluid grids with `minmax(0, 1fr)` tracks; breakpoints *reduce
  columns*, they never reflow rows. One page container (`.wrap`) everywhere.
- **Overflow policy**: no page-level horizontal scrolling at any width.
  Tables become stacked, labelled records ≤760px; the top nav collapses
  progressively; long text wraps (`overflow-wrap`). Horizontal scrolling exists
  only inside deliberate components: the mobile photo-gallery strip, tab strips
  and the photo uploader.
- **Mobile**: fixed five-slot bottom nav (Home · Explore · Saved · Activity ·
  Account), sticky price + single-CTA bar on detail pages, ≥44px touch targets.

**Automated QC** — `npm run qc:responsive` (or the *Responsive QC* GitHub
Action) runs every main screen through headless Chromium at
360 / 390 / 412 / 768 / 1280 / 1920 px and fails on horizontal overflow,
oversized images, missing bottom nav or uncaught JS errors:

```bash
npm run build && npm start &          # serve client/dist + API on :3000
npx playwright install chromium       # once
node scripts/audit-responsive.mjs --base http://localhost:3000
```

The report is written to `qc-report.md` / `qc-report.json` (uploaded as a CI
artifact on every pull request).

---

## Security notes

- Passwords hashed with bcrypt; sessions are httpOnly, SameSite=Lax JWT cookies.
- Role guards on every write endpoint; ownership checks on all mutations.
- Verification documents served only to their owner or admins (`/api/documents/...`),
  path-traversal-safe; the public `/uploads` mount refuses `documents/`.
- Upload limits + MIME allowlists (images for listings; images/PDF for documents).
- Booking state machine enforced server-side; audit log records actor, entity and details.
- Input validation on all create/update endpoints; JSON error contracts.

## Production hardening checklist (beyond this sandbox)

- Replace the admin "simulate provider callback" with signed provider webhooks (Airtel/MTN/PayCamp/DPO).
- Move sessions to a database-backed allowlist or rotating refresh tokens; add rate limiting & CSRF tokens.
- Serve uploads from object storage (S3-compatible) with CDN; image resizing pipeline.
- Add FCM/Web-Push fan-out in `server/lib/notify.js`; email/SMS for booking events.
- Wrap the PWA for Android with Capacitor or a TWA (manifest is already installable).
- Horizontal scaling: stateless API + Postgres migration path (schema is plain SQL); Redis for notifications.

## Expansion

Location management is data-driven (`locations` table): Chama launches the platform; Chipata, Lusaka,
Kabwe, Ndola, Kitwe, Kapiri Mposhi, Serenje, Mpika and more are pre-loaded; international rows
(e.g. Dar es Salaam) exist in inactive state for future markets. The location selector scopes search
everywhere and every listing carries its location.