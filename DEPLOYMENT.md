# Deploying MOBILORA

MOBILORA ships as **two pieces**:

| Piece | What it is | Where it runs |
|---|---|---|
| **Frontend** | React PWA (`client/dist`) | Static host — **Vercel** ✅ |
| **API** | Express + SQLite server | Any Node host — Railway, Render, Fly.io, a VPS, or this sandbox |

Vercel's serverless filesystem is ephemeral, so the SQLite database and uploaded
files must live on a host with a disk (or a volume). That is exactly what the
split deployment below provides. (A fully-serverless variant would need the DB
moved to Turso/Postgres and uploads to Vercel Blob — see "Going fully
serverless" at the bottom.)

```
            ┌──────────────────────────┐
  browser → │  Vercel (static PWA)     │
            │  VITE_API_BASE ──────────┼──→  ┌─────────────────────────────┐
            │  /assets, /index.html    │     │  API host (Express + SQLite)│
            │  /seed imagery           │     │  CORS_ORIGINS = vercel app  │
            └──────────────────────────┘     │  SameSite=None; Secure JWT  │
                                             └─────────────────────────────┘
```

---

## 1. Host the API (Railway / Render / Fly / VPS)

Any machine that can run Node ≥ 22.5 works. The repo root is the project root.

```bash
# example on a VPS
git clone https://github.com/xacheus/MOBILORA.git && cd MOBILORA
npm install --omit=dev --include=dev   # dev deps needed only for builds; server runtime needs prod deps
npm run seed -- --reset                # create DB + demo market (skip on a real launch: use --reset once)
npm run build                          # optional: only needed if the same host also serves the PWA
PORT=3000 node server/index.js         # or: npm start
```

Environment variables:

| Var | Example | Notes |
|---|---|---|
| `PORT` | `3000` | Most PaaS inject this. |
| `JWT_SECRET` | long random string | **Required in production.** |
| `CORS_ORIGINS` | `https://your-app.vercel.app` | Comma-separated allowlist of frontend origins. |
| `COOKIE_SAMESITE` | `none` | Cross-site cookies for the split setup. |
| `COOKIE_SECURE` | `1` | Required together with `SameSite=None` (HTTPS only). |
| `MOBILORA_DB` | `/data/mobilora.db` | Optional: point the SQLite file at a mounted volume. |
| `FCM_SERVICE_ACCOUNT` | `/data/fcm-service-account.json` | Optional: enables FCM web-push fan-out (see README → Push notifications). Never commit this file. |

On Railway/Render attach a **volume** (e.g. mounted at `/data`) and set
`MOBILORA_DB=/data/mobilora.db` so listings, bookings and uploads survive
redeploys. Health check: `GET /api/health`.

## 2. Deploy the frontend on Vercel

1. Push this repo to GitHub (already done on branch `arena/d6345a41-mobilora`,
   or merge to `main` first).
2. In Vercel: **Add New → Project → Import** the repo.
3. Vercel reads `vercel.json`:
   - Framework preset: **Vite**
   - Build command: `npm run build`
   - Output directory: `client/dist`
   - SPA rewrites to `index.html` are already configured.
4. **Environment variable** (Project → Settings → Environment Variables):

   | Name | Value |
   |---|---|
   | `VITE_API_BASE` | `https://api.your-host.example` (no trailing slash) |
   | `VITE_FIREBASE_VAPID_KEY` | Web Push certificate key (optional — enables FCM web push opt-in) |

5. Deploy. Then set `CORS_ORIGINS` on the API host to the exact Vercel origin
   (`https://<project>.vercel.app`, and your custom domain too) and restart the
   API. Redeploy the frontend only if you change `VITE_API_BASE`.

## 3. Verify

- `https://<vercel-app>/api` should **not** exist — the PWA calls the API host directly.
- Open the Vercel URL, sign in: the `mobilora_token` cookie must be set with
  `SameSite=None; Secure` (check DevTools → Application → Cookies on the **API** origin).
- Upload a listing photo: it is stored on the API host and rendered from
  `VITE_API_BASE/uploads/...`.
- PWA: install prompt works on the Vercel origin (manifest + service worker are
  served same-origin; only API/media traffic crosses origins).

## Local development (unchanged)

```bash
npm run dev    # API :3000 + Vite :5173 with /api & /uploads proxied (same-origin)
```

No CORS or cookie changes needed locally — `VITE_API_BASE` is empty and the
Vite proxy keeps everything same-origin (`SameSite=Lax` cookies).

---

## Going fully serverless (future option)

If you ever want the API itself on Vercel, three storage changes are required:

1. **Database** — replace `node:sqlite` with a networked engine (Turso/libSQL or
   Vercel Postgres). The schema in `server/db.js` is plain SQL and ports directly.
2. **Uploads** — swap multer disk storage for Vercel Blob
   (`@vercel/blob`), keeping `documents/` behind an authenticated proxy route.
3. **Sessions** — keep httpOnly cookies; set `COOKIE_SAMESITE=none`,
   `COOKIE_SECURE=1`, and allowlist the Vercel origin in `CORS_ORIGINS`.

Everything else (routes, state machine, policies) is storage-agnostic and moves
as a single `api/index.js` catch-all function wrapping the Express app.