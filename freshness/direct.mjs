// Reads the banks' Peekaboo portals directly, the way their pages do, without a browser: the same JSON calls the pages
// make to https://secure-sdk.peekaboo.guru. Each portal has its own key (header "ownerkey"), which the page supplies;
// it is learned once per bank by opening the portal in the headless browser (portal.mjs) and watching its first call.
// Roughly 1 s per call (a browser visit takes ~6 s). Same result shape as portal.mjs: {status:'deals'|'none'|'error', deals, branches, url}.
// Unofficial interface: any unexpected answer is reported as 'error' (never as "no deals"), and the job falls back to the browser reader.

const SDK = 'https://secure-sdk.peekaboo.guru/';
const EP = {categories: 'kcjaastndoeauisgjod78oqnkkasrd7asAsky5', list: 'uljin2s3nitoi89njkhklgkj5', deals: 'ksbolruuahrndcjchshjhejgjhasdo787kjieo767kjsgeskoyfgwwhkl6', branches: 'kbprosamdmnioblcruahnhdcjhs_ahajlhljlgjhaskjgl5'};
const slugify = n => String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-');

/* learn each portal's key without a browser: the portal's page names a small static config script that holds it ("OWNER_KEY").
   Hosts it can't read are simply left out, and learnKeys() (the browser) is used for them. `site` gives a portal's address. */
export async function learnKeysPlain(hosts, {site = h => `https://${h}.peekaboo.guru`, timeoutMs = 20000} = {}) {
  const keys = {};
  for (const host of hosts) {
    try {
      const get = async u => { const r = await fetch(u, {signal: AbortSignal.timeout(timeoutMs), headers: {'user-agent': 'Mozilla/5.0 (compatible; freshness-check/1.0)'}}); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text() };
      const base = site(host), html = await get(base + '/');
      const cfg = [...html.matchAll(/<script[^>]+src="([^"]*?[0-9a-f]{32,}\.js)"/g)].map(m => m[1]);   /* the config script has a long hashed name */
      for (const src of cfg) {
        const m = (await get(new URL(src, base + '/').href)).match(/"OWNER_KEY"\s*:\s*"([0-9a-f]{32})"/);
        if (m) { keys[host] = {ownerkey: m[1], medium: 'IFRAME', version: '1.0.0', origin: base, referer: base + '/'}; break }
      }
    } catch (e) { /* left out */ }
  }
  return keys;
}

/* learn each portal's headers once: open its home page in the browser and read the headers of its first data call */
export async function learnKeys(hosts, {city = 'Lahore', timeoutMs = 30000} = {}) {
  const {chromium} = await import('playwright');   /* loaded only when a key has to be learned, so the unit tests need no browser package */
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? {executablePath: process.env.PW_CHROMIUM_PATH} : {});
  const keys = {};
  try {
    const ctx = await browser.newContext({viewport: {width: 1000, height: 800}, geolocation: {latitude: 31.5204, longitude: 74.3587}, permissions: ['geolocation']});
    await ctx.route(/pkb-imgrepo[^/]*\.peekaboo\.guru|maps\.googleapis|maps\.gstatic|fonts\.g|googleusercontent|\.(png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf|mp4|webm)(\?|$)/i, r => r.abort());
    for (const host of hosts) {
      const p = await ctx.newPage(); let h = null;
      p.on('request', r => { if (!h && r.url().startsWith(SDK) && r.headers().ownerkey) h = r.headers() });
      try { await p.goto(`https://${host}.peekaboo.guru/${slugify(city)}`, {waitUntil: 'domcontentloaded', timeout: timeoutMs}); const t0 = Date.now(); while (!h && Date.now() - t0 < timeoutMs) await p.waitForTimeout(200) } catch (e) { }
      await p.close().catch(() => {});
      if (h) keys[host] = {ownerkey: h.ownerkey, medium: h.medium || 'IFRAME', version: h.version || '1.0.0', origin: h.origin || `https://${host}.peekaboo.guru`, referer: h.referer || `https://${host}.peekaboo.guru/`};
    }
  } finally { await browser.close() }
  return keys;
}

export function openDirect(keys, {city = 'Lahore', concurrency = 3, gapMs = 250, timeoutMs = 30000, sdk = SDK} = {}) {
  const slug = slugify(city), base = {fksyd: city, n4ja3s: 'Pakistan', js6nwf: '0', pan3ba: '0', mstoaw: 'en', klaosw: false};
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let active = 0; const waiters = [];
  const slot = async () => { if (active >= concurrency) await new Promise(r => waiters.push(r)); active++ };
  const free = () => { active--; const w = waiters.shift(); if (w) w() };
  async function call(host, ep, body) {
    const k = keys[host]; if (!k) throw new Error('no key for ' + host);
    await slot();
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await fetch(sdk + EP[ep], {method: 'POST', signal: AbortSignal.timeout(timeoutMs), body: JSON.stringify({...base, ...body}),
            headers: {accept: 'application/json, text/plain, */*', 'content-type': 'application/json;charset=UTF-8', origin: k.origin, referer: k.referer, ownerkey: k.ownerkey, medium: k.medium, version: k.version}});
          if (r.status === 429 || r.status >= 500) { if (attempt === 2) throw new Error('HTTP ' + r.status); await sleep(4000 * (attempt + 1)); continue }
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return JSON.parse(await r.text());
        } catch (e) { if (attempt === 2) throw e; await sleep(2000) }
      }
      throw new Error('portal unavailable (HTTP 429/5xx)');
    } finally { await sleep(gapMs); free() }
  }
  const item = e => ({name: String(e.name || ''), slug: String(e.slug || ''), tags: (e.tags || []).map(t => t && t.tag).filter(Boolean), logo: String(e.logo || ''), instagram: String(e.instagram || '')});
  return {
    call,
    /* every place with deals in the city: each category's list, in pages of 200 until `total` is reached */
    async list(host) {
      const places = new Map(); let failed = 0;
      let cats; try { cats = await call(host, 'categories', {mnakls: '100', opmsta: '0'}) } catch (e) { return {places, categories: 0, failed: 1} }
      if (!Array.isArray(cats) || !cats.length) return {places, categories: 0, failed: 1};
      for (const c of cats) {
        try {
          for (let off = 0; off < 5000;) {
            const j = await call(host, 'list', {angaks: slugify(c.name), j87asn: String(c.id), makthya: 'trending', mnakls: 200, opmsta: off, kaiwnua: '_all'});
            if (!Array.isArray(j)) throw new Error('unexpected list answer');
            j.forEach(e => places.set(String(e.entityId), item(e)));
            off += j.length; const total = j[0] && j[0].total;
            if (!j.length || (total != null && off >= total) || (total == null && j.length < 200)) break;
          }
        } catch (e) { failed++ }
      }
      return {places, categories: cats.length, failed};
    },
    /* the places that have deals for one card (its association type id, e.g. 859), paged like the category lists */
    async listCard(host, typeId) {
      const places = new Map();
      try {
        for (let off = 0; off < 5000;) {
          const j = await call(host, 'list', {angaks: 'all', j87asn: '_all', makthya: 'trending', mnakls: 200, opmsta: off, kaiwnua: String(typeId)});
          if (!Array.isArray(j)) throw new Error('unexpected list answer');
          j.forEach(e => places.set(String(e.entityId), item(e)));
          off += j.length; const total = j[0] && j[0].total;
          if (!j.length || (total != null && off >= total) || (total == null && j.length < 200)) break;
        }
      } catch (e) { return 'error' }
      return places;
    },
    /* a place's deals for the city (and, optionally, its branches) */
    async deals(host, id, name, {branches = false, title} = {}) {
      const url = `https://${host}.peekaboo.guru/${slug}/detail/${id}/${name}`;
      try {
        const j = await call(host, 'deals', {cotuia: +id, nai3asnu: 'All', ia3uas: 'All', kaiwnua: '_all', matsw: title || name, yudwq: '_all', njsue: 'sdk', hgoeni: +id, mnakls: '100', opmsta: '0', mghes: 'true', makthya: 'discount'});
        if (!Array.isArray(j) || (j.length && !('dealId' in j[0]))) return {url, status: 'error', why: 'unexpected deals answer', branches: []};
        let br = [];
        if (branches && j.length) {
          const b = await call(host, 'branches', {kisu87: String(id), matsw: title || name, mnakls: '200', opmsta: '0', makthya: 'alphabetical', '9msh': 'asc'});
          const bl = Array.isArray(b) ? b : b && Array.isArray(b.branches) ? b.branches : [];   /* the place's record, with its branches inside */
          br = bl.filter(x => x && typeof x === 'object' && 'address' in x && 'latitude' in x).filter(x => x && 'address' in x && (!x.city || x.city === city)).map(x => ({id: String(x.id), name: String(x.name || ''), address: String(x.address || ''), lat: +x.latitude, lng: +x.longitude}));
        }
        return {url, status: j.length ? 'deals' : 'none', deals: j, branches: br};
      } catch (e) { return {url, status: 'error', why: String(e.message).slice(0, 120), branches: []} }
    },
    /* the portal's own search */
    async search(host, query) {
      try {
        const j = await call(host, 'list', {angaks: 'all', j87asn: '_all', makthya: 'relevance', mnakls: 12, opmsta: '0', lkasx7: query, kaiwnua: '_all'});
        if (!Array.isArray(j)) return 'error';
        return new Map(j.filter(e => e && e.entityId && e.slug).map(e => [String(e.entityId), item(e)]));
      } catch (e) { return 'error' }
    },
  };
}
