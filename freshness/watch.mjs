// Freshness watcher: compares the app's offers with the banks' own deal pages for Lahore – their Peekaboo portals
// (e.g. bop-web.peekaboo.guru/lahore/…), read in a headless browser – and saves what differs to Firestore
// (freshness/report), where editors review it in the app. Run every morning by .github/workflows/freshness.yml.
// Needs FRESHNESS_SERVICE_ACCOUNT (a service account key with the "Cloud Datastore User" role).
//   1. each bank's Lahore lists give most places it has deals at, with the place's portal id;
//   2. app places are matched to those by name; places the lists miss are looked up with the portal's own search;
//   3. each place's page is read on the banks the app has offers from there, and on the app's other banks that list it.
import {readFileSync, appendFileSync} from 'node:fs';
import {db as openDb, fail} from './firebase.mjs';
import {branchesText, fkey, appOffer, placeKey, merchantName, placeIndex, findPlaces, portalOffers, PORTALS, bankOfProduct, compare} from './lib.mjs';
import {openReader} from './reader.mjs';

const CITY = process.env.CITY || 'Lahore';
const DELAY = +(process.env.DELAY_MS || 1500), MAX_VISITS = +(process.env.MAX_VISITS || 1500), ONLY = +(process.env.ONLY_PLACES || 0);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const summary = s => { console.log(s); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, s + '\n') };
const t0 = Date.now(), mins = () => Math.round((Date.now() - t0) / 60000);

/* ---- the app's offers and cards ---- */
const db = openDb();
let offers, cards;
try {
  offers = (await db.collection('discounts').get()).docs.map(d => appOffer(d.id, d.data())).filter(o => o.name);
  cards = (await db.collection('cards').get()).docs.map(d => ({id: d.id, ...d.data()}));
} catch (e) { fail('Could not read the offers from Firestore: ' + e.message + (/permission|denied|403/i.test(e.message) ? ' – give the service account the "Cloud Datastore User" role.' : '')) }

/* ---- which app card is which bank card (freshness/cards.json: "<bank> <card name>") ---- */
const mapping = JSON.parse(readFileSync(new URL('./cards.json', import.meta.url), 'utf8')); delete mapping._comment;
const cardMap = {}, unmatchedCards = [];
for (const c of cards) { const p = mapping[c.id]; if (p && PORTALS[bankOfProduct(p)]) cardMap[c.id] = p; else unmatchedCards.push({id: c.id, name: String(c.name || c.id)}) }
const bankOfCard = id => bankOfProduct(cardMap[id] || '');
const banks = [...new Set(Object.keys(cardMap).map(bankOfCard))];

const places = new Map();   /* placeKey -> {name, banks: the banks the app has offers from here} */
for (const o of offers) { if (!cardMap[o.card]) continue; const k = placeKey(merchantName(o.name)); if (!places.has(k)) places.set(k, {name: o.name, banks: new Set()}); places.get(k).banks.add(bankOfCard(o.card)) }

const portals = await openReader({city: CITY, hosts: banks.map(b => PORTALS[b]), delayMs: DELAY});
console.log(`reader: ${portals.mode}`);

/* ---- 1. each bank's Lahore lists ---- */
const lists = {}, all = new Map();
for (const bank of banks) {
  const r = await portals.list(PORTALS[bank]);
  if (r.places.size < 10 || r.failed > r.categories / 3) { await portals.close(); fail(`${bank}'s ${CITY} lists could not be read (${r.places.size} places, ${r.failed} of ${r.categories} lists failed) – the portal may have changed. Nothing was saved.`) }
  lists[bank] = new Set(r.places.keys()); for (const [id, p] of r.places) all.set(id, p);
  console.log(`${mins()} min: ${bank} lists ${r.places.size} ${CITY} places`);
}
const index = placeIndex(all);

/* ---- 2. app places -> portal places: the lists first; for the rest, the portal's own search on the place's banks ---- */
const plan = [], notFound = [];
let searched = 0, foundBySearch = 0, searchErrors = 0;
for (const [k, pl] of places) {
  if (ONLY && plan.length >= ONLY) break;
  let refs = findPlaces(index, pl.name);
  if (!refs.length) {
    const q = merchantName(pl.name).replace(/\(.*?\)/g, ' ').replace(/\s+(lahore|pakistan)\s*$/i, '').replace(/\s+/g, ' ').trim();
    for (const bank of pl.banks) {   /* the lists can miss places that do have deals (seen: Avari, Battle Fuss on Askari) */
      await sleep(portals.pace); searched++;
      const hits = await portals.search(PORTALS[bank], q);
      if (hits === 'error') { searchErrors++; continue }
      refs = findPlaces(placeIndex(hits), pl.name);
      if (refs.length) { foundBySearch++; refs.forEach(r => lists[bank].add(r.id)); break }
    }
  }
  if (!refs.length) { notFound.push(merchantName(pl.name)); continue }
  /* banks to read: those the app has offers from here, and the app's other banks that list it (to find new offers) */
  const read = new Set([...pl.banks, ...banks.filter(b => refs.some(r => lists[b].has(r.id)))]);
  plan.push({k, name: pl.name, refs, banks: [...read]});
}
const planned = plan.reduce((t, v) => t + v.banks.length * v.refs.length, 0);
console.log(`${mins()} min: ${plan.length} places to read (${planned} pages); ${foundBySearch} found by search (${searched} searches, ${searchErrors} failed); not found on the banks' ${CITY} pages: ${notFound.length}`);
if (searchErrors > Math.max(5, searched * 0.2)) { await portals.close(); fail(`${searchErrors} of ${searched} portal searches failed. Nothing was saved.`) }

/* ---- 3. the places' pages on each bank (every branch entry of the place) ---- */
const pages = new Map(), stat = {deals: 0, none: 0, error: 0}, failed = [];
let visits = 0, logged = 0;
async function readPlace(v) {
  const pg = {slug: v.refs[0].slug, offers: [], checked: new Set(), bankUrl: {}};
  for (const bank of v.banks) {
    let ok = true; const got = [];
    for (const ref of v.refs) {
      if (visits >= MAX_VISITS) { ok = false; break } visits++;
      await sleep(portals.pace);
      const r = await portals.deals(PORTALS[bank], ref.id, ref.slug);
      stat[r.status]++;
      if (r.status === 'error') { ok = false; failed.push(`${merchantName(v.name)} (${bank})`); break }
      pg.bankUrl[bank] = pg.bankUrl[bank] || r.url; got.push(...portalOffers(bank, r.deals, r.url));
    }
    if (ok) { pg.checked.add(bank); pg.offers.push(...got) }   /* a bank counts only if all of the place's pages on it were read */
  }
  if (pg.checked.size) pages.set(v.k, pg);
  if (Math.floor(visits / 100) > logged) { logged = Math.floor(visits / 100); console.log(`${mins()} min: ${visits} pages read (${JSON.stringify(stat)})`) }
}
{ let next = 0;   /* a few places at a time (the direct reader paces each call itself) */
  await Promise.all(Array.from({length: portals.concurrency}, async () => { while (next < plan.length) await readPlace(plan[next++]) })) }

/* ---- sanity checks: never replace a good report with a broken one ---- */
if (!pages.size) fail('No bank pages could be read. Nothing was saved.');
if (stat.error > Math.max(10, visits * 0.15)) fail(`${stat.error} of ${visits} bank pages could not be read. Nothing was saved.`);
if (stat.deals < (stat.deals + stat.none) * 0.4) fail(`Only ${stat.deals} of ${stat.deals + stat.none} bank pages showed deals – the portals may have changed. Nothing was saved.`);

/* ---- compare and save ---- */
const findings = compare(offers, cardMap, pages);
/* a new offer lists only the branches the bank gives for THAT deal (another card's deal may cover other branches) */
{ const cache = new Map();
  for (const f of findings.filter(x => x.type === 'new')) {
    const m = String(f.url).match(/^https:\/\/([a-z-]+)\.peekaboo\.guru\/[^/]+\/detail\/(\d+)\/([^/?#]+)/);
    if (!m) { f.tk.branches = ''; continue }
    if (!cache.has(f.url)) { await sleep(portals.pace); const r = await portals.deals(m[1], m[2], m[3], {branches: true}); cache.set(f.url, r.status === 'deals' ? r.branches : null) }
    const all = cache.get(f.url), want = new Set(f.tk.branchIds || []);
    f.tk.branches = all ? branchesText(all.filter(b => !want.size || want.has(b.id)), f.like && f.like.city) : '';
    f.tk.branchesKnown = !!all;
    f.key = fkey(f);
  } }
await portals.close();
const count = t => findings.filter(f => f.type === t).length;
const report = {checkedAt: new Date().toISOString(), source: 'bank-portals', city: CITY, placesChecked: pages.size, placesTotal: places.size,
  pages: {read: stat.deals + stat.none, withDeals: stat.deals, noDeals: stat.none, failed: stat.error}, banks: Object.fromEntries(banks.map(b => [b, lists[b].size])),
  notFound: notFound.slice(0, 300), failed: failed.slice(0, 300), cardsChecked: Object.keys(cardMap), cardsUnmatched: unmatchedCards, minutes: mins(), findings: JSON.parse(JSON.stringify(findings))};
await db.doc('freshness/report').set(report);
summary(`### Freshness check against the banks' ${CITY} pages\n- Banks' ${CITY} lists: ${banks.map(b => `${b} ${lists[b].size}`).join(', ')}\n- Places compared: ${pages.size} of ${places.size} (${foundBySearch} found by search; not found on the banks' ${CITY} pages: ${notFound.length})\n- Bank pages read: ${stat.deals + stat.none} (with deals ${stat.deals}, none ${stat.none}; failed ${stat.error}) – ${mins()} min in all, reader: ${portals.mode} (${portals.stats.direct} direct calls, ${portals.stats.fallback} fell back to the browser)\n- Cards compared: ${Object.keys(cardMap).length}${unmatchedCards.length ? ` (not in freshness/cards.json: ${unmatchedCards.map(c => c.name).join(', ')})` : ''}\n- Findings: ${findings.length} – changed ${count('changed')}, no longer listed ${count('missing')}, new ${count('new')}`);
process.exit(0);
