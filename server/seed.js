/**
 * MOVENTRA — seed script.
 *   node server/seed.js            → seeds only if the database is empty
 *   node server/seed.js --force    → seeds even if data exists (adds demo content)
 *   node server/seed.js --reset    → deletes the DB and reseeds from scratch
 *
 * Demo accounts (password for all: Password123!)
 *   admin@mobilora.zm      Administrator
 *   joseph@mobilora.zm     Driver + vehicle owner (Chama) — verified
 *   bright@mobilora.zm     Driver / goods transport (Chipata) — verified
 *   samuel@mobilora.zm     Transport company "Mwansa Haulage" (Kabwe) — verified
 *   grace@mobilora.zm      Landlord + property agent (Lusaka) — verified
 *   daniel@mobilora.zm     Landlord (Chama) — verified
 *   peter@mobilora.zm      Landlord (Chipata) — verified
 *   faith@mobilora.zm      Landlord (Chama) — PENDING verification (admin demo)
 *   patient@mobilora.zm    Customer
 *   esther@mobilora.zm     Customer
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import bcrypt from 'bcryptjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.MOVENTRA_DB || path.join(__dirname, 'data', 'mobilora.db');
const RESET = process.argv.includes('--reset');
const FORCE = process.argv.includes('--force');

if (RESET) {
  for (const suffix of ['', '-wal', '-shm']) {
    try { fs.rmSync(DB_PATH + suffix, { force: true }); } catch { /* ignore */ }
  }
  console.log('Removed existing database — reseeding…');
  execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--force'], { stdio: 'inherit' });
  process.exit(0);
}

const { db, ref } = await import('./db.js');

const existing = db.prepare('SELECT COUNT(*) n FROM users').get().n;
if (existing > 0 && !FORCE) {
  console.log(`Database already has ${existing} users. Use --force to seed anyway, or --reset to wipe.`);
  process.exit(0);
}

const hash = bcrypt.hashSync('Password123!', 10);
const J = (x) => JSON.stringify(x);
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 19).replace('T', ' ');
const daysAhead = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const tx = db.prepare('BEGIN');
const txCommit = db.prepare('COMMIT');
tx.run();

try {
  /* ---------------- Locations ---------------- */
  const locations = [
    ['Chama', 'Chama District', 'Eastern Province', 'Zambia', 1, 1],
    ['Chadiza', 'Chadiza District', 'Eastern Province', 'Zambia', 0, 1],
    ['Chipata', 'Chipata Urban', 'Eastern Province', 'Zambia', 0, 1],
    ['Petauke', 'Petauke District', 'Eastern Province', 'Zambia', 0, 1],
    ['Lundazi', 'Lundazi District', 'Eastern Province', 'Zambia', 0, 1],
    ['Lusaka', 'Lusaka Urban', 'Lusaka Province', 'Zambia', 0, 1],
    ['Kabwe', 'Kabwe Urban', 'Central Province', 'Zambia', 0, 1],
    ['Ndola', 'Ndola Urban', 'Copperbelt Province', 'Zambia', 0, 1],
    ['Kitwe', 'Kitwe Urban', 'Copperbelt Province', 'Zambia', 0, 1],
    ['Kapiri Mposhi', 'Kapiri Mposhi District', 'Central Province', 'Zambia', 0, 1],
    ['Serenje', 'Serenje District', 'Central Province', 'Zambia', 0, 1],
    ['Mpika', 'Mpika District', 'Northern Province', 'Zambia', 0, 1],
    ['Dar es Salaam', '—', 'Dar es Salaam', 'Tanzania', 0, 0] // future expansion
  ];
  const locId = {};
  for (const l of locations) {
    const info = db.prepare('INSERT INTO locations (name, district, province, country, is_launch, active) VALUES (?,?,?,?,?,?)').run(...l);
    locId[l[0]] = info.lastInsertRowid;
  }

  /* ---------------- Users ---------------- */
  const users = [
    // email, name, phone, admin, home location
    ['admin@mobilora.zm', 'MOVENTRA Admin', '+260 97 100 0000', 1, 'Lusaka'],
    ['joseph@mobilora.zm', 'Joseph Phiri', '+260 97 234 5678', 0, 'Chama'],
    ['bright@mobilora.zm', 'Bright Banda', '+260 96 333 2211', 0, 'Chipata'],
    ['samuel@mobilora.zm', 'Samuel Mwansa', '+260 95 555 8765', 0, 'Kabwe'],
    ['grace@mobilora.zm', 'Grace Tembo', '+260 97 777 1234', 0, 'Lusaka'],
    ['daniel@mobilora.zm', 'Daniel Kapambwe', '+260 96 888 4567', 0, 'Chama'],
    ['peter@mobilora.zm', 'Peter Zgambo', '+260 95 222 9090', 0, 'Chipata'],
    ['faith@mobilora.zm', 'Faith Mwansa', '+260 97 414 5566', 0, 'Chama'],
    ['patient@mobilora.zm', 'Patient Mwale', '+260 96 606 7171', 0, 'Chama'],
    ['esther@mobilora.zm', 'Esther Chuuma', '+260 97 818 2929', 0, 'Chipata'],
    ['chanda@mobilora.zm', 'Chanda Mwape', '+260 96 121 3131', 0, 'Lusaka']
  ];
  const uid = {};
  for (const [email, name, phone, admin, home] of users) {
    const info = db.prepare('INSERT INTO users (name, email, phone, password_hash, is_admin, home_location, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(name, email, phone, hash, admin, locId[home], daysAgo(120 - Object.keys(uid).length * 7));
    uid[email.split('@')[0]] = info.lastInsertRowid;
  }

  /* ---------------- Provider profiles ---------------- */
  const profiles = [
    // user, kind, business, about, areas, status, docs
    ['joseph', 'driver', null, 'Professional minibus driver on the Chama–Chipata route for 8 years. Safe, punctual, friendly.', 'Chama, Chipata, Chadiza, Petauke', 'verified', []],
    ['joseph', 'vehicle_owner', null, null, 'Chama', 'verified', []],
    ['bright', 'driver', 'B. Banda Goods Express', 'Pickup and cargo specialist. I deliver goods across Eastern Province.', 'Chipata, Petauke, Lundazi, Chama', 'verified', []],
    ['samuel', 'vehicle_owner', 'Mwansa Haulage Ltd', 'Registered haulage company. Trucks, vans and crew for heavy loads.', 'Kabwe, Lusaka, Serenje, Kapiri Mposhi', 'verified', []],
    ['grace', 'landlord', 'Tembo Homes', 'I own and manage rental homes in Lusaka and Chipata. Clean, secure, fairly priced.', 'Lusaka, Chipata', 'verified', []],
    ['grace', 'property_agent', 'Grace Property Care', 'Trusted property agent managing rentals on behalf of owners.', 'Lusaka', 'verified', []],
    ['daniel', 'landlord', null, 'Chama-based landlord. Rooms, shops and plots ready for honest tenants.', 'Chama, Chadiza', 'verified', []],
    ['peter', 'landlord', null, 'Family homes and offices in Chipata. Tenants treated like family.', 'Chipata, Lundazi', 'verified', []],
    ['faith', 'landlord', null, 'New landlord with a newly built house in Chama Extension.', 'Chama', 'pending',
      [{ name: 'nrc-front.jpg', path: '/uploads/documents/demo-nrc-1.jpg', uploadedAt: daysAgo(2) },
       { name: 'council-letter.jpg', path: '/uploads/documents/demo-letter-1.jpg', uploadedAt: daysAgo(2) }]],
    ['chanda', 'driver', null, 'Airport transfer and city rides in Lusaka. Clean sedan, professional service.', 'Lusaka, Ndola', 'verified', []]
  ];
  /* Demo documents per provider kind — mirrors VERIFICATION_REQUIREMENTS so the
     verification centre shows a coherent story for seeded accounts. */
  const DEMO_DOCS = {
    driver: [['nrc', 'NRC front', 'demo-nrc-1.jpg'], ['drivers_licence', "Driver's licence (class C)", 'demo-licence-1.jpg'], ['police_clearance', 'Police clearance certificate', 'demo-police-1.jpg']],
    vehicle_owner: [['nrc', 'NRC front', 'demo-nrc-1.jpg'], ['vehicle_logbook', 'Vehicle logbook — key page', 'demo-logbook-1.jpg']],
    landlord: [['nrc', 'NRC front', 'demo-nrc-1.jpg'], ['certificate', 'Council rateable receipt', 'demo-letter-1.jpg']],
    property_agent: [['nrc', 'NRC front', 'demo-nrc-1.jpg'], ['business_reg', 'PACRA business registration', 'demo-pacra-1.jpg']],
  };
  const inferType = (filename = '') => {
    const s = String(filename).toLowerCase();
    if (/\bnrc\b|national.?id|identity/.test(s)) return 'nrc';
    if (/licen[sc]e|driv/.test(s)) return 'drivers_licence';
    if (/logbook|vehicle.*reg|reg.*book/.test(s)) return 'vehicle_logbook';
    if (/police|clearance/.test(s)) return 'police_clearance';
    if (/certificat|diploma|college|rateable|letter/.test(s)) return 'certificate';
    if (/business|pacra|registration|cert.*inc/.test(s)) return 'business_reg';
    if (/bank|statement/.test(s)) return 'bank_statement';
    return 'other';
  };

  const pid = {};
  for (const [u, kind, biz, about, areas, status, docs] of profiles) {
    const info = db.prepare(`INSERT INTO provider_profiles (user_id, kind, business_name, about, service_areas, status, documents, created_at)
                             VALUES (?,?,?,?,?,?,?,?)`)
      .run(uid[u], kind, biz, about, areas, status, J(docs), daysAgo(100));
    pid[`${u}:${kind}`] = info.lastInsertRowid;

    // Document-level history for the new verification pipeline. Verified demo
    // providers get their required documents pre-approved; explicit docs (Faith)
    // land as 'submitted' for the pending review queue.
    const docStatus = status === 'verified' ? 'approved' : 'submitted';
    const rows = docs.length
      ? docs.map((d) => [inferType(d.name), d.name, String(d.path || '').split('/').pop()])
      : (DEMO_DOCS[kind] || []).map(([type, label, file]) => [type, label, file]);
    const insDoc = db.prepare(`INSERT INTO provider_documents (profile_id, user_id, doc_type, label, filename, status, created_at, reviewed_at)
                               VALUES (?,?,?,?,?,?,?,?)`);
    for (const [type, label, file] of rows) {
      insDoc.run(info.lastInsertRowid, uid[u], type, label, file, docStatus,
        daysAgo(100), docStatus === 'approved' ? daysAgo(98) : null);
    }
  }

  /* ---------------- Vehicles ---------------- */
  const vehicles = [
    // owner, profileKey, title, category, make, model, year, plate, seats, load, desc, loc, price, unit, photos, status, verified, featured(days)
    ['joseph', 'joseph:driver', 'Toyota HiAce Minibus — Chama ⇄ Chipata Route', 'intercity', 'Toyota', 'HiAce Ses\'fikile', 2019, 'AA 12345/ZM', 14, null,
      'Daily departures from Chama township to Chipata bus station. Luggage space included. Children half price.', 'Chama', 120, 'trip',
      ['/seed/taxi-hiace.jpg', '/seed/taxi-hiace-2.jpg'], 'active', 1, 5],
    ['joseph', 'joseph:driver', 'HiAce Van Charter — Full Day', 'van', 'Toyota', 'HiAce', 2018, 'BC 55678/ZM', 12, null,
      'Charter the whole van for a day: weddings, church groups, field trips. Fuel included within 150 km.', 'Chama', 1400, 'day',
      ['/seed/van-hiace.jpg'], 'active', 1, 0],
    ['joseph', 'joseph:driver', 'HiAce for Events & Weddings', 'event', 'Toyota', 'HiAce', 2018, 'BC 55678/ZM', 12, null,
      'Decorated van for weddings, funerals and graduations. Driver in suit, no extra charge within Chama.', 'Chama', 900, 'trip',
      ['/seed/taxi-hiace-2.jpg'], 'active', 1, 0],
    ['joseph', 'joseph:driver', 'Town Taxi — Chama Township & Surrounds', 'taxi', 'Toyota', 'HiAce', 2019, 'AA 12345/ZM', 14, null,
      'Quick town hops: market runs, clinic visits, school runs. Fixed town fare, luggage ok.', 'Chama', 40, 'trip',
      ['/seed/taxi-hiace.jpg'], 'active', 1, 0],
    ['bright', 'bright:driver', 'Pickup Truck — Goods & Market Runs', 'goods', 'Mitsubishi', 'L200', 2016, 'CD 90812/ZM', 2, '1.2 tonnes',
      'My pickup carries your goods: maize, vegetables, market stock, drinks. Careful loading, receipts on request.', 'Chipata', 600, 'trip',
      ['/seed/pickup-goods.jpg'], 'active', 1, 0],
    ['bright', 'bright:driver', 'Pickup + Trailer — Farm & Building Loads', 'goods', 'Toyota', 'Land Cruiser + trailer', 2012, 'CE 33410/ZM', 2, '2.5 tonnes',
      'Double-cab pickup with road-worthy trailer for heavier farm and building loads around Eastern Province.', 'Chipata', 1100, 'trip',
      ['/seed/pickup-goods.jpg', '/seed/truck-bricks.jpg'], 'active', 1, 0],
    ['samuel', 'samuel:vehicle_owner', 'Flatbed Truck — Bricks, Cement, Sand', 'building_materials', 'Isuzu', 'FVR 330', 2017, 'BF 77234/ZM', 3, '8 tonnes',
      'Full truckloads of building materials from Kabwe stores to your site. Tarpaulin and strapping included.', 'Kabwe', 2800, 'trip',
      ['/seed/truck-bricks.jpg'], 'active', 1, 7],
    ['samuel', 'samuel:vehicle_owner', 'Delivery Van — Parcels & Small Goods', 'parcel', 'Toyota', 'HiAce Panel Van', 2020, 'BG 11908/ZM', 2, '800 kg',
      'Same-day parcel and small-goods delivery inside Kabwe, next-day to Lusaka. SMS tracking on delivery.', 'Kabwe', 250, 'trip',
      ['/seed/van-parcel.jpg'], 'active', 1, 0],
    ['samuel', 'samuel:vehicle_owner', 'Flatbed + Crew — Furniture & Household Moves', 'furniture', 'Isuzu', 'FVR 330', 2017, 'BF 77234/ZM', 3, '6 tonnes',
      'Relocation crew moves your furniture, fridges and household goods safely. Blankets and straps provided.', 'Kabwe', 2200, 'trip',
      ['/seed/truck-bricks.jpg', '/seed/warehouse.jpg'], 'active', 1, 0],
    ['kapata', null, 'Intercity Coach — Chama ⇄ Lusaka Express', 'intercity', 'Higer', 'QR675', 2021, 'BD 44521/ZM', 33, null,
      'Comfortable 8am daily departure Chama → Lusaka via Kapiri Mposhi. Air-con, USB chargers, 1 large bag free.', 'Chama', 250, 'trip',
      ['/seed/bus-intercity.jpg'], 'active', 1, 3],
    ['chanda', 'chanda:driver', 'Airport Transfer Sedan — Lusaka (KNA / Ndola)', 'airport_transfer', 'Toyota', 'Camry', 2021, 'CA 65230/ZM', 4, null,
      'Meet & greet at the airport, flight tracking, luggage help. Fixed price to any Lusaka hotel or home.', 'Lusaka', 450, 'trip',
      ['/seed/car-airport.jpg'], 'active', 1, 0],
    ['chanda', 'chanda:driver', 'Private Car with Driver — City Rides', 'private_with_driver', 'Toyota', 'Corolla', 2020, 'CA 65231/ZM', 4, null,
      'Hourly or full-day private car with a clean, courteous driver. Business trips and shopping runs.', 'Lusaka', 180, 'hour',
      ['/seed/car-airport.jpg'], 'active', 1, 0]
  ];
  const vid = {};
  const ownerCount = {};
  let vi = 0;
  for (const [owner, prof, title, cat, make, model, year, plate, seats, load, desc, loc, price, unit, photos, status, verified, featDays] of vehicles) {
    const key = owner === 'kapata' ? 'kapata' : owner;
    if (owner === 'kapata') {
      // create the company owner inline
      const info = db.prepare('INSERT INTO users (name, email, phone, password_hash, is_admin, home_location, created_at) VALUES (?,?,?,?,?,?,?)')
        .run('Kapata Coaches Ltd', 'kapata@mobilora.zm', '+260 97 300 4000', hash, 0, locId['Lusaka'], daysAgo(90));
      uid.kapata = info.lastInsertRowid;
      const pinfo = db.prepare(`INSERT INTO provider_profiles (user_id, kind, business_name, about, service_areas, status, created_at)
                                VALUES (?, 'vehicle_owner', ?, ?, ?, 'verified', ?)`)
        .run(uid.kapata, 'Kapata Coaches Ltd', 'Intercity coach operator connecting Eastern Province with the capital.', 'Chama, Lusaka, Kapiri Mposhi', daysAgo(90));
      pid['kapata:vehicle_owner'] = pinfo.lastInsertRowid;
    }
    const feat = featDays > 0 ? new Date(Date.now() + featDays * 864e5).toISOString().slice(0, 19).replace('T', ' ') : null;
    const info = db.prepare(`INSERT INTO vehicles (owner_id, provider_id, title, category, make, model, year, plate, seats,
                load_capacity, description, location_id, price, price_unit, photos, status, verified, featured_until, created_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(uid[owner], prof ? pid[prof] : null, title, cat, make, model, year, plate, seats, load, desc,
           locId[loc], price, unit, J(photos), status, verified, feat, daysAgo(60 - vi * 3));
    vid[`${owner}:${ownerCount[owner] ?? 0}`] = info.lastInsertRowid;
    ownerCount[owner] = (ownerCount[owner] ?? 0) + 1;
    vi++;
  }

  /* ---------------- Properties ---------------- */
  const properties = [
    // owner, profKey, title, cat, desc, rent, deposit, loc, town, address, beds, baths, facilities, photos, status, verified, featured, available_from, contact_visible
    ['grace', 'grace:landlord', 'Modern 2-Bedroom Apartment — Kabulonga', 'apartment',
      'Bright top-floor apartment in a secure block near Kabulonga shops. Tiled floors, prepaid meter, borehole water with backup tank.',
      6500, 6500, 'Lusaka', 'Lusaka', 'Plot 14, Parirenyatwa Street, Kabulonga', 2, 1,
      ['Borehole', 'Prepaid meter', 'Standing fence', 'Tiled floors', '24h security', 'Water tank', 'Parking'],
      ['/seed/apartment-tower.jpg', '/seed/apartment-balcony.jpg'], 'active', 1, 10, daysAhead(0), 1],
    ['grace', 'grace:landlord', 'Spacious 3-Bedroom Family House — Lusaka East', 'family_house',
      'Self-contained family house with servants\' quarters, big compound and mango tree. Ideal for NGOs and families.',
      8500, 8500, 'Lusaka', 'Lusaka', 'Off Great East Road, Chelston', 3, 2,
      ['Borehole', 'Solar power', 'Standing fence', 'Garage', 'Garden', '24h security', 'Toilet & shower'],
      ['/seed/house-gated.jpg'], 'active', 1, 0, daysAhead(14), 1],
    ['grace', 'grace:landlord', 'Bedsitter for Students — Near UNIP Chipata', 'student',
      'Quiet bedsitter 10 minutes from UNIP Chipata campus. Shared borehole and secure gate. Rent includes refuse removal.',
      450, 200, 'Chipata', 'Chipata', 'New Site, Chipata', 0, 1,
      ['Borehole', 'Near school', 'Standing fence', 'Water tank'],
      ['/seed/room-bedroom.jpg'], 'active', 1, 0, daysAhead(0), 1],
    ['daniel', 'daniel:landlord', '2-Bedroom House near Chama Boma', 'two_bedroom',
      'Neat 2-bedroom house behind the boma with a private yard for vegetables. Mains water plus tank. Suitable for a small family.',
      900, 900, 'Chama', 'Chama', 'Near Chama Boma, Chama', 2, 1,
      ['Mains water', 'Water tank', 'Garden', 'Toilet & shower', 'Near road'],
      ['/seed/house-field.jpg'], 'active', 1, 0, daysAhead(0), 1],
    ['daniel', 'daniel:landlord', 'Single Room — Clean & Affordable, Chama', 'single_room',
      'Simple single room with shared tap and pit latrine well-kept. Good for a worker or student. No deposit needed for students.',
      250, 0, 'Chama', 'Chama', 'Chama Township, near clinic', 0, 0,
      ['Near market', 'Near road'],
      ['/seed/room-simple.jpg'], 'active', 1, 0, daysAhead(0), 1],
    ['daniel', 'daniel:landlord', 'Shop for Rent — Chama Main Road', 'shop',
      'Lock-up shop on the main Chama road with roller shutter and mezzanine for stock. High foot traffic. Ideal for groceries or clothing.',
      800, 800, 'Chama', 'Chama', 'Chama Main Road', 0, 0,
      ['Near market', 'Near road', '24h security', 'Parking'],
      ['/seed/shop-front.jpg'], 'active', 1, 4, daysAhead(0), 1],
    ['daniel', 'daniel:landlord', 'Warehouse / Store — Chama Trading Area', 'warehouse',
      'Secure 120 m² warehouse with roller door and office cubicle. Perfect for a distributor or furniture store.',
      1500, 1500, 'Chama', 'Chama', 'Chama Trading Area', 0, 1,
      ['24h security', 'Parking', 'Near road'],
      ['/seed/warehouse.jpg'], 'active', 1, 0, daysAhead(0), 0],
    ['daniel', 'daniel:landlord', 'Half-Acre Plot with Title Deed — Chama South', 'land',
      'Serviced half-acre plot ready to build. Title deeds available, council water nearby. Price is monthly lease option; cash sale negotiable.',
      1200, 0, 'Chama', 'Chama', 'Chama South Extension', 0, 0,
      ['Near road', 'Mains water'],
      ['/seed/land-plot.jpg'], 'active', 1, 0, daysAhead(0), 1],
    ['daniel', 'daniel:landlord', 'Guest House Rooms — Chama Town Centre', 'guest_house',
      'Four guest rooms with own toilets, backup water and generator socket. Steady income from traders and officials. Management optional.',
      2500, 0, 'Chama', 'Chama', 'Town centre, Chama', 3, 4,
      ['Borehole', '24h security', 'Parking', 'Water tank', 'Solar power'],
      ['/seed/lodge.jpg'], 'active', 1, 0, daysAhead(0), 0],
    ['peter', 'peter:landlord', '3-Bedroom House with Garden — Chipata', 'three_bedroom',
      'Comfortable family home in a quiet Chipata neighbourhood with a productive garden and borehole. Fenced and gated.',
      2800, 2800, 'Chipata', 'Chipata', 'Kalingatwi, Chipata', 3, 2,
      ['Borehole', 'Garden', 'Standing fence', 'Solar power', 'Toilet & shower', 'Carport'],
      ['/seed/house-white.jpg'], 'active', 1, 0, daysAhead(7), 1],
    ['peter', 'peter:landlord', 'Office Space — Chipata CBD', 'office',
      'First-floor office with waiting area, two rooms and own toilet in the CBD. Fibre-ready. Signage rights included.',
      1800, 1800, 'Chipata', 'Chipata', 'Cabinet Road, Chipata', 0, 1,
      ['Near market', '24h security', 'Parking', 'WiFi ready'],
      ['/seed/apartment-side.jpg'], 'active', 1, 0, daysAhead(0), 1],
    ['faith', 'faith:landlord', 'New 2-Bedroom House — Chama Extension', 'two_bedroom',
      'Freshly painted 2-bedroom house with tiled floors, own toilet & shower and a small yard. Awaiting council occupation certificate.',
      1100, 1100, 'Chama', 'Chama', 'Chama Extension 3', 2, 1,
      ['Tiled floors', 'Toilet & shower', 'Water tank', 'Near road'],
      ['/seed/apartment-balcony.jpg', '/seed/room-white.jpg'], 'pending_review', 0, 0, daysAhead(0), 1]
  ];
  const propId = {};
  const propCount = {};
  let pi = 0;
  for (const [owner, prof, title, cat, desc, rent, dep, loc, town, addr, beds, baths, fac, photos, status, verified, featDays, avail, contact] of properties) {
    const feat = featDays > 0 ? new Date(Date.now() + featDays * 864e5).toISOString().slice(0, 19).replace('T', ' ') : null;
    const info = db.prepare(`INSERT INTO properties (owner_id, provider_id, title, category, description, rent, deposit,
                location_id, town, address, bedrooms, bathrooms, facilities, photos, status, verified, featured_until,
                available_from, contact_visible, views, created_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(uid[owner], pid[prof], title, cat, desc, rent, dep, locId[loc], town, addr, beds, baths,
           J(fac), J(photos), status, verified, feat, avail, contact, Math.floor(Math.random() * 40) + 5, daysAgo(50 - pi * 3));
    propId[`${owner}:${propCount[owner] ?? 0}`] = info.lastInsertRowid;
    propCount[owner] = (propCount[owner] ?? 0) + 1;
    pi++;
  }

  /* ---------------- Bookings ---------------- */
  const bookings = [];
  function addBooking(refNo, customer, vehicleKey, providerOwner, pickup, dest, date, time, pax, cargo, status, price, deposit, paidStatus, completedAgo, review) {
    const info = db.prepare(`INSERT INTO bookings (ref, customer_id, vehicle_id, provider_id, pickup, destination,
        trip_date, trip_time, passengers, cargo_notes, status, price, deposit, payment_status,
        created_at, completed_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(refNo, uid[customer], vid[vehicleKey], uid[providerOwner], pickup, dest, date, time, pax, cargo,
           status, price, deposit, paidStatus, daysAgo(completedAgo + 3), completedAgo > 0 ? daysAgo(completedAgo) : null, daysAgo(completedAgo));
    const id = info.lastInsertRowid;
    db.prepare('INSERT INTO booking_events (booking_id, actor_id, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?)')
      .run(id, uid[customer], null, 'pending', 'Booking requested', daysAgo(completedAgo + 3));
    if (status !== 'pending') {
      db.prepare('INSERT INTO booking_events (booking_id, actor_id, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?)')
        .run(id, uid[providerOwner], 'pending', status === 'cancelled' ? 'cancelled' : 'accepted', status === 'cancelled' ? 'Cancelled by customer' : 'Provider accepted', daysAgo(completedAgo + 2));
    }
    if (status === 'completed') {
      db.prepare('INSERT INTO booking_events (booking_id, actor_id, from_status, to_status, note, created_at) VALUES (?,?,?,?,?,?)')
        .run(id, uid[providerOwner], 'in_progress', 'completed', 'Trip completed', daysAgo(completedAgo));
    }
    bookings.push({ id, refNo, customer, providerOwner, status, price });
    if (review) {
      db.prepare('INSERT INTO reviews (booking_id, reviewer_id, reviewee_id, vehicle_id, rating, comment, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(id, uid[customer], uid[providerOwner], vid[vehicleKey], review[0], review[1], daysAgo(completedAgo - 1));
    }
    return id;
  }

  const b1 = addBooking(ref('MOB'), 'patient', 'joseph:0', 'joseph', 'Chama Township', 'Chipata Bus Station', daysAgo(21), '07:30', 1, null, 'completed', 120, 36, 'paid', 21,
    [5, 'Joseph was punctual and the van was clean. Arrived in Chipata on time. Highly recommended!']);
  const b2 = addBooking(ref('MOB'), 'esther', 'joseph:0', 'joseph', 'Chama Market', 'Chadiza Boma', daysAgo(14), '14:00', 3, null, 'completed', 360, 108, 'paid', 14,
    [4, 'Good service, slight delay at the checkpoint but driver kept us informed.']);
  const b3 = addBooking(ref('MOB'), 'patient', 'samuel:0', 'samuel', 'Kabwe Store', 'Chama Site', daysAgo(9), '06:00', 0, '2 tonnes of cement + 400 bricks', 'completed', 2800, 840, 'paid', 9,
    [5, 'Mwansa Haulage delivered everything intact and on the same day. Professional crew!']);
  const b4 = addBooking(ref('MOB'), 'esther', 'bright:0', 'bright', 'Chipata Market', 'Petauke Township', daysAgo(4), '08:00', 0, 'Maize stock, 12 bags', 'completed', 600, 180, 'paid', 4, null);
  addBooking(ref('MOB'), 'patient', 'joseph:1', 'joseph', 'Chama', 'Chama Circuit', daysAhead(3), '08:00', 8, null, 'accepted', 1400, 420, 'deposit_paid', 0, null);
  addBooking(ref('MOB'), 'esther', 'bright:0', 'bright', 'Chipata', 'Lundazi', daysAhead(2), '07:00', 0, 'Household goods', 'pending', 600, 180, 'unpaid', 0, null);
  addBooking(ref('MOB'), 'patient', 'chanda:0', 'chanda', 'Kenneth Kaunda Intl Airport', 'Lusaka CBD Hotel', daysAhead(1), '19:30', 2, '2 bags', 'accepted', 450, 135, 'deposit_paid', 0, null);
  addBooking(ref('MOB'), 'esther', 'joseph:3', 'joseph', 'Chama Clinic', 'Chama Market', daysAgo(30), '10:00', 1, null, 'cancelled', 40, 0, 'unpaid', 30, null);

  // Commission on completed bookings
  const pct = 0.10;
  for (const b of bookings.filter((b) => b.status === 'completed')) {
    db.prepare('UPDATE bookings SET commission = ? WHERE id = ?').run(Math.round(b.price * pct * 100) / 100, b.id);
  }

  /* ---------------- Payments ---------------- */
  const payments = [
    // payer, payee, purpose, rel_type, rel_id, method, amount, status, provider_ref, days
    ['patient', 'joseph', 'booking_deposit', 'booking', b1, 'mtn_momo', 36, 'confirmed', 'MTN-8842190', 24],
    ['patient', 'joseph', 'booking_full', 'booking', b1, 'cash', 84, 'confirmed', 'CASH-MOB1', 21],
    ['esther', 'joseph', 'booking_full', 'booking', b2, 'airtel_momo', 360, 'confirmed', 'ACL-55217', 14],
    ['patient', 'samuel', 'booking_full', 'booking', b3, 'bank_transfer', 2800, 'confirmed', 'ZNC-99123', 9],
    ['esther', 'bright', 'booking_full', 'booking', b4, 'mtn_momo', 600, 'confirmed', 'MTN-90312', 4],
    ['patient', 'joseph', 'booking_deposit', 'booking', bookings[4].id, 'airtel_momo', 420, 'awaiting_provider_confirmation', null, 1],
    ['patient', 'chanda', 'booking_deposit', 'booking', bookings[6].id, 'mtn_momo', 135, 'confirmed', 'MTN-11290', 1],
    ['joseph', null, 'subscription', null, null, 'airtel_momo', 99, 'confirmed', 'ACL-77120', 20],
    ['grace', null, 'featured', 'property', propId['grace:0'], 'mtn_momo', 250, 'confirmed', 'MTN-45901', 10],
    ['samuel', null, 'featured', 'vehicle', vid['samuel:0'], 'mtn_momo', 500, 'confirmed', 'MTN-45902', 10],
    ['esther', 'bright', 'booking_deposit', 'booking', bookings[5].id, 'cash', 180, 'awaiting_provider_confirmation', null, 0]
  ];
  for (const [payer, payee, purpose, rt, rid, method, amount, status, pref, days] of payments) {
    db.prepare(`INSERT INTO payments (ref, payer_id, payee_id, purpose, related_type, related_id, method, amount,
                status, provider_ref, note, created_at, confirmed_at, confirmed_by)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(ref('PAY'), uid[payer], payee ? uid[payee] : null, purpose, rt, rid, method, amount, status, pref,
           purpose === 'subscription' ? 'driver_pro' : null, daysAgo(days), status === 'confirmed' ? daysAgo(days) : null,
           status === 'confirmed' ? 'provider_callback' : null);
  }
  // Joseph's active subscription
  db.prepare(`INSERT INTO subscriptions (user_id, plan, status, started_at, expires_at) VALUES (?, 'driver_pro', 'active', ?, ?)`)
    .run(uid.joseph, daysAgo(10), new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 19).replace('T', ' '));

  /* ---------------- Rental interactions ---------------- */
  db.prepare(`INSERT INTO rental_applications (property_id, applicant_id, message, employment, monthly_income, household, status, created_at)
              VALUES (?,?,?,?,?,?,?,?)`)
    .run(propId['daniel:0'], uid.patient, 'Hello, I work at the Chama council and would like to view and apply for this house.', 'Employed (council)', 4500, 4, 'submitted', daysAgo(2));
  db.prepare(`INSERT INTO rental_applications (property_id, applicant_id, message, employment, monthly_income, household, status, landlord_note, created_at)
              VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(propId['grace:0'], uid.esther, 'Looking for a safe apartment near the road. I can pay two months deposit.', 'Self-employed', 9000, 2, 'approved', 'Approved — please contact Grace to sign the agreement.', daysAgo(6));
  db.prepare(`INSERT INTO viewing_requests (property_id, requester_id, preferred_date, preferred_time, message, status, created_at)
              VALUES (?,?,?,?,?,?,?)`)
    .run(propId['grace:0'], uid.patient, daysAhead(2), '10:00', 'Please, I would like to see the apartment this weekend.', 'pending', daysAgo(1));
  db.prepare(`INSERT INTO viewing_requests (property_id, requester_id, preferred_date, preferred_time, message, status, owner_note, created_at)
              VALUES (?,?,?,?,?,?,?,?)`)
    .run(propId['daniel:2'], uid.esther, daysAgo(3), '15:00', 'Is the shop still available?', 'completed', 'Viewed with Esther on site.', daysAgo(5));

  /* ---------------- Favorites ---------------- */
  for (const [kind, item, user] of [
    ['property', propId['grace:0'], 'patient'], ['property', propId['daniel:5'], 'patient'],
    ['vehicle', vid['joseph:0'], 'esther'], ['property', propId['peter:0'], 'esther']
  ]) db.prepare('INSERT INTO favorites (user_id, kind, item_id) VALUES (?,?,?)').run(uid[user], kind, item);

  /* ---------------- Messages ---------------- */
  function conv(a, b, stype, sid) {
    const [x, y] = [uid[a], uid[b]].sort((p, q) => p - q);
    const info = db.prepare('INSERT INTO conversations (subject_type, subject_id, participant_a, participant_b) VALUES (?,?,?,?)')
      .run(stype, sid, x, y);
    return info.lastInsertRowid;
  }
  function msg(c, from, body, days, read = true) {
    db.prepare('INSERT INTO messages (conversation_id, sender_id, body, read_at, created_at) VALUES (?,?,?,?,?)')
      .run(c, uid[from], body, read ? daysAgo(days) : null, daysAgo(days));
  }
  const c1 = conv('joseph', 'patient', 'booking', b1);
  msg(c1, 'patient', 'Good morning, is there space for one bag on the 7:30 departure?', 24);
  msg(c1, 'joseph', 'Yes brother, one bag is fine. Be at the township stage by 7:15.', 24);
  msg(c1, 'patient', 'Noted, thank you Joseph!', 23);
  const c2 = conv('grace', 'patient', 'property', propId['grace:0']);
  msg(c2, 'patient', 'Hello, is the Kabulonga apartment still available next month?', 3);
  msg(c2, 'grace', 'Hello! Yes it is available from the 15th. Would you like to book a viewing?', 3);
  msg(c2, 'patient', 'Yes please, this weekend if possible.', 1, false);
  const c3 = conv('samuel', 'patient', 'booking', b3);
  msg(c3, 'patient', 'The cement and bricks arrived perfect. When can you take the next load?', 8);
  msg(c3, 'samuel', 'Thank you! I can be at your site any morning this week.', 8);

  /* ---------------- Notifications ---------------- */
  const notifs = [
    ['patient', 'booking', 'Booking accepted ✅', `Your booking ${bookings[4].refNo} was accepted. Pay the 420.00 ZMW deposit to confirm.`, `/bookings/${bookings[4].id}`],
    ['patient', 'viewing', 'Viewing request sent', 'Your viewing request for "Modern 2-Bedroom Apartment — Kabulonga" is pending.', '/bookings'],
    ['esther', 'message', `New message from Grace Tembo`, 'Hello! Yes it is available from the 15th. Would you like to book a viewing?', '/messages'],
    ['joseph', 'booking', 'New booking request', `Patient Mwale requested ${bookings[4].refNo} — Chama → Chama Circuit on ${daysAhead(3)}.`, '/dashboard/bookings'],
    ['daniel', 'rental', 'New rental application 🏠', 'Patient Mwale applied for "2-Bedroom House near Chama Boma".', '/dashboard/rentals'],
    ['admin', 'verification', 'Verification request', 'Faith Mwansa submitted documents for review (landlord).', '/admin/verification'],
    ['admin', 'listing', 'New property listing', 'Faith Mwansa submitted "New 2-Bedroom House — Chama Extension" for review.', '/admin/listings']
  ];
  for (const [u, type, title, body, link] of notifs)
    db.prepare('INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES (?,?,?,?,?,?)')
      .run(uid[u], type, title, body, link, daysAgo(Math.random() * 3));

  /* ---------------- Complaints ---------------- */
  db.prepare(`INSERT INTO complaints (reporter_id, target_type, target_id, reason, details, status, resolution, created_at)
              VALUES (?,?,?,?,?,?,?,?)`)
    .run(uid.esther, 'user', uid.samuel, 'Suspected overcharging',
      'Driver asked for extra cash outside the booking price at the site.', 'resolved',
      'Refunded the difference after review; driver warned.', daysAgo(12));
  db.prepare(`INSERT INTO complaints (reporter_id, target_type, target_id, reason, details, status, created_at)
              VALUES (?,?,?,?,?,?,?)`)
    .run(uid.patient, 'property', propId['faith:0'], 'Fake listing suspicion',
      'Photos look similar to another house online. Please verify before I pay a deposit.', 'open', daysAgo(1));

  /* ---------------- Payment provider demo state ----------------
   * Policy: a provider is only activated after its account credentials are
   * approved. For this demo market we approve MTN MoMo (sandbox merchant
   * account); Airtel Money & Card stay gated until their credentials clear. */
  const { setSetting, getSetting } = await import('./db.js');
  const pm = getSetting('payment_methods', {});
  if (pm.mtn_momo) { pm.mtn_momo.credentials_approved = true; setSetting('payment_methods', pm); }

  /* ---------------- Audit sample ---------------- */
  db.prepare(`INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details, created_at) VALUES (?,?,?,?,?,?)`)
    .run(uid.admin, 'settings.seeded', 'settings', null, J({ note: 'Initial platform settings applied' }), daysAgo(30));

  txCommit.run();
  console.log(`\n✅ Seeded MOVENTRA demo data:`);
  console.log(`   users: ${db.prepare('SELECT COUNT(*) n FROM users').get().n}`);
  console.log(`   vehicles: ${db.prepare('SELECT COUNT(*) n FROM vehicles').get().n}`);
  console.log(`   properties: ${db.prepare('SELECT COUNT(*) n FROM properties').get().n}`);
  console.log(`   bookings: ${db.prepare('SELECT COUNT(*) n FROM bookings').get().n}`);
  console.log(`   payments: ${db.prepare('SELECT COUNT(*) n FROM payments').get().n}`);
  console.log(`   Demo password for all accounts: Password123!`);
} catch (e) {
  db.prepare('ROLLBACK').run();
  console.error('Seed failed:', e);
  process.exit(1);
}