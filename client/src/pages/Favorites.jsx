/* Saved vehicles & properties. */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../store.jsx';
import { VehicleCard, PropertyCard } from '../components/cards.jsx';
import { Empty, Spinner } from '../components/ui.jsx';

export default function Favorites() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!user) return;
    const load = () => api.get('/api/favorites').then(setData).catch(() => setData({ vehicles: [], properties: [] }));
    load();
    window.addEventListener('mobilora:fav', load);
    return () => window.removeEventListener('mobilora:fav', load);
  }, [user]);
  if (!user) return <Empty title="Sign in to see your saved listings" action={<Link className="btn btn-primary" to="/login">Sign in</Link>} />;
  if (!data) return <Spinner />;
  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <h1>Saved listings</h1>
      {data.vehicles.length === 0 && data.properties.length === 0 && (
        <Empty icon={<Heart size={34} />} title="Nothing saved yet"
          hint="Tap the heart on any listing to keep it here." />
      )}
      {data.vehicles.length > 0 && (
        <>
          <div className="section-head"><h2>Vehicles</h2></div>
          <div className="grid cols-3">{data.vehicles.map((v) => <VehicleCard key={v.id} v={v} />)}</div>
        </>
      )}
      {data.properties.length > 0 && (
        <>
          <div className="section-head"><h2>Properties</h2></div>
          <div className="grid cols-3">{data.properties.map((p) => <PropertyCard key={p.id} p={p} />)}</div>
        </>
      )}
    </div>
  );
}