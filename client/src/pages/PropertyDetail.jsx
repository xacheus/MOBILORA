/* Property detail — viewings, applications, messaging, saved listings, reports. */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  MapPin, BedDouble, Bath, Heart, Flag, Phone, MessageSquare, ArrowLeft,
  CalendarDays, FileText, CheckCircle2, ShieldCheck
} from 'lucide-react';
import { api, fmtZMW, fmtDate, PROPERTY_CATEGORIES, catLabel, mediaUrl } from '../api.js';
import { useAuth, useToast } from '../store.jsx';
import { Badge, Field, Modal, Spinner, Stars, StatusPill, VerifiedBadge } from '../components/ui.jsx';
import { PropertyCard } from '../components/cards.jsx';

export default function PropertyDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [shot, setShot] = useState(0);
  const [viewing, setViewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [report, setReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [vForm, setVForm] = useState({ preferred_date: '', preferred_time: '', message: '' });
  const [aForm, setAForm] = useState({ message: '', employment: '', monthly_income: '', household: '' });

  const load = () => api.get(`/api/properties/${id}`).then(setData).catch((e) => { toast(e.message, 'err'); nav('/properties'); });
  useEffect(() => { load(); window.scrollTo(0, 0); }, [id]);

  if (!data) return <Spinner />;
  const p = data.property;
  const photos = p.photos?.length ? p.photos : [];

  const requireAuth = (fn) => async (...args) => {
    if (!user) return nav('/login');
    return fn(...args);
  };

  const toggleFav = requireAuth(async () => {
    await api.post('/api/favorites/toggle', { kind: 'property', item_id: p.id });
    load();
  });

  const messageOwner = requireAuth(async () => {
    const res = await api.post('/api/messages/conversations', { other_id: p.owner_id, subject_type: 'property', subject_id: p.id });
    nav(`/messages/${res.conversation.id}`);
  });

  const submitViewing = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api.post('/api/rentals/viewings', { property_id: p.id, ...vForm });
      setViewing(false);
      toast('Viewing request sent to the landlord.');
      load();
    } catch (err) { toast(err.message, 'err'); } finally { setBusy(false); }
  };

  const submitApplication = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api.post('/api/rentals/applications', { property_id: p.id, ...aForm });
      setApplying(false);
      toast('Rental application submitted.');
      load();
    } catch (err) { toast(err.message, 'err'); } finally { setBusy(false); }
  };

  const submitReport = async (e) => {
    e.preventDefault();
    const body = new FormData(e.target);
    try {
      await api.post('/api/complaints', { target_type: 'property', target_id: p.id, reason: body.get('reason'), details: body.get('details') });
      setReport(false);
      toast('Report submitted to our trust & safety team.');
    } catch (err) { toast(err.message, 'err'); }
  };

  return (
    <div className="wrap" style={{ paddingTop: 18 }}>
      <Link to="/properties" className="btn btn-ghost btn-sm mb-2"><ArrowLeft size={14} /> Back to properties</Link>

      <div className="gallery mb-2">
        {/* Desktop: mosaic with click-to-expand */}
        <div className={`gallery-desktop ${photos.length < 2 ? 'single' : ''}`}>
          <div className="main">{photos[shot] ? <img src={mediaUrl(photos[shot])} alt={p.title} /> : <div className="skeleton" style={{ height: '100%' }} />}</div>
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
              {photos.map((ph, i) => <img key={i} src={mediaUrl(ph)} alt={`${p.title} — photo ${i + 1}`} loading={i === 0 ? 'eager' : 'lazy'} />)}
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
            {p.is_featured && <Badge kind="featured">Featured</Badge>}
            <VerifiedBadge on={p.verified} label="Verified landlord" />
            <Badge kind="muted">{catLabel(PROPERTY_CATEGORIES, p.category)}</Badge>
            {p.status !== 'active' && <StatusPill status={p.status} />}
          </div>
          <h1 style={{ marginBottom: 6 }}>{p.title}</h1>
          <div className="row wrapx muted small mb-2" style={{ gap: 12 }}>
            <span><MapPin size={13} style={{ verticalAlign: -2 }} /> {p.address || p.town}{p.location_name ? ` · ${p.location_name}` : ''}</span>
          </div>

          {/* Key facts — answers "does it fit?" above the fold */}
          <div className="facts-bar mb-2">
            <div className="fact"><div className="k">Rent</div><div className="v">{fmtZMW(p.rent)}<span className="tiny muted"> /mo</span></div></div>
            <div className="fact"><div className="k">Type</div><div className="v">{catLabel(PROPERTY_CATEGORIES, p.category)}</div></div>
            {p.bedrooms > 0 ? <div className="fact"><div className="k">Bedrooms</div><div className="v">{p.bedrooms}</div></div> : null}
            {p.bathrooms ? <div className="fact"><div className="k">Bathrooms</div><div className="v">{p.bathrooms}</div></div> : null}
            {p.deposit > 0 ? <div className="fact"><div className="k">Deposit</div><div className="v">{fmtZMW(p.deposit)}</div></div> : null}
            {p.available_from ? <div className="fact"><div className="k">Available</div><div className="v">{fmtDate(p.available_from)}</div></div> : null}
          </div>

          {p.description && <div className="card card-pad mb-2"><h3>About this property</h3><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{p.description}</p></div>}

          {p.facilities?.length > 0 && (
            <div className="card card-pad mb-2">
              <h3>Facilities</h3>
              <div className="facility-chips">{p.facilities.map((f) => <span className="chip" key={f}>{f}</span>)}</div>
            </div>
          )}

          <div className="card card-pad mb-2">
            <div className="panel-title"><h3 style={{ margin: 0 }}>Listed by</h3><Stars value={p.rating} count={p.review_count} /></div>
            <div className="row">
              <span className="avatar" style={{ width: 44, height: 44, fontSize: 16 }}>{p.owner_name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
              <div className="grow">
                <strong>{p.owner_name}</strong>
                {p.provider?.business_name && <div className="small muted">{p.provider.business_name}</div>}
                <div className="row" style={{ gap: 6, marginTop: 3 }}>
                  <VerifiedBadge on={p.provider?.status === 'verified'} label={p.provider?.kind === 'property_agent' ? 'Verified agent' : 'Verified landlord'} />
                </div>
              </div>
            </div>
            <p className="small muted mt-1">Member since {fmtDate(p.owner?.member_since)} · responds to enquiries in-app.</p>
            <div className="row wrapx">
              <button className="btn btn-outline btn-sm" onClick={messageOwner}><MessageSquare size={14} /> Enquire</button>
              {p.owner_phone && <a className="btn btn-outline btn-sm" href={`tel:${p.owner_phone}`}><Phone size={14} /> Call</a>}
              {p.owner_phone && <a className="btn wa-btn btn-sm" href={`https://wa.me/${p.owner_phone.replace(/[^\d]/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a>}
            </div>
            {!p.contact_visible && <p className="tiny muted mt-1">Direct contact is hidden by the landlord — use in-app messaging.</p>}
          </div>
        </div>

        <aside className="sticky-side">
          <div className="card card-pad">
            <div className="price-big">{fmtZMW(p.rent)} <span className="small muted" style={{ fontWeight: 600 }}>per month</span></div>
            {p.deposit > 0 && <p className="small muted" style={{ margin: 0 }}>Deposit: {fmtZMW(p.deposit)}</p>}
            {p.my_application ? (
              <div className="banner banner-ok mb-1"><CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span className="small">Your application status: <StatusPill status={p.my_application.status} /></span>
              </div>
            ) : (
              <button className="btn btn-primary btn-lg btn-block mb-1" onClick={() => (user ? setApplying(true) : nav('/login'))}>
                Apply for this property
              </button>
            )}
            {p.my_viewing ? (
              <div className="banner banner-info mb-1"><CalendarDays size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span className="small">Viewing request {fmtDate(p.my_viewing.preferred_date)} — <StatusPill status={p.my_viewing.status} /></span>
              </div>
            ) : (
              <button className="btn btn-outline btn-block mb-1" onClick={() => (user ? setViewing(true) : nav('/login'))}>
                <CalendarDays size={15} /> Request a viewing
              </button>
            )}
            <button className={`btn btn-block ${p.is_favorite ? 'btn-accent' : 'btn-outline'}`} onClick={toggleFav}>
              <Heart size={15} fill={p.is_favorite ? 'currentColor' : 'none'} /> {p.is_favorite ? 'Saved' : 'Save listing'}
            </button>
            <button className="btn btn-ghost btn-sm btn-block mt-1" onClick={() => (user ? setReport(true) : nav('/login'))}>
              <Flag size={13} /> Report suspicious listing
            </button>
            <hr className="divider" />
            <p className="tiny muted" style={{ margin: 0 }}>
              <ShieldCheck size={12} style={{ verticalAlign: -2 }} /> Never pay a "viewing fee". Legitimate payments are
              confirmed by the provider before anything is agreed.
            </p>
          </div>
        </aside>
      </div>

      {data.others?.length > 0 && (
        <>
          <div className="section-head"><h2>More from this landlord</h2></div>
          <div className="grid cols-3">{data.others.map((o) => <PropertyCard key={o.id} p={o} />)}</div>
        </>
      )}

      {/* Sticky mobile CTA — price + single primary action, always reachable */}
      <div className="cta-bar">
        <div className="price-col grow">
          <div className="price-big" style={{ fontSize: 18 }}>{fmtZMW(p.rent)}<span className="tiny muted" style={{ fontWeight: 600 }}> /mo</span></div>
          <div className="tiny muted">{p.town || p.location_name}</div>
        </div>
        {p.my_application ? (
          <div className="small" style={{ flexShrink: 0 }}>Applied · <StatusPill status={p.my_application.status} /></div>
        ) : (
          <button className="btn btn-primary btn-lg" style={{ flexShrink: 0 }} onClick={() => (user ? setApplying(true) : nav('/login'))}>
            Apply
          </button>
        )}
      </div>

      {viewing && (
        <Modal title="Request a viewing" onClose={() => setViewing(null)}>
          <form onSubmit={submitViewing}>
            <div className="form-grid">
              <Field label="Preferred date *"><input className="input" type="date" required min={new Date().toISOString().slice(0, 10)} value={vForm.preferred_date} onChange={(e) => setVForm({ ...vForm, preferred_date: e.target.value })} /></Field>
              <Field label="Preferred time"><input className="input" type="time" value={vForm.preferred_time} onChange={(e) => setVForm({ ...vForm, preferred_time: e.target.value })} /></Field>
            </div>
            <Field label="Message"><textarea className="input" value={vForm.message} onChange={(e) => setVForm({ ...vForm, message: e.target.value })} placeholder="e.g. I can come after work…" /></Field>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
          </form>
        </Modal>
      )}

      {applying && (
        <Modal title="Rental application" onClose={() => setApplying(null)}>
          <form onSubmit={submitApplication}>
            <p className="small muted">Share enough detail for the landlord to consider you. This is free{''}.</p>
            <Field label="About you & why you want this home *">
              <textarea className="input" required value={aForm.message} onChange={(e) => setAForm({ ...aForm, message: e.target.value })} placeholder="Your situation, who will live with you, when you want to move in…" />
            </Field>
            <div className="form-grid">
              <Field label="Employment / income source"><input className="input" value={aForm.employment} onChange={(e) => setAForm({ ...aForm, employment: e.target.value })} placeholder="e.g. Teacher, trader…" /></Field>
              <Field label="Monthly income (K)"><input className="input" type="number" min="0" value={aForm.monthly_income} onChange={(e) => setAForm({ ...aForm, monthly_income: e.target.value })} /></Field>
              <Field label="People in household"><input className="input" type="number" min="1" value={aForm.household} onChange={(e) => setAForm({ ...aForm, household: e.target.value })} /></Field>
            </div>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Submitting…' : 'Submit application'}</button>
          </form>
        </Modal>
      )}

      {report && (
        <Modal title="Report this listing" onClose={() => setReport(null)}>
          <form onSubmit={submitReport}>
            <Field label="What's wrong? *">
              <select className="input" name="reason" required defaultValue="">
                <option value="" disabled>Choose a reason…</option>
                <option>Fake listing / photos stolen</option>
                <option>Landlord asks for money before viewing</option>
                <option>Property not as described</option>
                <option>Already rented but still listed</option>
                <option>Other</option>
              </select>
            </Field>
            <Field label="Details"><textarea className="input" name="details" placeholder="Describe what happened…" /></Field>
            <button className="btn btn-danger btn-block">Submit report</button>
          </form>
        </Modal>
      )}
    </div>
  );
}