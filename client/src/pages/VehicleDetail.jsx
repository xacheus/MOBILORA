/* Vehicle detail + booking request flow. */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  MapPin, Phone, MessageSquare, Heart, Flag,
  ShieldCheck, Star, ArrowLeft, CheckCircle2
} from 'lucide-react';
import { api, fmtZMW, fmtDate, VEHICLE_CATEGORIES, catLabel, mediaUrl } from '../api.js';
import { useAuth, useToast } from '../store.jsx';
import { Badge, Field, Modal, Spinner, Stars, StatusPill, VerifiedBadge } from '../components/ui.jsx';
import { VehicleCard } from '../components/cards.jsx';

export default function VehicleDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user, refresh } = useAuth();
  const [data, setData] = useState(null);
  const [shot, setShot] = useState(0);
  const [booking, setBooking] = useState(null);   // modal open
  const [report, setReport] = useState(false);
  const [form, setForm] = useState({ pickup: '', destination: '', trip_date: '', trip_time: '', passengers: 1, cargo_notes: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(null);
  const [quote, setQuote] = useState(null);   // fee breakdown for the booking modal

  const load = () => api.get(`/api/vehicles/${id}`).then(setData).catch((e) => { toast(e.message, 'err'); nav('/transport'); });
  useEffect(() => { load(); window.scrollTo(0, 0); }, [id]);
  useEffect(() => { api.get('/api/public/settings').then(setSettings).catch(() => {}); }, []);
  useEffect(() => {
    if (booking && user && data?.vehicle) {
      api.post('/api/finance/quote', { price: data.vehicle.price, category: data.vehicle.category })
        .then((d) => setQuote(d.quote)).catch(() => setQuote(null));
    }
  }, [booking, user, data]);

  if (!data) return <Spinner />;
  const v = data.vehicle;
  const photos = v.photos?.length ? v.photos : [];

  const requireAuth = (fn) => async (...args) => {
    if (!user) return nav('/login');
    return fn(...args);
  };

  const submitBooking = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post('/api/bookings', { vehicle_id: v.id, ...form });
      setBooking(null);
      toast(`Booking ${res.booking.ref} requested!`);
      nav(`/bookings/${res.booking.id}`);
    } catch (err) { toast(err.message, 'err'); }
    finally { setBusy(false); }
  };

  const toggleFav = requireAuth(async () => {
    await api.post('/api/favorites/toggle', { kind: 'vehicle', item_id: v.id });
    load();
  });

  const messageOwner = requireAuth(async () => {
    const res = await api.post('/api/messages/conversations', { other_id: v.owner_id, subject_type: 'general' });
    nav(`/messages/${res.conversation.id}`);
  });

  const submitReport = async (e) => {
    e.preventDefault();
    const body = new FormData(e.target);
    try {
      await api.post('/api/complaints', { target_type: 'vehicle', target_id: v.id, reason: body.get('reason'), details: body.get('details') });
      setReport(false);
      toast('Report submitted to our trust & safety team.');
    } catch (err) { toast(err.message, 'err'); }
  };

  return (
    <div className="wrap" style={{ paddingTop: 18 }}>
      <Link to="/transport" className="btn btn-ghost btn-sm mb-2"><ArrowLeft size={14} /> Back to transport</Link>

      <div className="gallery mb-2">
        {/* Desktop: mosaic with click-to-expand */}
        <div className={`gallery-desktop ${photos.length < 2 ? 'single' : ''}`}>
          <div className="main">{photos[shot] ? <img src={mediaUrl(photos[shot])} alt={v.title} /> : <div className="skeleton" style={{ height: '100%' }} />}</div>
          {photos.length > 1 && (
            <div className="side">
              <div className="cell"><img src={mediaUrl(photos[1])} alt="" onClick={() => setShot(1)} style={{ cursor: 'pointer' }} /></div>
              <div className="cell">
                <img src={mediaUrl(photos[2] || photos[0])} alt=""
                  onClick={() => setShot(photos[2] ? 2 : 0)} style={{ cursor: 'pointer' }} />
                {photos.length > 3 && (
                  <button className="more" onClick={() => setShot(3)}>+{photos.length - 3} more</button>
                )}
              </div>
            </div>
          )}
        </div>
        {/* Mobile: swipeable photo strip (deliberate horizontal-scroll component) */}
        {photos.length > 0 && (
          <div className="gallery-swipe">
            <div className="track">
              {photos.map((p, i) => <img key={i} src={mediaUrl(p)} alt={`${v.title} — photo ${i + 1}`} loading={i === 0 ? 'eager' : 'lazy'} />)}
            </div>
            {photos.length > 1 && (
              <div className="dots">{photos.map((_, i) => <i key={i} className={i === shot ? 'on' : ''} />)}</div>
            )}
          </div>
        )}
      </div>

      <div className="detail-grid">
        <div>
          <div className="row wrapx" style={{ gap: 6, marginBottom: 6 }}>
            {v.is_featured && <Badge kind="featured">Featured</Badge>}
            <VerifiedBadge on={v.verified} label="Verified vehicle" />
            <Badge kind="muted">{catLabel(VEHICLE_CATEGORIES, v.category)}</Badge>
            {v.status !== 'active' && <StatusPill status={v.status} />}
          </div>
          <h1 style={{ marginBottom: 6 }}>{v.title}</h1>
          <div className="row wrapx muted small mb-2" style={{ gap: 12 }}>
            <span><MapPin size={13} style={{ verticalAlign: -2 }} /> {v.location_name}{v.district ? ` · ${v.district}` : ''}</span>
            {v.owner_phone && <span><Phone size={13} style={{ verticalAlign: -2 }} /> Contact available</span>}
          </div>

          {/* Key facts — answers "does it fit?" above the fold */}
          <div className="facts-bar mb-2">
            <div className="fact"><div className="k">Price</div><div className="v">{fmtZMW(v.price)}<span className="tiny muted"> /{v.price_unit}</span></div></div>
            <div className="fact"><div className="k">Category</div><div className="v">{catLabel(VEHICLE_CATEGORIES, v.category)}</div></div>
            {v.seats ? <div className="fact"><div className="k">Seats</div><div className="v">{v.seats}</div></div> : null}
            {v.load_capacity ? <div className="fact"><div className="k">Load</div><div className="v">{v.load_capacity}</div></div> : null}
            {v.year ? <div className="fact"><div className="k">Vehicle</div><div className="v">{v.make} {v.model} · {v.year}</div></div> : null}
          </div>

          {v.description && <div className="card card-pad mb-2"><h3>About this vehicle</h3><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{v.description}</p></div>}

          <div className="card card-pad mb-2">
            <div className="panel-title"><h3 style={{ margin: 0 }}>About the provider</h3><Stars value={v.rating} count={v.review_count} /></div>
            <div className="row mb-2">
              <span className="avatar" style={{ width: 44, height: 44, fontSize: 16 }}>{v.owner_name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
              <div className="grow">
                <strong>{v.owner_name}</strong>
                {v.provider?.business_name && <div className="small muted">{v.provider.business_name}</div>}
                <div className="row" style={{ gap: 6, marginTop: 3 }}>
                  <VerifiedBadge on={v.provider?.status === 'verified'} label="Verified provider" />
                  {v.provider?.service_areas && <span className="tiny muted">Serves: {v.provider.service_areas}</span>}
                </div>
              </div>
            </div>
            {v.provider?.about && <p className="small muted">{v.provider.about}</p>}
            <div className="row wrapx">
              <button className="btn btn-outline btn-sm" onClick={messageOwner}><MessageSquare size={14} /> Message</button>
              {v.owner_phone && (
                <a className="btn btn-outline btn-sm" href={`tel:${v.owner_phone}`}><Phone size={14} /> Call</a>
              )}
              {v.owner_phone && (
                <a className="btn wa-btn btn-sm" href={`https://wa.me/${v.owner_phone.replace(/[^\d]/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a>
              )}
            </div>
          </div>

          <div className="card card-pad">
            <h3>Reviews ({v.review_count})</h3>
            {data.vehicle.recent_reviews?.length ? data.vehicle.recent_reviews.map((r) => (
              <div key={r.id} style={{ borderBottom: '1px solid var(--line-soft)', padding: '10px 0' }}>
                <div className="row between">
                  <strong className="small">{r.reviewer_name}</strong>
                  <span className="stars"><Star size={12} fill="currentColor" strokeWidth={0} /> {r.rating}.0</span>
                </div>
                {r.comment && <p className="small" style={{ margin: '4px 0 0' }}>{r.comment}</p>}
                <div className="tiny muted">{fmtDate(r.created_at)}</div>
              </div>
            )) : <p className="small muted">No reviews yet. Completed trips can be reviewed by customers.</p>}
          </div>
        </div>

        <aside className="sticky-side">
          <div className="card card-pad">
            <div className="price-big">{fmtZMW(v.price)} <span className="small muted" style={{ fontWeight: 600 }}>per {v.price_unit}</span></div>
            <p className="tiny muted">Quoted price confirmed by the provider when they accept your booking.</p>
            <button className="btn btn-primary btn-lg btn-block mb-1" onClick={() => (user ? setBooking(true) : nav('/login'))}>
              Request booking
            </button>
            <button className={`btn btn-block ${v.is_favorite ? 'btn-accent' : 'btn-outline'}`} onClick={toggleFav}>
              <Heart size={15} fill={v.is_favorite ? 'currentColor' : 'none'} /> {v.is_favorite ? 'Saved' : 'Save listing'}
            </button>
            <button className="btn btn-ghost btn-sm btn-block mt-1" onClick={() => (user ? setReport(true) : nav('/login'))}>
              <Flag size={13} /> Report suspicious listing
            </button>
            <hr className="divider" />
            <ul className="small muted" style={{ margin: 0, paddingLeft: 16 }}>
              <li>Free cancellation up to 24h before the trip</li>
              <li>Deposit suggested at booking</li>
              <li>Booking reference & status trail included</li>
            </ul>
          </div>
        </aside>
      </div>

      {data.others?.length > 0 && (
        <>
          <div className="section-head"><h2>More from this provider</h2></div>
          <div className="grid cols-3">{data.others.map((o) => <VehicleCard key={o.id} v={o} />)}</div>
        </>
      )}

      {/* Sticky mobile CTA — price + single primary action, always reachable */}
      <div className="cta-bar">
        <div className="price-col grow">
          <div className="price-big" style={{ fontSize: 18 }}>{fmtZMW(v.price)}<span className="tiny muted" style={{ fontWeight: 600 }}> /{v.price_unit}</span></div>
          <div className="tiny muted">{v.location_name}</div>
        </div>
        <button className="btn btn-primary btn-lg" style={{ flexShrink: 0 }} onClick={() => (user ? setBooking(true) : nav('/login'))}>
          Request booking
        </button>
      </div>

      {booking && (
        <Modal title={`Book: ${v.title}`} onClose={() => setBooking(null)}>
          <form onSubmit={submitBooking}>
            <div className="form-grid">
              <Field label="Pickup location *"><input className="input" required value={form.pickup} onChange={(e) => setForm({ ...form, pickup: e.target.value })} placeholder="e.g. Chama Township stage" /></Field>
              <Field label="Destination *"><input className="input" required value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} placeholder="e.g. Chipata Bus Station" /></Field>
              <Field label="Travel date *"><input className="input" type="date" required min={new Date().toISOString().slice(0, 10)} value={form.trip_date} onChange={(e) => setForm({ ...form, trip_date: e.target.value })} /></Field>
              <Field label="Pickup time"><input className="input" type="time" value={form.trip_time} onChange={(e) => setForm({ ...form, trip_time: e.target.value })} /></Field>
              <Field label="Passengers"><input className="input" type="number" min="1" max={v.seats || 60} value={form.passengers} onChange={(e) => setForm({ ...form, passengers: e.target.value })} /></Field>
              <Field label="Cargo / load notes"><input className="input" value={form.cargo_notes} onChange={(e) => setForm({ ...form, cargo_notes: e.target.value })} placeholder="e.g. 20 bags of maize" /></Field>
            </div>
            <Field label="Message to driver"><textarea className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Anything the driver should know…" /></Field>

            {quote && (
              <div className="card card-pad mb-2" style={{ background: 'var(--bg)', boxShadow: 'none' }}>
                <div className="row between small"><span className="muted">Trip price</span><strong>{fmtZMW(quote.base)}</strong></div>
                {quote.model === 'customer' && quote.service_fee > 0 && (
                  <div className="row between small" style={{ marginTop: 4 }}>
                    <span className="muted">MOVENTRA service fee ({quote.rate_percent}%)</span><strong>{fmtZMW(quote.service_fee)}</strong>
                  </div>
                )}
                <div className="row between bold" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--line)' }}>
                  <span>Estimated total</span><span>{fmtZMW(quote.model === 'customer' ? quote.customer_total : quote.base)}</span>
                </div>
                <p className="tiny muted" style={{ margin: '6px 0 0' }}>
                  {quote.model === 'customer'
                    ? 'The service fee covers verification, payments and support. It is shown before you confirm.'
                    : `A MOVENTRA service fee of ${fmtZMW(quote.service_fee)} is deducted from the provider's payout — you pay the trip price.`}
                </p>
              </div>
            )}

            <div className="banner banner-info mb-2"><CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span className="small">You won't be charged now. The provider confirms your booking, then you pay a suggested deposit of {fmtZMW(Math.round(v.price * (settings?.deposit_percent ?? 30) / 100))} ({settings?.deposit_percent ?? 30}%) — or the full amount in cash on completion.</span>
            </div>
            <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Sending…' : `Request booking · est. ${fmtZMW(quote && quote.model === 'customer' ? quote.customer_total : v.price)}`}</button>
          </form>
        </Modal>
      )}

      {report && (
        <Modal title="Report this listing" onClose={() => setReport(null)}>
          <form onSubmit={submitReport}>
            <Field label="What's wrong? *">
              <select className="input" name="reason" required defaultValue="">
                <option value="" disabled>Choose a reason…</option>
                <option>Fake or stolen vehicle</option>
                <option>Photos not of this vehicle</option>
                <option>Provider asks for payment outside MOVENTRA</option>
                <option>Unsafe vehicle or driver</option>
                <option>Scam — paid and received nothing</option>
                <option>Other</option>
              </select>
            </Field>
            <Field label="Details"><textarea className="input" name="details" placeholder="Describe what happened…" /></Field>
            <button className="btn btn-danger btn-block">Submit report</button>
            <p className="tiny muted mt-1">Reports are confidential and reviewed by the MOVENTRA trust & safety team.</p>
          </form>
        </Modal>
      )}
    </div>
  );
}