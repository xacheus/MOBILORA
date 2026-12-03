/* Listing cards used across search, home and dashboards. */
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapPin, Heart, BedDouble, Bath, Users, Gauge } from 'lucide-react';
import { api, fmtZMW, VEHICLE_CATEGORIES, PROPERTY_CATEGORIES, catLabel, mediaUrl } from '../api.js';
import { useAuth } from '../store.jsx';
import { Badge, Stars, VerifiedBadge } from './ui.jsx';

const cover = (photos) => (photos?.[0] ? mediaUrl(photos[0]) : null);
const unitSuffix = { trip: '/trip', day: '/day', km: '/km', hour: '/hour' };

export function VehicleCard({ v }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const toggleFav = async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!user) return nav('/login');
    await api.post('/api/favorites/toggle', { kind: 'vehicle', item_id: v.id }).catch(() => {});
    window.dispatchEvent(new Event('mobilora:fav'));
  };
  return (
    <Link to={`/transport/${v.id}`} className="list-card">
      <div className="thumb">
        {cover(v.photos) ? <img src={cover(v.photos)} alt={v.title} loading="lazy" /> : <div className="skeleton" style={{ height: '100%' }} />}
        <span className="flag row" style={{ gap: 5 }}>
          {v.is_featured && <Badge kind="featured">Featured</Badge>}
          {v.verified ? <Badge kind="verified"><ShieldMini /> Verified</Badge> : null}
        </span>
        {user && (
          <button className={`fav ${v.is_favorite ? 'on' : ''}`} onClick={toggleFav} aria-label="Save to favourites">
            <Heart size={16} fill={v.is_favorite ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>
      <div className="body">
        <div className="title">{v.title}</div>
        <div className="meta">
          <span><MapPin size={12} style={{ verticalAlign: -2 }} /> {v.location_name || '—'}</span>
          <span>·</span>
          <span>{catLabel(VEHICLE_CATEGORIES, v.category)}</span>
        </div>
        <div className="meta">
          {v.seats ? <span><Users size={12} style={{ verticalAlign: -2 }} /> {v.seats} seats</span> : null}
          {v.load_capacity ? <span><Gauge size={12} style={{ verticalAlign: -2 }} /> {v.load_capacity}</span> : null}
          <span style={{ marginLeft: 'auto' }}><Stars value={v.owner_rating} count={v.owner_reviews} /></span>
        </div>
        <div className="price">{fmtZMW(v.price)} <span>{unitSuffix[v.price_unit] || ''}</span></div>
      </div>
    </Link>
  );
}

export function PropertyCard({ p }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const toggleFav = async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!user) return nav('/login');
    await api.post('/api/favorites/toggle', { kind: 'property', item_id: p.id }).catch(() => {});
    window.dispatchEvent(new Event('mobilora:fav'));
  };
  return (
    <Link to={`/properties/${p.id}`} className="list-card">
      <div className="thumb">
        {cover(p.photos) ? <img src={cover(p.photos)} alt={p.title} loading="lazy" /> : <div className="skeleton" style={{ height: '100%' }} />}
        <span className="flag row" style={{ gap: 5 }}>
          {p.is_featured && <Badge kind="featured">Featured</Badge>}
          {p.verified ? <Badge kind="verified"><ShieldMini /> Verified</Badge> : null}
        </span>
        {user && (
          <button className={`fav ${p.is_favorite ? 'on' : ''}`} onClick={toggleFav} aria-label="Save to favourites">
            <Heart size={16} fill={p.is_favorite ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>
      <div className="body">
        <div className="title">{p.title}</div>
        <div className="meta">
          <span><MapPin size={12} style={{ verticalAlign: -2 }} /> {p.town || p.location_name || '—'}</span>
          <span>·</span>
          <span>{catLabel(PROPERTY_CATEGORIES, p.category)}</span>
        </div>
        <div className="meta">
          {p.bedrooms > 0 && <span><BedDouble size={12} style={{ verticalAlign: -2 }} /> {p.bedrooms} bed{p.bedrooms > 1 ? 's' : ''}</span>}
          {p.bathrooms ? <span><Bath size={12} style={{ verticalAlign: -2 }} /> {p.bathrooms} bath</span> : null}
          <span style={{ marginLeft: 'auto' }}><Stars value={p.owner_rating} count={p.owner_reviews} /></span>
        </div>
        <div className="price">{fmtZMW(p.rent)} <span>/month</span></div>
      </div>
    </Link>
  );
}

const ShieldMini = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
    <path d="M12 2l8 4v6c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
);

export function ListingGrid({ items, render }) {
  return <div className="grid cols-3">{items.map((it) => render(it))}</div>;
}