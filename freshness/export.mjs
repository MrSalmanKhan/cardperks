// Writes the app's data to a JSON file (path = first argument), for the encrypted "Data export" workflow.
// Prints only counts – never the data. The editor email list (meta/editors) is left out.
import {writeFileSync} from 'node:fs';
import {db as openDb} from './firebase.mjs';
const out = process.argv[2]; if (!out) { console.error('usage: node export.mjs <file>'); process.exit(1) }
const db = openDb(), data = {exportedAt: new Date().toISOString(), collections: {}};
const plain = v => JSON.parse(JSON.stringify(v, (k, x) => x && typeof x.toDate === 'function' ? x.toDate().toISOString() : x));
for (const cn of ['discounts', 'cards', 'wallets', 'users', 'freshness']) {
  const docs = (await db.collection(cn).get()).docs;
  data.collections[cn] = Object.fromEntries(docs.map(d => [d.id, plain(d.data())]));
  console.log(`${cn}: ${docs.length}`);
}
writeFileSync(out, JSON.stringify(data));
process.exit(0);
