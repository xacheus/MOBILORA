/* Admin → Roles: granular admin roles (owner / operations / finance / support / viewer). */
import React, { useEffect, useState } from 'react';
import { ShieldCheck, Shield } from 'lucide-react';
import { api } from '../../api.js';
import { useAuth, useToast } from '../../store.jsx';
import { Spinner } from '../../components/ui.jsx';

export default function RolesAdmin() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const isOwner = !user?.admin_role;   // null role = full owner

  const load = () => api.get('/api/admin/roles').then(setData).catch(() => setData({ roles: [], admins: [] }));
  useEffect(() => { load(); }, []);

  const setRole = async (admin, role) => {
    setBusyId(admin.id);
    try {
      await api.patch(`/api/admin/users/${admin.id}/admin-role`, { admin_role: role || null });
      toast(`${admin.name} is now ${role || 'owner'}.`);
      load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusyId(null); }
  };

  if (!data) return <Spinner />;

  return (
    <div className="col" style={{ gap: 16 }}>
      {!isOwner && (
        <div className="banner banner-info">
          <Shield size={16} />
          <span className="small">Only the platform <strong>owner</strong> can change admin roles. You can view the team below.</span>
        </div>
      )}

      <div className="grid cols-2" style={{ gap: 10 }}>
        {data.roles.map((r) => (
          <div key={r.id} className="card card-pad">
            <div className="row" style={{ gap: 8 }}>
              <ShieldCheck size={16} style={{ color: 'var(--brand-700)' }} />
              <strong className="small">{r.label}</strong>
              {r.id === 'owner' && <span className="badge badge-verified">full access</span>}
            </div>
            <p className="small muted" style={{ margin: '6px 0 0' }}>{r.description}</p>
          </div>
        ))}
      </div>

      <div className="card card-pad">
        <div className="panel-title"><h3 style={{ margin: 0 }}>Admin team</h3></div>
        <div className="table-wrap" style={{ border: 'none' }}>
          <table className="table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th>{isOwner && <th>Change</th>}</tr></thead>
            <tbody>
              {data.admins.map((a) => (
                <tr key={a.id}>
                  <td className="small bold" data-label="Name">{a.name}{a.id === user.id && <span className="tiny muted"> (you)</span>}</td>
                  <td className="small" data-label="Email">{a.email}</td>
                  <td data-label="Role"><span className="badge">{a.admin_role || 'owner'}</span></td>
                  {isOwner && (
                    <td data-label="">
                      <select
                        className="input"
                        style={{ maxWidth: 180 }}
                        value={a.admin_role || 'owner'}
                        disabled={busyId === a.id || a.id === user.id}
                        onChange={(e) => setRole(a, e.target.value === 'owner' ? null : e.target.value)}
                      >
                        <option value="owner">Owner</option>
                        <option value="operations">Operations</option>
                        <option value="finance">Finance</option>
                        <option value="support">Support</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {isOwner && <p className="tiny muted" style={{ marginBottom: 0 }}>You cannot change your own role — this protects platform ownership.</p>}
      </div>
    </div>
  );
}