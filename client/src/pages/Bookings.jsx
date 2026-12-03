/* My bookings — customer & provider views. */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Truck, Building2, ArrowRight } from 'lucide-react';
import { api, fmtZMW, fmtDate, statusLabel } from '../api.js';
import { useAuth } from '../store.jsx';
import { Empty, Spinner, StatusPill, Badge } from '../components/ui.jsx';

const TABS = [
  ['all', 'All'], ['pending', 'Pending'], ['accepted', 'Accepted'],
  ['in_progress', 'In progress'], ['completed', 'Completed'], ['cancelled', 'Cancelled']
];

export default function Bookings() {
  const { user } = useAuth();
  const [tab, setTab] = useState('all');
  const [role, setRole] = useState('customer');
  const [rows, setRows] = useState(null);

  useEffect(() => {
    if (!user) return;
    setRows(null);
    const q = tab === 'all' ? '' : `&status=${tab}`;
    api.get(`/api/bookings?role=${role}${q}`).then((d) => setRows(d.bookings)).catch(() => setRows([]));
  }, [user, tab, role]);

  if (!user) return <Empty title="Sign in to see your bookings" action={<Link className="btn btn-primary" to="/login">Sign in</Link>} />;

  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <div className="row between wrapx mb-2">
        <h1 style={{ margin: 0 }}>My bookings</h1>
        <div className="row" style={{ gap: 6 }}>
          <button className={`btn btn-sm ${role === 'customer' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setRole('customer')}>As customer</button>
          <button className={`btn btn-sm ${role === 'provider' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setRole('provider')}>As provider</button>
        </div>
      </div>

      <div className="tabs">
        {TABS.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {rows === null ? <Spinner /> : rows.length === 0 ? (
        <Empty icon={role === 'customer' ? <Truck size={34} /> : <Building2 size={34} />}
          title={role === 'customer' ? 'No bookings here yet' : 'No incoming bookings'}
          hint={role === 'customer' ? 'Search transport and request your first booking.' : 'Share your listings to receive booking requests.'}
          action={role === 'customer' ? <Link className="btn btn-primary" to="/transport">Find transport</Link>
            : <Link className="btn btn-primary" to="/dashboard">Open dashboard</Link>} />
      ) : (
        <div className="col" style={{ gap: 10 }}>
          {rows.map((b) => (
            <Link key={b.id} to={`/bookings/${b.id}`} className="card card-pad row between wrapx" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="grow">
                <div className="row wrapx" style={{ gap: 8, marginBottom: 4 }}>
                  <span className="ref-code">{b.ref}</span>
                  <StatusPill status={b.status} />
                  <Badge kind={b.payment_status === 'paid' ? 'active' : b.payment_status === 'deposit_paid' ? 'info' : 'muted'}>
                    {statusLabel(b.payment_status)}
                  </Badge>
                </div>
                <strong>{b.pickup} → {b.destination}</strong>
                <div className="small muted">
                  {b.vehicle?.title} · {fmtDate(b.trip_date)}{b.trip_time ? ` ${b.trip_time}` : ''}
                </div>
              </div>
              <div className="right">
                <div className="bold" style={{ fontSize: 16 }}>{fmtZMW(b.price)}</div>
                <div className="tiny muted">{role === 'customer' ? 'vs' : 'from'} {role === 'customer' ? b.provider?.name : b.customer?.name}</div>
                <ArrowRight size={15} className="muted" style={{ marginTop: 4 }} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}