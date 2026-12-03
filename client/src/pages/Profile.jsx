/* Profile: account details, password, provider roles & verification. */
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Upload, FileText, Plus, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { api } from '../api.js';
import { useAuth, useLoc, useToast } from '../store.jsx';
import { Badge, Field, Spinner, StatusPill } from '../components/ui.jsx';

const ROLE_INFO = {
  driver: { label: 'Driver', desc: 'Offer rides, transfers and town-to-town trips with your own or an assigned vehicle.' },
  vehicle_owner: { label: 'Vehicle owner', desc: 'Advertise cars, vans, trucks and pickups — drive them yourself or with a driver.' },
  landlord: { label: 'Landlord', desc: 'List rooms, houses, shops and land you own and rent out.' },
  property_agent: { label: 'Property agent', desc: 'Manage and rent properties on behalf of owners.' }
};

export default function Profile() {
  const { user, profiles, refresh } = useAuth();
  const { locations } = useLoc();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', phone: '', home_location: '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [addKind, setAddKind] = useState('');
  const [docsFor, setDocsFor] = useState(null);
  const fileRef = useRef(null);
  const [phoneStatus, setPhoneStatus] = useState(null);   // { phone, verified, sms_configured }
  const [otp, setOtp] = useState({ sentTo: null, code: '' });
  const [otpBusy, setOtpBusy] = useState(false);

  useEffect(() => {
    if (user) setForm({ name: user.name, phone: user.phone || '', home_location: user.home_location || '' });
  }, [user]);
  useEffect(() => {
    if (user) api.get('/api/phone/status').then(setPhoneStatus).catch(() => setPhoneStatus({ verified: false, sms_configured: false }));
  }, [user]);

  if (!user) return <Spinner />;

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await api.patch('/api/auth/profile', { ...form, home_location: form.home_location ? Number(form.home_location) : null });
      await refresh();
      toast('Profile updated.');
    } catch (e2) { toast(e2.message, 'err'); }
  };

  const changePw = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/auth/password', pw);
      setPw({ current: '', next: '' });
      toast('Password changed.');
    } catch (e2) { toast(e2.message, 'err'); }
  };

  const addRole = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/auth/profiles', { kind: addKind });
      await refresh();
      setAddKind('');
      toast('Account type added. Upload your documents to get verified.');
    } catch (e2) { toast(e2.message, 'err'); }
  };

  const uploadDocs = async (files) => {
    if (!files?.length) return;
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    try {
      await api.upload(`/api/auth/profiles/${docsFor}/documents`, fd);
      await refresh();
      setDocsFor(null);
      toast('Documents submitted for verification.');
    } catch (e2) { toast(e2.message, 'err'); }
  };

  const statusIcon = (s) => s === 'verified' ? <CheckCircle2 size={14} style={{ color: 'var(--brand-700)' }} />
    : s === 'pending' ? <Clock size={14} style={{ color: 'var(--accent-700)' }} />
    : s === 'rejected' ? <XCircle size={14} style={{ color: 'var(--danger-700)' }} />
    : <ShieldCheck size={14} className="muted" />;

  return (
    <div className="wrap" style={{ paddingTop: 22, maxWidth: 860 }}>
      <h1>Profile & account</h1>

      <div className="detail-grid">
        <div>
          <form className="card card-pad mb-2" onSubmit={saveProfile}>
            <h3>Account details</h3>
            <div className="form-grid">
              <Field label="Full name"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="Home location">
                <select className="input" value={form.home_location} onChange={(e) => setForm({ ...form, home_location: e.target.value })}>
                  <option value="">—</option>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </Field>
              <Field label="Email"><input className="input" value={user.email} readOnly /></Field>
            </div>
            <button className="btn btn-primary">Save changes</button>
          </form>

          <div className="card card-pad mb-2">
            <h3>Phone verification</h3>
            {phoneStatus?.verified ? (
              <div className="banner banner-ok small">
                <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{user.phone} is verified. You'll keep this badge after phone changes require re-verification.</span>
              </div>
            ) : (
              <>
                <p className="small muted" style={{ marginTop: 0 }}>
                  Verify your phone number with a one-time code. Verified numbers unlock job assignments and payout notifications.
                </p>
                {!phoneStatus?.sms_configured && (
                  <div className="banner banner-warn small mb-2">
                    <Clock size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>SMS delivery is not configured on this deployment yet — codes cannot be sent until the operator adds an SMS provider.</span>
                  </div>
                )}
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn btn-outline" disabled={otpBusy || !form.phone}
                    onClick={async () => {
                      setOtpBusy(true);
                      try {
                        await api.post('/api/phone/request', { phone: form.phone });
                        setOtp({ sentTo: form.phone, code: '' });
                        toast('Verification code sent.');
                      } catch (e) { toast(e.message, 'err'); }
                      finally { setOtpBusy(false); }
                    }}>
                    {otpBusy ? 'Sending…' : otp.sentTo ? 'Resend code' : 'Send code'}
                  </button>
                  {otp.sentTo && (
                    <>
                      <input className="input" style={{ maxWidth: 140, letterSpacing: 4 }} placeholder="6-digit code"
                        value={otp.code} onChange={(e) => setOtp({ ...otp, code: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
                      <button className="btn btn-primary" disabled={otpBusy || otp.code.length !== 6}
                        onClick={async () => {
                          setOtpBusy(true);
                          try {
                            await api.post('/api/phone/verify', { phone: otp.sentTo, code: otp.code });
                            setOtp({ sentTo: null, code: '' });
                            setPhoneStatus((s) => ({ ...s, verified: true }));
                            await refresh();
                            toast('Phone verified ✅');
                          } catch (e) { toast(e.message, 'err'); }
                          finally { setOtpBusy(false); }
                        }}>
                        Verify
                      </button>
                    </>
                  )}
                </div>
                {!form.phone && <p className="tiny muted" style={{ marginBottom: 0 }}>Add your phone number above and save first.</p>}
              </>
            )}
          </div>

          <form className="card card-pad mb-2" onSubmit={changePw}>
            <h3>Change password</h3>
            <div className="form-grid">
              <Field label="Current password"><input className="input" type="password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></Field>
              <Field label="New password" hint="Min 8 characters"><input className="input" type="password" required minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></Field>
            </div>
            <button className="btn btn-outline">Update password</button>
          </form>
        </div>

        <aside>
          <div className="card card-pad mb-2">
            <h3>Your account types</h3>
            <p className="tiny muted">One login can hold several roles. Provider roles need document verification before listings go live with a badge.
              {' '}<Link to="/verification" style={{ fontWeight: 600 }}>Open the verification centre →</Link></p>
            <div className="col" style={{ gap: 8 }}>
              {profiles.map((p) => (
                <div key={p.id} className="card card-pad" style={{ boxShadow: 'none', background: 'var(--bg)' }}>
                  <div className="row between">
                    <strong className="small">{statusIcon(p.status)} {ROLE_INFO[p.kind].label}</strong>
                    <StatusPill status={p.status} />
                  </div>
                  {p.business_name && <div className="tiny muted">{p.business_name}</div>}
                  {p.review_note && <div className="tiny" style={{ color: 'var(--danger-700)' }}>Note: {p.review_note}</div>}
                  {p.status !== 'verified' && (
                    <button className="btn btn-outline btn-sm mt-1" onClick={() => setDocsFor(p.id)}>
                      <Upload size={13} /> {p.status === 'pending' ? 'Add more documents' : 'Upload verification documents'}
                    </button>
                  )}
                  {p.status === 'verified' && <div className="tiny" style={{ color: 'var(--brand-700)' }}>Verified — your badge shows on all listings.</div>}
                </div>
              ))}
            </div>

            {!profiles.some((p) => p.kind === addKind) && (
              <form onSubmit={addRole} className="mt-2">
                <Field label="Add an account type">
                  <select className="input" value={addKind} onChange={(e) => setAddKind(e.target.value)} required>
                    <option value="" disabled>Choose…</option>
                    {Object.entries(ROLE_INFO).filter(([k]) => !profiles.some((p) => p.kind === k))
                      .map(([k, info]) => <option key={k} value={k}>{info.label}</option>)}
                  </select>
                </Field>
                <button className="btn btn-primary btn-sm btn-block"><Plus size={14} /> Add account type</button>
              </form>
            )}
          </div>

          <div className="card card-pad">
            <h3>Trust & safety</h3>
            <ul className="small muted" style={{ paddingLeft: 16, margin: 0 }}>
              <li>Verification documents are stored privately and never shown publicly.</li>
              <li>Only admins can open your documents.</li>
              <li>Report anything suspicious from any listing page.</li>
            </ul>
          </div>
        </aside>
      </div>

      {docsFor && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setDocsFor(null)}>
          <div className="modal">
            <div className="modal-head"><h3 style={{ margin: 0 }}>Verification documents</h3>
              <button className="icon-btn" onClick={() => setDocsFor(null)}>×</button></div>
            <div className="modal-body">
              <div className="banner banner-info mb-2 small"><ShieldCheck size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                Upload your NRC, driving licence / vehicle documents or council letters. Files stay private — only MOVENTRA admins review them.
              </div>
              <label className="upload-zone">
                <Upload size={22} style={{ marginBottom: 6 }} />
                <div><strong>Tap to choose files</strong> — images or PDF, up to 6 files</div>
                <input ref={fileRef} type="file" multiple accept="image/*,application/pdf" hidden
                  onChange={(e) => uploadDocs(e.target.files)} />
              </label>
              <div className="mt-2">
                {(profiles.find((p) => p.id === docsFor)?.documents || []).map((d, i) => (
                  <div key={i} className="row small" style={{ gap: 6, padding: '4px 0' }}>
                    <FileText size={14} className="muted" /> {d.name}
                    <span className="tiny muted">· submitted {d.uploadedAt?.slice(0, 10)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}