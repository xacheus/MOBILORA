/* Property marketplace search. */
import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Building2, SlidersHorizontal, X } from 'lucide-react';
import { api, PROPERTY_CATEGORIES } from '../api.js';
import { useLoc } from '../store.jsx';
import { PropertyCard } from '../components/cards.jsx';
import { Empty, CardSkeletonGrid } from '../components/ui.jsx';

export default function PropertySearch() {
  const [params, setParams] = useSearchParams();
  const { locations, locationId, setLocationId } = useLoc();
  const [data, setData] = useState({ properties: [], count: 0 });
  const [loading, setLoading] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const q = params.get('q') || '';
  const category = params.get('category') || 'all';
  const max_rent = params.get('max_rent') || '';
  const bedrooms = params.get('bedrooms') || 'any';
  const sort = params.get('sort') || 'featured';
  const activeCount = [q, category !== 'all' && category, max_rent, bedrooms !== 'any' && bedrooms, sort !== 'featured' && sort].filter(Boolean).length;

  const set = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v == null || v === 'any') next.delete(k); else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  useEffect(() => {
    setLoading(true);
    const sp = new URLSearchParams();
    if (String(locationId) !== 'all') sp.set('location', locationId);
    if (category !== 'all') sp.set('category', category);
    if (q) sp.set('q', q);
    if (max_rent) sp.set('max_rent', max_rent);
    if (bedrooms !== 'any') sp.set('bedrooms', bedrooms);
    if (sort !== 'featured') sp.set('sort', sort);
    api.get(`/api/properties?${sp}`).then(setData).catch(() => setData({ properties: [], count: 0 })).finally(() => setLoading(false));
  }, [locationId, category, q, max_rent, bedrooms, sort]);

  return (
    <div className="wrap" style={{ paddingTop: 22 }}>
      <div className="row between wrapx mb-2">
        <div>
          <h1 style={{ marginBottom: 2 }}>Homes, rooms & spaces</h1>
          <p className="muted small" style={{ margin: 0 }}>
            {loading ? 'Searching…' : `${data.count} propert${data.count === 1 ? 'y' : 'ies'} available`}
            {String(locationId) !== 'all' && ` in ${locations.find((l) => l.id === locationId)?.name || ''}`}
          </p>
        </div>
        <Link to="/register?as=landlord" className="btn btn-outline"><Building2 size={15} /> List a property</Link>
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
          <input className="input" placeholder="Town, area, keyword…" value={q} onChange={(e) => set({ q: e.target.value })} aria-label="Search properties" />
        </div>
        <div className="field">
          <label>Property type</label>
          <select className="input" value={category} onChange={(e) => set({ category: e.target.value })}>
            <option value="all">All types</option>
            {PROPERTY_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Max rent (K/month)</label>
          <input className="input" type="number" min="0" value={max_rent} onChange={(e) => set({ max_rent: e.target.value })} />
        </div>
        <div className="field">
          <label>Bedrooms</label>
          <select className="input" value={bedrooms} onChange={(e) => set({ bedrooms: e.target.value })}>
            <option value="any">Any</option>
            <option value="0">Room / bedsitter</option>
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="4plus">4+</option>
          </select>
        </div>
        <div className="field">
          <label>Sort by</label>
          <select className="input" value={sort} onChange={(e) => set({ sort: e.target.value })}>
            <option value="featured">Featured first</option>
            <option value="newest">Newest</option>
            <option value="rent_asc">Rent: low → high</option>
            <option value="rent_desc">Rent: high → low</option>
          </select>
        </div>
      </form>

      <div className="chip-row mb-2" role="group" aria-label="Quick types">
        <button className={`chip ${category === 'all' ? 'on' : ''}`} onClick={() => set({ category: 'all' })}>All types</button>
        {[['bedsitter', 'Bedsitter'], ['self_contained', 'Self-contained'], ['two_bedroom', '2-bedroom'], ['family_house', 'Family house'], ['shop', 'Shop'], ['land', 'Land']].map(([id, label]) => (
          <button key={id} className={`chip ${category === id ? 'on' : ''}`} onClick={() => set({ category: id })}>{label}</button>
        ))}
      </div>

      {loading ? <CardSkeletonGrid count={6} /> : data.properties.length ? (
        <div className="grid cols-3">{data.properties.map((p) => <PropertyCard key={p.id} p={p} />)}</div>
      ) : (
        <Empty icon={<Search size={34} />} title="No properties match your search"
          hint="Try another location, type or budget."
          action={<button className="btn btn-outline" onClick={() => setParams({}, { replace: true })}>Clear filters</button>} />
      )}
    </div>
  );
}