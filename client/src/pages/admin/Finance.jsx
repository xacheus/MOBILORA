/* Admin → Finance: commission revenue, ledger and provider payouts. */
import React, { useEffect, useState } from 'react';
import { Wallet, TrendingUp, ArrowUpRight, Check, X, Banknote } from 'lucide-react';
import { api, fmtZMW, fmtDateTime } from '../../api.js';
import { useToast } from '../../store.jsx';
import { Empty, Modal, Spinner, StatusPill } from '../../components/ui.jsx';

const PAYOUT_FILTERS = ['all', 'requested', 'approved', 'paid', 'rejected', 'cancelled'];

export default function FinanceAdmin() {
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [payouts, setPayouts] = useState(null);
  const [payFilter, setPayFilter] = useState('requested');
  const [payAction, setPayAction] = useState(null);   // payout object + action
  const [payRef, setPayRef] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    api.get('/api/finance/summary').then(setSummary).catch(() => {});
    api.get('/api/finance/ledger?limit=100').then((d) => setLedger(d.ledger)).catch(() => setLedger([]));
    loadPayouts();
  };
  const loadPayouts = () => {
    setPayouts(null);
    api.get('/api/finance/payouts').then((d) => setPayouts(d.payouts)).catch(() => setPayouts([]));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const act = async () => {
    if (!payAction) return;
    setBusy(true);
    try {
      await api.post(`/api/finance/payouts/${payAction.p.id}/${payAction.action}`, { reference: payRef || undefined });
      toast(`Payout ${payAction.action === 'pay' ? 'marked paid' : payAction.action + 'd'}.`);
      setPayAction(null); setPayRef(''); loadPayouts(); load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  if (!summary) return <Spinner />;
  const rev = summary.revenue || {};
  const visible = (payouts || []).filter((p) => payFilter === 'all' || p.status === payFilter);

  return (
    <div className="col" style={{ gap: 16 }}>
      {/* Revenue stats */}
      <div className="grid cols-4">
        <div className="stat"><div className="v">{fmtZMW(rev.accrued_total ?? 0)}</div><div className="l">Commission accrued</div></div>
        <div className="stat"><div className="v">{fmtZMW(rev.settled_total ?? 0)}</div><div className="l">Settled (paid out)</div></div>
        <div className="stat"><div className="v">{fmtZMW(rev.outstanding_payouts ?? 0)}</div><div className="l">Payouts awaiting payment</div></div>
        <div className="stat"><div className="v">{rev.rows_total ?? 0}</div><div className="l">Fee events</div></div>
      </div>

      {/* Monthly trend */}
      {(summary.by_month || []).length > 0 && (
        <div className="card card-pad">
          <div className="panel-title"><h3 style={{ margin: 0 }}><TrendingUp size={16} /> Commission by month</h3></div>
          <div className="table-wrap" style={{ border: 'none' }}>
            <table className="table">
              <thead><tr><th>Month</th><th>Bookings</th><th>Commission</th></tr></thead>
              <tbody>
                {summary.by_month.map((m) => (
                  <tr key={m.month}>
                    <td className="small" data-label="Month">{m.month}</td>
                    <td className="small" data-label="Bookings">{m.bookings}</td>
                    <td className="small bold" data-label="Commission">{fmtZMW(m.fee)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Payout queue */}
      <div className="card card-pad">
        <div className="panel-title row between">
          <h3 style={{ margin: 0 }}><Wallet size={16} /> Provider payouts</h3>
          <div className="chip-row">
            {PAYOUT_FILTERS.map((f) => (
              <button key={f} className={`chip ${payFilter === f ? 'on' : ''}`} onClick={() => setPayFilter(f)}>
                {f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>
        {payouts === null ? <Spinner /> : visible.length === 0 ? (
          <p className="small muted" style={{ margin: '8px 0 0' }}>No {payFilter === 'all' ? '' : payFilter} payout requests.</p>
        ) : (
          <div className="table-wrap" style={{ border: 'none' }}>
            <table className="table">
              <thead><tr><th>Ref</th><th>Provider</th><th>Amount</th><th>Method</th><th>Status</th><th>Requested</th><th /></tr></thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={p.id}>
                    <td className="small bold" data-label="Ref">{p.ref}</td>
                    <td className="small" data-label="Provider">{p.provider_name}</td>
                    <td className="small bold" data-label="Amount">{fmtZMW(p.amount)}</td>
                    <td className="small" data-label="Method">{p.method.replace(/_/g, ' ')}<div className="tiny muted">{p.destination}</div></td>
                    <td data-label="Status"><StatusPill status={p.status} /></td>
                    <td className="small muted" data-label="Requested">{fmtDateTime(p.created_at)}</td>
                    <td data-label="">
                      <div className="row" style={{ gap: 6 }}>
                        {p.status === 'requested' && (
                          <>
                            <button className="btn btn-primary btn-sm" onClick={() => { setPayAction({ p, action: 'approve' }); }}>
                              <Check size={13} /> Approve
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => { setPayRef(''); setPayAction({ p, action: 'reject' }); }}>
                              <X size={13} />
                            </button>
                          </>
                        )}
                        {p.status === 'approved' && (
                          <button className="btn btn-primary btn-sm" onClick={() => { setPayRef(''); setPayAction({ p, action: 'pay' }); }}>
                            <Banknote size={13} /> Mark paid
                          </button>
                        )}
                        {['requested', 'approved'].includes(p.status) && p.status !== 'approved' && (
                          <button className="btn btn-ghost btn-sm" title="Cancel request" onClick={() => { setPayRef(''); setPayAction({ p, action: 'cancel' }); }}>
                            <ArrowUpRight size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Commission ledger */}
      <div className="card card-pad">
        <div className="panel-title"><h3 style={{ margin: 0 }}><TrendingUp size={16} /> Commission ledger</h3></div>
        {ledger === null ? <Spinner /> : ledger.length === 0 ? (
          <p className="small muted" style={{ margin: '8px 0 0' }}>No fee events yet — they appear when bookings are completed.</p>
        ) : (
          <div className="table-wrap" style={{ border: 'none' }}>
            <table className="table">
              <thead><tr><th>Booking</th><th>Provider</th><th>Base</th><th>Rate</th><th>Fee</th><th>Status</th><th>When</th></tr></thead>
              <tbody>
                {ledger.map((l) => (
                  <tr key={l.id}>
                    <td className="small" data-label="Booking">{l.booking_ref || `#${l.booking_id}`}</td>
                    <td className="small" data-label="Provider">{l.provider_name || '—'}</td>
                    <td className="small" data-label="Base">{fmtZMW(l.base_amount)}</td>
                    <td className="small" data-label="Rate">{l.fee_percent != null ? `${l.fee_percent}%` : '—'}</td>
                    <td className="small bold" data-label="Fee">{fmtZMW(l.fee_amount)}</td>
                    <td data-label="Status"><StatusPill status={l.status} /></td>
                    <td className="small muted" data-label="When">{fmtDateTime(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {payAction && (
        <Modal title={`${payAction.action === 'pay' ? 'Mark payout paid' : payAction.action === 'approve' ? 'Approve payout' : payAction.action === 'reject' ? 'Reject payout' : 'Cancel payout'} — ${payAction.p.ref}`} onClose={() => setPayAction(null)}>
          {payAction.action === 'pay' && (
            <p className="small muted" style={{ marginTop: 0 }}>
              Record the transfer reference after sending {fmtZMW(payAction.p.amount)} to {payAction.p.provider_name} via {payAction.p.method.replace(/_/g, ' ')}.
              Paying settles the provider's commission ledger entries and notifies them.
            </p>
          )}
          {payAction.action === 'pay' && (
            <input className="input" placeholder="Transfer reference (e.g. MOMO-…)" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          )}
          {payAction.action === 'reject' && (
            <p className="small muted" style={{ marginTop: 0 }}>The provider is notified with the payout marked rejected. Their balance becomes requestable again.</p>
          )}
          <div className="row" style={{ gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
            <button className="btn btn-ghost" onClick={() => setPayAction(null)}>Back</button>
            <button className="btn btn-primary" disabled={busy} onClick={act}>
              {busy ? 'Working…' : payAction.action === 'pay' ? 'Confirm paid' : payAction.action === 'approve' ? 'Approve' : payAction.action === 'reject' ? 'Reject' : 'Cancel request'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}