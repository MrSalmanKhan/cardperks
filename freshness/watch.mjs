// Freshness watcher: compares the app's offers with the banks' own deal pages for Lahore – their Peekaboo portals
// (e.g. bop-web.peekaboo.guru/lahore/…), read in a headless browser – and saves what differs to Firestore
// (freshness/report), where editors review it in the app. Run every morning by .github/workflows/freshness.yml.
// Needs FRESHNESS_SERVICE_ACCOUNT (a service account key with the "Cloud Datastore User" role).
//   1. each bank's Lahore lists give most places it has deals at, with the place's portal id;
//   2. app places are matched to those by name; places the lists miss are looked up with the portal's own search;
//   3. each place's page is read on the banks the app has offers from there, and on the app's other banks that list it.
import {readFileSync, appendFileSync} from 'node:fs';
import {db as openDb, fail} from './firebase.mjs';
import {branchesText, fkey, appOffer, scopes, withScope, placeKey, merchantName, placeIndex, findPlaces, portalOffers, PORTALS, bankOfProduct, compare} from './lib.mjs';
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
const bankPlaces = {};   /* bank -> that bank's own places (the same restaurant can have different ids on different portals) */
await Promise.all(banks.map(async bank => {
  const r = await portals.list(PORTALS[bank]);
  if (r.places.size < 10 || r.failed > r.categories / 3) { await portals.close(); fail(`${bank}'s ${CITY} lists could not be read (${r.places.size} places, ${r.failed} of ${r.categories} lists failed) – the portal may have changed. Nothing was saved.`) }
  bankPlaces[bank] = new Map(r.places);
  console.log(`${mins()} min: ${bank} lists ${r.places.size} ${CITY} places`);
}));
const bankIndex = Object.fromEntries(banks.map(b => [b, placeIndex([...bankPlaces[b].entries()])]));

/* ---- 2. app places -> each bank's own entry for the place: that bank's list first, then its search (the lists can miss places) ---- */
const plan = [], notFound = [], absent = [];   /* absent: [place, bank] where the app has offers but the bank has no entry for the place */
let searched = 0, foundBySearch = 0, searchErrors = 0;
const shortName = n => merchantName(n).replace(/\(.*?\)/g, ' ').replace(/\s+(lahore|pakistan)\s*$/i, '').replace(/\s+/g, ' ').trim();
async function resolvePlace([k, pl]) {
  const per = {};   /* bank -> that bank's entries for this place */
  for (const bank of banks) {
    let refs = findPlaces(bankIndex[bank], pl.name, {loose: true});
    if (!refs.length && pl.banks.has(bank)) {
      const full = shortName(pl.name), first = full.split(' ')[0];
      for (const q of [...new Set([full, first.length >= 4 ? first : ''])].filter(Boolean)) {
        await sleep(portals.pace); searched++;
        const hits = await portals.search(PORTALS[bank], q);
        if (hits === 'error') { searchErrors++; continue }
        refs = findPlaces(placeIndex(hits), pl.name, {loose: true});
        if (refs.length) { foundBySearch++; break }
      }
    }
    if (refs.length) per[bank] = refs;
  }
  return {k, pl, per};
}
const todo = [...places].slice(0, ONLY || undefined), resolved = new Array(todo.length);
{ let next = 0;   /* several places at a time; results keep the app's order */
  await Promise.all(Array.from({length: portals.concurrency}, async () => { while (next < todo.length) { const i = next++; resolved[i] = await resolvePlace(todo[i]) } })) }
for (const {k, pl, per} of resolved) {
  if (!Object.keys(per).length) { notFound.push(merchantName(pl.name)); continue }
  for (const b of pl.banks) if (!per[b]) absent.push([k, b]);
  plan.push({k, name: pl.name, per});
}
const planned = plan.reduce((t, v) => t + Object.values(v.per).reduce((u, r) => u + r.length, 0), 0);
console.log(`${mins()} min: ${plan.length} places to read (${planned} pages); ${foundBySearch} found by search (${searched} searches, ${searchErrors} failed); not found on any bank: ${notFound.length}; absent on a bank the app has offers from: ${absent.length}`);
if (searchErrors > Math.max(5, searched * 0.2)) { await portals.close(); fail(`${searchErrors} of ${searched} portal searches failed. Nothing was saved.`) }

/* ---- 3. the places' pages on each bank (every entry of the place on that bank) ---- */
const pages = new Map(), stat = {deals: 0, none: 0, error: 0}, failed = [];
let visits = 0, logged = 0;
async function readPlace(v) {
  const pg = {slug: Object.values(v.per)[0][0].slug, offers: [], checked: new Set(), bankUrl: {}};
  for (const [bank, refs] of Object.entries(v.per)) {
    let ok = true; const got = [];
    for (const ref of refs) {
      if (visits >= MAX_VISITS) { ok = false; break } visits++;
      await sleep(portals.pace);
      const r = await portals.deals(PORTALS[bank], ref.id, ref.slug);
      stat[r.status]++;
      if (r.status === 'error') { ok = false; failed.push(`${merchantName(v.name)} (${bank})`); break }
      pg.bankUrl[bank] = pg.bankUrl[bank] || r.url; got.push(...portalOffers(bank, r.deals, r.url));
    }
    if (ok) { pg.checked.add(bank); pg.offers.push(...got) }   /* a bank counts only if all of the place's pages on it were read */
  }
  /* a bank the app has offers from, whose list and search have no entry for the place: it has no deals there */
  for (const [k, b] of absent) if (k === v.k) { pg.checked.add(b); pg.bankUrl[b] = '' }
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
/* what each offer applies to ("Applies to Room Rack Rates"), from the matching bank deal; written only when this run is asked to (APPLY_SCOPE=1) */
const scopeOf = scopes(offers, cardMap, pages), byId = new Map(offers.map(o => [o.id, o]));
const scopeChanges = Object.entries(scopeOf).map(([id, sc]) => ({id, notes: withScope(byId.get(id).notes, sc)})).filter(c => c.notes !== byId.get(c.id).notes);
if (process.env.APPLY_SCOPE === '1' && scopeChanges.length) {
  for (let i = 0; i < scopeChanges.length; i += 400) { const b = db.batch(); for (const c of scopeChanges.slice(i, i + 400)) b.update(db.collection('discounts').doc(c.id), {notes: c.notes}); await b.commit() }
}
console.log(`scope: ${Object.keys(scopeOf).length} offers have a clear scope; ${scopeChanges.length} notes ${process.env.APPLY_SCOPE === '1' ? 'updated' : 'would be updated (APPLY_SCOPE=1 writes them)'}`);
for (const c of scopeChanges.slice(0, 25)) console.log(`  scope: ${byId.get(c.id).name} (${c.id}) -> ${scopeOf[c.id]}`);
await portals.close();
const count = t => findings.filter(f => f.type === t).length;
const report = {checkedAt: new Date().toISOString(), source: 'bank-portals', city: CITY, placesChecked: pages.size, placesTotal: places.size,
  pages: {read: stat.deals + stat.none, withDeals: stat.deals, noDeals: stat.none, failed: stat.error}, banks: Object.fromEntries(banks.map(b => [b, bankPlaces[b].size])),
  notFound: notFound.slice(0, 300), failed: failed.slice(0, 300), cardsChecked: Object.keys(cardMap), cardsUnmatched: unmatchedCards, minutes: mins(), findings: JSON.parse(JSON.stringify(findings))};
await db.doc('freshness/report').set(report);
summary(`### Freshness check against the banks' ${CITY} pages\n- Banks' ${CITY} lists: ${banks.map(b => `${b} ${bankPlaces[b].size}`).join(', ')}\n- Places compared: ${pages.size} of ${places.size} (${foundBySearch} found by search; not found on the banks' ${CITY} pages: ${notFound.length})\n- Bank pages read: ${stat.deals + stat.none} (with deals ${stat.deals}, none ${stat.none}; failed ${stat.error}) – ${mins()} min in all, reader: ${portals.mode} (${portals.stats.direct} direct calls, ${portals.stats.fallback} fell back to the browser)\n- Cards compared: ${Object.keys(cardMap).length}${unmatchedCards.length ? ` (not in freshness/cards.json: ${unmatchedCards.map(c => c.name).join(', ')})` : ''}\n- Findings: ${findings.length} – changed ${count('changed')}, no longer listed ${count('missing')}, new ${count('new')}`);
process.exit(0);
