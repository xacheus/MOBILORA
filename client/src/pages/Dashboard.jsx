/* Provider dashboard: overview, vehicles, bookings, earnings, reviews, subscription. */
import React, { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  Truck, Building2, Wallet, Star, Plus, Pause, Play, Trash2,
  Sparkles, CreditCard, TrendingUp, CalendarDays
} from 'lucide-react';
import { api, fmtZMW, fmtDate, VEHICLE_CATEGORIES, catLabel, mediaUrl } from '../api.js';
import { useAuth, useLoc, useToast } from '../store.jsx';
import { Badge, Empty, Field, Modal, PhotoUploader, Spinner, StatusPill } from '../components/ui.jsx';

const TABS = [
  ['overview', 'Overview'], ['vehicles', 'My vehicles'], ['bookings', 'Bookings'],
  ['jobs', 'Jobs'], ['earnings', 'Earnings'], ['payouts', 'Payouts'],
  ['reviews', 'Reviews'], ['plan', 'Subscription']
];
const TRANSPORT_TABS = ['vehicles', 'bookings', 'jobs', 'earnings', 'payouts'];

const emptyVehicle = { title: '', category: 'taxi', make: '', model: '', year: '', plate: '', seats: '', load_capacity: '', description: '', location_id: '', price: '', price_unit: 'trip' };

export default function Dashboard() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  // Tab can come from ?tab= or from the /dashboard/<tab> path segment (deep links
  // like /dashboard/vehicles?new=1 from registration keep working).
  const pathTab = location.pathname.split('/').filter(Boolean)[1];
  const tab = params.get('tab') || (TABS.some(([id]) => id === pathTab) ? pathTab : 'overview');
  const { user, refresh } = useAuth();
  const { locations } = useLoc();
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [vehicles, setVehicles] = useState(null);
  const [bookings, setBookings] = useState(null);
  const [earnings, setEarnings] = useState(null);
  const [reviews, setReviews] = useState(null);
  const [settings, setSettings] = useState(null);
  const [jobs, setJobs] = useState(null);
  const [payouts, setPayouts] = useState(null);     // { balance, payouts }
  const [payoutForm, setPayoutForm] = useState(null);
  const [edit, setEdit] = useState(null);        // vehicle object or 'new'
  const [vForm, setVForm] = useState(emptyVehicle);
  const [photos, setPhotos] = useState([]);
  const [feat, setFeat] = useState(null);        // vehicle to feature
  const [busy, setBusy] = useState(false);

  const loadAll = () => {
    api.get('/api/dashboard/summary').then(setSummary).catch(() => {});
    api.get('/api/vehicles?mine=1').then((d) => setVehicles(d.vehicles)).catch(() => setVehicles([]));
    api.get('/api/bookings?role=provider').then((d) => setBookings(d.bookings)).catch(() => setBookings([]));
    api.get('/api/dashboard/earnings').then((d) => setEarnings(d.earnings)).catch(() => setEarnings([]));
    api.get('/api/dashboard/reviews').then((d) => setReviews(d.reviews)).catch(() => setReviews([]));
    api.get('/api/public/settings').then(setSettings).catch(() => {});
    api.get('/api/assignments?me=1').then((d) => setJobs(d.assignments)).catch(() => setJobs([]));
    Promise.all([api.get('/api/finance/balance'), api.get('/api/finance/payouts')])
      .then(([b, p]) => setPayouts({ balance: b.balance, payouts: p.payouts }))
      .catch(() => setPayouts({ balance: null, payouts: [] }));
  };
  useEffect(() => { if (user) loadAll(); }, [user]);
  useEffect(() => {
    if (params.get('new') === '1' && vehicles) {
      openNew();
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });   // keep ?tab= intact
    }
  }, [params, vehicles]);

  if (!user) return <Empty title="Sign in to open your dashboard" action={<Link className="btn btn-primary" to="/login">Sign in</Link>} />;

  const openNew = () => { setVForm(emptyVehicle); setPhotos([]); setEdit('new'); };
  const openEdit = (v) => {
    setVForm({
      title: v.title, category: v.category, make: v.make || '', model: v.model || '', year: v.year || '',
      plate: v.plate || '', seats: v.seats || '', load_capacity: v.load_capacity || '', description: v.description || '',
      location_id: v.location_id, price: v.price, price_unit: v.price_unit
    });
    setPhotos(v.photos || []);
    setEdit(v);
  };

  const saveVehicle = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const body = { ...vForm, year: vForm.year ? Number(vForm.year) : null, seats: vForm.seats ? Number(vForm.seats) : null, location_id: Number(vForm.location_id), price: Number(vForm.price) };
      if (edit === 'new') {
        const res = await api.post('/api/vehicles', body);
        toast(res.vehicle.status === 'active' ? 'Listing published!' : 'Listing submitted — an admin will review it shortly.');
      } else {
        await api.patch(`/api/vehicles/${edit.id}`, body);
        toast('Listing updated.');
      }
      setEdit(null); loadAll(); refresh();
    } catch (e2) { toast(e2.message, 'err'); }
    finally { setBusy(false); }
  };

  const setStatus = async (v, status) => {
    try { await api.patch(`/api/vehicles/${v.id}`, { status }); toast('Listing updated.'); loadAll(); }
    catch (e) { toast(e.message, 'err'); }
  };
  const removeVehicle = async (v) => {
    if (!confirm(`Delete "${v.title}"?`)) return;
    try { await api.del(`/api/vehicles/${v.id}`); toast('Listing deleted.'); loadAll(); }
    catch (e) { toast(e.message, 'err'); }
  };

  const subscribe = async (plan) => {
    setBusy(true);
    try {
      const res = await api.post('/api/payments', { purpose: 'subscription', plan, method: 'mtn_momo' });
      toast(res.message);
      loadAll();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const feature = async (e) => {
    e.preventDefault(); setBusy(true);
    const weeks = Number(new FormData(e.target).get('weeks') || 1);
    try {
      const res = await api.post('/api/payments', { purpose: 'featured', related_type: 'vehicle', related_id: feat.id, weeks, method: new FormData(e.target).get('method') || 'mtn_momo' });
      toast(res.message);
      setFeat(null); loadAll();
    } catch (e2) { toast(e2.message, 'err'); }
    finally { setBusy(false); }
  };

  const isTransport = summary?.is_transport;
  const isProperty = summary?.is_property;

  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <div className="row between wrapx mb-2">
        <div>
          <h1 style={{ margin: 0, marginBottom: 2 }}>Provider dashboard</h1>
          <p className="muted small" style={{ margin: 0 }}>
            {summary?.profiles?.length
              ? summary.profiles.map((p) => p.kind.replace('_', ' ')).join(' · ')
              : 'No provider account type yet'}
          </p>
        </div>
        <div className="row">
          {!isTransport && !isProperty && (
            <Link to="/profile" className="btn btn-primary btn-sm"><Plus size={14} /> Add an account type</Link>
          )}
          {isTransport && <button className="btn btn-primary btn-sm" onClick={openNew}><Plus size={14} /> New vehicle listing</button>}
        </div>
      </div>

      {summary && !isTransport && !isProperty && (
        <div className="banner banner-info mb-2">
          You don't have a provider role yet. Add <Link to="/profile">Driver / Vehicle owner</Link> or <Link to="/profile">Landlord / Agent</Link> to start listing.
        </div>
      )}

      <div className="tabs">
        {TABS.filter(([id]) => (TRANSPORT_TABS.includes(id) ? isTransport : true))
          .map(([id, label]) => (
            <button key={id} className={tab === id ? 'on' : ''} onClick={() => setParams({ tab: id }, { replace: true })}>{label}</button>
          ))}
      </div>

      {!summary ? <Spinner /> : (
        <>
          {tab === 'overview' && (
            <div className="col" style={{ gap: 16 }}>
              <div className="grid cols-4">
                {isTransport && (
                  <>
                    <div className="stat"><div className="v">{summary.vehicles?.active ?? 0}/{summary.vehicles?.total ?? 0}</div><div className="l">Active vehicles</div></div>
                    <div className="stat"><div className="v">{(summary.upcoming || []).length}</div><div className="l">Open bookings</div></div>
                    <div className="stat"><div className="v">{fmtZMW(summary.earnings?.net ?? 0)}</div><div className="l">Net earnings</div></div>
                    <div className="stat"><div className="v">{summary.rating?.avg ? `${summary.rating.avg}★` : '—'}</div><div className="l">Rating ({summary.rating?.count ?? 0})</div></div>
                  </>
                )}
                {isProperty && (
                  <>
                    <div className="stat"><div className="v">{summary.properties?.active ?? 0}/{summary.properties?.total ?? 0}</div><div className="l">Active properties</div></div>
                    <div className="stat"><div className="v">{summary.pending_applications ?? 0}</div><div className="l">Open applications</div></div>
                    <div className="stat"><div className="v">{summary.pending_viewings ?? 0}</div><div className="l">Viewing requests</div></div>
                    <div className="stat"><div className="v">{summary.properties?.total_views ?? 0}</div><div className="l">Listing views</div></div>
                  </>
                )}
              </div>

              {isTransport && (
                <div className="card card-pad">
                  <div className="panel-title"><h3 style={{ margin: 0 }}>Upcoming trips & requests</h3>
                    <Link to="/dashboard/bookings" className="btn btn-ghost btn-sm">All bookings</Link></div>
                  {(summary.upcoming || []).length === 0 && <p className="small muted">Nothing scheduled. Share your listings to get booking requests.</p>}
                  <div className="col" style={{ gap: 8 }}>
                    {(summary.upcoming || []).map((b) => (
                      <Link key={b.id} to={`/bookings/${b.id}`} className="row between card card-pad" style={{ boxShadow: 'none', textDecoration: 'none', color: 'inherit' }}>
                        <div>
                          <div className="row" style={{ gap: 6 }}><span className="ref-code">{b.ref}</span><StatusPill status={b.status} /></div>
                          <strong className="small">{b.pickup} → {b.destination}</strong>
                          <div className="tiny muted">{b.vehicle_title} · {fmtDate(b.trip_date)} {b.trip_time || ''}</div>
                        </div>
                        <CalendarDays size={16} className="muted" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {summary.subscription && (
                <div className="banner banner-ok"><Sparkles size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span className="small">Active plan: <strong>{summary.subscription.plan}</strong> until {fmtDate(summary.subscription.expires_at)}.</span>
                </div>
              )}
            </div>
          )}

          {tab === 'vehicles' && (
            vehicles === null ? <Spinner /> : vehicles.length === 0 ? (
              <Empty icon={<Truck size={34} />} title="No vehicle listings yet"
                hint="List your first vehicle — photos, price and availability in two minutes."
                action={<button className="btn btn-primary" onClick={openNew}><Plus size={15} /> New vehicle listing</button>} />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Vehicle</th><th>Category</th><th>Price</th><th>Status</th><th>Featured</th><th /></tr></thead>
                  <tbody>
                    {vehicles.map((v) => (
                      <tr key={v.id}>
                        <td data-label="Vehicle">
                          <div className="row" style={{ gap: 8 }}>
                            {v.photos?.[0] && <img src={mediaUrl(v.photos[0])} alt="" style={{ width: 46, height: 34, objectFit: 'cover', borderRadius: 6 }} />}
                            <div>
                              <Link to={`/transport/${v.id}`}><strong className="small">{v.title}</strong></Link>
                              <div className="tiny muted">{v.location_name}</div>
                            </div>
                          </div>
                        </td>
                        <td className="small" data-label="Category">{catLabel(VEHICLE_CATEGORIES, v.category)}</td>
                        <td className="small bold" data-label="Price">{fmtZMW(v.price)}<span className="tiny muted">/{v.price_unit}</span></td>
                        <td data-label="Status"><StatusPill status={v.status} /></td>
                        <td data-label="Featured">{v.is_featured ? <Badge kind="featured">Featured</Badge> : <span className="tiny muted">—</span>}</td>
                        <td className="actions">
                          <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => openEdit(v)}>Edit</button>
                            {v.status === 'active' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus(v, 'paused')} title="Pause"><Pause size={14} /></button>}
                            {v.status === 'paused' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus(v, 'active')} title="Activate"><Play size={14} /></button>}
                            <button className="btn btn-ghost btn-sm" onClick={() => setFeat(v)} title="Feature this listing"><Sparkles size={14} /></button>
                            <button className="btn btn-ghost btn-sm" onClick={() => removeVehicle(v)} title="Delete"><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {tab === 'bookings' && (
            bookings === null ? <Spinner /> : bookings.length === 0 ? (
              <Empty icon={<CalendarDays size={34} />} title="No booking requests yet" />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Ref</th><th>Trip</th><th>Date</th><th>Customer</th><th>Price</th><th>Status</th><th /></tr></thead>
                  <tbody>
                    {bookings.map((b) => (
                      <tr key={b.id}>
                        <td data-label="Ref"><span className="ref-code">{b.ref}</span></td>
                        <td className="small" data-label="Trip">{b.pickup} → {b.destination}<div className="tiny muted">{b.vehicle?.title}</div></td>
                        <td className="small" data-label="Date">{fmtDate(b.trip_date)} {b.trip_time || ''}</td>
                        <td className="small" data-label="Customer">{b.customer?.name}</td>
                        <td className="small bold" data-label="Price">{fmtZMW(b.price)}</td>
                        <td data-label="Status"><StatusPill status={b.status} /></td>
                        <td className="actions"><Link className="btn btn-outline btn-sm" to={`/bookings/${b.id}`}>Manage</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {tab === 'jobs' && (
            jobs === null ? <Spinner /> : jobs.length === 0 ? (
              <Empty icon={<CalendarDays size={34} />} title="No jobs yet" hint="When customers book your vehicles, the assignment appears here. MOVENTRA operations can also assign jobs to you." />
            ) : (
              <div className="col" style={{ gap: 10 }}>
                {jobs.map((j) => (
                  <div key={j.id} className="card card-pad">
                    <div className="row between wrapx" style={{ gap: 8 }}>
                      <div>
                        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                          <strong className="small">{j.ref}</strong>
                          <StatusPill status={j.status} />
                          <span className="tiny muted">booking: {j.booking_status}</span>
                        </div>
                        <div className="small muted" style={{ marginTop: 4 }}>
                          {j.pickup} → {j.destination} · {j.trip_date} {j.trip_time || ''} · {j.customer_name}
                        </div>
                        <div className="tiny muted">{j.vehicle_title} · {fmtZMW(j.price)}{j.note ? ` · note: ${j.note}` : ''}</div>
                      </div>
                      <div className="row" style={{ gap: 8 }}>
                        {j.status === 'offered' && (
                          <>
                            <button className="btn btn-primary btn-sm" onClick={async () => {
                              try { await api.post(`/api/assignments/${j.id}/accept`); toast('Job accepted.'); loadAll(); }
                              catch (e) { toast(e.message, 'err'); }
                            }}>Accept</button>
                            <button className="btn btn-ghost btn-sm" onClick={async () => {
                              const reason = prompt('Why are you declining this job? (shared with operations)', '');
                              if (reason === null) return;
                              try { await api.post(`/api/assignments/${j.id}/decline`, { reason: reason || undefined }); toast('Job declined.'); loadAll(); }
                              catch (e) { toast(e.message, 'err'); }
                            }}>Decline</button>
                          </>
                        )}
                        <Link className="btn btn-ghost btn-sm" to={`/bookings/${j.booking_id}`}>Details</Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === 'payouts' && (
            payouts === null || payouts.balance === null ? <Spinner /> : (
              <div className="col" style={{ gap: 16 }}>
                <div className="grid cols-3">
                  <div className="stat"><div className="v">{fmtZMW(payouts.balance.available)}</div><div className="l">Available to withdraw</div></div>
                  <div className="stat"><div className="v">{fmtZMW(payouts.balance.open_payouts)}</div><div className="l">Pending payouts</div></div>
                  <div className="stat"><div className="v">{fmtZMW(payouts.balance.paid_out)}</div><div className="l">Paid out to date</div></div>
                </div>
                <div className="card card-pad">
                  <div className="panel-title row between">
                    <h3 style={{ margin: 0 }}><Wallet size={16} /> Payout requests</h3>
                    <button className="btn btn-primary btn-sm" onClick={() => setPayoutForm({ amount: '', method: 'airtel_momo', destination: user.phone || '' })}>
                      Request payout
                    </button>
                  </div>
                  {(payouts.payouts || []).length === 0 ? (
                    <p className="small muted" style={{ margin: '8px 0 0' }}>
                      No payouts yet. Your balance grows as completed trips settle their MOVENTRA fee. Minimum request applies.
                    </p>
                  ) : (
                    <div className="table-wrap" style={{ border: 'none' }}>
                      <table className="table">
                        <thead><tr><th>Ref</th><th>Amount</th><th>Method</th><th>Status</th><th>Requested</th><th /></tr></thead>
                        <tbody>
                          {payouts.payouts.map((p) => (
                            <tr key={p.id}>
                              <td className="small bold" data-label="Ref">{p.ref}</td>
                              <td className="small" data-label="Amount">{fmtZMW(p.amount)}</td>
                              <td className="small" data-label="Method">{p.method.replace(/_/g, ' ')}</td>
                              <td data-label="Status"><StatusPill status={p.status} /></td>
                              <td className="small muted" data-label="Requested">{fmtDate(p.created_at)}</td>
                              <td data-label="">
                                {p.status === 'requested' && (
                                  <button className="btn btn-ghost btn-sm" onClick={async () => {
                                    try { await api.post(`/api/finance/payouts/${p.id}/cancel`); toast('Payout request cancelled.'); loadAll(); }
                                    catch (e) { toast(e.message, 'err'); }
                                  }}>Cancel</button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )
          )}

          {tab === 'earnings' && (
            earnings === null ? <Spinner /> : (
              <div className="col" style={{ gap: 16 }}>
                <div className="grid cols-3">
                  <div className="stat"><div className="v">{fmtZMW(summary.earnings?.gross ?? 0)}</div><div className="l">Gross completed trips</div></div>
                  <div className="stat"><div className="v">{fmtZMW(summary.earnings?.commission ?? 0)}</div><div className="l">Platform commission</div></div>
                  <div className="stat"><div className="v">{fmtZMW(summary.earnings?.net ?? 0)}</div><div className="l">Net to you</div></div>
                </div>
                <div className="card card-pad">
                  <div className="panel-title"><h3 style={{ margin: 0 }}><TrendingUp size={16} /> Last 6 months</h3></div>
                  {earnings.length === 0 ? <p className="small muted">No completed trips yet.</p> : (
                    <div className="table-wrap" style={{ border: 'none' }}>
                      <table className="table">
                        <thead><tr><th>Month</th><th>Trips</th><th>Gross</th><th>Commission</th><th>Net</th></tr></thead>
                        <tbody>
                          {earnings.map((e) => (
                            <tr key={e.month}>
                              <td className="small" data-label="Month">{e.month}</td><td className="small" data-label="Trips">{e.trips}</td>
                              <td className="small" data-label="Gross">{fmtZMW(e.gross)}</td><td className="small" data-label="Commission">{fmtZMW(e.commission)}</td>
                              <td className="small bold" data-label="Net">{fmtZMW(e.gross - e.commission)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )
          )}

          {tab === 'reviews' && (
            reviews === null ? <Spinner /> : reviews.length === 0 ? (
              <Empty icon={<Star size={34} />} title="No reviews yet" hint="Customers review you after completed trips." />
            ) : (
              <div className="col" style={{ gap: 8 }}>
                {reviews.map((r) => (
                  <div key={r.id} className="card card-pad">
                    <div className="row between">
                      <strong className="small">{r.reviewer_name} {r.vehicle_title ? `· ${r.vehicle_title}` : ''}</strong>
                      <span className="stars"><Star size={13} fill="currentColor" strokeWidth={0} /> {r.rating}.0</span>
                    </div>
                    {r.comment && <p className="small" style={{ margin: '6px 0 0' }}>{r.comment}</p>}
                    <div className="tiny muted mt-1">{fmtDate(r.created_at)}</div>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === 'plan' && settings && (
            <div className="col" style={{ gap: 16 }}>
              {summary.subscription && (
                <div className="banner banner-ok"><Sparkles size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span className="small">Active: <strong>{summary.subscription.plan}</strong> · renews/expires {fmtDate(summary.subscription.expires_at)}.</span>
                </div>
              )}
              <div className="grid cols-4">
                {Object.entries(settings.subscriptions || {}).map(([key, cfg]) => (
                  <div className="card card-pad" key={key} style={summary.subscription?.plan === key ? { borderColor: 'var(--brand-700)' } : undefined}>
                    <h3>{cfg.label}</h3>
                    <div className="price-big" style={{ fontSize: 22 }}>{fmtZMW(cfg.price)}<span className="small muted" style={{ fontWeight: 600 }}>/mo</span></div>
                    <p className="small muted">{cfg.perks}</p>
                    <button className={`btn btn-sm btn-block ${summary.subscription?.plan === key ? 'btn-outline' : 'btn-primary'}`}
                      disabled={busy || summary.subscription?.plan === key} onClick={() => subscribe(key)}>
                      {summary.subscription?.plan === key ? 'Current plan' : 'Subscribe'}
                    </button>
                  </div>
                ))}
              </div>
              <div className="card card-pad">
                <h3><Sparkles size={16} /> Boost a listing</h3>
                <p className="small muted">Featured listings appear first in search with a gold badge. Use the ✨ button on any of your vehicles or properties.</p>
                <p className="small muted" style={{ margin: 0 }}>Featured: {fmtZMW(settings.featured_price)}/week · Promoted: {fmtZMW(settings.promoted_price)}/week.</p>
              </div>
            </div>
          )}
        </>
      )}

      {edit && (
        <Modal title={edit === 'new' ? 'New vehicle listing' : 'Edit listing'} onClose={() => setEdit(null)} wide>
          <form onSubmit={saveVehicle}>
            <div className="form-grid">
              <Field label="Title *"><input className="input" required value={vForm.title} onChange={(e) => setVForm({ ...vForm, title: e.target.value })} placeholder="e.g. Toyota HiAce — Chama to Chipata" /></Field>
              <Field label="Category *">
                <select className="input" required value={vForm.category} onChange={(e) => setVForm({ ...vForm, category: e.target.value })}>
                  {VEHICLE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </Field>
              <Field label="Make"><input className="input" value={vForm.make} onChange={(e) => setVForm({ ...vForm, make: e.target.value })} placeholder="Toyota" /></Field>
              <Field label="Model"><input className="input" value={vForm.model} onChange={(e) => setVForm({ ...vForm, model: e.target.value })} placeholder="HiAce" /></Field>
              <Field label="Year"><input className="input" type="number" min="1980" max="2030" value={vForm.year} onChange={(e) => setVForm({ ...vForm, year: e.target.value })} /></Field>
              <Field label="Number plate"><input className="input" value={vForm.plate} onChange={(e) => setVForm({ ...vForm, plate: e.target.value })} placeholder="AA 12345/ZM" /></Field>
              <Field label="Seats"><input className="input" type="number" min="1" value={vForm.seats} onChange={(e) => setVForm({ ...vForm, seats: e.target.value })} /></Field>
              <Field label="Load capacity"><input className="input" value={vForm.load_capacity} onChange={(e) => setVForm({ ...vForm, load_capacity: e.target.value })} placeholder="2 tonnes" /></Field>
              <Field label="Operating location *">
                <select className="input" required value={vForm.location_id} onChange={(e) => setVForm({ ...vForm, location_id: e.target.value })}>
                  <option value="" disabled>Choose…</option>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </Field>
              <div className="form-grid" style={{ gap: 0 }}>
                <Field label="Price (K) *"><input className="input" type="number" min="1" required value={vForm.price} onChange={(e) => setVForm({ ...vForm, price: e.target.value })} /></Field>
                <Field label="Per">
                  <select className="input" value={vForm.price_unit} onChange={(e) => setVForm({ ...vForm, price_unit: e.target.value })}>
                    <option value="trip">Trip</option><option value="day">Day</option>
                    <option value="km">km</option><option value="hour">Hour</option>
                  </select>
                </Field>
              </div>
            </div>
            <Field label="Description"><textarea className="input" value={vForm.description} onChange={(e) => setVForm({ ...vForm, description: e.target.value })} placeholder="Route, schedule, luggage space, child seats…" /></Field>
            {edit !== 'new' && (
              <Field label="Photos">
                <PhotoUploader url={`/api/vehicles/${edit.id}/photos`} photos={photos} onChange={setPhotos} />
              </Field>
            )}
            {edit === 'new' && <p className="tiny muted">Add photos right after saving — they upload against your new listing.</p>}
            <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
              {busy ? 'Saving…' : edit === 'new' ? 'Publish listing' : 'Save changes'}
            </button>
          </form>
        </Modal>
      )}

      {feat && (
        <Modal title={`Feature "${feat.title}"`} onClose={() => setFeat(null)}>
          <form onSubmit={feature}>
            <Field label="Weeks featured">
              <input className="input" type="number" min="1" max="8" name="weeks" defaultValue={1} />
            </Field>
            <Field label="Pay with">
              <select className="input" name="method" defaultValue="mtn_momo">
                <option value="mtn_momo">MTN Mobile Money</option>
                <option value="airtel_momo">Airtel Money</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="cash">Cash at MOVENTRA office</option>
              </select>
            </Field>
            <p className="tiny muted">You'll be charged {fmtZMW((settings?.featured_price ?? 250))} per week once the provider confirms the payment.</p>
            <button className="btn btn-primary btn-block" disabled={busy}>Request featuring</button>
          </form>
        </Modal>
      )}

      {payoutForm && (
        <Modal title="Request a payout" onClose={() => setPayoutForm(null)}>
          <form onSubmit={async (e) => {
            e.preventDefault(); setBusy(true);
            try {
              await api.post('/api/finance/payouts', {
                amount: payoutForm.amount !== '' ? Number(payoutForm.amount) : null,
                method: payoutForm.method,
                destination: payoutForm.destination,
              });
              toast('Payout requested — MOVENTRA finance will review it.');
              setPayoutForm(null); loadAll();
            } catch (err) { toast(err.message, 'err'); }
            finally { setBusy(false); }
          }}>
            <Field label={`Amount (K) — available: ${fmtZMW(payouts?.balance?.available ?? 0)}`}>
              <input className="input" type="number" min="0" step="0.01" placeholder={String(payouts?.balance?.available ?? '')}
                value={payoutForm.amount} onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })} />
            </Field>
            <Field label="Receive via">
              <select className="input" value={payoutForm.method} onChange={(e) => setPayoutForm({ ...payoutForm, method: e.target.value })}>
                <option value="airtel_momo">Airtel Money</option>
                <option value="mtn_momo">MTN Mobile Money</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="cash">Cash at MOVENTRA office</option>
              </select>
            </Field>
            <Field label="Phone / account number">
              <input className="input" value={payoutForm.destination} onChange={(e) => setPayoutForm({ ...payoutForm, destination: e.target.value })}
                placeholder={payoutForm.method === 'bank_transfer' ? 'Account number' : '+260…'} />
            </Field>
            <p className="tiny muted">Leave the amount empty to withdraw your full available balance. Finance reviews requests and sends the transfer, then marks it paid.</p>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending…' : 'Request payout'}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}