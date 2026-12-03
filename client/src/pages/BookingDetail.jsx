/* Single booking: status, timeline, payments, cancellation, review. */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  MapPin, Calendar, Users, Phone, MessageSquare, CreditCard,
  CheckCircle2, AlertTriangle, Star, ArrowLeft
} from 'lucide-react';
import { api, fmtZMW, fmtDateTime, statusLabel, mediaUrl } from '../api.js';
import { useAuth, useToast } from '../store.jsx';
import { Field, Modal, Spinner, StarInput, StatusPill } from '../components/ui.jsx';

const METHODS = [
  ['mtn_momo', 'MTN Mobile Money'],
  ['airtel_momo', 'Airtel Money'],
  ['bank_transfer', 'Bank transfer'],
  ['card', 'Card'],
  ['cash', 'Cash (pay provider on completion)']
];

export default function BookingDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user, refresh } = useAuth();
  const [data, setData] = useState(null);
  const [pay, setPay] = useState(null);      // {purpose} modal
  const [review, setReview] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pForm, setPForm] = useState({ method: 'mtn_momo', phone: '' });
  const [rForm, setRForm] = useState({ rating: 5, comment: '' });

  const load = () => api.get(`/api/bookings/${id}`).then(setData).catch((e) => { toast(e.message, 'err'); nav('/bookings'); });
  useEffect(() => { load(); window.scrollTo(0, 0); }, [id]);
  useEffect(() => { api.get('/api/public/settings').then(setSettings).catch(() => {}); }, []);

  if (!data) return <Spinner />;
  const b = data.booking;
  const isCustomer = b.customer_id === user.id;
  const isProvider = b.provider_id === user.id;
  const other = isCustomer ? b.provider : b.customer;

  const act = async (path, body) => {
    setBusy(true);
    try {
      await api.post(`/api/bookings/${b.id}/${path}`, body);
      toast(`Booking ${statusLabel(path === 'accept' ? 'accepted' : path === 'reject' ? 'rejected' : path === 'start' ? 'in progress' : path === 'complete' ? 'completed' : 'cancelled')}.`);
      load(); refresh();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); setCancel(false); }
  };

  const availableMethods = METHODS.filter(([m]) => {
    const cfg = settings?.payment_methods?.[m];
    if (!cfg) return m === 'cash';
    return cfg.available || m === 'cash' || m === 'bank_transfer';
  });

  const submitPayment = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const res = await api.post('/api/payments', {
        purpose: pay === 'deposit' ? 'booking_deposit' : 'booking_full',
        related_type: 'booking', related_id: b.id,
        method: pForm.method, phone: pForm.phone || undefined
      });
      setPay(null);
      toast(res.message || 'Payment submitted.');
      load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const submitReview = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api.post('/api/reviews', { booking_id: b.id, ...rForm });
      setReview(false);
      toast('Thanks for your review!');
      load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const messageOther = async () => {
    const res = await api.post('/api/messages/conversations', { other_id: other.id, subject_type: 'booking', subject_id: b.id });
    nav(`/messages/${res.conversation.id}`);
  };

  return (
    <div className="wrap" style={{ paddingTop: 18, maxWidth: 860 }}>
      <Link to="/bookings" className="btn btn-ghost btn-sm mb-2"><ArrowLeft size={14} /> All bookings</Link>

      <div className="card card-pad mb-2">
        <div className="row between wrapx mb-1">
          <div className="row wrapx" style={{ gap: 8 }}>
            <span className="ref-code">{b.ref}</span>
            <StatusPill status={b.status} />
            <StatusPill status={b.payment_status} />
          </div>
          <span className="tiny muted">Created {fmtDateTime(b.created_at)}</span>
        </div>
        <h1 style={{ fontSize: 22 }}>{b.pickup} → {b.destination}</h1>
        <div className="row wrapx muted small" style={{ gap: 14 }}>
          <span><Calendar size={13} style={{ verticalAlign: -2 }} /> {fmtDateTime(`${b.trip_date}T${b.trip_time || '08:00'}`)}</span>
          <span><Users size={13} style={{ verticalAlign: -2 }} /> {b.passengers} passenger{b.passengers > 1 ? 's' : ''}</span>
          {b.cargo_notes && <span>Cargo: {b.cargo_notes}</span>}
        </div>
        {b.cancel_reason && <div className="banner banner-warn mt-2"><AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} /> Cancelled: {b.cancel_reason}</div>}
      </div>

      <div className="detail-grid">
        <div>
          <div className="card card-pad mb-2">
            <h3>Status timeline</h3>
            <ul className="timeline">
              {data.events.map((ev) => (
                <li key={ev.id}>
                  <div className="t">{statusLabel(ev.to_status)}{ev.actor_name ? ` — ${ev.actor_name}` : ''}</div>
                  {ev.note && <div className="small muted">{ev.note}</div>}
                  <div className="d">{fmtDateTime(ev.created_at)}</div>
                </li>
              ))}
            </ul>
          </div>

          <div className="card card-pad">
            <h3>Payments for this booking</h3>
            {data.payments.length === 0 && <p className="small muted">No payments recorded yet.</p>}
            {data.payments.map((p) => (
              <div key={p.id} className="row between" style={{ padding: '9px 0', borderBottom: '1px solid var(--line-soft)' }}>
                <div>
                  <strong className="small">{statusLabel(p.purpose)} · {fmtZMW(p.amount)}</strong>
                  <div className="tiny muted">{p.method.replace('_', ' ')} · {p.ref}{p.provider_ref ? ` · ${p.provider_ref}` : ''}</div>
                </div>
                <StatusPill status={p.status} />
              </div>
            ))}
            {b.payment_status !== 'paid' && ['accepted', 'in_progress'].includes(b.status) && (
              <div className="row wrapx mt-2">
                {b.deposit > 0 && b.payment_status === 'unpaid' && (
                  <button className="btn btn-primary" onClick={() => setPay('deposit')}><CreditCard size={15} /> Pay deposit {fmtZMW(b.deposit)}</button>
                )}
                <button className="btn btn-outline" onClick={() => setPay('full')}>Pay balance {fmtZMW(Math.max(b.price - (b.payment_status === 'deposit_paid' ? b.deposit : 0), 0))}</button>
              </div>
            )}
            <p className="tiny muted mt-1">
              Payments stay "awaiting provider confirmation" until the payment provider verifies them — MOVENTRA never marks
              money as paid on your word alone. Cash payments are confirmed by the provider when received.
            </p>
          </div>
        </div>

        <aside>
          <div className="card card-pad mb-2">
            <h3>{isCustomer ? 'Provider' : 'Customer'}</h3>
            <div className="row mb-1">
              <span className="avatar">{(other?.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
              <div><strong className="small">{other?.name}</strong><div className="tiny muted">{other?.phone || ''}</div></div>
            </div>
            <div className="col" style={{ gap: 6 }}>
              <button className="btn btn-outline btn-sm btn-block" onClick={messageOther}><MessageSquare size={14} /> Message</button>
              {other?.phone && <a className="btn btn-outline btn-sm btn-block" href={`tel:${other.phone}`}><Phone size={14} /> Call</a>}
            </div>
          </div>

          <div className="card card-pad mb-2">
            <h3>Vehicle</h3>
            {b.vehicle && (
              <Link to={`/transport/${b.vehicle.id}`} className="row" style={{ gap: 10, textDecoration: 'none', color: 'inherit' }}>
                {b.photos?.[0] && <img src={mediaUrl(b.photos[0])} alt="" style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 8 }} />}
                <div>
                  <strong className="small">{b.vehicle.title}</strong>
                  <div className="tiny muted">{b.vehicle.location_name}</div>
                </div>
              </Link>
            )}
          </div>

          <div className="card card-pad">
            <h3>Fare</h3>
            <div className="row between"><span className="small muted">Quoted price</span><strong>{fmtZMW(b.price)}</strong></div>
            {b.service_fee > 0 && b.fee_model === 'customer' && (
              <div className="row between"><span className="small muted">MOVENTRA service fee ({b.fee_percent ?? '—'}%)</span><span>{fmtZMW(b.service_fee)}</span></div>
            )}
            {b.service_fee > 0 && b.fee_model === 'customer' && (
              <div className="row between"><span className="small muted">Estimated total</span><strong>{fmtZMW(b.customer_total ?? b.price + b.service_fee)}</strong></div>
            )}
            <div className="row between"><span className="small muted">Deposit</span><span>{fmtZMW(b.deposit)}</span></div>
            <div className="row between"><span className="small muted">Payment</span><StatusPill status={b.payment_status} /></div>
            {isProvider && b.status === 'completed' && (
              <div className="row between mt-1"><span className="small muted">Platform commission</span><span>{fmtZMW(b.commission)}</span></div>
            )}
            {isProvider && b.status === 'completed' && b.provider_receives != null && (
              <div className="row between"><span className="small muted">Your share after fee</span><strong>{fmtZMW(b.provider_receives)}</strong></div>
            )}
            <hr className="divider" />
            <div className="col" style={{ gap: 6 }}>
              {isProvider && b.status === 'pending' && (
                <>
                  <button className="btn btn-primary btn-block" disabled={busy} onClick={() => act('accept')}><CheckCircle2 size={15} /> Accept booking</button>
                  <button className="btn btn-danger btn-block" disabled={busy} onClick={() => act('reject', { reason: 'Not available on that date' })}>Decline</button>
                </>
              )}
              {isProvider && b.status === 'accepted' && (
                <button className="btn btn-primary btn-block" disabled={busy} onClick={() => act('start')}>Start trip</button>
              )}
              {isProvider && ['accepted', 'in_progress'].includes(b.status) && (
                <button className="btn btn-primary btn-block" disabled={busy} onClick={() => act('complete')}>Complete trip</button>
              )}
              {isCustomer && b.status === 'completed' && !b.has_review && (
                <button className="btn btn-outline btn-block" onClick={() => setReview(true)}><Star size={15} /> Review this trip</button>
              )}
              {['pending', 'accepted', 'in_progress'].includes(b.status) && (
                <button className="btn btn-danger btn-block" onClick={() => setCancel(true)}>Cancel booking</button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {pay && (
        <Modal title={pay === 'deposit' ? `Pay deposit ${fmtZMW(b.deposit)}` : 'Pay balance'} onClose={() => setPay(null)}>
          <form onSubmit={submitPayment}>
            <Field label="Payment method">
              <select className="input" value={pForm.method} onChange={(e) => setPForm({ ...pForm, method: e.target.value })}>
                {availableMethods.map(([m, label]) => <option key={m} value={m}>{label}</option>)}
              </select>
            </Field>
            {(pForm.method === 'mtn_momo' || pForm.method === 'airtel_momo') && (
              <Field label="Mobile money number" hint="You will receive a prompt on this number.">
                <input className="input" value={pForm.phone} onChange={(e) => setPForm({ ...pForm, phone: e.target.value })} placeholder="+260 …" />
              </Field>
            )}
            {pForm.method === 'bank_transfer' && (
              <div className="banner banner-info mb-2 small">
                Transfer to: MOVENTRA ZM · Zanaco 0100-1234567-01 · use reference {b.ref}. The provider confirms receipt.
              </div>
            )}
            {pForm.method === 'cash' && (
              <div className="banner banner-warn mb-2 small">
                Hand the cash to the provider at pickup/completion, then they confirm receipt in their dashboard.
              </div>
            )}
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Submitting…' : `Confirm ${fmtZMW(pay === 'deposit' ? b.deposit : Math.max(b.price - (b.payment_status === 'deposit_paid' ? b.deposit : 0), 0))}`}</button>
          </form>
        </Modal>
      )}

      {review && (
        <Modal title="Review your trip" onClose={() => setReview(false)}>
          <form onSubmit={submitReview}>
            <Field label="Rating *"><StarInput value={rForm.rating} onChange={(rating) => setRForm({ ...rForm, rating })} /></Field>
            <Field label="Comment"><textarea className="input" value={rForm.comment} onChange={(e) => setRForm({ ...rForm, comment: e.target.value })} placeholder="How was the ride? Punctuality, safety, comfort…" /></Field>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Submitting…' : 'Publish review'}</button>
          </form>
        </Modal>
      )}

      {cancel && (
        <Modal title="Cancel booking" onClose={() => setCancel(false)}>
          <form onSubmit={(e) => { e.preventDefault(); act('cancel', { reason: new FormData(e.target).get('reason') }); }}>
            <div className="banner banner-warn mb-2 small"><AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              Cancellations are free up to {settings?.cancellation_free_hours ?? 24}h before the trip; later cancellations may carry a {settings?.late_cancel_fee_percent ?? 10}% fee.
            </div>
            <Field label="Reason"><textarea className="input" name="reason" placeholder="Tell the other party why…" /></Field>
            <button className="btn btn-danger btn-block">Cancel booking</button>
          </form>
        </Modal>
      )}
    </div>
  );
}