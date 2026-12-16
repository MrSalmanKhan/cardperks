// Freshness watcher – pure helpers (no network, no Firebase), so they can be unit-tested.
// Days are numbered like the app: 0 = Monday … 6 = Sunday. An empty list means every day.

export const norm = s => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '');
const strip = s => s.replace(/(lahore|pakistan|pk)$/, '').replace(/^the(?=.{3})/, '');
/* the app's own place key: one card per place, whatever the city suffix */
export const placeKey = n => String(n || '').toLowerCase().replace(/[’']/g, '').replace(/\b(pakistan|lahore)\b/g, '').replace(/[^a-z0-9]+/g, '');
export const merchantName = n => String(n || '').replace(/\s*\(campaign\)\s*$/i, '').replace(/\s*[-–]\s*Lahore\s*$/i, '').trim();

/* --- robots.txt: the rules for "User-agent: *" (Allow / Disallow with * and $) --- */
export function robotsRules(txt) {
  const rules = []; let on = false, seenUa = false;
  for (const raw of String(txt || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (seenUa && !on) { /* new group */ } on = v === '*'; seenUa = true; continue }
    if (on && (k === 'allow' || k === 'disallow') && v) rules.push({ allow: k === 'allow', re: new RegExp('^' + v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')), len: v.length });
  }
  return rules;
}
export function robotsAllows(rules, path) {   /* longest matching rule wins; allowed when nothing matches */
  let best = null; for (const r of rules) if (r.re.test(path) && (!best || r.len > best.len || (r.len === best.len && r.allow))) best = r;
  return !best || best.allow;
}

/* --- place slugs from the sitemap, and name -> slug --- */
export const sitemapSlugs = xml => [...String(xml).matchAll(/<loc>https?:\/\/[^/]+\/place\/([^<?#]+)<\/loc>/g)].map(m => m[1]);
export function slugIndex(slugs) {
  const exact = new Map(), loose = new Map(), add = (m, k, s) => { if (!k) return; if (!m.has(k)) m.set(k, []); if (!m.get(k).includes(s)) m.get(k).push(s) };
  for (const s of slugs) { const n = norm(s); add(exact, n, s); add(loose, strip(n), s); add(loose, strip(strip(n)), s) }
  return { exact, loose };
}
export function findSlug(idx, name) {
  const base = merchantName(name).replace(/\(.*?\)/g, '');
  /* "&" is "and" in some Takhfif addresses (yum-chinese-and-thai) and simply dropped in most (charles-keith) */
  const ns = [...new Set([norm(base), norm(base.replace(/&/g, ' '))])];
  const look = (m, f) => { for (const n of ns) { const v = m.get(f(n)); if (v) return v } };
  const c = look(idx.exact, n => n) || look(idx.exact, strip) || look(idx.loose, n => n) || look(idx.loose, strip) || look(idx.loose, n => strip(strip(n)));
  if (!c) return null;
  return c.find(s => /-lahore$/.test(s)) || c.slice().sort((a, b) => a.length - b.length)[0];
}

/* --- days from an offer title such as "50% off on Every Monday, Tuesday & Wednesday" --- */
const DAYN = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const dayRe = '(mon|tue|wed|thu|fri|sat|sun)(?:day|s|nesday|sday|urday|r?s?day)?';
export function parseDays(title) {
  const t = String(title || '').toLowerCase();
  if (/\b(all|every)\s*days?\b|\bdaily\b|\b7\s*days\b|\ball\s+week\b/.test(t)) return [];
  const out = new Set();
  if (/\bweekdays?\b/.test(t)) [0, 1, 2, 3, 4].forEach(d => out.add(d));
  if (/\bweekends?\b/.test(t)) [5, 6].forEach(d => out.add(d));
  for (const m of t.matchAll(new RegExp('\\b' + dayRe + '\\s*(?:to|till|until|through|-|–)\\s*' + dayRe + '\\b', 'g'))) {
    let a = DAYN.indexOf(m[1]); const b = DAYN.indexOf(m[2]);
    for (let i = 0; i < 7; i++) { out.add(a); if (a === b) break; a = (a + 1) % 7 }
  }
  for (const m of t.matchAll(new RegExp('\\b' + dayRe + '\\b', 'g'))) out.add(DAYN.indexOf(m[1]));
  if (!out.size) return null;   /* the title says nothing about days */
  return out.size === 7 ? [] : [...out].sort((a, b) => a - b);
}
export const daysKey = d => (!d || !d.length || d.length === 7) ? 'all' : [...new Set(d)].sort((a, b) => a - b).join(',');
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const daysText = d => daysKey(d) === 'all' ? 'every day' : d.map(x => DAYS[x]).join(', ');

/* --- discount from the app's text: number, or "bogo" for Buy 1 Get 1, or null --- */
const BOGO = /\b(buy\s*(1|one)\s*get\s*(1|one)(\s*free)?|b1g1|bogo|2\s*for\s*1)\b/i;
export function appDisc(text) { const m = String(text || '').match(/(\d+(?:\.\d+)?)\s*%/); return m ? +m[1] : BOGO.test(text || '') ? 'bogo' : null }

/* --- a Takhfif place page: schema.org offers (stable), enriched with the page's own card rows when present --- */
export function parsePlace(html) {
  /* city: a plain /place/… page shows ONE city, picked by Takhfif (its title ends "… in Islamabad | Takhfif"). Pages for
     other cities are only at /place/…?city=…, which Takhfif's robots.txt disallows – so the watcher compares only
     pages whose city is the app's city. */
  const tt = (String(html).match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const out = { name: '', locality: '', city: ((tt.match(/\bin ([A-Za-z][A-Za-z .'-]*?)\s*\|\s*Takhfif\s*$/) || [])[1] || '').trim(), offers: [] };
  for (const m of String(html).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let d; try { d = JSON.parse(m[1]) } catch (e) { continue }
    for (const g of (d['@graph'] || [d])) {
      if (g['@type'] !== 'LocalBusiness') continue;
      out.name = g.name || ''; out.locality = (g.address || {}).addressLocality || '';
      for (const o of g.offers || []) {
        const bank = (o.offeredBy || {}).name || '', desc = String(o.description || '');
        const w = desc.match(/\bwith\s+(.+)$/i); if (!w) continue;
        out.offers.push({ bank, product: w[1].trim(), disc: typeof o.discount === 'number' ? o.discount : (parseFloat(o.discount) || null), until: o.validThrough || '', title: desc.replace(/\s+with\s+.+$/i, '') });
      }
    }
  }
  /* extra detail (title with days, cap, the bank's own page): the page's embedded sections, one per bank,
     {"bankName", "bankSourceUrl", … "cards":[{card_name, discount_percent, offer_title, cap_amount_pkr}]}. Optional. */
  let rsc = ''; for (const m of String(html).matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) { try { rsc += JSON.parse('"' + m[1] + '"') } catch (e) { } }
  const rows = [], src = {};
  for (const seg of rsc.split('"bankName":"').slice(1)) {
    const bank = norm(seg.slice(0, seg.indexOf('"'))), u = seg.match(/^[^{}]*?"bankSourceUrl":"((?:[^"\\]|\\.)*)"/);
    if (u && /^https?:\/\//.test(u[1]) && !src[bank]) src[bank] = u[1];
    for (const m of seg.matchAll(/"card_name":"((?:[^"\\]|\\.)*)","discount_percent":([\d.]+|null),"offer_title":"((?:[^"\\]|\\.)*)","cap_amount_pkr":([\d.]+|null)/g))
      rows.push({ bank, card: norm(m[1]), disc: m[2] === 'null' ? null : +m[2], title: m[3], cap: m[4] === 'null' ? null : +m[4] });
  }
  for (const o of out.offers) {
    const b = norm(o.bank), r = rows.find(r => r.bank === b && norm(o.product).endsWith(r.card) && (r.disc === o.disc || r.disc === null));
    if (r) { o.title = r.title || o.title; o.cap = r.cap }
    o.days = parseDays(o.title); o.source = src[b] || '';
  }
  return out;
}

/* --- the banks' Peekaboo deal portals (e.g. bop-web.peekaboo.guru/lahore/detail/<id>/<slug>) --- */
export const PORTALS = {'Bank of Punjab': 'bop-web', 'Askari Bank': 'askari-web', 'HBL': 'hbl-web', 'HBL Islamic': 'hbl-islamic-web', 'MCB Islamic': 'mcb-islamic-web', 'MCB Bank': 'mcb-web',
  'Allied Bank': 'allied-web', 'Bank Alfalah': 'alfalah-web', 'Faysal Bank': 'faysalbank-web', 'Meezan Bank': 'meezan-web', 'UBL': 'ubl-web', 'Bank Al Habib': 'bahl-web', 'Habib Metro Bank': 'hmb-web', 'Al Baraka Bank': 'albaraka-web', 'JS Bank': 'jsb-web'};
export const HOST_BANK = Object.fromEntries(Object.entries(PORTALS).map(([b, h]) => [h, b]));
/* "HBL HBL Platinum CreditCard" -> "HBL" (the longest bank name it starts with, so HBL Islamic isn't taken for HBL) */
export const bankOfProduct = p => Object.keys(PORTALS).filter(b => norm(p).startsWith(norm(b))).sort((a, b) => b.length - a.length)[0] || '';
/* a place's Peekaboo id, from the bank links on its Takhfif page (the id is the same for every bank); and which banks link there */
export function portalRef(html) {
  const t = String(html).replace(/\\\//g, '/'), ids = new Map(), hosts = new Set();
  for (const m of t.matchAll(/https:\/\/([a-z-]+)\.peekaboo\.guru\/[A-Za-z-]+\/detail\/(\d+)\/([a-z0-9-]+)/g)) { hosts.add(m[1]); const k = m[2] + '/' + m[3]; ids.set(k, (ids.get(k) || 0) + 1) }
  if (!ids.size) return null;
  const [id, slug] = [...ids].sort((a, b) => b[1] - a[1])[0][0].split('/');
  return { id, slug, banks: [...hosts].map(h => HOST_BANK[h]).filter(Boolean) };
}
/* a bank portal's deals for one place -> offers, one per card */
export function portalOffers(bank, deals, url) {
  const out = [];
  for (const d of deals || []) {
    const desc = String(d.description || ''), m = desc.match(/\bcap(?:ped)?\b[^0-9\n]{0,25}?([\d,]{3,})/i) || desc.match(/\bmax(?:imum)?\.?\s+discount\b[^0-9\n]{0,25}?([\d,]{3,})/i);
    const title = String(d.title || '');
    for (const a of d.associations || []) out.push({ bank, product: bank + ' ' + String(a.name || '').trim(), disc: typeof d.percentageValue === 'number' && d.percentageValue > 0 ? d.percentageValue : null,
      title, until: String(d.endDate || '').slice(0, 10), cap: m ? +m[1].replace(/,/g, '') : null, days: parseDays(title), source: url });
  }
  return out;
}

/* --- the city in a bank's source link, e.g. bop-web.peekaboo.guru/lahore/detail/… or …vouch365…/Lahore/… ('' if none) --- */
const CITIES = ['lahore', 'islamabad', 'karachi', 'rawalpindi', 'faisalabad', 'multan', 'peshawar', 'hyderabad', 'sialkot', 'gujranwala', 'quetta', 'murree', 'jhelum', 'abbottabad', 'bahawalpur', 'sargodha', 'sukkur', 'gujrat', 'sahiwal', 'okara', 'kasur', 'sheikhupura', 'mardan', 'larkana', 'nawabshah', 'mirpur', 'muzaffarabad', 'dgkhan', 'deraghazikhan', 'rahimyarkhan', 'wahcantt', 'taxila', 'attock'];
export function sourceCity(url) { try { const seg = new URL(url).pathname.split('/').filter(Boolean)[0] || ''; return CITIES.includes(norm(seg)) ? norm(seg) : '' } catch (e) { return '' } }

/* --- compare. offers: the app's offers [{id,name,card,disc,days,category,city}], cardMap: app card id -> Takhfif product name,
       pages: placeKey -> {slug, url, offers}. Returns findings. --- */
export function compare(offers, cardMap, pages, city = 'Lahore') {
  const want = new Map(Object.entries(cardMap).map(([id, p]) => [id, norm(p)]));
  const findings = [], byPlace = new Map();
  for (const o of offers) { if (!want.has(o.card)) continue; const k = placeKey(merchantName(o.name)); if (!byPlace.has(k)) byPlace.set(k, []); byPlace.get(k).push(o) }
  const bankOf = id => bankOfProduct(cardMap[id]);
  for (const [k, mine] of byPlace) {
    const pg = pages.get(k); if (!pg || (!pg.checked && !pg.offers.length)) continue;
    /* pg.checked: the banks whose own page for this place was read (bank-portal mode). Other banks: unknown, no findings. */
    const known = id => !pg.checked || pg.checked.has(bankOf(id));
    const via = pg.checked ? 'bank' : 'takhfif';
    const base = { place: pg.slug, url: pg.url, name: merchantName(mine[0].name), via };
    const urlFor = id => (pg.bankUrl && pg.bankUrl[bankOf(id)]) || pg.url;
    const tk = id => pg.offers.filter(t => norm(t.product) === want.get(id));
    const unsure = t => { const c = sourceCity(t.source); return !!c && c !== norm(city) };   /* the bank's own link is for another city */
    const tkInfo = t => ({ disc: t.disc, title: t.title, days: t.days, cap: t.cap ?? null, until: t.until || '', source: t.source || '' });
    for (const o of mine) {
      if (!known(o.card)) continue;
      const ts = tk(o.card), d = appDisc(o.disc);
      if (ts.some(unsure)) continue;   /* can't tell what applies in this city */
      if (!ts.length) {   /* say whether Takhfif lists this card's bank here at all, and for which of its cards */
        const bk = pg.checked ? bankOf(o.card) : [...new Set(pg.offers.map(t => t.bank))].filter(b => b && want.get(o.card).startsWith(norm(b))).sort((x, y) => y.length - x.length)[0] || '';
        if (bk && pg.offers.some(t => t.bank === bk && unsure(t))) continue;
        const sameBank = bk ? pg.offers.filter(t => t.bank === bk).map(t => ({ card: t.product.replace(new RegExp('^' + bk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+', 'i'), ''), disc: t.disc })).slice(0, 6) : [];
        findings.push({ ...base, url: urlFor(o.card), type: 'missing', offerId: o.id, card: o.card, app: { disc: o.disc, days: o.days }, others: pg.offers.length, bank: bk, sameBank }); continue }
      const same = ts.find(t => d === 'bogo' ? /buy\s*1\s*get\s*1|b1g1|bogo/i.test(t.title) || t.disc === 50 : t.disc === d);
      if (d === null) continue;   /* the app's discount isn't a number (e.g. a fixed amount) – can't compare */
      if (!same) { findings.push({ ...base, url: urlFor(o.card), type: 'changed', field: 'disc', offerId: o.id, card: o.card, app: { disc: o.disc, days: o.days }, tk: tkInfo(ts.slice().sort((a, b) => b.disc - a.disc)[0]) }); continue }
      if (same.days && daysKey(same.days) !== daysKey(o.days)) findings.push({ ...base, url: urlFor(o.card), type: 'changed', field: 'days', offerId: o.id, card: o.card, app: { disc: o.disc, days: o.days }, tk: tkInfo(same) });
    }
    /* offers on your cards at this place that the app doesn't have */
    const ref = mine[0];
    for (const id of want.keys()) {
      if (mine.some(o => o.card === id) || !known(id)) continue;
      for (const t of tk(id)) if (!unsure(t)) findings.push({ ...base, url: urlFor(id), type: 'new', card: id, tk: tkInfo(t), like: { name: ref.name, category: ref.category || '', city: ref.city || '' } });
    }
  }
  for (const f of findings) f.key = fkey(f);
  return findings;
}
/* a finding's key: dismissing it hides it until Takhfif says something different */
export function fkey(f) {
  const s = [f.type, f.field || '', f.offerId || f.card + '@' + f.place, f.tk ? f.tk.disc + '|' + daysKey(f.tk.days) : ''].join('|');
  let h = 0x811c9dc5; for (const c of new TextEncoder().encode(s)) { h ^= c; h = Math.imul(h, 0x01000193) >>> 0 } return h.toString(16);
}
