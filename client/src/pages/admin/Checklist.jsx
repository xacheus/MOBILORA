/* Admin → System: configuration checklist with live operational statuses. */
import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, KeyRound, Clock, MinusCircle, ShieldAlert, RefreshCcw } from 'lucide-react';
import { api } from '../../api.js';
import { Spinner } from '../../components/ui.jsx';

const STATUS_META = {
  'Working and tested': { icon: CheckCircle2, cls: 'ok' },
  Configured:           { icon: CheckCircle2, cls: 'ok' },
  'Missing credentials':{ icon: KeyRound,     cls: 'warn' },
  'Awaiting approval':  { icon: Clock,        cls: 'warn' },
  'Not required':       { icon: MinusCircle,  cls: 'info' },
  Blocked:              { icon: ShieldAlert,  cls: 'err' },
};

export default function ConfigChecklist() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = () => { setLoading(true); api.get('/api/admin/config-checklist').then(setData).catch(() => setData({ checklist: [] })).finally(() => setLoading(false)); };
  useEffect(() => { load(); }, []);

  if (!data && loading) return <Spinner />;
  if (!data) return null;

  const counts = data.checklist.reduce((acc, i) => { acc[i.status] = (acc[i.status] || 0) + 1; return acc; }, {});

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <p className="small muted" style={{ margin: 0 }}>
          Live status of every integration and business setting. Generated {data.generated_at ? new Date(data.generated_at).toLocaleString() : ''}.
        </p>
        <button className="btn btn-ghost btn-sm" onClick={load}><RefreshCcw size={13} /> Refresh</button>
      </div>

      <div className="chip-row">
        {Object.entries(counts).map(([status, n]) => (
          <span key={status} className={`chip ${STATUS_META[status]?.cls === 'ok' ? 'on' : ''}`}>
            {status}: <strong>{n}</strong>
          </span>
        ))}
      </div>

      <div className="col" style={{ gap: 8 }}>
        {data.checklist.map((item) => {
          const meta = STATUS_META[item.status] || STATUS_META['Not required'];
          const Icon = meta.icon;
          return (
            <div key={item.key} className={`banner banner-${meta.cls}`}>
              <Icon size={17} style={{ flexShrink: 0, marginTop: 1 }} />
              <div className="grow">
                <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <strong className="small">{item.label}</strong>
                  <span className="badge">{item.status}</span>
                </div>
                <p className="small muted" style={{ margin: '4px 0 0' }}>{item.detail}</p>
                {item.action && <p className="tiny" style={{ margin: '4px 0 0' }}><strong>Action:</strong> {item.action}</p>}
              </div>
            </div>
          );
        })}
      </div>

      {(counts['Missing credentials'] || counts['Awaiting approval'] || counts.Blocked) ? (
        <p className="tiny muted">
          Items marked <strong>Missing credentials</strong> need operator secrets on the API host (never in the frontend).
          <strong> Awaiting approval</strong> means enabled in settings but merchant onboarding is pending.
          <strong> Blocked</strong> must be fixed before going live.
        </p>
      ) : (
        <p className="tiny muted"><CheckCircle2 size={12} style={{ verticalAlign: -2 }} /> Everything that is required is configured.</p>
      )}
    </div>
  );
}