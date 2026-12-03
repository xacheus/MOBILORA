/* MOVENTRA listing cards — decision surfaces shared by search, home and dashboards.
   Priority on card: photo → price → key facts → one status signal. Nothing else. */
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapPin, Heart, BedDouble, Bath, Users, Gauge } from 'lucide-react';
import { api, fmtZMW, VEHICLE_CATEGORIES, PROPERTY_CATEGORIES, catLabel, mediaUrl } from '../api.js';
import { useAuth } from '../store.jsx';
import { Badge, Stars } from './ui.jsx';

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
        {cover(v.photos)
          ? <img src={cover(v.photos)} alt={v.title} loading="lazy" decoding="async" />
          : <div className="skeleton" style={{ height: '100%' }} />}
        <span className="flag">
          {v.is_featured && <Badge kind="featured">Featured</Badge>}
          {v.verified ? <Badge kind="verified">Verified</Badge> : null}
          {v.status && v.status !== 'active' ? <Badge kind="muted">{v.status.replace(/_/g, ' ')}</Badge> : null}
        </span>
        {user && (
          <button className={`fav ${v.is_favorite ? 'on' : ''}`} onClick={toggleFav} aria-label={v.is_favorite ? 'Remove from saved' : 'Save listing'}>
            <Heart size={16} fill={v.is_favorite ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>
      <div className="body">
        <div className="title">{v.title}</div>
        <div className="meta">
          <MapPin size={12} /><span>{v.location_name || '—'}</span>
          <span>·</span><span>{catLabel(VEHICLE_CATEGORIES, v.category)}</span>
        </div>
        {(v.seats || v.load_capacity) && (
          <div className="facts">
            {v.seats ? <span><Users size={13} /> {v.seats} seats</span> : null}
            {v.load_capacity ? <span><Gauge size={13} /> {v.load_capacity}</span> : null}
          </div>
        )}
        <div className="foot">
          <div className="price">{fmtZMW(v.price)} <span>{unitSuffix[v.price_unit] || ''}</span></div>
          <Stars value={v.owner_rating} count={v.owner_reviews} />
        </div>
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
  const isLand = p.category === 'land';
  return (
    <Link to={`/properties/${p.id}`} className="list-card">
      <div className="thumb">
        {cover(p.photos)
          ? <img src={cover(p.photos)} alt={p.title} loading="lazy" decoding="async" />
          : <div className="skeleton" style={{ height: '100%' }} />}
        <span className="flag">
          {p.is_featured && <Badge kind="featured">Featured</Badge>}
          {p.verified ? <Badge kind="verified">Verified</Badge> : null}
          {p.status && p.status !== 'active' ? <Badge kind="muted">{p.status.replace(/_/g, ' ')}</Badge> : null}
        </span>
        {user && (
          <button className={`fav ${p.is_favorite ? 'on' : ''}`} onClick={toggleFav} aria-label={p.is_favorite ? 'Remove from saved' : 'Save listing'}>
            <Heart size={16} fill={p.is_favorite ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>
      <div className="body">
        <div className="title">{p.title}</div>
        <div className="meta">
          <MapPin size={12} /><span>{p.town || p.location_name || '—'}</span>
          <span>·</span><span>{catLabel(PROPERTY_CATEGORIES, p.category)}</span>
        </div>
        {(p.bedrooms > 0 || p.bathrooms) && (
          <div className="facts">
            {p.bedrooms > 0 ? <span><BedDouble size={13} /> {p.bedrooms} bed{p.bedrooms > 1 ? 's' : ''}</span> : null}
            {p.bathrooms ? <span><Bath size={13} /> {p.bathrooms} bath{p.bathrooms > 1 ? 's' : ''}</span> : null}
            {isLand ? <span>Land · docs on file</span> : null}
          </div>
        )}
        <div className="foot">
          <div className="price">{fmtZMW(p.rent)} <span>{isLand ? '/lease' : '/month'}</span></div>
          <Stars value={p.owner_rating} count={p.owner_reviews} />
        </div>
      </div>
    </Link>
  );
}

export function ListingGrid({ items, render }) {
  return <div className="grid cols-3">{items.map((it) => render(it))}</div>;
}