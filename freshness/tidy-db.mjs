// Tidies the offers in Firestore. Prints what it would change; with `apply` it does it.
//   node tidy-db.mjs [apply]
// - offers with no `card` get the one the app has always assumed for them ("bop-world"), so the field is always there
// - the old `verified` flag (nothing reads it) is removed
// - "Online only" in the branches field becomes mode "Online" with no branch (it showed as a branch called "Online only")
// - names lose stray spaces, and a place spelled with different capitals ("TAO PAN" / "Tao Pan") gets its most common spelling
// - wallets lose card ids that no longer exist
// - reports (never deletes) offers that repeat the same card, place, discount and days
import {FieldValue} from 'firebase-admin/firestore';
import {db} from './firebase.mjs';
import {placeKey} from './lib.mjs';

const APPLY = process.argv[2] === 'apply', fs = db();
const [offers, cards, wallets] = await Promise.all(['discounts', 'cards', 'wallets'].map(c => fs.collection(c).get()));
const cardIds = new Set(cards.docs.map(d => d.id));
let batch = fs.batch(), n = 0, pending = 0; const todo = {card: 0, verified: 0, wallet: 0, online: 0, names: 0};
const queue = async (ref, patch) => { n++; if (!APPLY) return; batch.update(ref, patch); if (++pending === 400) { await batch.commit(); batch = fs.batch(); pending = 0 } };

/* the most common spelling of each place (spelled the same apart from capitals and spaces) */
const tidy = n => String(n || '').replace(/\s+/g, ' ').trim(), spell = new Map();
for (const d of offers.docs) { const n = tidy(d.data().name), k = n.toLowerCase(); if (!spell.has(k)) spell.set(k, new Map()); spell.get(k).set(n, (spell.get(k).get(n) || 0) + 1) }
const best = new Map([...spell].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1] || (/[a-z]/.test(b[0]) - /[a-z]/.test(a[0])))[0][0]]));
const seen = new Map(), dup = [];
for (const d of offers.docs) {
  const o = d.data(), patch = {};
  const nm = best.get(tidy(o.name).toLowerCase()); if (o.name && nm !== o.name) { patch.name = nm; todo.names++ }
  if (/^\s*online(\s+only)?\.?\s*$/i.test(o.city || '')) { patch.city = ''; if (!o.mode) patch.mode = 'Online'; todo.online++ }
  if (!o.card) { patch.card = 'bop-world'; todo.card++ }
  if ('verified' in o) { patch.verified = FieldValue.delete(); todo.verified++ }
  if (Object.keys(patch).length) await queue(d.ref, patch);
  const k = [o.card || 'bop-world', placeKey(String(o.name || '').replace(/\s*\(campaign\)\s*$/i, '')), o.disc, (o.days || []).slice().sort().join()].join('|');
  if (seen.has(k)) dup.push(`${seen.get(k)} = ${d.id}`); else seen.set(k, d.id);
}
for (const w of wallets.docs) {
  const have = w.data().cards || [], keep = have.filter(c => cardIds.has(c));
  if (keep.length !== have.length) { todo.wallet++; await queue(w.ref, {cards: keep}) }
}
if (APPLY && pending) await batch.commit();
console.log(`${APPLY ? 'Changed' : 'Would change'}: ${todo.card} offers get a card, ${todo.verified} lose "verified", ${todo.online} "Online only" offers are marked Online, ${todo.names} names are tidied, ${todo.wallet} wallets lose unknown cards (${n} documents of ${offers.size} offers).`);
console.log(dup.length ? `Repeated offers (check by hand): ${dup.join('; ')}` : 'No repeated offers.');
