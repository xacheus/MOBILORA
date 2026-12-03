/* Admin → Assignments: the operations assignment centre for transport bookings. */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox, UserCheck, Repeat } from 'lucide-react';
import { api, fmtZMW, fmtDateTime } from '../../api.js';
import { useToast } from '../../store.jsx';
import { Empty, Modal, Spinner, StatusPill } from '../../components/ui.jsx';

const FILTERS = ['all', 'offered', 'accepted', 'declined', 'completed', 'cancelled'];

export default function AssignmentsAdmin() {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState('all');
  const [providers, setProviders] = useState([]);
  const [assignFor, setAssignFor] = useState(null);   // { id, ref }
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.get(`/api/assignments?status=${filter}`).then((d) => setRows(d.assignments)).catch(() => setRows([]));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [filter]);
  useEffect(() => {
    api.get('/api/admin/users').then((d) =>
      setProviders((d.users || []).filter((u) => !u.suspended &&
        (u.profiles || []).some((p) => ['driver', 'vehicle_owner'].includes(p.kind))))
    ).catch(() => setProviders([]));
  }, []);

  const doAssign = async () => {
    if (!pick || !assignFor) return;
    setBusy(true);
    try {
      await api.post('/api/assignments', { booking_id: assignFor.id, provider_id: Number(pick) });
      toast('Provider assigned and notified.');
      setAssignFor(null); setPick(''); load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  if (rows === null) return <Spinner />;
  if (rows.length === 0) return <Empty icon={<Inbox size={34} />} title="No assignments" hint="Bookings appear here automatically when customers request trips." />;

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="chip-row">
        {FILTERS.map((f) => (
          <button key={f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Booking</th><th>Trip</th><th>Provider</th><th>Status</th><th>Assigned</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td data-label="Booking">
                  <Link to={`/bookings/${a.booking_id}`} className="small bold">{a.ref}</Link>
                  <div className="tiny muted">{a.customer_name}</div>
                </td>
                <td data-label="Trip">
                  <div className="small">{a.vehicle_title || '—'}</div>
                  <div className="tiny muted">{a.pickup} → {a.destination} · {a.trip_date} {a.trip_time || ''}</div>
                  <div className="tiny muted">{fmtZMW(a.price)}</div>
                </td>
                <td data-label="Provider">
                  <div className="small">{a.provider_name || '—'}</div>
                  <div className="tiny muted">booking: {a.booking_status}</div>
                </td>
                <td data-label="Status"><StatusPill status={a.status} /></td>
                <td data-label="Assigned" className="small muted">{fmtDateTime(a.created_at)}</td>
                <td data-label="">
                  {!['cancelled', 'declined', 'completed'].includes(a.status) && a.booking_status !== 'completed' && (
                    <button className="btn btn-ghost btn-sm" onClick={() => { setAssignFor({ id: a.booking_id, ref: a.ref }); setPick(''); }}>
                      <Repeat size={13} /> Re-assign
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {assignFor && (
        <Modal title={`Re-assign ${assignFor.ref}`} onClose={() => setAssignFor(null)}>
          <p className="small muted" style={{ marginTop: 0 }}>
            Pick a driver or vehicle owner. The current provider is notified and the assignment history is kept.
          </p>
          <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Choose a provider…</option>
            {providers.map((d) => (
              <option key={d.id} value={d.id}>{d.name} — {d.profiles.map((p) => p.kind).join(', ')}</option>
            ))}
          </select>
          <div className="row" style={{ gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
            <button className="btn btn-ghost" onClick={() => setAssignFor(null)}>Cancel</button>
            <button className="btn btn-primary" disabled={!pick || busy} onClick={doAssign}>
              {busy ? 'Assigning…' : <><UserCheck size={14} /> Assign</>}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}