// Finds app branches that have no pinpoint (street-level) map coordinates and fills them from the bank portals' own branch records
// (the portal gives each branch's latitude and longitude). Same keys as the app uses (see geo-* helpers in lib.mjs), so the pins appear.
//   APP_DATA=<export.json> node geo-fill.mjs [write]       without "write" it only reports; with it, geo.json is updated
// Branches are matched to the portal's by street address, then by branch name. Nothing is guessed: unmatched ones are listed.
import {readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {placeKey, merchantName, placeIndex, findPlaces, PORTALS, bankOfProduct, geoNorm, fnv, geoMerchant, geoParse, inLahore} from './lib.mjs';
import {openReader} from './reader.mjs';

const WRITE = process.argv[2] === 'write', CITY = process.env.CITY || 'Lahore', GEO_FILE = path.resolve(process.env.GEO || '../geo.json');
if (!process.env.APP_DATA) { console.error('set APP_DATA=<export.json>'); process.exit(1) }
const offers = Object.entries(JSON.parse(readFileSync(process.env.APP_DATA, 'utf8')).collections.discounts).map(([id, o]) => ({id, ...o}));
const mapping = JSON.parse(readFileSync(new URL('./cards.json', import.meta.url), 'utf8')); delete mapping._comment;
const geo = JSON.parse(readFileSync(GEO_FILE, 'utf8'));

/* the app's lookup (index.html branchGeo): merchant+address, address, branch name; only pinpoint results are drawn */
const known = (mk, b) => { let g = geo.m[fnv(mk + '|' + geoNorm(b.a || b.n))]; if (!g && b.a) g = geo.a[fnv(geoNorm(b.a))]; if (!g) g = geo.n[fnv(geoNorm(b.n))]; return g && inLahore(g) && (g[2] || 'area') === 'street' };

const missing = new Map();   /* placeKey -> {name, bank, branches: [{mk, b, offerId}]} */
for (const o of offers) {
  if (!mapping[o.card || 'bop-world'] || /^online/i.test(o.city || '')) continue;
  const bank = bankOfProduct(mapping[o.card || 'bop-world']); if (!bank || !PORTALS[bank]) continue;
  const mk = geoMerchant(o.name);
  for (const b of geoParse(o.city)) if (!known(mk, b)) {
    const k = placeKey(merchantName(o.name)) + '|' + bank; if (!missing.has(k)) missing.set(k, {name: o.name, bank, list: []});
    missing.get(k).list.push({mk, b, offerId: o.id});
  }
}
const total = [...missing.values()].reduce((t, m) => t + m.list.length, 0);
console.log(`${total} branches at ${missing.size} place/bank pairs have no pinpoint coordinates`);

const banks = [...new Set([...missing.values()].map(m => m.bank))];
const P = await openReader({city: CITY, hosts: banks.map(b => PORTALS[b]), delayMs: 0});
const index = {}; for (const bank of banks) { const r = await P.list(PORTALS[bank]); index[bank] = placeIndex([...r.places.entries()]) }

let added = 0; const unmatched = [], noPlace = [];
for (const m of missing.values()) {
  let refs = findPlaces(index[m.bank], m.name, {loose: true});
  if (!refs.length) { const hits = await P.search(PORTALS[m.bank], merchantName(m.name).replace(/\(.*?\)/g, ' ').trim()); if (hits !== 'error') refs = findPlaces(placeIndex(hits), m.name, {loose: true}) }
  if (!refs.length) { noPlace.push(`${m.name} (${m.bank})`); continue }
  const portal = [];
  for (const ref of refs) { const r = await P.deals(PORTALS[m.bank], ref.id, ref.slug, {branches: true}); if (r.status === 'deals') portal.push(...r.branches) }
  const byAddr = new Map(portal.map(p => [geoNorm(p.address), p])), byName = new Map(portal.map(p => [geoNorm(p.name.replace(/\s*(Lahore\s+)?Branch$/i, '')), p]));
  for (const {mk, b} of m.list) {
    const p = (b.a && byAddr.get(geoNorm(b.a))) || byName.get(geoNorm(b.n)) || byName.get(geoNorm(b.n.replace(/\s*(Lahore\s+)?Branch$/i, '')));
    if (!p || !isFinite(p.lat) || !isFinite(p.lng) || !inLahore([p.lat, p.lng])) { unmatched.push(`${m.name}: ${b.n}${b.a ? ' (' + b.a.slice(0, 40) + ')' : ''}`); continue }
    const key = fnv(mk + '|' + geoNorm(b.a || b.n)); if (!known(mk, b)) { geo.m[key] = [+p.lat.toFixed(6), +p.lng.toFixed(6), 'street']; added++ }
  }
}
await P.close();
console.log(`${WRITE ? 'added' : 'would add'} ${added} coordinates; ${unmatched.length} branches not matched to a portal branch; ${noPlace.length} places not found on their bank`);
if (unmatched.length) console.log('not matched:\n  ' + unmatched.slice(0, 40).join('\n  '));
if (noPlace.length) console.log('places not found:\n  ' + noPlace.slice(0, 20).join('\n  '));
if (WRITE && added) writeFileSync(GEO_FILE, JSON.stringify(geo));
