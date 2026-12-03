#!/usr/bin/env node
/**
 * MOVENTRA responsive QC — headless browser audit of every main screen.
 *
 * What it checks, per route and per viewport width:
 *   1. No horizontal page overflow (documentElement.scrollWidth <= clientWidth).
 *   2. No visible element extends past the right viewport edge — except inside
 *      deliberately scrollable components (photo gallery strip, tab strip,
 *      photo uploader strip, desktop table wrapper).
 *   3. No image wider than its container.
 *   4. Mobile bottom nav present and tappable (>= 40px tall) at <= 860px.
 *   5. No uncaught page errors (runtime crashes) while loading the route.
 *
 * Usage:
 *   node server/index.js &                      # serving client/dist on :3000
 *   node scripts/audit-responsive.mjs [--base http://localhost:3000]
 *                                      [--widths 360,390,412,768,1280,1920]
 *                                      [--out qc-report]
 *
 * Exit code: 0 = clean, 1 = violations found. Writes <out>.md and <out>.json.
 */
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';

/* ---------- CLI ---------- */
const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const BASE = arg('base', 'http://localhost:3000').replace(/\/$/, '');
const WIDTHS = arg('widths', '360,390,412,768,1280,1920').split(',').map(Number);
const OUT = arg('out', 'qc-report');
const SHOTS = argv.includes('--shots') ? (arg('shots-dir', 'qc-shots')) : null;

const PASSWORD = 'Password123!';
const ROLES = [
  { name: 'anonymous', email: null, routes: ['/', '/explore', '/transport', '/transport/1', '/properties', '/properties/1', '/login', '/register'] },
  { name: 'customer', email: 'patient@mobilora.zm', routes: ['/bookings', '/favorites', '/messages', '/profile'] },
  { name: 'provider', email: 'joseph@mobilora.zm', routes: ['/dashboard', '/dashboard/vehicles', '/dashboard/bookings', '/dashboard/earnings', '/dashboard/reviews', '/landlord', '/bookings'] },
  { name: 'admin', email: 'admin@mobilora.zm', routes: ['/admin'] },
];

/* Components whose horizontal scrolling is deliberate and labelled. */
const ALLOW_HSCROLL = ['.tabs', '.photo-strip', '.gallery-swipe .track', '.table-wrap', '.notif-panel', '.menu'];

/* ---------- In-page measurement ---------- */
const MEASURE = (allowList) => {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const pageOverflowX = de.scrollWidth - de.clientWidth;

  const describe = (el) => {
    if (el.id) return `${el.tagName.toLowerCase()}#${el.id}`;
    let s = el.tagName.toLowerCase();
    if (el.className && typeof el.className === 'string') s += '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.');
    return s;
  };
  const allowed = (el) => allowList.some((sel) => {
    try { return el.closest(sel); } catch { return false; }
  });

  const offenders = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed' && el.closest('.bottomnav, .cta-bar, .toast-host')) continue;
    if (r.right > vw + 1.5 && !allowed(el)) {
      offenders.push({ el: describe(el), right: Math.round(r.right), vw, text: (el.textContent || '').trim().slice(0, 60) });
    }
  }

  const imgOverflows = [];
  for (const img of document.querySelectorAll('img')) {
    const r = img.getBoundingClientRect();
    const p = img.parentElement?.getBoundingClientRect();
    if (r.width > 2 && p && r.width > p.width + 2 && !allowed(img)) {
      imgOverflows.push({ img: describe(img), imgW: Math.round(r.width), parentW: Math.round(p.width) });
    }
  }

  const nav = document.querySelector('.bottomnav');
  let bottomNav = null;
  if (nav && getComputedStyle(nav).display !== 'none') {
    const items = [...nav.querySelectorAll('a')].map((a) => Math.round(a.getBoundingClientRect().height));
    bottomNav = { items: items.length, minHeight: items.length ? Math.min(...items) : 0 };
  }

  return { pageOverflowX, offenders: offenders.slice(0, 8), imgOverflows: imgOverflows.slice(0, 5), bottomNav };
};

/* Screenshot pass: representative views for visual review (used with --shots). */
const SHOT_PLAN = [
  // [role, route, name, widths]
  ['anonymous', '/', 'home', [390, 1280]],
  ['anonymous', '/explore', 'explore', [390, 1280]],
  ['anonymous', '/transport', 'search-transport', [390]],
  ['anonymous', '/transport/1', 'detail-vehicle', [390, 1280]],
  ['anonymous', '/properties', 'search-properties', [390]],
  ['anonymous', '/properties/1', 'detail-property', [390]],
  ['anonymous', '/login', 'login', [390]],
  ['customer', '/bookings', 'bookings', [390]],
  ['customer', '/messages', 'messages', [390]],
  ['customer', '/profile', 'profile-phone', [390]],
  ['provider', '/dashboard', 'dashboard', [390, 1280]],
  ['provider', '/dashboard?tab=jobs', 'dashboard-jobs', [390]],
  ['provider', '/dashboard?tab=payouts', 'dashboard-payouts', [390]],
  ['provider', '/verification', 'verification', [390]],
  ['admin', '/admin', 'admin', [1280]],
  ['admin', '/admin?tab=assignments', 'admin-assignments', [1280, 390]],
  ['admin', '/admin?tab=finance', 'admin-finance', [1280]],
  ['admin', '/admin?tab=checklist', 'admin-checklist', [390]],
  ['admin', '/admin?tab=roles', 'admin-roles', [1280]],
];

/* ---------- Runner ---------- */
const results = [];
const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });

for (const role of ROLES) {
  const ctx = await browser.newContext({ viewport: { width: WIDTHS[0], height: 900 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e).split('\n')[0].slice(0, 140)));

  if (role.email) {
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
    await page.fill('input[type="email"]', role.email);
    await page.fill('input[type="password"]', PASSWORD);
    await Promise.all([
      page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }).catch(() => {}),
      page.click('button[type="submit"], form button.btn-primary'),
    ]);
    await page.waitForTimeout(600);
  }

  for (const route of role.routes) {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      pageErrors.length = 0;
      let measure = null;
      let loadError = '';
      try {
        await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(450);
        measure = await page.evaluate(MEASURE, ALLOW_HSCROLL);
      } catch (e) {
        loadError = String(e).split('\n')[0].slice(0, 140);
      }
      const violations = [];
      if (loadError) violations.push(`LOAD: ${loadError}`);
      if (measure) {
        if (measure.pageOverflowX > 1) violations.push(`PAGE-X-OVERFLOW ${measure.pageOverflowX}px`);
        for (const o of measure.offenders) violations.push(`OFFENDER ${o.el} right=${o.right} (vw=${o.vw}) "${o.text}"`);
        for (const o of measure.imgOverflows) violations.push(`IMG ${o.img} ${o.imgW}px > parent ${o.parentW}px`);
        if (width <= 860 && !measure.bottomNav) violations.push('NO bottom nav at mobile width');
        if (width <= 860 && measure.bottomNav && measure.bottomNav.minHeight < 40) violations.push(`BOTTOM NAV too short (${measure.bottomNav.minHeight}px)`);
      }
      for (const err of pageErrors) violations.push(`JS ERROR: ${err}`);
      results.push({ role: role.name, route, width, ok: violations.length === 0, violations });
      const mark = violations.length ? '✗' : '✓';
      console.log(`${mark} [${role.name}] ${route} @ ${width}${violations.length ? ' — ' + violations.join(' | ') : ''}`);
    }
  }

  /* Screenshot pass for this role (reuses the authenticated context). */
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    for (const [shotRole, route, name, widths] of SHOT_PLAN) {
      if (shotRole !== role.name) continue;
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        try {
          await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 20000 });
          await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
          await page.waitForTimeout(700);   // let images/fonts settle
          await page.screenshot({ path: `${SHOTS}/${name}-${width}.jpg`, fullPage: true, type: 'jpeg', quality: 72 });
          console.log(`📸 ${name}-${width}.jpg`);
        } catch (e) {
          console.log(`📸 SKIP ${name}-${width}: ${String(e).split('\n')[0].slice(0, 80)}`);
        }
      }
    }
  }

  await ctx.close();
}
await browser.close();

/* ---------- Report ---------- */
const fails = results.filter((r) => !r.ok);
const lines = [
  '# MOVENTRA responsive QC report',
  '',
  `- Base: ${BASE}`,
  `- Viewports: ${WIDTHS.join(', ')} px`,
  `- Checks: ${results.length} route×width combinations`,
  `- Result: **${results.length - fails.length}/${results.length} clean**${fails.length ? ` — ${fails.length} WITH VIOLATIONS` : ''}`,
  '',
];
if (fails.length) {
  lines.push('## Violations', '');
  for (const f of fails) {
    lines.push(`### ${f.role} · ${f.route} · ${f.width}px`, '');
    for (const v of f.violations) lines.push(`- ${v}`);
    lines.push('');
  }
}
const md = lines.join('\n');
writeFileSync(`${OUT}.md`, md);
writeFileSync(`${OUT}.json`, JSON.stringify(results, null, 2));
console.log(`\nReport written to ${OUT}.md / ${OUT}.json`);
process.exit(fails.length ? 1 : 0);