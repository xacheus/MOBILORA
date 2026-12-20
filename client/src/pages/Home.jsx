/* MOVENTRA homepage — brand promise → search → services → featured → recent → trust → list-with-us. */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Truck, Building2, ShieldCheck, MessageSquare, CreditCard,
  MapPin, Star, ArrowRight, KeyRound, Map, Store, Hotel, Package, CalendarClock, Heart
} from 'lucide-react';
import { api } from '../api.js';
import { useAuth, useLoc } from '../store.jsx';
import { VehicleCard, PropertyCard } from '../components/cards.jsx';
import { CardSkeletonGrid } from '../components/ui.jsx';

const SERVICES = [
  { to: '/transport', icon: Truck, title: 'Transport', desc: 'Taxis, minibuses, cars' },
  { to: '/transport?category=goods', icon: Package, title: 'Delivery', desc: 'Goods, parcels, materials' },
  { to: '/properties', icon: KeyRound, title: 'Rent a property', desc: 'Rooms to family homes' },
  { to: '/properties?category=land', icon: Map, title: 'Land for sale', desc: 'Plots, docs on file' },
  { to: '/properties?category=shop', icon: Store, title: 'Commercial', desc: 'Shops, offices, storage' },
  { to: '/properties?category=guest_house', icon: Hotel, title: 'Lodges', desc: 'Guest houses & stays' },
];

export default function Home() {
  const [tab, setTab] = useState('transport');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [featuredV, setFeaturedV] = useState([]);
  const [featuredP, setFeaturedP] = useState([]);
  const [recent, setRecent] = useState([]);
  const { user } = useAuth();
  const { locations, locationId, setLocationId } = useLoc();
  const nav = useNavigate();

  useEffect(() => {
    Promise.all([
      api.get('/api/vehicles?sort=newest').catch(() => ({ vehicles: [] })),
      api.get('/api/properties?sort=newest').catch(() => ({ properties: [] })),
    ]).then(([vs, ps]) => {
      // Tolerate a non-JSON/HTML response (e.g. SPA rewrite swallowing /api/*):
      // an exception here used to abort this handler and leave the page half-wired.
      const vehicles = Array.isArray(vs?.vehicles) ? vs.vehicles : [];
      const properties = Array.isArray(ps?.properties) ? ps.properties : [];
      setFeaturedV(vehicles.filter((v) => v.is_featured).slice(0, 3));
      setFeaturedP(properties.filter((p) => p.is_featured).slice(0, 3));
      // Interleave newest transport + property listings for the "recently added" rail.
      const a = vehicles.slice(0, 4).map((v) => ({ kind: 'v', item: v }));
      const b = properties.slice(0, 4).map((p) => ({ kind: 'p', item: p }));
      setRecent([...a.slice(0, 2), ...b.slice(0, 2), ...a.slice(2, 3), ...b.slice(2, 3)]);
    }).finally(() => setLoading(false));
  }, []);

  const search = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    nav(`${tab === 'transport' ? '/transport' : '/properties'}?${params}`);
  };

  return (
    <div>
      {/* 1 · Brand promise + main discovery */}
      <section className="hero">
        <div className="hero-photo" role="img" aria-label="Transport and homes across Zambia" />
        <div className="hero-scrim" />
        <div className="hero-inner">
          <span className="kicker"><MapPin size={13} /> Now serving Chama District · growing nationwide</span>
          <h1>Move, deliver and find your place in Zambia.</h1>
          <p className="lead">
            Book trusted transport and deliveries, rent or buy homes, and find land —
            from verified drivers, landlords and agents, with real reviews behind every listing.
          </p>

          <form className="search-box" onSubmit={search} role="search">
            <div className="search-tabs" role="tablist" aria-label="Search what">
              <button type="button" role="tab" aria-selected={tab === 'transport'} className={tab === 'transport' ? 'on' : ''} onClick={() => setTab('transport')}>
                <Truck size={15} /> Transport & delivery
              </button>
              <button type="button" role="tab" aria-selected={tab === 'property'} className={tab === 'property' ? 'on' : ''} onClick={() => setTab('property')}>
                <Building2 size={15} /> Property & land
              </button>
            </div>
            <div className="search-fields">
              <input className="input" placeholder={tab === 'transport' ? 'Pickup, minibus, airport transfer…' : '2-bedroom, bedsitter, plot, shop…'}
                value={q} onChange={(e) => setQ(e.target.value)} aria-label="What are you looking for?" />
              <select className="input" value={locationId} onChange={(e) => setLocationId(e.target.value)} aria-label="Location">
                <option value="all">All Zambia</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <button className="btn btn-primary" type="submit"><Search size={16} /> Search</button>
            </div>
          </form>
        </div>
      </section>

      <div className="wrap">
        {/* 2 · Services, organised — compact responsive grid, no forced swiping */}
        <div className="section-head">
          <div>
            <h2>What do you need today?</h2>
            <p className="sub">Six services, one trusted marketplace</p>
          </div>
          <Link to="/explore" className="btn btn-ghost btn-sm">Explore all <ArrowRight size={14} /></Link>
        </div>
        <div className="grid cols-6">
          {SERVICES.map((s) => (
            <Link key={s.title} to={s.to} className="cat-tile">
              <span className="ic"><s.icon size={18} /></span>
              <span>
                <span style={{ display: 'block', color: 'inherit' }}>{s.title}</span>
                <span className="desc">{s.desc}</span>
              </span>
            </Link>
          ))}
        </div>

        {/* 3 · Featured */}
        <div className="section-head">
          <div>
            <h2>Featured this week</h2>
            <p className="sub">Hand-picked, verified listings from trusted providers</p>
          </div>
        </div>
        {loading ? (
          <CardSkeletonGrid count={3} />
        ) : featuredV.length + featuredP.length > 0 ? (
          <div className="grid cols-3">
            {featuredV.map((v) => <VehicleCard key={`v${v.id}`} v={v} />)}
            {featuredP.slice(0, Math.max(0, 3 - featuredV.length)).map((p) => <PropertyCard key={`p${p.id}`} p={p} />)}
          </div>
        ) : (
          <div className="card card-pad center muted small">No featured listings yet — be the first to list with MOVENTRA.</div>
        )}

        {/* 4 · Recently added */}
        <div className="section-head">
          <h2>Recently added</h2>
          <div className="row" style={{ gap: 6 }}>
            <Link to="/transport" className="btn btn-ghost btn-sm">Transport <ArrowRight size={14} /></Link>
            <Link to="/properties" className="btn btn-ghost btn-sm">Properties <ArrowRight size={14} /></Link>
          </div>
        </div>
        {loading ? (
          <CardSkeletonGrid count={4} />
        ) : (
          <div className="grid cols-4">
            {recent.map(({ kind, item }) =>
              kind === 'v' ? <VehicleCard key={`rv${item.id}`} v={item} /> : <PropertyCard key={`rp${item.id}`} p={item} />)}
          </div>
        )}

        {/* Personalised strip for signed-in users (recommendations entry point) */}
        {user && (
          <div className="grid cols-3 mt-4">
            <Link to="/bookings" className="card card-pad row" style={{ gap: 12, color: 'inherit' }}>
              <span style={{ width: 38, height: 38, borderRadius: 8, background: 'var(--brand-50)', color: 'var(--brand-700)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><CalendarClock size={18} /></span>
              <span className="grow"><span style={{ display: 'block', fontWeight: 700, fontSize: 14 }}>Your bookings</span><span className="tiny muted">Track trips, viewings & payments</span></span>
            </Link>
            <Link to="/messages" className="card card-pad row" style={{ gap: 12, color: 'inherit' }}>
              <span style={{ width: 38, height: 38, borderRadius: 8, background: 'var(--brand-50)', color: 'var(--brand-700)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><MessageSquare size={18} /></span>
              <span className="grow"><span style={{ display: 'block', fontWeight: 700, fontSize: 14 }}>Messages</span><span className="tiny muted">Pick up where you left off</span></span>
            </Link>
            <Link to="/favorites" className="card card-pad row" style={{ gap: 12, color: 'inherit' }}>
              <span style={{ width: 38, height: 38, borderRadius: 8, background: 'var(--brand-50)', color: 'var(--brand-700)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Heart size={18} /></span>
              <span className="grow"><span style={{ display: 'block', fontWeight: 700, fontSize: 14 }}>Saved listings</span><span className="tiny muted">Your shortlist across both markets</span></span>
            </Link>
          </div>
        )}

        {/* 5 · Supporting info — trust */}
        <div className="section-head"><h2>Why people trust MOVENTRA</h2></div>
        <div className="card card-pad">
          <div className="trust-strip">
            <div className="trust-item"><ShieldCheck className="ic" size={22} /><div><strong>Verified providers</strong><div className="small muted">Drivers, vehicles, landlords and agents are checked against real documents before earning a badge.</div></div></div>
            <div className="trust-item"><MessageSquare className="ic" size={22} /><div><strong>Real conversations</strong><div className="small muted">Message providers in-app before you book. Every booking gets a unique reference and status trail.</div></div></div>
            <div className="trust-item"><CreditCard className="ic" size={22} /><div><strong>Safe payments</strong><div className="small muted">Mobile money, bank or cash — payments are only confirmed after the provider verifies them.</div></div></div>
            <div className="trust-item"><Star className="ic" size={22} /><div><strong>Honest reviews</strong><div className="small muted">Only completed trips can be reviewed, and moderation keeps the community clean.</div></div></div>
          </div>
        </div>

        {/* 6 · Supply-side CTA */}
        <div className="card mt-4" style={{ background: 'var(--brand-900)', color: '#fff', border: 'none' }}>
          <div className="card-pad row between wrapx" style={{ padding: 24 }}>
            <div style={{ maxWidth: 560 }}>
              <h2 style={{ color: '#fff', fontFamily: 'var(--font-display)' }}>Own a vehicle or a property?</h2>
              <p className="small" style={{ color: '#bcd6c9', margin: 0 }}>
                List free on MOVENTRA, get verified, and reach customers in Chama and beyond.
                Providers keep what they earn — we charge a small success fee only when a booking completes.
              </p>
            </div>
            <div className="row wrapx">
              <Link to="/register?as=driver" className="btn btn-accent">List a vehicle</Link>
              <Link to="/register?as=landlord" className="btn" style={{ background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,.35)' }}>List a property</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}