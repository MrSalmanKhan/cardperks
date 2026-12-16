// Freshness watcher: compares the app's offers with Takhfif (takhfif.app, updated daily from bank sites)
// and saves what differs to Firestore (freshness/report), where editors review it in the app.
// Run every morning by .github/workflows/freshness.yml. Needs FRESHNESS_SERVICE_ACCOUNT (a service account key with
// the "Cloud Datastore User" role). Only pages Takhfif's robots.txt allows are read, one every 1.5 s.
import {readFileSync, appendFileSync} from 'node:fs';
import {initializeApp, cert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {norm, placeKey, merchantName, robotsRules, robotsAllows, sitemapSlugs, slugIndex, findSlug, parsePlace, compare} from './lib.mjs';

const PROJECT = 'cardperks-18004', SITE = 'https://takhfif.app', UA = 'Mozilla/5.0 (compatible; freshness-check/1.0)';
const DELAY = +(process.env.DELAY_MS || 1500), MAX_PAGES = +(process.env.MAX_PAGES || 800);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = m => { console.error('::error::' + m); process.exit(1) };
const summary = s => { console.log(s); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, s + '\n') };

/* ---- Firestore ---- */
if (process.env.FIRESTORE_EMULATOR_HOST) initializeApp({projectId: process.env.GCLOUD_PROJECT || PROJECT});
else {
  const key = process.env.FRESHNESS_SERVICE_ACCOUNT;
  if (!key) fail('The FRESHNESS_SERVICE_ACCOUNT secret is not set. See "Freshness watcher" in README.md.');
  let sa; try { sa = JSON.parse(key) } catch (e) { fail('FRESHNESS_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file into the secret.') }
  if (sa.project_id && sa.project_id !== PROJECT) fail(`The key belongs to project "${sa.project_id}", not ${PROJECT}.`);
  initializeApp({credential: cert(sa), projectId: PROJECT});
}
const db = getFirestore();
let offers, cards;
try {
  offers = (await db.collection('discounts').get()).docs.map(d => ({id: d.id, ...d.data()}))
    .map(o => ({id: o.id, name: String(o.name || ''), card: String(o.card || 'bop-world'), disc: String(o.disc || ''), days: Array.isArray(o.days) ? o.days : [], category: String(o.category || ''), city: String(o.city || '')}))
    .filter(o => o.name);
  cards = (await db.collection('cards').get()).docs.map(d => ({id: d.id, ...d.data()}));
} catch (e) { fail('Could not read the offers from Firestore: ' + e.message + (/permission|denied|403/i.test(e.message) ? ' – give the service account the "Cloud Datastore User" role.' : '')) }

/* ---- which app card is which Takhfif card ---- */
const mapping = JSON.parse(readFileSync(new URL('./cards.json', import.meta.url), 'utf8')); delete mapping._comment;
const ALIAS = {bop: 'Bank of Punjab', askari: 'Askari Bank', mcb: 'MCB Bank', mcbislamic: 'MCB Islamic', hbl: 'HBL', ubl: 'UBL', abl: 'Allied Bank', bahl: 'Bank Al Habib', meezan: 'Meezan Bank', alfalah: 'Bank Alfalah', faysal: 'Faysal Bank', js: 'JS Bank'};

/* ---- Takhfif: robots.txt and sitemap ---- */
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

/* ---- fetch each place the app has offers for (on a known card) ---- */
const cardMap = {}, unmatchedCards = [], seenProducts = new Set();
for (const c of cards) if (mapping[c.id]) cardMap[c.id] = mapping[c.id];
const places = new Map();
for (const o of offers) { const k = placeKey(merchantName(o.name)); if (!places.has(k)) places.set(k, o.name) }
const pages = new Map(), notOnTakhfif = [], errors = [];
let fetched = 0;
for (const [k, name] of places) {
  if (fetched >= MAX_PAGES) break;
  const slug = findSlug(idx, name); if (!slug) { notOnTakhfif.push(merchantName(name)); continue }
  const path = '/place/' + slug; if (!robotsAllows(robots, path)) continue;
  await sleep(DELAY); fetched++;
  try { const html = await get(path); if (!html) { notOnTakhfif.push(merchantName(name)); continue }
    const p = parsePlace(html); p.offers.forEach(o => seenProducts.add(o.product)); pages.set(k, {slug, url: SITE + path, offers: p.offers}) }
  catch (e) { errors.push(slug) }
}
/* cards without an entry in cards.json: match "<bank> <name>" spelled the same way as a Takhfif card seen tonight */
const products = new Map([...seenProducts].map(p => [norm(p), p]));
for (const c of cards) {
  if (cardMap[c.id]) continue;
  const bank = ALIAS[norm(c.bank)] || c.bank || '', cand = [norm(bank + ' ' + c.name), norm(c.name), norm(bank + ' ' + c.name + ' card')];
  const hit = cand.map(x => products.get(x)).find(Boolean);
  if (hit) cardMap[c.id] = hit; else unmatchedCards.push({id: c.id, name: String(c.name || c.id)});
}

/* ---- sanity checks: never replace a good report with a broken one ---- */
const parsed = [...pages.values()];
if (!parsed.length) fail('No places could be read from Takhfif. Nothing was saved.');
if (errors.length > Math.max(5, fetched * 0.2)) fail(`${errors.length} of ${fetched} Takhfif pages failed to load. Nothing was saved.`);
const empty = parsed.filter(p => !p.offers.length).length;
if (empty > parsed.length * 0.5) fail(`${empty} of ${parsed.length} Takhfif pages had no offers – its layout may have changed. Nothing was saved.`);

/* ---- compare and save ---- */
const findings = compare(offers, cardMap, pages);
const count = t => findings.filter(f => f.type === t).length;
const report = {checkedAt: new Date().toISOString(), source: SITE, placesChecked: pages.size, placesTotal: places.size, notOnTakhfif: notOnTakhfif.slice(0, 300), failed: errors,
  cardsChecked: Object.keys(cardMap), cardsUnmatched: unmatchedCards, findings: JSON.parse(JSON.stringify(findings))};
await db.doc('freshness/report').set(report);
summary(`### Freshness check against Takhfif\n- Places checked: ${pages.size} of ${places.size} (not on Takhfif: ${notOnTakhfif.length}, failed: ${errors.length})\n- Cards compared: ${Object.keys(cardMap).length}${unmatchedCards.length ? ` (not matched: ${unmatchedCards.map(c => c.name).join(', ')})` : ''}\n- Findings: ${findings.length} – changed ${count('changed')}, no longer listed ${count('missing')}, new ${count('new')}`);
process.exit(0);
