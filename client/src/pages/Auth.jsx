/* Sign in / create account. */
import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Truck, Building2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../store.jsx';
import { api } from '../api.js';
import { Field } from '../components/ui.jsx';

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await login(form.email, form.password);
      nav(params.get('next') || '/');
    } catch (e2) { setErr(e2.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="wrap" style={{ maxWidth: 440, paddingTop: 40 }}>
      <div className="card card-pad">
        <h1 style={{ fontSize: 22 }}>Welcome back</h1>
        <p className="muted small">Sign in to book transport, apply for homes and manage your listings.</p>
        {err && <div className="banner banner-err mb-2">{err}</div>}
        <form onSubmit={submit}>
          <Field label="Email"><input className="input" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Password"><input className="input" type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="small center mt-2" style={{ margin: '14px 0 0' }}>
          New to MOVENTRA? <Link to="/register">Create a free account</Link>
        </p>
      </div>

      <div className="card card-pad mt-2" style={{ background: 'var(--brand-50)' }}>
        <strong className="small">Demo accounts</strong>
        <p className="tiny muted" style={{ margin: '4px 0 8px' }}>Password for all demo accounts: <span className="ref-code">Password123!</span></p>
        <div className="col" style={{ gap: 4 }}>
          {[['admin@mobilora.zm', 'Administrator'], ['joseph@mobilora.zm', 'Driver / vehicle owner (Chama)'],
            ['grace@mobilora.zm', 'Landlord + agent (Lusaka)'], ['patient@mobilora.zm', 'Customer'],
            ['faith@mobilora.zm', 'Landlord — pending verification']].map(([em, label]) => (
            <button key={em} className="btn btn-outline btn-sm"
              style={{ justifyContent: 'space-between', whiteSpace: 'normal', flexWrap: 'wrap', gap: 2, textAlign: 'left' }}
              onClick={() => setForm({ email: em, password: 'Password123!' })}>
              <span>{label}</span><span className="tiny muted" style={{ overflowWrap: 'anywhere' }}>{em}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const as = params.get('as');

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await register(form);
      // Providers: attach the matching account type immediately so the
      // onboarding listing form works right away.
      if (as === 'driver') await api.post('/api/auth/profiles', { kind: 'driver' }).catch(() => {});
      if (as === 'landlord') await api.post('/api/auth/profiles', { kind: 'landlord' }).catch(() => {});
      nav(as === 'driver' ? '/dashboard/vehicles?new=1' : as === 'landlord' ? '/landlord?new=1' : '/');
    } catch (e2) { setErr(e2.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="wrap" style={{ maxWidth: 480, paddingTop: 40 }}>
      <div className="card card-pad">
        <h1 style={{ fontSize: 22 }}>Create your free account</h1>
        <p className="muted small">One account for transport and properties. Add provider roles any time from your profile.</p>

        <div className="row wrapx mb-2" style={{ gap: 8 }}>
          <div className="chip" style={{ flex: '1 1 180px', justifyContent: 'center', display: 'flex', whiteSpace: 'normal', textAlign: 'center' }}><Truck size={14} style={{ flexShrink: 0 }} /> Book or offer transport</div>
          <div className="chip" style={{ flex: '1 1 180px', justifyContent: 'center', display: 'flex', whiteSpace: 'normal', textAlign: 'center' }}><Building2 size={14} style={{ flexShrink: 0 }} /> Rent or list property</div>
        </div>

        {err && <div className="banner banner-err mb-2">{err}</div>}
        <form onSubmit={submit}>
          <Field label="Full name *"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" /></Field>
          <Field label="Email *"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" /></Field>
          <Field label="Phone (for WhatsApp & bookings)"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+260 …" autoComplete="tel" /></Field>
          <Field label="Password *" hint="At least 8 characters."><input className="input" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" /></Field>
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        </form>
        <p className="small center" style={{ margin: '14px 0 0' }}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
        <p className="tiny muted center mt-1" style={{ margin: '8px 0 0' }}>
          <ShieldCheck size={12} style={{ verticalAlign: -2 }} /> Your documents and contact details are kept private and only shared where you allow it.
        </p>
      </div>
    </div>
  );
}