// Marks the owner of the app: writes meta/owner = {uid}. Only that account can read the visitors list (see firestore.rules).
//   node set-owner.mjs <uid>      (the uid is in the Firebase console: Authentication -> Users -> "User UID")
import {db, fail} from './firebase.mjs';
const uid = String(process.argv[2] || '').trim();
if (!/^[A-Za-z0-9]{20,40}$/.test(uid)) fail('Give the owner\'s user UID (20-40 letters and digits).');
const ref = db().doc('meta/owner'), cur = await ref.get();
if (cur.exists && cur.data().uid !== uid && process.env.REPLACE !== '1') fail('An owner is already set. Run again with REPLACE=1 to change it.');
await ref.set({uid});
console.log(cur.exists ? 'Owner updated.' : 'Owner set.');
