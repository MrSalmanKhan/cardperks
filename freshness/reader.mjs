// One reader for the banks' portals: the direct client (direct.mjs, ~1 s per call, a few calls at once) with the headless
// browser (portal.mjs, ~6 s per page) as the fallback for anything the direct client can't read, so a surprise from the
// portal never turns into wrong results. READER=browser forces the browser for everything.
import {learnKeys, learnKeysPlain, openDirect} from './direct.mjs';
import {execSync} from 'node:child_process';
import {openPortals} from './portal.mjs';

export async function openReader({city = 'Lahore', hosts, mode = process.env.READER || 'direct', delayMs = 1500}) {
  let browser = null;
  const getBrowser = async () => {   /* the browser is only needed as a fallback; if it isn't installed yet, install it now */
    if (browser) return browser;
    try { browser = await openPortals({city}) }
    catch (e) { console.log('installing the browser for the fallback…'); execSync('npx playwright install --with-deps chromium', {stdio: 'inherit'}); browser = await openPortals({city}) }
    return browser;
  };
  const stats = {direct: 0, fallback: 0};
  let D = null, keys = {};
  if (mode !== 'browser') {
    try {
      keys = await learnKeysPlain(hosts);   /* two plain downloads per portal */
      const rest = hosts.filter(h => !keys[h]);
      if (rest.length) { console.log('keys for ' + rest.join(', ') + ' learned with the browser'); try { Object.assign(keys, await learnKeys(rest, {city})) } catch (e) { console.log('browser key learning failed: ' + String(e.message).split('\n')[0]) } }
      D = Object.keys(keys).length ? openDirect(keys, {city, concurrency: 6}) : null;
    } catch (e) { console.log('direct reader unavailable: ' + e.message) }
    const missing = hosts.filter(h => !keys[h]); if (missing.length) console.log('no direct access for: ' + missing.join(', ') + ' (the browser is used for them)');
  }
  const can = h => !!(D && keys[h]);
  return {
    mode: D ? 'direct' : 'browser', stats,
    pace: D ? 0 : delayMs,            /* the pause before each call that the caller adds; the direct client paces itself */
    concurrency: D ? 6 : 1,
    async list(host) {
      if (can(host)) { const r = await D.list(host); if (r.places.size >= 10 && r.failed <= r.categories / 3) { stats.direct++; return r } stats.fallback++; console.log(`direct lists for ${host} looked incomplete (${r.places.size} places, ${r.failed} of ${r.categories} failed): using the browser`) }
      return (await getBrowser()).list(host);
    },
    async deals(host, id, name, opts = {}) {
      if (can(host)) { const r = await D.deals(host, id, name, opts); if (r.status !== 'error') { stats.direct++; return r } stats.fallback++ }
      return (await getBrowser()).deals(host, id, name, opts);
    },
    async listCard(host, typeId, url) {
      if (can(host)) { const r = await D.listCard(host, typeId); if (r !== 'error' && r.size) { stats.direct++; return r } stats.fallback++ }
      return (await getBrowser()).collect(url);
    },
    async search(host, q) {
      if (can(host)) { const r = await D.search(host, q); if (r !== 'error') { stats.direct++; return r } stats.fallback++ }
      return (await getBrowser()).search(host, q);
    },
    async close() { if (browser) await browser.close() },
  };
}
