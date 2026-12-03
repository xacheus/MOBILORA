/* MOBILORA homepage — two marketplaces, one trusted platform. */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, Truck, Building2, ShieldCheck, MessageSquare, CreditCard,
  MapPin, Star, ArrowRight, Car, Package, Sofa, Boxes, Plane, Bus, Bike, Briefcase, PartyPopper, Route
} from 'lucide-react';
import { api, VEHICLE_CATEGORIES, PROPERTY_CATEGORIES } from '../api.js';
import { useLoc } from '../store.jsx';
import { VehicleCard, PropertyCard } from '../components/cards.jsx';
import { Empty } from '../components/ui.jsx';

const TRANSPORT_ICONS = {
  car_hire: Car, private_with_driver: Car, taxi: Bike, airport_transfer: Plane, intercity: Route,
  pickup: Truck, van: Truck, truck: Truck, goods: Package, furniture: Sofa,
  building_materials: Boxes, parcel: Briefcase, event: PartyPopper
};
const PROPERTY_ICONS = {
  single_room: Bike, self_contained: Bike, bedsitter: Bike, one_bedroom: Building2, two_bedroom: Building2,
  three_bedroom: Building2, family_house: Building2, apartment: Building2, student: Briefcase,
  shop: Briefcase, office: Briefcase, warehouse: Boxes, guest_house: Building2, land: MapPin
};

export default function Home() {
  const [tab, setTab] = useState('transport');
  const [q, setQ] = useState('');
  const [featuredV, setFeaturedV] = useState([]);
  const [featuredP, setFeaturedP] = useState([]);
  const [newV, setNewV] = useState([]);
  const [newP, setNewP] = useState([]);
  const { locations, locationId, setLocationId } = useLoc();
  const nav = useNavigate();

  useEffect(() => {
    api.get('/api/vehicles').then((d) => {
      setFeaturedV(d.vehicles.filter((v) => v.is_featured).slice(0, 3));
      setNewV(d.vehicles.slice(0, 3));
    }).catch(() => {});
    api.get('/api/properties').then((d) => {
      setFeaturedP(d.properties.filter((p) => p.is_featured).slice(0, 3));
      setNewP(d.properties.slice(0, 3));
    }).catch(() => {});
  }, []);

  const search = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (tab === 'transport') nav(`/transport?${params}`);
    else nav(`/properties?${params}`);
  };

  return (
    <div>
      <section className="hero">
        <div className="hero-inner">
          <span className="kicker"><MapPin size={13} /> Launching in Chama District, Zambia</span>
          <h1>Book trusted transport. Rent a home you'll love.</h1>
          <p className="lead">
            MOBILORA connects you with verified drivers, vehicle owners, landlords and agents
            across Zambia — one account, two marketplaces, real reviews.
          </p>

          <form className="search-box" onSubmit={search} role="search">
            <div className="search-tabs">
              <button type="button" className={tab === 'transport' ? 'on' : ''} onClick={() => setTab('transport')}>
                <Truck size={15} style={{ verticalAlign: -3 }} /> Transport & deliveries
              </button>
              <button type="button" className={tab === 'property' ? 'on' : ''} onClick={() => setTab('property')}>
                <Building2 size={15} style={{ verticalAlign: -3 }} /> Houses & rooms
              </button>
            </div>
            <div className="search-fields">
              <input className="input" placeholder={tab === 'transport' ? 'e.g. pickup, minibus, airport…' : 'e.g. 2-bedroom, bedsitter, shop…'}
                value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
              <select className="input" value={locationId} onChange={(e) => setLocationId(e.target.value)} aria-label="Location">
                <option value="all">All Zambia</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <input className="input" type="date" aria-label="Date" disabled={tab === 'property'} />
              <button className="btn btn-primary" type="submit"><Search size={16} /> Search</button>
            </div>
          </form>
        </div>
      </section>

      <div className="wrap">
        {/* Categories */}
        <div className="section-head">
          <div>
            <h2>What do you need today?</h2>
            <p className="muted small" style={{ margin: 0 }}>Popular categories across both marketplaces</p>
          </div>
        </div>
        <div className="grid cols-4">
          {['intercity', 'goods', 'building_materials', 'airport_transfer'].map((id) => {
            const Icon = TRANSPORT_ICONS[id];
            const cat = VEHICLE_CATEGORIES.find((c) => c.id === id);
            return (
              <Link key={id} className="cat-tile" to={`/transport?category=${id}`}>
                <span className="ic"><Icon size={20} /></span>
                {cat.label}
              </Link>
            );
          })}
          {['two_bedroom', 'bedsitter', 'shop', 'land'].map((id) => {
            const Icon = PROPERTY_ICONS[id];
            const cat = PROPERTY_CATEGORIES.find((c) => c.id === id);
            return (
              <Link key={id} className="cat-tile" to={`/properties?category=${id}`}>
                <span className="ic"><Icon size={20} /></span>
                {cat.label}
              </Link>
            );
          })}
        </div>

        {/* Featured transport */}
        <div className="section-head">
          <h2>Featured transport</h2>
          <Link to="/transport" className="btn btn-ghost btn-sm">See all <ArrowRight size={14} /></Link>
        </div>
        {featuredV.length ? (
          <div className="grid cols-3">{featuredV.map((v) => <VehicleCard key={v.id} v={v} />)}</div>
        ) : (
          <Empty title="No featured listings yet" hint="Be the first — list your vehicle." />
        )}

        {/* Featured properties */}
        <div className="section-head">
          <h2>Featured homes & spaces</h2>
          <Link to="/properties" className="btn btn-ghost btn-sm">See all <ArrowRight size={14} /></Link>
        </div>
        {featuredP.length ? (
          <div className="grid cols-3">{featuredP.map((p) => <PropertyCard key={p.id} p={p} />)}</div>
        ) : (
          <Empty title="No featured listings yet" hint="Be the first — post a property." />
        )}

        {/* Trust */}
        <div className="section-head"><h2>Why people trust MOBILORA</h2></div>
        <div className="card card-pad">
          <div className="trust-strip">
            <div className="trust-item"><ShieldCheck className="ic" size={22} /><div><strong>Verified providers</strong><div className="small muted">Drivers, vehicles, landlords and agents are checked against real documents before earning a badge.</div></div></div>
            <div className="trust-item"><MessageSquare className="ic" size={22} /><div><strong>Real conversations</strong><div className="small muted">Message providers in-app before you book. Every booking gets a unique reference and status trail.</div></div></div>
            <div className="trust-item"><CreditCard className="ic" size={22} /><div><strong>Safe payments</strong><div className="small muted">Mobile money, bank or cash — payments are only confirmed after the provider verifies them.</div></div></div>
            <div className="trust-item"><Star className="ic" size={22} /><div><strong>Honest reviews</strong><div className="small muted">Only completed trips can be reviewed, and moderation keeps the community clean.</div></div></div>
          </div>
        </div>

        {/* New listings */}
        <div className="section-head">
          <h2>Newest on MOBILORA</h2>
        </div>
        <div className="grid cols-3">
          {newV.slice(0, 1).map((v) => <VehicleCard key={v.id} v={v} />)}
          {newP.slice(0, 2).map((p) => <PropertyCard key={p.id} p={p} />)}
        </div>

        {/* CTA for providers */}
        <div className="card card-pad mt-4" style={{ background: 'linear-gradient(120deg, var(--green-800), var(--green-900))', color: '#fff', border: 'none' }}>
          <div className="row between wrapx">
            <div style={{ maxWidth: 560 }}>
              <h2 style={{ color: '#fff' }}>Own a vehicle or a property?</h2>
              <p className="small" style={{ color: '#cfe5da', margin: 0 }}>
                Join thousands of providers earning on MOBILORA. List free, get verified,
                and reach customers in Chama and beyond.
              </p>
            </div>
            <div className="row">
              <Link to="/register?as=driver" className="btn btn-amber">List a vehicle</Link>
              <Link to="/register?as=landlord" className="btn btn-outline" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,.4)' }}>List a property</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}