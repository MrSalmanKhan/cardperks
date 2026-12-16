// Reads a bank's Peekaboo deal portal in a headless browser (Playwright/Chromium), the way a visitor's browser does:
// opens https://<bank>-web.peekaboo.guru/<city>/detail/<id>/<slug> and keeps the deals the page itself loads.
// Images, fonts and maps are not downloaded. Result: {status: 'deals' | 'none' | 'error', deals, url}.
//   'none'  = the bank's page for this city has no deals at this place (the page loads an empty record or list);
//   'error' = the page could not be read – never treated as "no deals".
import {chromium} from 'playwright';
const BLOCK = /maps\.googleapis|maps\.gstatic|fonts\.g|googleusercontent|google-analytics|googletagmanager|facebook|hotjar|\.(png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf|mp4|webm)(\?|$)/i;
const SDK = /^https:\/\/secure-sdk\.peekaboo\.guru\//;

export async function openPortals({city = 'Lahore', timeoutMs = 30000} = {}) {
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? {executablePath: process.env.PW_CHROMIUM_PATH} : {});
  const ctx = await browser.newContext({viewport: {width: 1000, height: 800}, locale: 'en-US',
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 freshness-check/1.0'});
  await ctx.route(BLOCK, r => r.abort());
  const slug = city.toLowerCase().replace(/[^a-z]+/g, '-');
  async function once(host, id, name) {
    const url = `https://${host}.peekaboo.guru/${slug}/detail/${id}/${name}`, p = await ctx.newPage();
    let result = null;
    p.on('response', async r => {
      if (result || !SDK.test(r.url())) return;
      const req = r.request().postData() || ''; let j; try { j = JSON.parse(await r.text()) } catch (e) { return }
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
    finally { await p.close().catch(() => {}) }
    return {url, ...(result || {status: 'error', why: 'no deals data within ' + timeoutMs / 1000 + ' s'})};
  }
  return {
    async deals(host, id, name) { let r = await once(host, id, name); if (r.status === 'error') { await new Promise(s => setTimeout(s, 5000)); r = await once(host, id, name) } return r },
    close: () => browser.close(),
  };
}
