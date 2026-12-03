/* Administration dashboard: users, verification, listings, bookings, money,
   complaints, reviews, analytics, settings and audit log. */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck, Users, Truck, Building2, CreditCard, AlertTriangle,
  Star, Settings as SettingsIcon, ScrollText, BarChart3, FileCheck2, Ban,
  CheckCircle2, XCircle, ExternalLink, RefreshCcw, Inbox, Wallet, Activity
} from 'lucide-react';
import { api, fmtZMW, fmtDateTime, statusLabel, mediaUrl, apiUrl } from '../api.js';
import { useAuth, useToast } from '../store.jsx';
import { Empty, Field, Modal, Spinner, StatusPill } from '../components/ui.jsx';
import AssignmentsAdmin from './admin/Assignments.jsx';
import FinanceAdmin from './admin/Finance.jsx';
import ConfigChecklist from './admin/Checklist.jsx';
import RolesAdmin from './admin/Roles.jsx';

const TABS = [
  ['overview', 'Overview', BarChart3], ['users', 'Users', Users], ['verification', 'Verification', FileCheck2],
  ['listings', 'Listings', Building2], ['bookings', 'Bookings', Truck], ['payments', 'Payments', CreditCard],
  ['assignments', 'Assignments', Inbox], ['finance', 'Finance', Wallet],
  ['complaints', 'Complaints', AlertTriangle], ['reviews', 'Reviews', Star],
  ['analytics', 'Analytics', BarChart3], ['settings', 'Settings', SettingsIcon], ['audit', 'Audit log', ScrollText],
  ['checklist', 'System', Activity], ['roles', 'Roles', ShieldCheck]
];

/* Cosmetic tab gating that mirrors server permissions (the API remains the
   enforcement point). Legacy admins (admin_role null) are owners. */
const TAB_PERM = {
  users: 'users.read', verification: 'verification.read', listings: 'listings.read',
  bookings: 'bookings.read', payments: 'payments.read', assignments: 'assignments.read',
  finance: 'finance.read', complaints: 'complaints.read', reviews: null, /* reviews.moderate */
  analytics: 'analytics.read', settings: 'settings.read', audit: 'audit.read',
  checklist: 'dashboard.read', roles: '*',
};
const ROLE_PERMS = {
  operations: ['dashboard.read','users.read','users.suspend','verification.read','verification.review','listings.read','listings.review','bookings.read','assignments.read','assignments.manage','complaints.read','complaints.manage','reviews.moderate','audit.read','analytics.read','settings.read'],
  finance: ['dashboard.read','users.read','bookings.read','payments.read','payments.manage','finance.read','finance.manage','payouts.read','payouts.manage','settings.read','analytics.read','audit.read'],
  support: ['users.read','bookings.read','complaints.read','complaints.manage','assignments.read','dashboard.read'],
  viewer: ['dashboard.read','users.read','bookings.read','payments.read','finance.read','verification.read','listings.read','assignments.read','complaints.read','settings.read','analytics.read','payouts.read'],
};
function tabVisible(user, id) {
  const role = user.admin_role || 'owner';
  if (role === 'owner') return true;
  if (id === 'overview') return true;
  const perm = TAB_PERM[id];
  if (perm === undefined) return true;
  if (perm === null) return (ROLE_PERMS[role] || []).includes('reviews.moderate');
  if (perm === '*') return false;
  return (ROLE_PERMS[role] || []).includes(perm);
}

export default function Admin() {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    return TABS.some(([id]) => id === t) ? t : 'overview';
  });
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState(null);
  const [verification, setVerification] = useState(null);
  const [listings, setListings] = useState(null);
  const [bookings, setBookings] = useState(null);
  const [payments, setPayments] = useState(null);
  const [complaints, setComplaints] = useState(null);
  const [reviews, setReviews] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [settings, setSettings] = useState(null);
  const [audit, setAudit] = useState(null);
  const [listStatus, setListStatus] = useState('pending_review');
  const [payStatus, setPayStatus] = useState('awaiting_provider_confirmation');
  const [busy, setBusy] = useState(false);

  const loaders = {
    overview: () => api.get('/api/admin/overview').then((d) => setOverview(d.overview)),
    users: () => api.get('/api/admin/users').then((d) => setUsers(d.users)),
    verification: () => api.get('/api/admin/verification').then((d) => setVerification(d.profiles)),
    listings: () => api.get(`/api/admin/listings?status=${listStatus}`).then((d) => setListings(d)),
    bookings: () => api.get('/api/admin/bookings').then((d) => setBookings(d.bookings)),
    payments: () => api.get(`/api/admin/payments?status=${payStatus}`).then((d) => setPayments(d.payments)),
    complaints: () => api.get('/api/admin/complaints').then((d) => setComplaints(d.complaints)),
    reviews: () => api.get('/api/admin/reviews').then((d) => setReviews(d.reviews)),
    analytics: () => api.get('/api/admin/analytics').then((d) => setAnalytics(d)),
    settings: () => api.get('/api/admin/settings').then((d) => setSettings(d.settings)),
    audit: () => api.get('/api/admin/audit').then((d) => setAudit(d.audit))
  };

  useEffect(() => {
    if (!user?.is_admin) return;
    loaders[tab]?.().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, tab, listStatus, payStatus]);

  if (!user) return <Empty title="Sign in as an administrator" action={<Link className="btn btn-primary" to="/login">Sign in</Link>} />;
  if (!user.is_admin) return <Empty icon={<ShieldCheck size={34} />} title="Administrator access required" hint="Your account does not have admin rights." />;

  const suspend = async (u) => {
    const reason = prompt(`Suspend ${u.name}? Reason:`);
    if (reason === null) return;
    try { await api.post(`/api/admin/users/${u.id}/suspend`, { reason }); toast('User suspended.'); loaders.users(); }
    catch (e) { toast(e.message, 'err'); }
  };
  const unsuspend = async (u) => {
    try { await api.post(`/api/admin/users/${u.id}/unsuspend`); toast('User reinstated.'); loaders.users(); }
    catch (e) { toast(e.message, 'err'); }
  };
  const decideVerification = async (p, decision) => {
    const note = prompt(decision === 'verified' ? 'Optional note (shown to user):' : 'Reason for rejection:', '');
    if (note === null) return;
    try {
      await api.post(`/api/admin/verification/${p.id}`, { decision, note: note || undefined });
      toast(`Profile ${decision}.`); loaders.verification(); loaders.overview();
    } catch (e) { toast(e.message, 'err'); }
  };
  const decideListing = async (kind, id, decision) => {
    try {
      await api.post(`/api/admin/listings/${kind}/${id}`, { decision });
      toast(`Listing ${decision}d.`); loaders.listings(); loaders.overview();
    } catch (e) { toast(e.message, 'err'); }
  };
  const confirmPayment = async (p) => {
    const ref = prompt(`Record provider confirmation for ${p.ref}. Provider reference:`, `PROV-${Date.now()}`);
    if (ref === null) return;
    try { await api.post(`/api/admin/payments/${p.id}/confirm`, { provider_ref: ref }); toast('Payment confirmed (provider callback recorded).'); loaders.payments(); loaders.overview(); }
    catch (e) { toast(e.message, 'err'); }
  };
  const failPayment = async (p) => {
    const reason = prompt('Why is this payment failing?', 'Provider reported failure');
    if (reason === null) return;
    try { await api.post(`/api/admin/payments/${p.id}/fail`, { reason }); toast('Payment marked failed.'); loaders.payments(); }
    catch (e) { toast(e.message, 'err'); }
  };
  const refundPayment = async (p) => {
    const reason = prompt('Refund reason:', 'Goodwill refund');
    if (reason === null) return;
    try { await api.post(`/api/admin/payments/${p.id}/refund`, { reason }); toast('Refund issued.'); loaders.payments(); }
    catch (e) { toast(e.message, 'err'); }
  };
  const moderateReview = async (r, status) => {
    try { await api.post(`/api/admin/reviews/${r.id}/moderate`, { status }); toast(`Review ${status}.`); loaders.reviews(); }
    catch (e) { toast(e.message, 'err'); }
  };
  const resolveComplaint = async (c, status) => {
    const resolution = prompt(`Mark ${status}. Resolution note:`, '');
    if (resolution === null) return;
    try { await api.patch(`/api/admin/complaints/${c.id}`, { status, resolution: resolution || undefined }); toast('Complaint updated.'); loaders.complaints(); }
    catch (e) { toast(e.message, 'err'); }
  };

  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <div className="row between mb-2">
        <div>
          <h1 style={{ margin: 0, marginBottom: 2 }}><ShieldCheck size={22} style={{ verticalAlign: -3 }} /> Administration</h1>
          <p className="muted small" style={{ margin: 0 }}>MOVENTRA platform management · signed in as {user.name}</p>
        </div>
      </div>

      <div className="tabs">
        {TABS.filter(([id]) => tabVisible(user, id)).map(([id, label, Icon]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            <Icon size={14} style={{ verticalAlign: -2 }} /> {label}
          </button>
        ))}
      </div>

      {/* ---- Overview ---- */}
      {tab === 'overview' && (overview ? (
        <div className="col" style={{ gap: 16 }}>
          <div className="grid cols-4">
            <div className="stat"><div className="v">{overview.users}</div><div className="l">Users</div></div>
            <div className="stat"><div className="v">{overview.vehicles} / {overview.properties}</div><div className="l">Vehicles / properties</div></div>
            <div className="stat"><div className="v">{overview.bookings_total}</div><div className="l">Bookings</div></div>
            <div className="stat"><div className="v">{fmtZMW(overview.gmv_completed)}</div><div className="l">Completed GMV</div></div>
            <div className="stat"><div className="v">{fmtZMW(overview.commission_earned)}</div><div className="l">Commission earned</div></div>
            <div className="stat"><div className="v">{overview.pending_verification}</div><div className="l">Verification queue</div></div>
            <div className="stat"><div className="v">{overview.pending_listings}</div><div className="l">Listings to review</div></div>
            <div className="stat"><div className="v">{overview.open_complaints}</div><div className="l">Open complaints</div></div>
          </div>
          <div className="card card-pad">
            <h3>Bookings by status</h3>
            <div className="row wrapx" style={{ gap: 8 }}>
              {overview.bookings_by_status.map((b) => (
                <span key={b.status} className="row" style={{ gap: 5 }}><StatusPill status={b.status} /> <strong>{b.n}</strong></span>
              ))}
            </div>
            {overview.payments_awaiting > 0 && (
              <div className="banner banner-warn mt-2"><CreditCard size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span className="small">{overview.payments_awaiting} payment(s) awaiting provider confirmation — review them under <Link to="#" onClick={(e) => { e.preventDefault(); setTab('payments'); }}>Payments</Link>.</span>
              </div>
            )}
          </div>
        </div>
      ) : <Spinner />)}

      {/* ---- Users ---- */}
      {tab === 'users' && (users === null ? <Spinner /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>User</th><th>Roles</th><th>Activity</th><th>Status</th><th /></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td data-label="User">
                    <strong className="small">{u.name}{u.is_admin ? ' ★' : ''}</strong>
                    <div className="tiny muted">{u.email} · {u.phone || 'no phone'}</div>
                  </td>
                  <td data-label="Roles">
                    <div className="row wrapx" style={{ gap: 4 }}>
                      {u.profiles.map((p) => <Badge2 key={p.id} kind={p.kind} status={p.status} />)}
                      {!u.profiles.length && <span className="tiny muted">customer</span>}
                    </div>
                  </td>
                  <td className="tiny muted" data-label="Activity">
                    {u.bookings_as_customer} bookings · {u.bookings_as_provider} as provider<br />
                    {u.vehicles} vehicles · {u.properties} properties
                  </td>
                  <td data-label="Status">{u.suspended ? <StatusPill status="suspended" /> : <StatusPill status="active" />}</td>
                  <td className="actions">
                    <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                      {u.suspended
                        ? <button className="btn btn-outline btn-sm" onClick={() => unsuspend(u)}><CheckCircle2 size={13} /> Reinstate</button>
                        : u.id !== user.id && <button className="btn btn-danger btn-sm" onClick={() => suspend(u)}><Ban size={13} /> Suspend</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {/* ---- Verification ---- */}
      {tab === 'verification' && (verification === null ? <Spinner /> : verification.length === 0 ? (
        <Empty icon={<FileCheck2 size={34} />} title="Verification queue is empty" />
      ) : (
        <div className="col" style={{ gap: 10 }}>
          {verification.map((p) => (
            <div key={p.id} className="card card-pad">
              <div className="row between wrapx mb-1">
                <div>
                  <strong>{p.name}</strong>
                  <span className="tiny muted"> · {p.email} · {p.phone || 'no phone'}</span>
                  <div className="tiny muted">{p.kind.replace('_', ' ')}{p.business_name ? ` · ${p.business_name}` : ''} · NRC {p.id_number || '—'}</div>
                </div>
                <StatusPill status={p.status} />
              </div>
              {p.about && <p className="small muted">{p.about}</p>}
              {p.documents.length > 0 && (
                <div className="row wrapx mb-1" style={{ gap: 6 }}>
                  {p.documents.map((d, i) => (
                    <a key={i} className="btn btn-outline btn-sm" href={apiUrl(d.path)} target="_blank" rel="noreferrer">
                      <FileCheck2 size={13} /> {d.name} <ExternalLink size={11} />
                    </a>
                  ))}
                </div>
              )}
              {p.status === 'pending' ? (
                <div className="row">
                  <button className="btn btn-primary btn-sm" onClick={() => decideVerification(p, 'verified')}><CheckCircle2 size={14} /> Verify</button>
                  <button className="btn btn-danger btn-sm" onClick={() => decideVerification(p, 'rejected')}><XCircle size={14} /> Reject</button>
                </div>
              ) : (
                <div className="row"><button className="btn btn-outline btn-sm" onClick={() => decideVerification(p, 'verified')}>Mark verified</button></div>
              )}
            </div>
          ))}
        </div>
      ))}

      {/* ---- Listings ---- */}
      {tab === 'listings' && (
        <div className="col" style={{ gap: 16 }}>
          <div className="row" style={{ gap: 6 }}>
            {['pending_review', 'active', 'rejected', 'suspended'].map((s) => (
              <button key={s} className={`btn btn-sm ${listStatus === s ? 'btn-primary' : 'btn-outline'}`} onClick={() => setListStatus(s)}>{statusLabel(s)}</button>
            ))}
          </div>
          {listings === null ? <Spinner /> : (
            <>
              <div className="card card-pad">
                <h3>Vehicles ({listings.vehicles.length})</h3>
                {listings.vehicles.length === 0 && <p className="small muted">None.</p>}
                {listings.vehicles.map((v) => (
                  <div key={v.id} className="row between wrapx" style={{ padding: '8px 0', borderBottom: '1px solid var(--line-soft)' }}>
                    <div className="row" style={{ gap: 8 }}>
                      {v.photos?.[0] && <img src={mediaUrl(v.photos[0])} alt="" style={{ width: 44, height: 32, objectFit: 'cover', borderRadius: 6 }} />}
                      <div>
                        <Link to={`/transport/${v.id}`}><strong className="small">{v.title}</strong></Link>
                        <div className="tiny muted">{v.owner_name} · {v.location_name} · {fmtZMW(v.price)}</div>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      <StatusPill status={v.status} />
                      {v.status === 'pending_review' && <>
                        <button className="btn btn-primary btn-sm" onClick={() => decideListing('vehicle', v.id, 'approve')}>Approve</button>
                        <button className="btn btn-danger btn-sm" onClick={() => decideListing('vehicle', v.id, 'reject')}>Reject</button>
                      </>}
                      {v.status === 'active' && <button className="btn btn-danger btn-sm" onClick={() => decideListing('vehicle', v.id, 'suspend')}>Suspend</button>}
                      {v.status === 'suspended' && <button className="btn btn-outline btn-sm" onClick={() => decideListing('vehicle', v.id, 'activate')}>Unsuspend</button>}
                      {v.status === 'rejected' && <button className="btn btn-outline btn-sm" onClick={() => decideListing('vehicle', v.id, 'activate')}>Re-activate</button>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="card card-pad">
                <h3>Properties ({listings.properties.length})</h3>
                {listings.properties.length === 0 && <p className="small muted">None.</p>}
                {listings.properties.map((p) => (
                  <div key={p.id} className="row between wrapx" style={{ padding: '8px 0', borderBottom: '1px solid var(--line-soft)' }}>
                    <div className="row" style={{ gap: 8 }}>
                      {p.photos?.[0] && <img src={mediaUrl(p.photos[0])} alt="" style={{ width: 44, height: 32, objectFit: 'cover', borderRadius: 6 }} />}
                      <div>
                        <Link to={`/properties/${p.id}`}><strong className="small">{p.title}</strong></Link>
                        <div className="tiny muted">{p.owner_name} · {p.town || p.location_name} · {fmtZMW(p.rent)}/mo</div>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      <StatusPill status={p.status} />
                      {p.status === 'pending_review' && <>
                        <button className="btn btn-primary btn-sm" onClick={() => decideListing('property', p.id, 'approve')}>Approve</button>
                        <button className="btn btn-danger btn-sm" onClick={() => decideListing('property', p.id, 'reject')}>Reject</button>
                      </>}
                      {p.status === 'active' && <button className="btn btn-danger btn-sm" onClick={() => decideListing('property', p.id, 'suspend')}>Suspend</button>}
                      {p.status === 'suspended' && <button className="btn btn-outline btn-sm" onClick={() => decideListing('property', p.id, 'activate')}>Unsuspend</button>}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ---- Bookings ---- */}
      {tab === 'bookings' && (bookings === null ? <Spinner /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Ref</th><th>Trip</th><th>Vehicle</th><th>Customer → Provider</th><th>Price</th><th>Status</th></tr></thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td data-label="Ref"><Link to={`/bookings/${b.id}`}><span className="ref-code">{b.ref}</span></Link></td>
                  <td className="small" data-label="Trip">{b.pickup} → {b.destination}<div className="tiny muted">{b.trip_date}</div></td>
                  <td className="small" data-label="Vehicle">{b.vehicle_title}</td>
                  <td className="small" data-label="Customer → Provider">{b.customer_name} → {b.provider_name}</td>
                  <td className="small bold" data-label="Price">{fmtZMW(b.price)}</td>
                  <td data-label="Status"><StatusPill status={b.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {/* ---- Payments ---- */}
      {tab === 'payments' && (
        <div className="col" style={{ gap: 12 }}>
          <div className="row wrapx" style={{ gap: 6 }}>
            {['awaiting_provider_confirmation', 'confirmed', 'failed', 'refunded'].map((s) => (
              <button key={s} className={`btn btn-sm ${payStatus === s ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPayStatus(s)}>{statusLabel(s)}</button>
            ))}
          </div>
          {payments === null ? <Spinner /> : payments.length === 0 ? (
            <Empty icon={<CreditCard size={34} />} title="No payments in this state" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Ref</th><th>Purpose</th><th>Payer → Payee</th><th>Method</th><th>Amount</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td data-label="Ref"><span className="ref-code">{p.ref}</span><div className="tiny muted">{fmtDateTime(p.created_at)}</div></td>
                      <td className="small" data-label="Purpose">{statusLabel(p.purpose)}{p.note ? <div className="tiny muted">{p.note}</div> : null}</td>
                      <td className="small" data-label="Payer → Payee">{p.payer_name} → {p.payee_name || 'platform'}</td>
                      <td className="small" data-label="Method">{p.method.replace('_', ' ')}</td>
                      <td className="small bold" data-label="Amount">{fmtZMW(p.amount)}</td>
                      <td data-label="Status"><StatusPill status={p.status} />{p.provider_ref ? <div className="tiny muted">{p.provider_ref}</div> : null}</td>
                      <td className="actions">
                        <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                          {p.status === 'awaiting_provider_confirmation' && <>
                            <button className="btn btn-primary btn-sm" onClick={() => confirmPayment(p)}><RefreshCcw size={13} /> Provider confirmed</button>
                            <button className="btn btn-danger btn-sm" onClick={() => failPayment(p)}>Fail</button>
                          </>}
                          {p.status === 'confirmed' && <button className="btn btn-outline btn-sm" onClick={() => refundPayment(p)}>Refund</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="tiny muted">"Provider confirmed" records the payment-provider callback (webhook in production). MOVENTRA never auto-confirms payments.</p>
        </div>
      )}

      {/* ---- Complaints ---- */}
      {tab === 'complaints' && (complaints === null ? <Spinner /> : complaints.length === 0 ? (
        <Empty icon={<AlertTriangle size={34} />} title="No complaints" />
      ) : (
        <div className="col" style={{ gap: 8 }}>
          {complaints.map((c) => (
            <div key={c.id} className="card card-pad">
              <div className="row between wrapx mb-1">
                <strong className="small">#{c.id} · {c.reason}</strong>
                <StatusPill status={c.status} />
              </div>
              <div className="tiny muted mb-1">Reported by {c.reporter_name} about {c.target_type} {c.target_name ? `(${c.target_name})` : `#${c.target_id}`} · {fmtDateTime(c.created_at)}</div>
              {c.details && <p className="small" style={{ margin: 0 }}>"{c.details}"</p>}
              {c.resolution && <div className="small" style={{ color: 'var(--brand-700)' }}>Resolution: {c.resolution}</div>}
              {['open', 'in_review'].includes(c.status) && (
                <div className="row mt-1" style={{ gap: 6 }}>
                  <button className="btn btn-outline btn-sm" onClick={() => resolveComplaint(c, 'in_review')}>Mark in review</button>
                  <button className="btn btn-primary btn-sm" onClick={() => resolveComplaint(c, 'resolved')}>Resolve</button>
                  <button className="btn btn-danger btn-sm" onClick={() => resolveComplaint(c, 'dismissed')}>Dismiss</button>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}

      {/* ---- Reviews ---- */}
      {tab === 'reviews' && (reviews === null ? <Spinner /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Reviewer</th><th>Reviewee</th><th>Rating</th><th>Comment</th><th>Status</th><th /></tr></thead>
            <tbody>
              {reviews.map((r) => (
                <tr key={r.id}>
                  <td className="small" data-label="Reviewer">{r.reviewer_name}</td>
                  <td className="small" data-label="Reviewee">{r.reviewee_name}</td>
                  <td className="small" data-label="Rating">{'★'.repeat(r.rating)}</td>
                  <td className="small" data-label="Comment" style={{ maxWidth: 260 }}>{r.comment}</td>
                  <td data-label="Status"><StatusPill status={r.status} /></td>
                  <td className="actions">{r.status === 'published'
                    ? <button className="btn btn-danger btn-sm" onClick={() => moderateReview(r, 'hidden')}>Hide</button>
                    : <button className="btn btn-outline btn-sm" onClick={() => moderateReview(r, 'published')}>Publish</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {/* ---- Analytics ---- */}
      {tab === 'analytics' && (analytics ? (
        <div className="col" style={{ gap: 16 }}>
          <div className="grid cols-2">
            <div className="card card-pad">
              <h3>Revenue by source (confirmed)</h3>
              {analytics.revenueBySource.map((r) => (
                <div key={r.source} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--line-soft)' }}>
                  <span className="small">{r.source}</span><strong className="small">{fmtZMW(r.v)}</strong>
                </div>
              ))}
            </div>
            <div className="card card-pad">
              <h3>Bookings per month</h3>
              {analytics.bookingsByMonth.length === 0 && <p className="small muted">No data yet.</p>}
              {analytics.bookingsByMonth.map((b) => (
                <div key={b.m} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--line-soft)' }}>
                  <span className="small">{b.m}</span>
                  <span className="small">{b.n} bookings · {fmtZMW(b.completed_value)} completed</span>
                </div>
              ))}
            </div>
            <div className="card card-pad">
              <h3>Top providers</h3>
              {analytics.topProviders.map((p) => (
                <div key={p.id} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--line-soft)' }}>
                  <span className="small">{p.name}</span>
                  <span className="small">{p.trips} trips · {fmtZMW(p.gross)}</span>
                </div>
              ))}
            </div>
            <div className="card card-pad">
              <h3>Listings by location</h3>
              {analytics.byLocation.map((l) => (
                <div key={l.name} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--line-soft)' }}>
                  <span className="small">{l.name}</span>
                  <span className="small">{l.vehicles} vehicles · {l.properties} properties</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : <Spinner />)}

      {/* ---- Settings ---- */}
      {tab === 'assignments' && <AssignmentsAdmin />}
      {tab === 'finance' && <FinanceAdmin />}
      {tab === 'checklist' && <ConfigChecklist />}
      {tab === 'roles' && <RolesAdmin />}

      {tab === 'settings' && (settings ? <AdminSettings settings={settings} setSettings={setSettings} toast={toast} /> : <Spinner />)}

      {/* ---- Audit ---- */}
      {tab === 'audit' && (audit === null ? <Spinner /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.id}>
                  <td className="tiny muted" data-label="When">{fmtDateTime(a.created_at)}</td>
                  <td className="small" data-label="Actor">{a.actor_name || 'system'}</td>
                  <td className="small" data-label="Action">{a.action}</td>
                  <td className="tiny muted" data-label="Entity">{a.entity_type}{a.entity_id ? ` #${a.entity_id}` : ''}</td>
                  <td className="tiny muted" data-label="Details" style={{ maxWidth: 320, overflowWrap: 'anywhere' }}>{a.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

const Badge2 = ({ kind, status }) => (
  <span className={`badge ${status === 'verified' ? 'badge-verified' : 'badge-muted'}`}>{kind.replace('_', ' ')}</span>
);

function AdminSettings({ settings, setSettings, toast }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (settings && !form) setForm(JSON.parse(JSON.stringify(settings))); }, [settings, form]);
  if (!form) return null;

  const set = (path, value) => {
    setForm((f) => {
      const next = JSON.parse(JSON.stringify(f));
      const keys = path.split('.');
      let cur = next;
      for (const k of keys.slice(0, -1)) cur = cur[k];
      cur[keys[keys.length - 1]] = value;
      return next;
    });
  };

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const res = await api.put('/api/admin/settings', form);
      setSettings(res.settings);
      toast('Settings saved.');
    } catch (e2) { toast(e2.message, 'err'); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} className="col" style={{ gap: 16, maxWidth: 860 }}>
      <div className="card card-pad">
        <h3>Commission & fees</h3>
        <div className="form-grid">
          <Field label="Fee model" hint="Customer: fee added on top of the provider's price. Provider: fee deducted from the provider's payout.">
            <select className="input" value={form.fee_model || 'customer'} onChange={(e) => set('fee_model', e.target.value)}>
              <option value="customer">Added to customer total</option>
              <option value="provider">Deducted from provider payout</option>
            </select>
          </Field>
          <Field label="Base commission (%)" hint="Per-category overrides in commission_overrides take precedence."><input className="input" type="number" min="0" max="50" step="0.5" value={form.commission_percent} onChange={(e) => set('commission_percent', Number(e.target.value))} /></Field>
          <Field label="Fixed service fee (K, 0 = off)" hint="When > 0 this replaces the percentage."><input className="input" type="number" min="0" step="0.5" value={form.fixed_service_fee ?? 0} onChange={(e) => set('fixed_service_fee', Number(e.target.value))} /></Field>
          <Field label="Min / max service fee (K, 0 = off)">
            <div className="row" style={{ gap: 8 }}>
              <input className="input" type="number" min="0" placeholder="min" value={form.min_service_fee ?? 0} onChange={(e) => set('min_service_fee', Number(e.target.value))} />
              <input className="input" type="number" min="0" placeholder="max" value={form.max_service_fee ?? 0} onChange={(e) => set('max_service_fee', Number(e.target.value))} />
            </div>
          </Field>
          <Field label="Suggested deposit (%)"><input className="input" type="number" min="0" max="100" value={form.deposit_percent} onChange={(e) => set('deposit_percent', Number(e.target.value))} /></Field>
          <Field label="Free cancellation window (hours)"><input className="input" type="number" min="0" value={form.cancellation_free_hours} onChange={(e) => set('cancellation_free_hours', Number(e.target.value))} /></Field>
          <Field label="Late cancellation fee (%)"><input className="input" type="number" min="0" max="100" value={form.late_cancel_fee_percent} onChange={(e) => set('late_cancel_fee_percent', Number(e.target.value))} /></Field>
          <Field label="Featured listing price (K/week)"><input className="input" type="number" min="0" value={form.featured_price} onChange={(e) => set('featured_price', Number(e.target.value))} /></Field>
          <Field label="Promoted listing price (K/week)"><input className="input" type="number" min="0" value={form.promoted_price} onChange={(e) => set('promoted_price', Number(e.target.value))} /></Field>
        </div>
      </div>

      <div className="card card-pad">
        <h3>Provider payouts</h3>
        <div className="form-grid">
          <Field label="Payout schedule">
            <select className="input" value={form.payout_schedule || 'weekly'} onChange={(e) => set('payout_schedule', e.target.value)}>
              <option value="weekly">Weekly</option>
              <option value="fortnightly">Fortnightly</option>
              <option value="monthly">Monthly</option>
            </select>
          </Field>
          <Field label="Minimum payout (K)"><input className="input" type="number" min="0" value={form.payout_min_amount ?? 50} onChange={(e) => set('payout_min_amount', Number(e.target.value))} /></Field>
        </div>
        <p className="tiny muted">Commission changes apply to new bookings only — existing bookings keep the fee snapshotted when they were made.</p>
      </div>

      <div className="card card-pad">
        <h3>Subscriptions</h3>
        <div className="form-grid">
          {Object.entries(form.subscriptions || {}).map(([key, cfg]) => (
            <Field key={key} label={`${cfg.label} (K/month)`}>
              <input className="input" type="number" min="0" value={cfg.price}
                onChange={(e) => set(`subscriptions.${key}.price`, Number(e.target.value))} />
            </Field>
          ))}
        </div>
      </div>

      <div className="card card-pad">
        <h3>Payment providers</h3>
        <p className="tiny muted">A provider only becomes selectable in checkout after its credentials are approved. Card & Airtel stay off until then.</p>
        {Object.entries(form.payment_methods || {}).map(([key, cfg]) => (
          <div key={key} className="row between wrapx" style={{ padding: '7px 0', borderBottom: '1px solid var(--line-soft)' }}>
            <span className="small bold">{cfg.label}</span>
            <div className="row" style={{ gap: 14 }}>
              <label className="checkbox-row" style={{ margin: 0 }}>
                <input type="checkbox" checked={!!cfg.enabled} onChange={(e) => set(`payment_methods.${key}.enabled`, e.target.checked)} /> Enabled
              </label>
              <label className="checkbox-row" style={{ margin: 0 }}>
                <input type="checkbox" checked={!!cfg.credentials_approved} onChange={(e) => set(`payment_methods.${key}.credentials_approved`, e.target.checked)} /> Credentials approved
              </label>
            </div>
          </div>
        ))}
      </div>

      <div className="card card-pad">
        <h3>Platform policy</h3>
        <label className="checkbox-row">
          <input type="checkbox" checked={!!form.auto_approve_listings} onChange={(e) => set('auto_approve_listings', e.target.checked)} />
          Auto-approve new listings (otherwise admins review every listing)
        </label>
        <label className="checkbox-row">
          <input type="checkbox" checked={!!form.allow_rental_application_fee} onChange={(e) => set('allow_rental_application_fee', e.target.checked)} />
          Allow rental application fees (only where legally permitted)
        </label>
        {form.allow_rental_application_fee && (
          <Field label="Application fee (K)">
            <input className="input" type="number" min="0" value={form.application_fee_amount} onChange={(e) => set('application_fee_amount', Number(e.target.value))} />
          </Field>
        )}
        <label className="checkbox-row">
          <input type="checkbox" checked={!!form.allow_registration} onChange={(e) => set('allow_registration', e.target.checked)} />
          Open registration for new accounts
        </label>
        <label className="checkbox-row">
          <input type="checkbox" checked={!!form.maintenance_mode} onChange={(e) => set('maintenance_mode', e.target.checked)} />
          Maintenance mode banner
        </label>
        <Field label="Launch market"><input className="input" value={form.launch_location} onChange={(e) => set('launch_location', e.target.value)} /></Field>
      </div>

      <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'Saving…' : 'Save all settings'}</button>
    </form>
  );
}