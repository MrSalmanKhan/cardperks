// Firestore access for the jobs in this folder: the Firestore emulator when FIRESTORE_EMULATOR_HOST is set,
// otherwise the FRESHNESS_SERVICE_ACCOUNT key (a service account with the "Cloud Datastore User" role).
import {initializeApp, cert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
export const PROJECT = 'cardperks-18004';
export const fail = m => { console.error('::error::' + m); process.exit(1) };
export function db() {
  if (process.env.FIRESTORE_EMULATOR_HOST) initializeApp({projectId: process.env.GCLOUD_PROJECT || PROJECT});
  else {
    const key = process.env.FRESHNESS_SERVICE_ACCOUNT;
    if (!key) fail('The FRESHNESS_SERVICE_ACCOUNT secret is not set. See "Freshness watcher" in README.md.');
    let sa; try { sa = JSON.parse(key) } catch (e) { fail('FRESHNESS_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file into the secret.') }
    if (sa.project_id && sa.project_id !== PROJECT) fail(`The key belongs to project "${sa.project_id}", not ${PROJECT}.`);
    initializeApp({credential: cert(sa), projectId: PROJECT});
  }
  return getFirestore();
}
