/* Landlord / agent dashboard: properties, applications, viewings. */
import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, Plus, Pause, Play, Trash2, Sparkles, Eye, CalendarDays, FileText } from 'lucide-react';
import { api, fmtZMW, fmtDate, PROPERTY_CATEGORIES, catLabel, mediaUrl } from '../api.js';
import { useAuth, useLoc, useToast } from '../store.jsx';
import { Badge, Empty, Field, Modal, PhotoUploader, Spinner, StatusPill } from '../components/ui.jsx';

const TABS = [['overview', 'Overview'], ['properties', 'My properties'], ['applications', 'Applications'], ['viewings', 'Viewings']];
const emptyProp = { title: '', category: 'two_bedroom', description: '', rent: '', deposit: '', location_id: '', town: '', address: '', bedrooms: 0, bathrooms: '', facilities: [], available_from: '', contact_visible: 1 };

export default function Landlord() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const { user, refresh } = useAuth();
  const { locations } = useLoc();
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [props, setProps] = useState(null);
  const [apps, setApps] = useState(null);
  const [viewings, setViewings] = useState(null);
  const [facilities, setFacilities] = useState([]);
  const [edit, setEdit] = useState(null);
  const [pForm, setPForm] = useState(emptyProp);
  const [photos, setPhotos] = useState([]);
  const [feat, setFeat] = useState(null);
  const [busy, setBusy] = useState(false);
  const [appNote, setAppNote] = useState(null);

  const loadAll = () => {
    api.get('/api/dashboard/summary').then(setSummary).catch(() => {});
    api.get('/api/properties?mine=1').then((d) => setProps(d.properties)).catch(() => setProps([]));
    api.get('/api/rentals/applications').then((d) => setApps(d.applications)).catch(() => setApps([]));
    api.get('/api/rentals/viewings').then((d) => setViewings(d.viewings)).catch(() => setViewings([]));
    api.get('/api/properties/facilities').then((d) => setFacilities(d.facilities)).catch(() => {});
  };
  useEffect(() => { if (user) loadAll(); }, [user]);
  useEffect(() => {
    if (params.get('new') === '1' && props) {
      openNew();
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });   // keep ?tab= intact
    }
  }, [params, props]);

  if (!user) return <Empty title="Sign in to open your landlord dashboard" action={<Link className="btn btn-primary" to="/login">Sign in</Link>} />;

  const openNew = () => { setPForm(emptyProp); setPhotos([]); setEdit('new'); };
  const openEdit = (p) => {
    setPForm({
      title: p.title, category: p.category, description: p.description || '', rent: p.rent, deposit: p.deposit || '',
      location_id: p.location_id, town: p.town || '', address: p.address || '', bedrooms: p.bedrooms || 0,
      bathrooms: p.bathrooms || '', facilities: p.facilities || [], available_from: p.available_from || '',
      contact_visible: p.contact_visible
    });
    setPhotos(p.photos || []);
    setEdit(p);
  };

  const saveProp = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const body = {
        ...pForm, rent: Number(pForm.rent), deposit: Number(pForm.deposit) || 0,
        location_id: Number(pForm.location_id), bedrooms: Number(pForm.bedrooms) || 0,
        bathrooms: pForm.bathrooms ? Number(pForm.bathrooms) : null, contact_visible: pForm.contact_visible ? 1 : 0
      };
      if (edit === 'new') {
        const res = await api.post('/api/properties', body);
        toast(res.property.status === 'active' ? 'Property published!' : 'Property submitted for admin review.');
      } else {
        await api.patch(`/api/properties/${edit.id}`, body);
        toast('Property updated.');
      }
      setEdit(null); loadAll(); refresh();
    } catch (e2) { toast(e2.message, 'err'); }
    finally { setBusy(false); }
  };

  const setStatus = async (p, status) => {
    try { await api.patch(`/api/properties/${p.id}`, { status }); toast('Updated.'); loadAll(); }
    catch (e) { toast(e.message, 'err'); }
  };
  const removeProp = async (p) => {
    if (!confirm(`Delete "${p.title}"?`)) return;
    try { await api.del(`/api/properties/${p.id}`); toast('Deleted.'); loadAll(); }
    catch (e) { toast(e.message, 'err'); }
  };

  const decideApp = async (a, status) => {
    try {
      await api.patch(`/api/rentals/applications/${a.id}`, { status, landlord_note: status === 'approved' ? 'Please contact to sign the agreement.' : undefined });
      toast(`Application ${status.replace('_', ' ')}.`);
      loadAll();
    } catch (e) { toast(e.message, 'err'); }
  };
  const decideViewing = async (v, status) => {
    try {
      await api.patch(`/api/rentals/viewings/${v.id}`, { status });
      toast(`Viewing ${status}.`);
      loadAll();
    } catch (e) { toast(e.message, 'err'); }
  };

  const feature = async (e) => {
    e.preventDefault(); setBusy(true);
    const fd = new FormData(e.target);
    try {
      const res = await api.post('/api/payments', { purpose: 'featured', related_type: 'property', related_id: feat.id, weeks: Number(fd.get('weeks') || 1), method: fd.get('method') });
      toast(res.message);
      setFeat(null); loadAll();
    } catch (e2) { toast(e2.message, 'err'); }
    finally { setBusy(false); }
  };

  const toggleFacility = (f) => {
    setPForm((p) => ({
      ...p,
      facilities: p.facilities.includes(f) ? p.facilities.filter((x) => x !== f) : [...p.facilities, f]
    }));
  };

  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <div className="row between wrapx mb-2">
        <div>
          <h1 style={{ margin: 0, marginBottom: 2 }}>Landlord dashboard</h1>
          <p className="muted small" style={{ margin: 0 }}>Manage listings, applications and viewings</p>
        </div>
        <button className="btn btn-primary btn-sm" onClick={openNew}><Plus size={14} /> New property</button>
      </div>

      <div className="tabs">
        {TABS.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setParams({ tab: id }, { replace: true })}>{label}</button>
        ))}
      </div>

      {!summary ? <Spinner /> : (
        <>
          {tab === 'overview' && (
            <div className="col" style={{ gap: 16 }}>
              <div className="grid cols-4">
                <div className="stat"><div className="v">{summary.properties?.active ?? 0}/{summary.properties?.total ?? 0}</div><div className="l">Active / total</div></div>
                <div className="stat"><div className="v">{fmtZMW(summary.properties?.monthly_rent_book ?? 0)}</div><div className="l">Monthly rent book</div></div>
                <div className="stat"><div className="v">{summary.pending_applications ?? 0}</div><div className="l">Open applications</div></div>
                <div className="stat"><div className="v">{summary.properties?.total_views ?? 0}</div><div className="l">Total views</div></div>
              </div>
              <div className="card card-pad">
                <div className="panel-title"><h3 style={{ margin: 0 }}>Most viewed</h3></div>
                {(summary.top_properties || []).length === 0 && <p className="small muted">No views yet.</p>}
                <div className="col" style={{ gap: 6 }}>
                  {(summary.top_properties || []).map((p) => (
                    <div key={p.id} className="row between small">
                      <Link to={`/properties/${p.id}`}>{p.title}</Link>
                      <span className="muted"><Eye size={12} style={{ verticalAlign: -2 }} /> {p.views} · {fmtZMW(p.rent)}/mo</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'properties' && (
            props === null ? <Spinner /> : props.length === 0 ? (
              <Empty icon={<Building2 size={34} />} title="No properties listed yet"
                action={<button className="btn btn-primary" onClick={openNew}><Plus size={15} /> New property</button>} />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Property</th><th>Type</th><th>Rent</th><th>Views</th><th>Status</th><th /></tr></thead>
                  <tbody>
                    {props.map((p) => (
                      <tr key={p.id}>
                        <td data-label="Property">
                          <div className="row" style={{ gap: 8 }}>
                            {p.photos?.[0] && <img src={mediaUrl(p.photos[0])} alt="" style={{ width: 46, height: 34, objectFit: 'cover', borderRadius: 6 }} />}
                            <div>
                              <Link to={`/properties/${p.id}`}><strong className="small">{p.title}</strong></Link>
                              <div className="tiny muted">{p.town || p.location_name}</div>
                            </div>
                          </div>
                        </td>
                        <td className="small" data-label="Type">{catLabel(PROPERTY_CATEGORIES, p.category)}</td>
                        <td className="small bold" data-label="Rent">{fmtZMW(p.rent)}<span className="tiny muted">/mo</span></td>
                        <td className="small" data-label="Views">{p.views}</td>
                        <td data-label="Status"><StatusPill status={p.status} /></td>
                        <td className="actions">
                          <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => openEdit(p)}>Edit</button>
                            {p.status === 'active' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus(p, 'paused')} title="Pause"><Pause size={14} /></button>}
                            {p.status === 'paused' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus(p, 'active')} title="Activate"><Play size={14} /></button>}
                            {p.status === 'active' && <button className="btn btn-ghost btn-sm" onClick={() => setStatus(p, 'rented')} title="Mark rented">Rented</button>}
                            <button className="btn btn-ghost btn-sm" onClick={() => setFeat(p)} title="Feature"><Sparkles size={14} /></button>
                            <button className="btn btn-ghost btn-sm" onClick={() => removeProp(p)} title="Delete"><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {tab === 'applications' && (
            apps === null ? <Spinner /> : apps.length === 0 ? (
              <Empty icon={<FileText size={34} />} title="No rental applications yet" />
            ) : (
              <div className="col" style={{ gap: 8 }}>
                {apps.map((a) => (
                  <div key={a.id} className="card card-pad">
                    <div className="row between wrapx mb-1">
                      <div>
                        <strong className="small">{a.applicant_name}</strong>
                        <span className="tiny muted"> · {a.applicant_phone || 'no phone'}</span>
                        <div className="tiny muted">for <Link to={`/properties/${a.property_id}`}>{a.property_title}</Link> · {fmtZMW(a.rent)}/mo</div>
                      </div>
                      <StatusPill status={a.status} />
                    </div>
                    {a.message && <p className="small" style={{ margin: '0 0 6px' }}>"{a.message}"</p>}
                    <div className="tiny muted mb-1">
                      {a.employment && <>Work: {a.employment} · </>}
                      {a.monthly_income && <>Income: {fmtZMW(a.monthly_income)}/mo · </>}
                      {a.household && <>Household: {a.household} · </>}
                      Applied {fmtDate(a.created_at)}
                    </div>
                    {a.landlord_note && <div className="tiny" style={{ color: 'var(--brand-700)' }}>Your note: {a.landlord_note}</div>}
                    {!['approved', 'rejected'].includes(a.status) && (
                      <div className="row wrapx mt-1">
                        <button className="btn btn-primary btn-sm" onClick={() => decideApp(a, 'approved')}>Approve</button>
                        <button className="btn btn-outline btn-sm" onClick={() => decideApp(a, 'under_review')}>Mark under review</button>
                        <button className="btn btn-danger btn-sm" onClick={() => decideApp(a, 'rejected')}>Reject</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          )}

          {tab === 'viewings' && (
            viewings === null ? <Spinner /> : viewings.length === 0 ? (
              <Empty icon={<CalendarDays size={34} />} title="No viewing requests yet" />
            ) : (
              <div className="col" style={{ gap: 8 }}>
                {viewings.map((v) => (
                  <div key={v.id} className="card card-pad">
                    <div className="row between wrapx mb-1">
                      <div>
                        <strong className="small">{v.requester_name}</strong>
                        <div className="tiny muted">wants to view <Link to={`/properties/${v.property_id}`}>{v.property_title}</Link></div>
                      </div>
                      <StatusPill status={v.status} />
                    </div>
                    <div className="small"><CalendarDays size={13} style={{ verticalAlign: -2 }} /> {fmtDate(v.preferred_date)} {v.preferred_time || ''}</div>
                    {v.message && <p className="small muted" style={{ margin: '4px 0 0' }}>"{v.message}"</p>}
                    {!['completed', 'declined'].includes(v.status) && (
                      <div className="row wrapx mt-1">
                        <button className="btn btn-primary btn-sm" onClick={() => decideViewing(v, 'confirmed')}>Confirm</button>
                        <button className="btn btn-outline btn-sm" onClick={() => decideViewing(v, 'completed')}>Mark viewed</button>
                        <button className="btn btn-danger btn-sm" onClick={() => decideViewing(v, 'declined')}>Decline</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          )}
        </>
      )}

      {edit && (
        <Modal title={edit === 'new' ? 'New property listing' : 'Edit property'} onClose={() => setEdit(null)} wide>
          <form onSubmit={saveProp}>
            <div className="form-grid">
              <Field label="Title *"><input className="input" required value={pForm.title} onChange={(e) => setPForm({ ...pForm, title: e.target.value })} placeholder="e.g. 2-bedroom house near Chama Boma" /></Field>
              <Field label="Property type *">
                <select className="input" required value={pForm.category} onChange={(e) => setPForm({ ...pForm, category: e.target.value })}>
                  {PROPERTY_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </Field>
              <Field label="Monthly rent (K) *"><input className="input" type="number" min="1" required value={pForm.rent} onChange={(e) => setPForm({ ...pForm, rent: e.target.value })} /></Field>
              <Field label="Deposit (K)"><input className="input" type="number" min="0" value={pForm.deposit} onChange={(e) => setPForm({ ...pForm, deposit: e.target.value })} /></Field>
              <Field label="Location *">
                <select className="input" required value={pForm.location_id} onChange={(e) => setPForm({ ...pForm, location_id: e.target.value })}>
                  <option value="" disabled>Choose…</option>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </Field>
              <Field label="Town / area"><input className="input" value={pForm.town} onChange={(e) => setPForm({ ...pForm, town: e.target.value })} /></Field>
              <Field label="Street address"><input className="input" value={pForm.address} onChange={(e) => setPForm({ ...pForm, address: e.target.value })} /></Field>
              <Field label="Available from"><input className="input" type="date" value={pForm.available_from} onChange={(e) => setPForm({ ...pForm, available_from: e.target.value })} /></Field>
              <Field label="Bedrooms"><input className="input" type="number" min="0" value={pForm.bedrooms} onChange={(e) => setPForm({ ...pForm, bedrooms: e.target.value })} /></Field>
              <Field label="Bathrooms"><input className="input" type="number" min="0" value={pForm.bathrooms} onChange={(e) => setPForm({ ...pForm, bathrooms: e.target.value })} /></Field>
            </div>
            <Field label="Description"><textarea className="input" value={pForm.description} onChange={(e) => setPForm({ ...pForm, description: e.target.value })} placeholder="Water, security, transport, neighbourhood…" /></Field>
            <Field label="Facilities">
              <div className="facility-chips">
                {facilities.map((f) => (
                  <button type="button" key={f} className="chip" style={pForm.facilities.includes(f) ? { background: 'var(--brand-800)', color: '#fff', borderColor: 'var(--brand-800)' } : {}}
                    onClick={() => toggleFacility(f)}>{f}</button>
                ))}
              </div>
            </Field>
            <label className="checkbox-row">
              <input type="checkbox" checked={!!pForm.contact_visible} onChange={(e) => setPForm({ ...pForm, contact_visible: e.target.checked ? 1 : 0 })} />
              Show my phone number on the listing (in-app messaging always works)
            </label>
            {edit !== 'new' && (
              <Field label="Photos">
                <PhotoUploader url={`/api/properties/${edit.id}/photos`} photos={photos} onChange={setPhotos} />
              </Field>
            )}
            <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
              {busy ? 'Saving…' : edit === 'new' ? 'Submit property' : 'Save changes'}
            </button>
          </form>
        </Modal>
      )}

      {feat && (
        <Modal title={`Feature "${feat.title}"`} onClose={() => setFeat(null)}>
          <form onSubmit={feature}>
            <Field label="Weeks featured"><input className="input" type="number" min="1" max="8" name="weeks" defaultValue={1} /></Field>
            <Field label="Pay with">
              <select className="input" name="method" defaultValue="mtn_momo">
                <option value="mtn_momo">MTN Mobile Money</option>
                <option value="airtel_momo">Airtel Money</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="cash">Cash at MOVENTRA office</option>
              </select>
            </Field>
            <button className="btn btn-primary btn-block" disabled={busy}>Request featuring</button>
          </form>
        </Modal>
      )}
    </div>
  );
}