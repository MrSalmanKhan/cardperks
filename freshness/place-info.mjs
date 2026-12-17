// Adds logos and Instagram links for the app's places, from the banks' portals (the same data the freshness check reads).
//   node place-info.mjs [--dry]          needs `npm install --no-save sharp` (image resizing)
// Env: APP_DATA=<export.json> (otherwise the offers are read from Firestore), REPO=<repository root, default ..>, CITY.
// - Logos: for every place that has no logo file yet (logos.json), the portal's logo is downloaded, shrunk to 96 px
//   (150 x 64 if it is wide) and saved as logos/<key>.webp with a logos.json entry. Existing entries are never replaced.
//   Logos shared by three or more different places are placeholders and are skipped.
// - Instagram: places.json maps the place's key to {ig: <handle>} for every place whose portal entry has a profile link.
//   Handles you entered yourself are never replaced.
import {readFileSync, writeFileSync, existsSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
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

/* logos: only places without one; skip logos shared by 3+ places (placeholders) */
const need = want.filter(w => w.logo && !(logos[w.k] && (logos[w.k].f || logos[w.k].p)));
const shared = new Map(); for (const w of need) shared.set(w.logo, (shared.get(w.logo) || 0) + 1);
const sharp = DRY ? null : (await import('sharp')).default;
const outDir = path.join(REPO, 'logos'); if (!DRY) mkdirSync(outDir, {recursive: true});
let saved = 0; const skipped = [];
for (const w of need) {
  if (shared.get(w.logo) >= 3) { skipped.push(`${w.n} (shared logo)`); continue }
  if (DRY) { saved++; continue }
  try {
    await sleep(150);
    const r = await fetch(w.logo, {signal: AbortSignal.timeout(30000)}); if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer()), meta = await sharp(buf).metadata();
    if (!meta.width || meta.width < 48 || meta.height < 48) throw new Error('too small');
    const wide = meta.width / meta.height > 1.6, [W, H] = wide ? [150, 64] : [96, 96];
    const out = await sharp(buf).flatten({background: '#ffffff'}).resize(W, H, {fit: 'contain', background: '#ffffff'}).webp({quality: 82}).toBuffer();
    writeFileSync(path.join(outDir, w.k + '.webp'), out);
    logos[w.k] = wide ? {f: w.k, w: 1} : {f: w.k}; saved++;
  } catch (e) { skipped.push(`${w.n} (${e.message})`) }
}
if (!DRY) { writeFileSync(logosF, JSON.stringify(logos)); writeFileSync(infoF, JSON.stringify(info)) }
console.log(`${DRY ? '[dry run] ' : ''}places: ${places.size}; matched on the banks' portals: ${want.length}; not matched: ${noMatch.length}`);
console.log(`logos ${DRY ? 'to add' : 'added'}: ${saved} of ${need.length} places without one (${skipped.length} skipped${skipped.length ? ': ' + skipped.slice(0, 8).join(', ') : ''}); Instagram links added: ${igAdded} (${Object.keys(info).length} in places.json)`);
