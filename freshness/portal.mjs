// Reads a bank's Peekaboo deal portal in a headless browser (Playwright/Chromium), the way a visitor's browser does:
// opens https://<bank>-web.peekaboo.guru/<city>/detail/<id>/<slug> and keeps the deals the page itself loads, and lists
// every place a bank has deals at in the city (its category pages).
// Images, fonts and maps are not downloaded. Result: {status: 'deals' | 'none' | 'error', deals, url}.
//   'none'  = the bank's page for this city has no deals at this place (the page loads an empty record or list);
//   'error' = the page could not be read – never treated as "no deals".
import {chromium} from 'playwright';
const BLOCK = /pkb-imgrepo[^/]*\.peekaboo\.guru|maps\.googleapis|maps\.gstatic|fonts\.g|googleusercontent|google-analytics|googletagmanager|facebook|hotjar|\.(png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf|mp4|webm)(\?|$)/i;
const SDK = /^https:\/\/secure-sdk\.peekaboo\.guru\//;

export async function openPortals({city = 'Lahore', timeoutMs = 30000} = {}) {
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? {executablePath: process.env.PW_CHROMIUM_PATH} : {});
  const ctx = await browser.newContext({viewport: {width: 1000, height: 800}, locale: 'en-US', geolocation: {latitude: 31.5204, longitude: 74.3587}, permissions: ['geolocation'],
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 freshness-check/1.0'});
  await ctx.route(BLOCK, r => r.abort());
  const slug = city.toLowerCase().replace(/[^a-z]+/g, '-');
  async function once(host, id, name, withBranches) {
    const url = `https://${host}.peekaboo.guru/${slug}/detail/${id}/${name}`, p = await ctx.newPage();
    let result = null, branches = [];
    p.on('response', async r => {
      if (!SDK.test(r.url())) return;
      const req = r.request().postData() || ''; let j; try { j = JSON.parse(await r.text()) } catch (e) { return }
      /* the place's branches (names, addresses, coordinates): a list of their own, or inside the place's record */
      const bl = Array.isArray(j) ? j : j && Array.isArray(j.branches) ? j.branches : null;
      if (bl && bl[0] && typeof bl[0] === 'object' && 'address' in bl[0] && 'latitude' in bl[0] && 'name' in bl[0] && !branches.length)
        branches = bl.filter(b => !b.city || b.city === city).map(b => ({id: String(b.id), name: String(b.name || ''), address: String(b.address || ''), lat: +b.latitude, lng: +b.longitude}));
      if (result) return;
      const forPlace = req.includes(`"hgoeni":${id}`) || req.includes(`"cotuia":${id}`);
      if (Array.isArray(j) && forPlace && (!j.length || 'dealId' in j[0])) {
        if (!req.includes(`"fksyd":"${city}"`)) { result = {status: 'error', why: 'deals were not for ' + city}; return }
        result = j.length ? {status: 'deals', deals: j} : {status: 'none', deals: []};
      } else if (j && !Array.isArray(j) && typeof j === 'object' && !Object.keys(j).length && req.includes('"matsw"') && !forPlace && req.includes(`"fksyd":"${city}"`))
        result = {status: 'none', deals: []};   /* the bank has no such place in this city */
    });
    try {
      await p.goto(url, {waitUntil: 'domcontentloaded', timeout: timeoutMs});
      const t0 = Date.now(); while (!result && Date.now() - t0 < timeoutMs) await p.waitForTimeout(250);
    } catch (e) { result = result || {status: 'error', why: e.message.slice(0, 120)} }
    if (withBranches && result && result.status === 'deals') {   /* the branch list (names, addresses, coordinates) arrives a few seconds after the deals */
      const t0 = Date.now(); while (!branches.length && Date.now() - t0 < 8000) await new Promise(r => setTimeout(r, 250));
    }
    await p.close().catch(() => {});
    return {url, branches, ...(result || {status: 'error', why: 'no deals data within ' + timeoutMs / 1000 + ' s'})};
  }
  /* every place on one list page (a category, or a card's list): "See More" tapped until the list ends -> Map id -> {name, slug, tags} */
  async function collect(listUrl) {
    const p = await ctx.newPage(), seen = new Map(), t0 = Date.now(); let ok = true;
    p.on('response', async r => {
      if (!SDK.test(r.url())) return; const req = r.request().postData() || '';
      let j; try { j = JSON.parse(await r.text()) } catch (e) { return }
      if (Array.isArray(j) && j[0] && 'entityId' in j[0] && 'slug' in j[0] && req.includes(`"fksyd":"${city}"`))
        j.forEach(e => seen.set(String(e.entityId), {name: String(e.name || ''), slug: String(e.slug || ''), tags: (e.tags || []).map(t => t && t.tag).filter(Boolean)}));
    });
    try {
      await p.goto(listUrl, {waitUntil: 'domcontentloaded', timeout: timeoutMs});
      await p.waitForTimeout(3500);
      let still = 0;
      while (still < 3 && Date.now() - t0 < 5 * 60000) {
        const n = seen.size, more = p.getByText('See More', {exact: true}).last();
        if (!(await more.count())) { await p.waitForTimeout(1500); if (!(await more.count())) break; continue }
        await more.scrollIntoViewIfNeeded().catch(() => {}); await more.click({timeout: 5000}).catch(() => {});
        const w0 = Date.now(); while (seen.size === n && Date.now() - w0 < 4000) await p.waitForTimeout(250);   /* a slow answer is not the end of the list */
        still = seen.size === n ? still + 1 : 0;
      }
    } catch (e) { ok = false } finally { await p.close().catch(() => {}) }
    return ok ? seen : 'error';
  }
  /* every place with deals in this city on a bank's portal: its categories (Food, Lifestyle, …, and the day lists), each
     opened and "See More" tapped until the list ends. -> {places: Map id -> {name, slug}, categories, failed} */
  async function list(host) {
    const places = new Map(); let cats = null, failed = 0;
    const home = await ctx.newPage();
    home.on('response', async r => { if (!SDK.test(r.url())) return; try { const j = JSON.parse(await r.text()); if (Array.isArray(j) && j[0] && 'categoryLogoUrl' in j[0]) cats = j } catch (e) { } });
    try { await home.goto(`https://${host}.peekaboo.guru/${slug}`, {waitUntil: 'domcontentloaded', timeout: timeoutMs}); const t0 = Date.now(); while (!cats && Date.now() - t0 < timeoutMs) await home.waitForTimeout(250) }
    catch (e) { } finally { await home.close().catch(() => {}) }
    if (!cats) return {places, categories: 0, failed: 1};
    for (const c of cats) {
      const r = await collect(`https://${host}.peekaboo.guru/${slug}/places/${c.id}/${String(c.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
      if (r === 'error') failed++; else for (const [id, v] of r) places.set(id, v);
      await new Promise(r => setTimeout(r, 1500));
    }
    return {places, categories: cats.length, failed};
  }
  /* the portal's own search: places in this city matching a name -> Map id -> {name, slug} ('error' if the page didn't answer) */
  async function search(host, query) {
    const found = new Map(), p = await ctx.newPage(); let answered = false;
    p.on('response', async r => {
      if (!SDK.test(r.url())) return; const req = r.request().postData() || '';
      if (!req.includes(`"lkasx7":${JSON.stringify(query)}`) || !req.includes(`"fksyd":"${city}"`)) return;
      let j; try { j = JSON.parse(await r.text()) } catch (e) { return }
      const list = Array.isArray(j) ? j : Array.isArray(j && j.entities) ? j.entities : null; if (!list) return;
      answered = true; list.forEach(e => { if (e && e.entityId && e.slug) found.set(String(e.entityId), {name: String(e.name || ''), slug: String(e.slug)}) });
    });
    try {
      await p.goto(`https://${host}.peekaboo.guru/${slug}/places/_all/all?query=${encodeURIComponent(query)}&sortType=relevance`, {waitUntil: 'domcontentloaded', timeout: timeoutMs});
      const t0 = Date.now(); while (!answered && Date.now() - t0 < timeoutMs) await p.waitForTimeout(250);
      await p.waitForTimeout(1500);   /* the suggestions and the result list can arrive separately */
    } catch (e) { } finally { await p.close().catch(() => {}) }
    return answered ? found : 'error';
  }
  return {
    list, search, collect,
    async deals(host, id, name, {branches = false} = {}) { let r = await once(host, id, name, branches); if (r.status === 'error') { await new Promise(s => setTimeout(s, 5000)); r = await once(host, id, name, branches) } return r },
    close: () => browser.close(),
  };
}
