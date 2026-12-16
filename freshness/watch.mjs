// Freshness watcher: compares the app's offers with the banks' own deal pages for Lahore (their Peekaboo portals,
// e.g. bop-web.peekaboo.guru/lahore/detail/…), read in a headless browser, and saves what differs to Firestore
// (freshness/report), where editors review it in the app. Takhfif (takhfif.app) is used only to find each place's
// portal id, from pages its robots.txt allows. Run every morning by .github/workflows/freshness.yml.
// Needs FRESHNESS_SERVICE_ACCOUNT (a service account key with the "Cloud Datastore User" role).
import {readFileSync, appendFileSync} from 'node:fs';
import {db as openDb, fail} from './firebase.mjs';
import {norm, placeKey, merchantName, robotsRules, robotsAllows, sitemapSlugs, slugIndex, findSlug, portalRef, portalOffers, PORTALS, bankOfProduct, compare} from './lib.mjs';
import {openPortals} from './portal.mjs';

const CITY = process.env.CITY || 'Lahore';   /* the app's city: the bank pages for this city are read */
const SITE = 'https://takhfif.app', UA = 'Mozilla/5.0 (compatible; freshness-check/1.0)';
const DELAY = +(process.env.DELAY_MS || 1500), MAX_VISITS = +(process.env.MAX_VISITS || 1500), ONLY = +(process.env.ONLY_PLACES || 0);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const summary = s => { console.log(s); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, s + '\n') };
const t0 = Date.now(), mins = () => Math.round((Date.now() - t0) / 60000);

/* ---- the app's offers and cards ---- */
const db = openDb();
let offers, cards;
try {
  offers = (await db.collection('discounts').get()).docs.map(d => ({id: d.id, ...d.data()}))
    .map(o => ({id: o.id, name: String(o.name || ''), card: String(o.card || 'bop-world'), disc: String(o.disc || ''), days: Array.isArray(o.days) ? o.days : [], category: String(o.category || ''), city: String(o.city || '')}))
    .filter(o => o.name);
  cards = (await db.collection('cards').get()).docs.map(d => ({id: d.id, ...d.data()}));
} catch (e) { fail('Could not read the offers from Firestore: ' + e.message + (/permission|denied|403/i.test(e.message) ? ' – give the service account the "Cloud Datastore User" role.' : '')) }

/* ---- which app card is which bank card (freshness/cards.json: "<bank> <card name>") ---- */
const mapping = JSON.parse(readFileSync(new URL('./cards.json', import.meta.url), 'utf8')); delete mapping._comment;
const cardMap = {}, unmatchedCards = [];
for (const c of cards) { const p = mapping[c.id]; if (p && PORTALS[bankOfProduct(p)]) cardMap[c.id] = p; else unmatchedCards.push({id: c.id, name: String(c.name || c.id)}) }
const bankOfCard = id => bankOfProduct(cardMap[id] || '');
const myBanks = new Set(Object.keys(cardMap).map(bankOfCard));

/* ---- Takhfif: each place's portal id ---- */
async function get(path) {
  for (let i = 0; i < 2; i++) {
    try { const r = await fetch(SITE + path, {headers: {'user-agent': UA, accept: 'text/html,application/xml'}, signal: AbortSignal.timeout(30000)});
      if (r.status === 404) return null; if (r.ok) return await r.text(); if (r.status === 429) await sleep(30000) } catch (e) { }
    await sleep(5000);
  }
  throw new Error('could not load ' + path);
}
let robots, slugs;
try { robots = robotsRules(await get('/robots.txt')); await sleep(DELAY); slugs = sitemapSlugs(await get('/sitemap.xml')) } catch (e) { fail('Takhfif is not reachable: ' + e.message) }
if (slugs.length < 200) fail(`Takhfif's sitemap lists only ${slugs.length} places – its layout may have changed. Nothing was saved.`);
const idx = slugIndex(slugs);

const places = new Map();   /* placeKey -> {name, banks: banks the app has offers from here} */
for (const o of offers) { if (!cardMap[o.card]) continue; const k = placeKey(merchantName(o.name)); if (!places.has(k)) places.set(k, {name: o.name, banks: new Set()}); places.get(k).banks.add(bankOfCard(o.card)) }
const noPortal = [], takhfifErrors = [], visitsPlan = [];
let n = 0;
for (const [k, pl] of places) {
  if (ONLY && n >= ONLY) break; n++;
  const slug = findSlug(idx, pl.name), path = slug && '/place/' + slug;
  if (!slug || !robotsAllows(robots, path)) { noPortal.push(merchantName(pl.name)); continue }
  await sleep(DELAY);
  let ref = null; try { const html = await get(path); ref = html && portalRef(html) } catch (e) { takhfifErrors.push(slug); continue }
  if (!ref) { noPortal.push(merchantName(pl.name)); continue }
  /* the banks to read: those the app has offers from here, and those of the app's banks that Takhfif links here (to find new offers) */
  const banks = new Set([...pl.banks, ...ref.banks.filter(b => myBanks.has(b))]);
  visitsPlan.push({k, name: pl.name, ref, banks: [...banks]});
}
console.log(`${mins()} min: ${visitsPlan.length} places to read on the bank pages (${visitsPlan.reduce((t, v) => t + v.banks.length, 0)} pages); ${noPortal.length} without a portal link`);

/* ---- the banks' own pages, in a headless browser ---- */
const portals = await openPortals({city: CITY});
const pages = new Map(), stat = {deals: 0, none: 0, error: 0}, failed = [];
let visits = 0;
for (const v of visitsPlan) {
  const pg = {slug: v.ref.slug, url: '', offers: [], checked: new Set(), bankUrl: {}};
  for (const bank of v.banks) {
    if (visits >= MAX_VISITS) break; visits++;
    await sleep(DELAY);
    const r = await portals.deals(PORTALS[bank], v.ref.id, v.ref.slug);
    stat[r.status]++;
    if (r.status === 'error') { failed.push(`${merchantName(v.name)} (${bank})`); continue }
    pg.checked.add(bank); pg.bankUrl[bank] = r.url; pg.url = pg.url || r.url;
    pg.offers.push(...portalOffers(bank, r.deals, r.url));
  }
  if (pg.checked.size) pages.set(v.k, pg);
  if (visits % 100 === 0) console.log(`${mins()} min: ${visits} pages read (${JSON.stringify(stat)})`);
}
await portals.close();

/* ---- sanity checks: never replace a good report with a broken one ---- */
if (!pages.size) fail('No bank pages could be read. Nothing was saved.');
if (stat.error > Math.max(10, visits * 0.15)) fail(`${stat.error} of ${visits} bank pages could not be read. Nothing was saved.`);
if (stat.deals < (stat.deals + stat.none) * 0.4) fail(`Only ${stat.deals} of ${stat.deals + stat.none} bank pages showed deals – the portals may have changed. Nothing was saved.`);

/* ---- compare and save ---- */
const findings = compare(offers, cardMap, pages, CITY);
const count = t => findings.filter(f => f.type === t).length;
const report = {checkedAt: new Date().toISOString(), source: 'bank-portals', city: CITY, placesChecked: pages.size, placesTotal: places.size,
  pages: {read: stat.deals + stat.none, withDeals: stat.deals, noDeals: stat.none, failed: stat.error}, noPortal: noPortal.slice(0, 300), failed: failed.slice(0, 300),
  cardsChecked: Object.keys(cardMap), cardsUnmatched: unmatchedCards, minutes: mins(), findings: JSON.parse(JSON.stringify(findings))};
await db.doc('freshness/report').set(report);
summary(`### Freshness check against the banks' ${CITY} pages\n- Places compared: ${pages.size} of ${places.size} (no portal link: ${noPortal.length})\n- Bank pages read: ${stat.deals + stat.none} (with deals ${stat.deals}, none ${stat.none}; failed ${stat.error}) in ${mins()} min\n- Cards compared: ${Object.keys(cardMap).length}${unmatchedCards.length ? ` (not matched: ${unmatchedCards.map(c => c.name).join(', ')})` : ''}\n- Findings: ${findings.length} – changed ${count('changed')}, no longer listed ${count('missing')}, new ${count('new')}`);
process.exit(0);
