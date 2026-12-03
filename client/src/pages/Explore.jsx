/* MOVENTRA explore hub — the organised catalogue of every service. */
import React from 'react';
import { Link } from 'react-router-dom';
import {
  Truck, Package, KeyRound, Map, Store, Hotel,
  CalendarClock, MessageSquare, Heart, ArrowRight
} from 'lucide-react';
import { useAuth } from '../store.jsx';
import { PROPERTY_CATEGORIES } from '../api.js';

const SERVICES = [
  { to: '/transport', icon: Truck, title: 'Book transport', desc: 'Taxis, minibuses, cars & airport transfers' },
  { to: '/transport?category=goods', icon: Package, title: 'Delivery & goods', desc: 'Parcels, furniture, building materials' },
  { to: '/properties', icon: KeyRound, title: 'Rent a property', desc: 'Rooms, houses, apartments & student stays' },
  { to: '/properties?category=land', icon: Map, title: 'Land for sale & lease', desc: 'Plots with verified ownership documents' },
  { to: '/properties?category=shop', icon: Store, title: 'Commercial spaces', desc: 'Shops, offices & warehouses' },
  { to: '/properties?category=guest_house', icon: Hotel, title: 'Guest houses & lodges', desc: 'Lodges and hospitality venues' },
];

const QUICK_TYPES = ['bedsitter', 'self_contained', 'one_bedroom', 'two_bedroom', 'family_house', 'apartment', 'student'];

export default function Explore() {
  const { user } = useAuth();
  return (
    <div className="wrap" style={{ paddingTop: 24, paddingBottom: 8 }}>
      <h1 style={{ marginBottom: 4 }}>Explore MOVENTRA</h1>
      <p className="muted" style={{ maxWidth: 560 }}>
        Everything on the marketplace in one place — transport and deliveries on one side,
        homes, land and commercial property on the other.
      </p>

      <div className="grid cols-3 mt-3">
        {SERVICES.map((s) => (
          <Link key={s.title} to={s.to} className="cat-tile" style={{ padding: 18 }}>
            <span className="ic"><s.icon size={18} /></span>
            <span>
              <span style={{ display: 'block', fontSize: 14.5, fontWeight: 700, color: 'var(--n-900)' }}>{s.title}</span>
              <span className="desc" style={{ display: 'block', marginTop: 2 }}>{s.desc}</span>
            </span>
            <ArrowRight size={15} className="muted" style={{ marginTop: 'auto' }} />
          </Link>
        ))}
      </div>

      <div className="section-head">
        <h2>Popular property types</h2>
      </div>
      <div className="chip-row">
        {QUICK_TYPES.map((id) => (
          <Link key={id} className="chip" to={`/properties?category=${id}`}>
            {PROPERTY_CATEGORIES.find((c) => c.id === id)?.label || id}
          </Link>
        ))}
      </div>

      {user && (
        <>
          <div className="section-head">
            <h2>Your activity</h2>
          </div>
          <div className="grid cols-3">
            <Link to="/bookings" className="card card-pad row" style={{ gap: 12, color: 'inherit' }}>
              <span className="ic" style={{ width: 38, height: 38, borderRadius: 8, background: 'var(--brand-50)', color: 'var(--brand-700)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><CalendarClock size={18} /></span>
              <span className="grow"><span style={{ display: 'block', fontWeight: 700, fontSize: 14 }}>Bookings</span><span className="tiny muted">Track and manage trips & viewings</span></span>
            </Link>
            <Link to="/messages" className="card card-pad row" style={{ gap: 12, color: 'inherit' }}>
              <span style={{ width: 38, height: 38, borderRadius: 8, background: 'var(--brand-50)', color: 'var(--brand-700)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><MessageSquare size={18} /></span>
              <span className="grow"><span style={{ display: 'block', fontWeight: 700, fontSize: 14 }}>Messages</span><span className="tiny muted">Chat with drivers, landlords & agents</span></span>
            </Link>
            <Link to="/favorites" className="card card-pad row" style={{ gap: 12, color: 'inherit' }}>
              <span style={{ width: 38, height: 38, borderRadius: 8, background: 'var(--brand-50)', color: 'var(--brand-700)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Heart size={18} /></span>
              <span className="grow"><span style={{ display: 'block', fontWeight: 700, fontSize: 14 }}>Saved listings</span><span className="tiny muted">Your shortlist, ready when you are</span></span>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}