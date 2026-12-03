/* Transport marketplace search. */
import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, Truck, X } from 'lucide-react';
import { api, VEHICLE_CATEGORIES } from '../api.js';
import { useLoc } from '../store.jsx';
import { VehicleCard } from '../components/cards.jsx';
import { Empty, CardSkeletonGrid } from '../components/ui.jsx';

export default function TransportSearch() {
  const [params, setParams] = useSearchParams();
  const { locations, locationId, setLocationId } = useLoc();
  const [data, setData] = useState({ vehicles: [], count: 0 });
  const [loading, setLoading] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const q = params.get('q') || '';
  const category = params.get('category') || 'all';
  const min = params.get('min') || '';
  const max = params.get('max') || '';
  const sort = params.get('sort') || 'featured';
  const activeCount = [q, category !== 'all' && category, min, max, sort !== 'featured' && sort].filter(Boolean).length;

  const set = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v == null) next.delete(k); else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  useEffect(() => {
    setLoading(true);
    const sp = new URLSearchParams();
    if (String(locationId) !== 'all') sp.set('location', locationId);
    if (category !== 'all') sp.set('category', category);
    if (q) sp.set('q', q);
    if (min) sp.set('min', min);
    if (max) sp.set('max', max);
    if (sort !== 'featured') sp.set('sort', sort);
    api.get(`/api/vehicles?${sp}`).then(setData).catch(() => setData({ vehicles: [], count: 0 })).finally(() => setLoading(false));
  }, [locationId, category, q, min, max, sort]);

  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <div className="row between wrapx mb-2">
        <div>
          <h1 style={{ marginBottom: 2 }}>Transport & deliveries</h1>
          <p className="muted small" style={{ margin: 0 }}>
            {loading ? 'Searching…' : `${data.count} vehicle${data.count === 1 ? '' : 's'} available`}
            {String(locationId) !== 'all' && ` in ${locations.find((l) => l.id === locationId)?.name || ''}`}
          </p>
        </div>
        <Link to="/register?as=driver" className="btn btn-outline"><Truck size={15} /> List your vehicle</Link>
      </div>

      <div className="row between wrapx mb-2">
        <button type="button" className="btn btn-outline btn-sm filters-toggle"
          aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}>
          <SlidersHorizontal size={14} /> Filters
          {activeCount > 0 && <span className="badge badge-verified">{activeCount}</span>}
          {filtersOpen ? <X size={13} /> : null}
        </button>
      </div>

      <form className={`filter-bar mb-2 ${filtersOpen ? 'open' : ''}`} onSubmit={(e) => e.preventDefault()}>
        <div className="field">
          <label>Search</label>
          <div className="row" style={{ gap: 6 }}>
            <input className="input" placeholder="Minibus, pickup, airport…" value={q}
              onChange={(e) => set({ q: e.target.value })} aria-label="Search vehicles" />
          </div>
        </div>
        <div className="field">
          <label>Category</label>
          <select className="input" value={category} onChange={(e) => set({ category: e.target.value })}>
            <option value="all">All categories</option>
            {VEHICLE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Min price (K)</label>
          <input className="input" type="number" min="0" value={min} onChange={(e) => set({ min: e.target.value })} />
        </div>
        <div className="field">
          <label>Max price (K)</label>
          <input className="input" type="number" min="0" value={max} onChange={(e) => set({ max: e.target.value })} />
        </div>
        <div className="field">
          <label>Sort by</label>
          <select className="input" value={sort} onChange={(e) => set({ sort: e.target.value })}>
            <option value="featured">Featured first</option>
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low → high</option>
            <option value="price_desc">Price: high → low</option>
          </select>
        </div>
      </form>

      <div className="chip-row mb-2" role="group" aria-label="Quick categories">
        <button className={`chip ${category === 'all' ? 'on' : ''}`} onClick={() => set({ category: 'all' })}>All</button>
        {[['intercity', 'Town-to-town'], ['goods', 'Goods'], ['parcel', 'Parcels'], ['airport_transfer', 'Airport'], ['taxi', 'Taxi'], ['pickup', 'Pickup']].map(([id, label]) => (
          <button key={id} className={`chip ${category === id ? 'on' : ''}`} onClick={() => set({ category: id })}>{label}</button>
        ))}
      </div>

      {loading ? <CardSkeletonGrid count={6} /> : data.vehicles.length ? (
        <div className="grid cols-3">{data.vehicles.map((v) => <VehicleCard key={v.id} v={v} />)}</div>
      ) : (
        <Empty icon={<Search size={34} />} title="No vehicles match your search"
          hint="Try a different location, category or price range."
          action={<button className="btn btn-outline" onClick={() => setParams({}, { replace: true })}>Clear filters</button>} />
      )}
    </div>
  );
}