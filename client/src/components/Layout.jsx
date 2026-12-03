/* MOVENTRA app shell: top navigation, mobile bottom nav, footer. */
import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Home, Compass, Truck, Building2, MessageSquare, Bell, User, LogOut, LayoutDashboard,
  ShieldCheck, MapPin, Heart, ChevronDown, Search
} from 'lucide-react';
import { useAuth, useLoc } from '../store.jsx';
import { api, timeAgo } from '../api.js';
import { enablePush, disablePush, PUSH_TOKEN_KEY } from '../firebase.js';

export function BrandMark({ size = 26 }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0b3d2e" />
      <path d="M14 40h6l3-10h18l3 10h6" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="44" r="4.4" fill="#d99a06" />
      <circle cx="42" cy="44" r="4.4" fill="#d99a06" />
      <path d="M20 26l12-9 12 9" fill="none" stroke="#d99a06" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M25 26v6h14v-6" fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ notifications: [], unread: 0 });
  const [pushOn, setPushOn] = useState(() => !!localStorage.getItem(PUSH_TOKEN_KEY));
  const [pushReason, setPushReason] = useState('');
  const [pushBusy, setPushBusy] = useState(false);
  const ref = useRef(null);
  const load = () => api.get('/api/notifications').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  useEffect(() => {
    // Foreground FCM message arrived → refresh the bell immediately.
    const onPush = () => load();
    window.addEventListener('mobilora:push', onPush);
    return () => window.removeEventListener('mobilora:push', onPush);
  }, []);
  const doEnablePush = async () => {
    setPushBusy(true); setPushReason('');
    const r = await enablePush();
    setPushBusy(false);
    if (r.ok) { localStorage.setItem(PUSH_TOKEN_KEY, r.token); setPushOn(true); }
    else setPushReason(r.reason);
  };
  const doDisablePush = async () => {
    await disablePush();
    setPushOn(false);
  };
  useEffect(() => {
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);
  const read = async (n) => {
    setOpen(false);
    if (!n.read_at) { await api.post(`/api/notifications/${n.id}/read`).catch(() => {}); }
    if (n.link) window.location.href = n.link;
  };
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label={`Notifications${data.unread ? `, ${data.unread} unread` : ''}`}>
        <Bell size={17} />
        {data.unread > 0 && <span className="dot" />}
      </button>
      {open && (
        <div className="notif-panel">
          <div className="row between" style={{ padding: '10px 14px', borderBottom: '1px solid var(--line-soft)' }}>
            <strong style={{ fontSize: 14 }}>Notifications</strong>
            {data.unread > 0 && (
              <button className="btn btn-ghost btn-sm" onClick={async () => { await api.post('/api/notifications/read-all'); load(); }}>
                Mark all read
              </button>
            )}
          </div>
          <div style={{ padding: '10px 14px', borderTop: '1px solid var(--line-soft)' }}>
            {pushOn ? (
              <div className="row between">
                <span className="small muted">Push notifications are on for this device</span>
                <button className="btn btn-ghost btn-sm" onClick={doDisablePush}>Turn off</button>
              </div>
            ) : (
              <button className="btn btn-outline btn-sm btn-block" disabled={pushBusy} onClick={doEnablePush}>
                {pushBusy ? 'Enabling…' : 'Enable push notifications on this device'}
              </button>
            )}
            {pushReason && <div className="tiny muted mt-1">{pushReason}</div>}
          </div>
          {data.notifications.length === 0 && <div className="empty" style={{ padding: 26 }}>You're all caught up.</div>}
          {data.notifications.slice(0, 20).map((n) => (
            <a key={n.id} href="#" className={`notif-item ${n.read_at ? '' : 'unread'}`} onClick={(e) => { e.preventDefault(); read(n); }}>
              <div className="row between">
                <strong style={{ fontSize: 13.5 }}>{n.title}</strong>
                <span className="tiny muted">{timeAgo(n.created_at)}</span>
              </div>
              {n.body && <div className="small muted">{n.body}</div>}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, admin, logout, profiles } = useAuth();
  const hasPropertyRole = (profiles || []).some((p) => ['landlord', 'property_agent'].includes(p.kind));
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nav = useNavigate();
  useEffect(() => {
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);
  const initials = (user?.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="menu-wrap" ref={ref}>
      <button className="row" onClick={() => setOpen((o) => !o)} style={{ background: 'none', border: 'none', cursor: 'pointer', gap: 6 }} aria-label="Account menu">
        <span className="avatar">{initials}</span>
        <ChevronDown size={14} className="muted" />
      </button>
      {open && (
        <div className="menu">
          <div style={{ padding: '8px 10px' }}>
            <strong style={{ fontSize: 14 }}>{user.name}</strong>
            <div className="tiny muted">{user.email}</div>
          </div>
          <hr />
          <Link to="/bookings" onClick={() => setOpen(false)}><Truck size={15} /> My bookings</Link>
          <Link to="/favorites" onClick={() => setOpen(false)}><Heart size={15} /> Saved listings</Link>
          <Link to="/messages" onClick={() => setOpen(false)}><MessageSquare size={15} /> Messages</Link>
          <Link to="/profile" onClick={() => setOpen(false)}><User size={15} /> Profile & account types</Link>
          <Link to="/dashboard" onClick={() => setOpen(false)}><LayoutDashboard size={15} /> Provider dashboard</Link>
          {hasPropertyRole && (
            <Link to="/landlord" onClick={() => setOpen(false)}><Building2 size={15} /> Landlord dashboard</Link>
          )}
          {admin && <Link to="/admin" onClick={() => setOpen(false)}><ShieldCheck size={15} /> Admin dashboard</Link>}
          <hr />
          <button onClick={async () => { setOpen(false); await logout(); nav('/'); }}>
            <LogOut size={15} /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function TopNav() {
  const { user } = useAuth();
  const { locations, locationId, setLocationId } = useLoc();
  return (
    <header className="topnav">
      <div className="wrap topnav-inner">
        <Link to="/" className="brand" aria-label="MOVENTRA home"><BrandMark /> <span>MOVENTRA</span></Link>
        <nav className="topnav-links" aria-label="Main">
          <NavLink to="/explore" className={({ isActive }) => (isActive ? 'active' : '')}>Explore</NavLink>
          <NavLink to="/transport" className={({ isActive }) => (isActive ? 'active' : '')}>Transport</NavLink>
          <NavLink to="/properties" className={({ isActive }) => (isActive ? 'active' : '')}>Properties</NavLink>
          {user && <NavLink to="/bookings" className={({ isActive }) => (isActive ? 'active' : '')}>Bookings</NavLink>}
        </nav>
        <div className="topnav-right">
          <div className="loc-picker" title="Search location">
            <MapPin size={14} className="muted" />
            <select value={locationId} onChange={(e) => setLocationId(e.target.value)} aria-label="Select location">
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.name}{l.is_launch ? ' ★' : ''}</option>
              ))}
              <option value="all">All Zambia</option>
            </select>
          </div>
          {user ? (
            <>
              <NotificationsBell />
              <UserMenu />
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm">Sign in</Link>
              <Link to="/register" className="btn btn-primary btn-sm">Join free</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function BottomNav() {
  const { user } = useAuth();
  const item = ({ isActive }) => ({ className: isActive ? 'active' : '' });
  if (!user) {
    return (
      <nav className="bottomnav" aria-label="Mobile">
        <div className="bottomnav-inner">
          <NavLink to="/" {...item} end><Home size={20} /> Home</NavLink>
          <NavLink to="/explore" {...item}><Compass size={20} /> Explore</NavLink>
          <NavLink to="/login" {...item}><User size={20} /> Sign in</NavLink>
        </div>
      </nav>
    );
  }
  return (
    <nav className="bottomnav" aria-label="Mobile">
      <div className="bottomnav-inner">
        <NavLink to="/" {...item} end><Home size={20} /> Home</NavLink>
        <NavLink to="/explore" {...item}><Compass size={20} /> Explore</NavLink>
        <NavLink to="/favorites" {...item}><Heart size={20} /> Saved</NavLink>
        <NavLink to="/bookings" {...item}><Truck size={20} /> Activity</NavLink>
        <NavLink to="/profile" {...item}><User size={20} /> Account</NavLink>
      </div>
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap cols">
        <div>
          <div className="brand" style={{ color: '#fff', marginBottom: 10 }}><BrandMark size={24} /> <span>MOVENTRA</span></div>
          <p className="small" style={{ maxWidth: 320 }}>
            The trusted marketplace for transport, deliveries and property in Zambia.
            Launched in Chama District, growing to Chipata, Lusaka, Kabwe and beyond.
          </p>
          <p className="tiny" style={{ opacity: 0.7 }}>© {new Date().getFullYear()} MOVENTRA. All rights reserved.</p>
        </div>
        <div>
          <h4>Marketplace</h4>
          <ul>
            <li><Link to="/transport">Book transport</Link></li>
            <li><Link to="/transport?category=goods">Deliveries & goods</Link></li>
            <li><Link to="/properties">Rent a property</Link></li>
            <li><Link to="/properties?category=land">Land for sale & lease</Link></li>
            <li><Link to="/properties?category=shop">Commercial spaces</Link></li>
          </ul>
        </div>
        <div>
          <h4>Providers</h4>
          <ul>
            <li><Link to="/register">List your vehicle</Link></li>
            <li><Link to="/register">List your property</Link></li>
            <li><Link to="/dashboard">Provider dashboard</Link></li>
          </ul>
        </div>
        <div>
          <h4>Trust & safety</h4>
          <ul>
            <li><span>Verified drivers & landlords</span></li>
            <li><span>Secure document handling</span></li>
            <li><span>Booking audit trail</span></li>
            <li><Link to="/profile">Report a concern</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}