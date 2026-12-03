/* MOVENTRA API client.
 * Same-origin by default (single-host deploy or Vite dev proxy).
 * For split deployments (e.g. Vercel frontend + separate API host) set
 * VITE_API_BASE at build time, e.g. VITE_API_BASE=https://api.mobilora.zm */
export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');

/** Prefix an API path with the configured base. */
export const apiUrl = (p) => (API_BASE ? API_BASE + p : p);

/** Resolve listing media / private document URLs against the API host.
 *  Bundled seed imagery (/seed/…) stays same-origin on the frontend host. */
export const mediaUrl = (p) => {
  if (!p || !API_BASE) return p;
  return p.startsWith('/uploads') || p.startsWith('/api') ? API_BASE + p : p;
};

async function request(method, path, body, isForm = false) {
  const opts = { method, credentials: 'include', headers: {} };
  if (body !== undefined) {
    if (isForm) opts.body = body;
    else { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  }
  const res = await fetch(apiUrl(path), opts);
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b),
  patch: (p, b) => request('PATCH', p, b),
  del: (p) => request('DELETE', p),
  upload: (p, formData) => request('POST', p, formData, true)
};

export const fmtZMW = (n) =>
  new Intl.NumberFormat('en-ZM', { style: 'currency', currency: 'ZMW', maximumFractionDigits: 0 }).format(n ?? 0)
    .replace('ZMW', 'K').replace('ZK', 'K');

export const fmtDate = (s) => {
  if (!s) return '—';
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
  return isNaN(d) ? s : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const fmtDateTime = (s) => {
  if (!s) return '—';
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
  return isNaN(d) ? s : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export function timeAgo(s) {
  if (!s) return '';
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return fmtDate(s);
}

export const VEHICLE_CATEGORIES = [
  { id: 'car_hire', label: 'Cars for hire' },
  { id: 'private_with_driver', label: 'Private car + driver' },
  { id: 'taxi', label: 'Taxi' },
  { id: 'airport_transfer', label: 'Airport transfer' },
  { id: 'intercity', label: 'Town-to-town' },
  { id: 'pickup', label: 'Pickup trucks' },
  { id: 'van', label: 'Vans' },
  { id: 'truck', label: 'Trucks & heavy duty' },
  { id: 'goods', label: 'Goods transport' },
  { id: 'furniture', label: 'Furniture & household' },
  { id: 'building_materials', label: 'Building materials' },
  { id: 'parcel', label: 'Parcel & package' },
  { id: 'event', label: 'Event transport' }
];

export const PROPERTY_CATEGORIES = [
  { id: 'single_room', label: 'Single room' },
  { id: 'self_contained', label: 'Self-contained' },
  { id: 'bedsitter', label: 'Bedsitter' },
  { id: 'one_bedroom', label: '1-bedroom house' },
  { id: 'two_bedroom', label: '2-bedroom house' },
  { id: 'three_bedroom', label: '3-bedroom house' },
  { id: 'family_house', label: 'Family house' },
  { id: 'apartment', label: 'Apartment' },
  { id: 'student', label: 'Student accommodation' },
  { id: 'shop', label: 'Shop / commercial' },
  { id: 'office', label: 'Office' },
  { id: 'warehouse', label: 'Warehouse' },
  { id: 'guest_house', label: 'Guest house / lodge' },
  { id: 'land', label: 'Land' }
];

export const catLabel = (list, id) => list.find((c) => c.id === id)?.label || id;
export const statusLabel = (s) => (s || '').replace(/_/g, ' ');