// Adds logos and Instagram links for the app's places, from the banks' portals (the same data the freshness check reads).
//   node place-info.mjs [--dry]          needs `npm install --no-save sharp` (reads each logo's size)
// Env: APP_DATA=<export.json> (otherwise the offers are read from Firestore), REPO=<repository root, default ..>, CITY.
// - Logos: every place's logo is the one its bank portal shows (Peekaboo's image host); nothing is copied into the repo.
//   logos.json maps the place's key to {u: <path on the image host>, w: 1 if the logo is wide}. Places whose portal has no logo,
//   or only a logo shared by three or more different places (a placeholder), get no entry and show a letter badge.
// - Instagram: places.json maps the place's key to {ig: <handle>} for every place whose portal entry has a profile link.
//   Handles you entered yourself are never replaced.
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import path from 'node:path';
import {placeIndex, findPlaces, merchantName, infoKey, instagramHandle, PORTALS, bankOfProduct} from './lib.mjs';
import {learnKeys, openDirect} from './direct.mjs';

const DRY = process.argv.includes('--dry'), CITY = process.env.CITY || 'Lahore', REPO = path.resolve(process.env.REPO || '..');
const readJson = (f, d) => existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : d;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* the app's place names */
let names;
if (process.env.APP_DATA) names = Object.values(readJson(process.env.APP_DATA).collections.discounts).map(o => o.name);
else { const {db} = await import('./firebase.mjs'); names = (await db().collection('discounts').get()).docs.map(d => d.data().name) }
const places = new Map(); for (const n of names) if (n) { const k = infoKey(n); if (k && !places.has(k)) places.set(k, n) }

/* the banks' Lahore lists (all banks the watcher knows cards for) */
const mapping = readJson(path.join(import.meta.dirname, 'cards.json'), {}); delete mapping._comment;
const hosts = [...new Set(Object.values(mapping).map(p => PORTALS[bankOfProduct(p)]).filter(Boolean))];
const keys = await learnKeys(hosts, {city: CITY}), D = openDirect(keys, {city: CITY});
const all = new Map();
for (const h of hosts) { if (!keys[h]) continue; const r = await D.list(h); for (const [id, p] of r.places) { const o = all.get(id); all.set(id, {...p, logo: p.logo || (o && o.logo) || '', instagram: p.instagram || (o && o.instagram) || ''}) } console.log(`${h}: ${r.places.size} places`) }
const index = placeIndex([...all.entries()]);

/* match */
const logosF = path.join(REPO, 'logos.json'), infoF = path.join(REPO, 'places.json');
const logos = readJson(logosF, {}), info = readJson(infoF, {});
const want = [], noMatch = [];
for (const [k, n] of places) {
  const refs = findPlaces(index, n).map(r => all.get(r.id)).filter(Boolean);
  if (!refs.length) { noMatch.push(n); continue }
  const exact = refs.find(p => infoKey(p.name) === k) || refs[0];
  const logo = (exact.logo ? exact : refs.find(p => p.logo) || {}).logo || '';
  const ig = instagramHandle(exact.instagram) || refs.map(p => instagramHandle(p.instagram)).find(Boolean) || '';
  want.push({k, n, logo, ig});
}
/* Instagram */
let igAdded = 0;
for (const w of want) if (w.ig && !(info[w.k] && info[w.k].ig)) { info[w.k] = {...(info[w.k] || {}), ig: w.ig}; igAdded++ }

/* logos: the portal's own, as a link (skipping placeholders shared by 3+ places) */
const IMG = 'https://pkb-imgrepo-v2.peekaboo.guru/';
const shared = new Map(); for (const w of want) if (w.logo) shared.set(w.logo, (shared.get(w.logo) || 0) + 1);
const sharp = (await import('sharp')).default;
const next = {}; const skipped = []; let changed = 0;
for (const w of want) {
  if (!w.logo) { skipped.push(`${w.n} (no logo)`); continue }
  if (shared.get(w.logo) >= 3) { skipped.push(`${w.n} (shared logo)`); continue }
  if (!w.logo.startsWith(IMG)) { skipped.push(`${w.n} (not on the image host)`); continue }
  const u = w.logo.slice(IMG.length), old = logos[w.k];
  if (old && old.u === u) { next[w.k] = old; continue }
  try {
    await sleep(100);
    const r = await fetch(w.logo, {signal: AbortSignal.timeout(30000)}); if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer()), meta = await sharp(buf).metadata();
    if (!meta.width || meta.width < 48 || meta.height < 48) throw new Error('too small');
    /* the portal's images are squares; a wordmark on white shows as a thin band, so measure the content without its white margins */
    let ratio = meta.width / meta.height;
    try { const t = await sharp(buf).flatten({background: '#ffffff'}).trim({background: '#ffffff', threshold: 30}).toBuffer({resolveWithObject: true}); ratio = t.info.width / t.info.height } catch {}
    next[w.k] = ratio > 1.7 ? {u, w: 1} : {u}; changed++;
  } catch (e) { skipped.push(`${w.n} (${e.message})`) }
}
const saved = Object.keys(next).length;
for (const k of Object.keys(logos)) delete logos[k]; Object.assign(logos, next);
if (!DRY) { writeFileSync(logosF, JSON.stringify(logos)); writeFileSync(infoF, JSON.stringify(info)) }
console.log(`${DRY ? '[dry run] ' : ''}places: ${places.size}; matched on the banks' portals: ${want.length}; not matched: ${noMatch.length}`);
console.log(`logos: ${saved} places (${changed} new or changed); ${skipped.length} without one${skipped.length ? ': ' + skipped.slice(0, 8).join(', ') : ''}; Instagram links added: ${igAdded} (${Object.keys(info).length} in places.json)`);
