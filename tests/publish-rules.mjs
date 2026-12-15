// Publishes ../firestore.rules to the live Firestore database. Run by .github/workflows/firestore-rules.yml after the tests pass.
// Needs FIREBASE_SERVICE_ACCOUNT: the JSON key of a service account with the "Firebase Rules Admin" role (see README).
import {readFileSync} from 'node:fs';
import {initializeApp,cert} from 'firebase-admin/app';
import {getSecurityRules} from 'firebase-admin/security-rules';

const PROJECT='cardperks-18004';
const key=process.env.FIREBASE_SERVICE_ACCOUNT;
if(!key){console.error('::error::The FIREBASE_SERVICE_ACCOUNT secret is not set, so the rules were not published. See "Publishing the rules" in README.md.');process.exit(1)}
let sa;try{sa=JSON.parse(key)}catch(e){console.error('::error::FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file into the secret.');process.exit(1)}
if(sa.project_id&&sa.project_id!==PROJECT){console.error(`::error::The key belongs to project "${sa.project_id}", not ${PROJECT}.`);process.exit(1)}

const source=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
initializeApp({credential:cert(sa),projectId:PROJECT});
try{
 const rs=await getSecurityRules().releaseFirestoreRulesetFromSource(source);
 console.log(`Published firestore.rules to ${PROJECT} as ${rs.name} (${rs.createTime}).`);
}catch(e){
 console.error(`::error::Publishing failed: ${e.message}`);
 if(/permission|403|denied/i.test(String(e.message)))console.error('::error::Give the service account the "Firebase Rules Admin" role (see README).');
 process.exit(1);
}
