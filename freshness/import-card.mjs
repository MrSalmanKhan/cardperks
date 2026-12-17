// Imports one bank card's Lahore deals from the bank's Peekaboo portal into the app, in two steps:
//   plan:  node import-card.mjs plan <plan.json>   – reads the card's list and every place's page (headless browser) and
//          writes the offers it would add, in the app's format, plus map coordinates for their branches (geo-additions).
//          Uses the app's current offers (APP_DATA=<export.json>, or Firestore) to reuse names and categories of places
//          the app already has, and to skip offers it already has.
//   apply: node import-card.mjs apply <plan.json>  – adds the card and the planned offers to Firestore. Each offer has a
//          fixed id, and existing documents are never overwritten, so running it again adds nothing twice.
// Settings for plan (env): LIST_URL (the card's list on the portal), BANK ("Meezan Bank"), CARD_NAME (as the portal names
// it), APP_CARD (app card id), APP_CARD_NAME, APP_CARD_SHORT, APP_CARD_KIND (Debit/Credit), CITY (default Lahore).
import {readFileSync, writeFileSync} from 'node:fs';
import {norm, placeKey, merchantName, nameKeys, parseDays, category, categoryFromText, isOnline, terms, branchText, scopeOf, withScope} from './lib.mjs';

const [cmd, file] = process.argv.slice(2);
if (!['plan', 'apply'].includes(cmd) || !file) { console.error('usage: node import-card.mjs plan|apply <plan.json>'); process.exit(1) }
const CITY = process.env.CITY || 'Lahore';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* --- the app's own helpers for branches and map coordinates (same as index.html: geoNorm, fnv, branch keys) --- */
const geoNorm = x => String(x || '').toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9]/g, '');
function fnv(x) { let h = 0x811c9dc5; for (const c of new TextEncoder().encode(x)) { h ^= c; h = Math.imul(h, 0x01000193) >>> 0 } return h.toString(16) }
const geoMerchant = n => geoNorm(String(n || '').replace(/\s*\(campaign\)\s*$/i, '').replace(/\s*[-–]\s*Lahore\s*$/i, ''));
/* "Gulberg 3 Lahore Branch (12-C/1, M.M. Alam Road, …)" – the format the app's branch list and map read */

if (cmd === 'plan') {
  const need = k => process.env[k] || (console.error(`set ${k}`), process.exit(1));
  const LIST_URL = need('LIST_URL'), BANK = need('BANK'), CARD_NAME = need('CARD_NAME'), APP_CARD = need('APP_CARD');
  const card = {id: APP_CARD, name: need('APP_CARD_NAME'), short: need('APP_CARD_SHORT'), bank: BANK, kind: process.env.APP_CARD_KIND || 'Debit'};
  const host = new URL(LIST_URL).hostname.split('.')[0], short = host.replace(/-web$/, '');
  /* the app's offers: names and categories of known places, and what's already there */
  let appOffers;
  if (process.env.APP_DATA) appOffers = Object.entries(JSON.parse(readFileSync(process.env.APP_DATA, 'utf8')).collections.discounts).map(([id, o]) => ({id, ...o}));
  else { const {db} = await import('./firebase.mjs'); appOffers = (await db().collection('discounts').get()).docs.map(d => ({id: d.id, ...d.data()})) }
  const appPlaces = new Map();   /* placeKey -> {name, category} of the app's places */
  for (const o of appOffers) { const k = placeKey(merchantName(o.name)); if (!appPlaces.has(k)) appPlaces.set(k, {name: o.name, category: o.category || ''}) }
  const appWords = [...appPlaces.values()].map(p => ({...p, w: ' ' + merchantName(p.name).toLowerCase().replace(/[’'`]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+(lahore|pakistan)\s*$/, '').trim() + ' '}));
  const appPlaceFor = n => {   /* the app's place for a portal name: same name, or the portal names a branch of it ("Cafe Aylanto - Gulberg 3") */
    for (const k of nameKeys(n)) { const hit = [...appPlaces.entries()].find(([pk]) => nameKeys(appPlaces.get(pk).name).includes(k)); if (hit) return hit[1] }
    const w = ' ' + String(n).toLowerCase().replace(/[’'`]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    return appWords.filter(p => p.w.trim().length >= 4 && w.startsWith(p.w)).sort((a, b) => b.w.length - a.w.length)[0] || null;
  };
  const {openReader} = await import('./reader.mjs');
  const P = await openReader({city: CITY, hosts: [host]});
  const typeId = new URL(LIST_URL).searchParams.get('associationTypeId') || process.env.CARD_TYPE_ID;
  if (!typeId) { await P.close(); console.error('The list address needs associationTypeId=<card id> (or set CARD_TYPE_ID).'); process.exit(1) }
  const list = await P.listCard(host, typeId, LIST_URL);
  if (list === 'error' || !list.size) { await P.close(); console.error('The card list could not be read.'); process.exit(1) }
  console.log(`${list.size} places on the ${CARD_NAME} ${CITY} list`);
  const planned = new Map(), skipped = [], failed = [], geo = {};
  for (const [id, ent] of list) {
    await sleep(P.pace);
    const r = await P.deals(host, id, ent.slug, {branches: true});
    if (r.status === 'error') { failed.push(ent.name); continue }
    const mine = (r.deals || []).filter(d => (d.associations || []).some(a => norm(a.name) === norm(CARD_NAME)));
    if (!mine.length) { skipped.push(`${ent.name}: no deal for this card on its page`); continue }
    const app = appPlaceFor(ent.name), name = app ? app.name : ent.name;
    const fromTags = category(ent.tags), cat = app && app.category ? app.category : fromTags !== 'Other' ? fromTags : categoryFromText(ent.name, mine.map(d => d.description).join(' '));
    if (appOffers.some(o => (o.card || 'bop-world') === APP_CARD && placeKey(merchantName(o.name)) === placeKey(merchantName(name)))) { skipped.push(`${name}: the app already has a ${card.short} offer here`); continue }
    for (const d of mine) {
      const want = d.targetBranches && typeof d.targetBranches === 'object' ? new Set(Object.keys(d.targetBranches)) : null;
      const brs = r.branches.filter(b => !want || !want.size || want.has(b.id));
      const days = parseDays(d.title) || [], cap = (String(d.description || '').match(/\bcap(?:ped)?\b[^0-9\n]{0,25}?([\d,]{3,})/i) || String(d.description || '').match(/\bmax(?:imum)?\.?\s+discount\b[^0-9\n]{0,25}?([\d,]{3,})/i) || [])[1];
      const end = String(d.endDate || '').slice(0, 10), disc = d.percentageValue > 0 ? d.percentageValue + '%' : String(d.title || '').replace(/\s+on\s+.*$/i, '').trim();
      const notes = withScope(terms(d.description), scopeOf(d.title));   /* "Applies to Room Rack Rates" comes first */
      const data = {name, category: cat, disc, days, cap: cap ? 'PKR ' + Number(cap.replace(/,/g, '')).toLocaleString('en-US') : '', until: /^20[2-8]\d-\d\d-\d\d$/.test(end) ? end : '', mode: !brs.length && isOnline(name, d.description) ? 'Online' : '',
        city: brs.length ? 'Branches: ' + brs.map(branchText).join('; ') : '', notes, card: APP_CARD, source: r.url};
      const dupKey = [placeKey(merchantName(name)), disc, days.join(',')].join('|'), prev = planned.get(dupKey);
      if (prev) { const have = new Set(prev.data.city.replace(/^Branches:\s*/, '').split('; ').filter(Boolean)); brs.map(branchText).forEach(b => have.add(b)); prev.data.city = have.size ? 'Branches: ' + [...have].join('; ') : ''; continue }   /* a chain's branch pages repeat the deal */
      planned.set(dupKey, {id: `imp-${short}-${id}-${d.dealId}`, data});
      const mk = geoMerchant(name);
      for (const b of brs) if (isFinite(b.lat) && isFinite(b.lng) && b.lat > 31.1 && b.lat < 31.8 && b.lng > 73.9 && b.lng < 74.75) {
        const n = b.name.replace(/\s*(Lahore\s+)?Branch$/i, '').trim();
        geo[fnv(mk + '|' + geoNorm(b.address || n))] = [+b.lat.toFixed(6), +b.lng.toFixed(6), 'street'];
      }
    }
  }
  await P.close();
  const offers = [...planned.values()];
  writeFileSync(file, JSON.stringify({createdAt: new Date().toISOString(), city: CITY, source: LIST_URL, card, cardMapping: `${BANK} ${CARD_NAME}`, offers, geo, skipped, failed}, null, 1));
  console.log(`planned ${offers.length} offers at ${new Set(offers.map(o => placeKey(o.data.name))).size} places (${offers.filter(o => appPlaces.has(placeKey(merchantName(o.data.name)))).length} at places the app already has); ${Object.keys(geo).length} branch coordinates; skipped ${skipped.length}; failed ${failed.length}`);
  process.exit(failed.length > Math.max(3, list.size * 0.1) ? 1 : 0);
}

if (cmd === 'apply') {
  const plan = JSON.parse(readFileSync(file, 'utf8'));
  const {db: openDb} = await import('./firebase.mjs'); const db = openDb();
  const cardRef = db.doc('cards/' + plan.card.id);
  if (!(await cardRef.get()).exists) { await cardRef.create({name: plan.card.name, short: plan.card.short, bank: plan.card.bank, kind: plan.card.kind, order: Date.now()}); console.log('added the card ' + plan.card.name) }
  let added = 0, existed = 0;
  for (const o of plan.offers) {
    try { await db.doc('discounts/' + o.id).create({...o.data, importedAt: plan.createdAt}); added++ }
    catch (e) { if (/already exists|ALREADY_EXISTS|code.?6\b/i.test(String(e.message) + e.code)) existed++; else throw e }
  }
  console.log(`added ${added} offers; ${existed} were already there`);
  process.exit(0);
}
