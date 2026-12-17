// Freshness watcher – pure helpers (no network, no Firebase), so they can be unit-tested.
// Source: the banks' Peekaboo deal portals (e.g. bop-web.peekaboo.guru/lahore/…), read by portal.mjs.
// Days are numbered like the app: 0 = Monday … 6 = Sunday. An empty list means every day.

export const norm = s => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '');
/* the app's own place key: one card per place, whatever the city suffix */
export const placeKey = n => String(n || '').toLowerCase().replace(/[’']/g, '').replace(/\b(pakistan|lahore)\b/g, '').replace(/[^a-z0-9]+/g, '');
export const merchantName = n => String(n || '').replace(/\s*\(campaign\)\s*$/i, '').replace(/\s*[-–]\s*Lahore\s*$/i, '').trim();

/* --- matching an app place name to a portal place: a few spellings of the same name --- */
const strip = s => s.replace(/(lahore|pakistan|pk)$/, '').replace(/^the(?=.{3})/, '');
export function nameKeys(name) {
  const base = merchantName(name).replace(/\(.*?\)/g, ' ').replace(/[’'`]/g, '');
  const out = new Set();
  for (const v of [base, base.replace(/&/g, ' ')]) { const n = norm(v); [n, strip(n), strip(strip(n))].forEach(k => k.length > 1 && out.add(k)) }
  return [...out];
}
/* words of a name, for "starts with" matching: lower case, apostrophes dropped, & as "and", the rest as single spaces */
const words = n => ' ' + String(n || '').toLowerCase().replace(/[’'`]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const baseName = n => merchantName(n).replace(/\(.*?\)/g, ' ').replace(/\s+(lahore|pakistan)\s*$/i, '');
/* index portal places [[id, {name, slug}]] by their name and slug spellings */
export function placeIndex(list) {
  const idx = new Map(), entries = [];
  for (const [id, p] of list) {
    entries.push([String(id), p]);
    for (const k of new Set([...nameKeys(p.name), ...nameKeys(String(p.slug || '').replace(/-/g, ' '))])) { if (!idx.has(k)) idx.set(k, new Map()); idx.get(k).set(String(id), p) }
  }
  return {idx, entries};
}
/* -> [{id, slug}, …]: every portal entry for this place. Same name: all entries with that name (a chain can have several).
   Otherwise entries whose name starts with the place's name as whole words – banks list some chains per branch,
   e.g. "Cafe Aylanto - Gulberg 3 Lahore". [] if none. */
export function findPlaces(index, name, {loose = false} = {}) {
  for (const k of nameKeys(name)) { const m = index.idx.get(k); if (m) return [...m].map(([id, p]) => ({id, slug: p.slug})) }
  const w = words(baseName(name)); if (w.trim().length < 4) return [];
  const variants = [w, w.replace(/^ the /, ' ')].filter(x => x.trim().length >= 4);
  const hit = index.entries.filter(([, p]) => variants.some(v => words(p.name).startsWith(v))).map(([id, p]) => ({id, slug: p.slug}));
  if (hit.length || !loose) return hit;
  /* loose: the bank names the place more briefly ("Fuchsia" for "Fuchsia Kitchen") – its name is the start of ours, as whole words, at least 6 letters */
  return index.entries.filter(([, p]) => { const pw = words(p.name); return pw.trim().length >= 6 && variants.some(v => v.startsWith(pw)) }).map(([id, p]) => ({id, slug: p.slug}));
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

/* --- discount from the app's text: number, or "bogo" for Buy 1 Get 1, or null --- */
const BOGO = /\b(buy\s*(1|one)\s*get\s*(1|one)(\s*free)?|b1g1|bogo|2\s*for\s*1)\b/i;
export function appDisc(text) { const m = String(text || '').match(/(\d+(?:\.\d+)?)\s*%/); return m ? +m[1] : BOGO.test(text || '') ? 'bogo' : null }

/* --- the banks' portals --- */
export const PORTALS = {'Bank of Punjab': 'bop-web', 'Askari Bank': 'askari-web', 'HBL': 'hbl-web', 'HBL Islamic': 'hbl-islamic-web', 'MCB Islamic': 'mcb-islamic-web', 'MCB Bank': 'mcb-web',
  'Allied Bank': 'allied-web', 'Bank Alfalah': 'alfalah-web', 'Faysal Bank': 'faysalbank-web', 'Meezan Bank': 'meezan-web', 'UBL': 'ubl-web', 'Bank Al Habib': 'bahl-web', 'Habib Metro Bank': 'hmb-web', 'Al Baraka Bank': 'albaraka-web', 'JS Bank': 'jsb-web'};
/* "HBL HBL Platinum CreditCard" -> "HBL" (the longest bank name it starts with, so HBL Islamic isn't taken for HBL) */
export const bankOfProduct = p => Object.keys(PORTALS).filter(b => norm(p).startsWith(norm(b))).sort((a, b) => b.length - a.length)[0] || '';
/* a bank portal's deals for one place -> offers, one per card */
export function portalOffers(bank, deals, url) {
  const out = [];
  for (const d of deals || []) {
    const desc = String(d.description || ''), m = desc.match(/\bcap(?:ped)?\b[^0-9\n]{0,25}?([\d,]{3,})/i) || desc.match(/\bmax(?:imum)?\.?\s+discount\b[^0-9\n]{0,25}?([\d,]{3,})/i);
    const title = String(d.title || ''), disc = typeof d.percentageValue === 'number' && d.percentageValue > 0 ? d.percentageValue : null;
    const label = disc !== null ? disc + '%' : title.replace(/\s+on\s+.*$/i, '').trim();   /* the bank's discount as the app would write it: "40%", or "Up to Rs.10,000/- off" */
    for (const a of d.associations || []) out.push({bank, product: bank + ' ' + String(a.name || '').trim(), disc, label,
      title, until: String(d.endDate || '').slice(0, 10), cap: m ? +m[1].replace(/,/g, '') : null, days: parseDays(title), notes: terms(desc), branchIds: Object.keys(d.targetBranches && typeof d.targetBranches === 'object' ? d.targetBranches : {}), source: url});
  }
  return out;
}

/* --- compare. offers: the app's offers [{id,name,card,disc,days,category,city}]; cardMap: app card id -> "<bank> <card name>";
       pages: placeKey -> {slug, offers, checked: Set of banks whose page was read, bankUrl: {bank: url}}. Returns findings.
       A bank is compared only where its page was read: other banks are unknown, so they give no findings. --- */
/* an app offer (a Firestore document) as the comparison reads it: every field it compares must be here, or it looks empty */
export const appOffer = (id, d) => ({id, name: String(d.name || ''), card: String(d.card || 'bop-world'), disc: String(d.disc || ''), days: Array.isArray(d.days) ? d.days : [], cap: String(d.cap || ''), category: String(d.category || ''), city: String(d.city || ''), notes: String(d.notes || '')});
export const capNumber = c => { const m = String(c || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/); return m ? +m[1] : 0 };
export function compare(offers, cardMap, pages) {
  const want = new Map(Object.entries(cardMap).map(([id, p]) => [id, norm(p)])), bankOf = id => bankOfProduct(cardMap[id]);
  const findings = [], byPlace = new Map(), parentPct = new Map();   /* parentPct: place|card -> the best discount the app has there */
  for (const o of offers) {
    if (!want.has(o.card)) continue; const k = placeKey(merchantName(o.name)); if (!byPlace.has(k)) byPlace.set(k, []); byPlace.get(k).push(o);
    const d = appDisc(o.disc), p = d === 'bogo' ? 50 : d, pk = k + '|' + o.card; if (p != null && p > (parentPct.get(pk) || 0)) parentPct.set(pk, p);
  }
  /* the bank lists some places per outlet ("The Roof - Defence Raya Golf & Country Club"); if the app has an offer for the same card at the
     parent place with at least that discount (e.g. one club-wide offer), the outlet is already covered */
  const coveredByParent = (name, card, disc) => {
    const parts = merchantName(name).split(/\s+[-–]\s+/); if (parts.length < 2 || disc == null) return false;
    const have = parentPct.get(placeKey(parts[parts.length - 1]) + '|' + card); return have != null && have >= disc;
  };
  for (const [k, mine] of byPlace) {
    const pg = pages.get(k); if (!pg) continue;
    const known = id => pg.checked.has(bankOf(id)), urlFor = id => pg.bankUrl[bankOf(id)] || '';
    const base = {place: pg.slug, name: merchantName(mine[0].name), via: 'bank'};
    const uniq = a => [...new Map(a.map(t => [[t.product, t.disc, t.title].join('|'), t])).values()];   /* a chain's branch pages repeat the same deals */
    const tk = id => uniq(pg.offers.filter(t => norm(t.product) === want.get(id)));
    const info = t => ({disc: t.disc, label: t.label || (t.disc != null ? t.disc + '%' : t.title), title: t.title, days: t.days, cap: t.cap ?? null, until: t.until || '', notes: t.notes || '', branchIds: t.branchIds || [], source: t.source || ''});
    for (const o of mine) {
      if (!known(o.card)) continue;
      const ts = tk(o.card), d = appDisc(o.disc);
      if (!ts.length) {   /* the bank's page lists other cards here, or no deals at all */
        const bk = bankOf(o.card), sameBank = uniq(pg.offers.filter(t => t.bank === bk)).map(t => ({card: t.product.slice(bk.length).trim(), disc: t.disc, label: t.label || ''})).slice(0, 6);
        findings.push({...base, url: urlFor(o.card), type: 'missing', offerId: o.id, card: o.card, bank: bk, sameBank}); continue;
      }
      if (d === null) continue;   /* the app's discount isn't a number (e.g. a fixed amount) – can't compare */
      /* several bank deals can have this discount (a chain's branches with their own days or caps): compare with the one that matches best */
      const fit = t => (t.days && daysKey(t.days) === daysKey(o.days) ? 1 : 0) + (t.cap && capNumber(o.cap) === t.cap ? 1 : 0);
      const same = ts.filter(t => d === 'bogo' ? BOGO.test(t.title) || t.disc === 50 : t.disc === d).sort((a, b) => fit(b) - fit(a))[0];
      const t = same || ts.slice().sort((a, b) => (b.disc || 0) - (a.disc || 0))[0], fields = [];
      if (!same) fields.push('disc');   /* includes a bank deal that isn't a percentage */
      if (t.days && daysKey(t.days) !== daysKey(o.days)) fields.push('days');
      if (t.cap && capNumber(o.cap) !== t.cap) fields.push('cap');
      if (fields.length) findings.push({...base, url: urlFor(o.card), type: 'changed', field: fields[0], fields, offerId: o.id, card: o.card, tk: info(t)});
    }
    const ref = mine.slice().sort((a, b) => String(b.city || '').length - String(a.city || '').length)[0];   /* the app's own spelling of the place and its branches */
    for (const id of want.keys()) {   /* offers on your cards here that the app doesn't have */
      if (!known(id) || mine.some(o => o.card === id)) continue;
      for (const t of tk(id)) if (!coveredByParent(base.name, id, t.disc)) findings.push({...base, url: urlFor(id), type: 'new', card: id, tk: info(t), like: {name: ref.name, category: ref.category || '', city: ref.city || ''}});
    }
  }
  for (const f of findings) f.key = fkey(f);
  return findings;
}
/* a finding's key: dismissing it hides it until the bank says something different */
export function fkey(f) {
  const t = f.tk, s = [f.type, (f.fields || [f.field || '']).join('+'), f.offerId || f.card + '@' + f.place, t ? [t.disc, t.label || '', daysKey(t.days), t.cap || ''].join('|') : ''].join('|');
  let h = 0x811c9dc5; for (const c of new TextEncoder().encode(s)) { h ^= c; h = Math.imul(h, 0x01000193) >>> 0 } return h.toString(16);
}

/* ---------- for importing a card's deals (import-card.mjs) ---------- */
/* --- category from the portal's tags (only for places the app doesn't have yet) --- */
const MEAL = ['bbq', 'pakistani', 'chinese', 'steaks', 'burgers', 'pizza', 'seafood', 'fast food', 'lunch', 'dinner', 'italian', 'japanese', 'thai', 'continental', 'buffet', 'biryani', 'turkish', 'sushi', 'pasta', 'afghani', 'sandwiches', 'soup', 'fries', 'breakfast', 'brunch', 'snacks'];
export function category(tags) {
  const T = tags.map(t => String(t).toLowerCase()), has = (...a) => T.some(t => a.includes(t));
  if (has('hotels', 'hotel', 'resorts')) return 'Hotel';
  if (has('travel', 'airline', 'transportation', 'tours')) return 'Travel';
  if (has('labs', 'pharmacy', 'online pharmacy', 'blood banks', 'health', 'dental', 'hospital', 'clinic', 'optical')) return 'Health';
  if (has('salon', 'spa', 'beauty', 'makeup', 'skin care')) return 'Beauty';
  if (has('education', 'school', 'university')) return 'Education';
  if (has('accessories', 'footwear', 'bags', 'watches', 'jewelry', "women's wear", "men's wear", 'e-store', 'clothing', 'fashion', 'electronics', 'home decor', 'furniture')) return 'Retail';
  if (has('gym', 'sports', 'padel', 'fitness')) return 'Sports';
  if (has('bakery', 'cakes', 'sweets')) return 'Bakery';
  if (has('coffee', 'tea', 'cafe') && !has(...MEAL)) return 'Café';
  if (has(...MEAL, 'beverages', 'dessert', 'shakes', 'ice cream', 'dine-in', 'order-now', 'food ordering')) return 'Restaurant';
  if (has('automakers', 'courier', 'wedding halls', 'event planner', 'club', 'play area')) return 'Services';
  return 'Other';
}
/* when the tags don't say: the place's name and the deal's terms */
export function categoryFromText(name, notes) {
  const n = String(name || '').toLowerCase(), t = String(notes || '').toLowerCase();
  if (/\b(cafe|café|coffee|tea|karak)\b/.test(n)) return 'Café';
  if (/\b(restaurant|grill|kitchen|bbq|tikka|dhaba|biryani|burger|pizza|steak|sushi|lounge)\b/.test(n) || /\b(menu|dine[- ]?in|dining|food)\b/.test(t)) return 'Restaurant';
  if (/\b(hotel|hotels|resort|resorts|inn|suites)\b/.test(n) || /\bnight stay|room\b/.test(t)) return 'Hotel';
  if (/\b(trip|travel|tours?|airline|airways|booking|roam|rental)\b/.test(n) || /\b(flight|booking|roaming|hotel booking)\b/.test(t)) return 'Travel';
  if (/\b(care|clinic|lab|labs|pharmacy|medical|health|dental|hospital)\b/.test(n) || /\bconsultation|doctor\b/.test(t)) return 'Health';
  if (/\b(store|shop|wear|fashion|shoes|sole|soles)\b/.test(n) || /\bonline only|visit https?:|promo code|checkout\b/.test(t)) return 'Retail';
  return 'Other';
}
/* "Online" for deals the bank lists without Lahore branches, when the terms or the business say so */
export const isOnline = (name, notes) => /\b(online|website|app\b|promo code|e-?store|\.com|\.pk)\b/i.test(String(notes || '') + ' ' + String(name || ''));

/* terms: the deal's bullet points, minus the cap (its own field) and the bank's standard legal text */
const BOILER = /payment shall be made|reserves? the right|alliance partner|liable|liability|terminate|withdraw|sunwai|complain|terms (and|&) conditions|t\s*&\s*c|discretion|entitled|without (any )?prior notice|responsib|promotion schemes|right to refuse|charged back|statement of (the )?customer/i;
export function terms(desc) {
  return String(desc || '').split(/\n|•|\*/).map(l => l.trim().replace(/^[-–]\s*/, '').replace(/\bRs\.\s*/gi, 'Rs ').replace(/\.$/, '').trim()
      .replace(/^(this )?(offer|discount)s? (is|are) not valid (in conjunction )?with (any )?other.*$/i, 'Not combinable with other offers')
      .replace(/\b(govt|etc|incl|approx|excl|nos?|max|min|qty|pcs)\.(?=\s|\)|$)/gi, '$1').replace(/\.(?=\s|\))\s*/g, ', ').replace(/,\s*\)/g, ')').replace(/\s*,\s*$/, ''))   /* no full stops inside a line: the app splits terms at ". " */
    .filter(l => l && l.length < 220 && !/\bcap\b|max(imum)?\.?\s+discount/i.test(l) && !BOILER.test(l)).slice(0, 5).join('; ');
}

/* ---------- branches of an offer ---------- */
/* "Gulberg 3 Lahore Branch (12-C/1, M.M. Alam Road…)" – the format the app's branch list and map read */
export const branchText = b => `${b.name.replace(/[;()]/g, ' ').replace(/\s+/g, ' ').trim()}${b.address ? ` (${b.address.replace(/[;()]/g, ' ').replace(/\s+/g, ' ').trim()})` : ''}`;
/* the deal's own branches (by the bank) as the app's "Branches: …" text. Where the app already has the same branch under one of its
   other offers at this place, that entry is used instead of the bank's, so hand-cleaned street addresses are kept. */
export function branchesText(bankBranches, appCity) {
  const strip = c => String(c || '').replace(/^\s*(\d+\s*branch(es)?\s*:|branches:)\s*/i, '').split(/;\s*/).map(x => x.trim()).filter(Boolean);
  const key = n => norm(String(n || '').replace(/\(.*$/, '').replace(/\s*(lahore\s+)?branch\s*$/i, ''));
  const mine = new Map(strip(appCity).map(e => [key(e), e]));
  const out = (bankBranches || []).map(b => mine.get(key(b.name)) || branchText(b));
  return out.length ? 'Branches: ' + [...new Set(out)].join('; ') : '';
}

/* ---------- what an offer applies to ("50% off on Room Rack Rates" -> "Room Rack Rates") ---------- */
const DAYW = '(?:mon|tues?|wednes|thurs?|fri|satur|sun)day', DAYS_RE = new RegExp(`(?:\\s*,?\\s*(?:and\\s+|on\\s+)?(?:every\\s+)?(?:everyday|every\\s*day|daily|weekdays?|weekends?|${DAYW}s?)(?:\\s*(?:,|&|and|to|-)\\s*${DAYW}s?)*)+[\\s.]*$`, 'i');
const GENERIC = /^(on\s+)?all\s+(services|items|products|menu|menu\s+items|offers|purchases|orders)$|^(the\s+)?(total\s+|entire\s+|whole\s+|full\s+|food\s+|net\s+|your\s+)?(bill|bills|menu|everything|all\s+items?|all\s+products|items?|orders?|purchases?|payments?|transactions?)$/i;
export function scopeOf(title) {
  let t = String(title || '').replace(/\s+/g, ' ').trim();
  const m = t.match(/^(?:get\s+|instant\s+)?(?:flat\s+|up\s*to\s+|upto\s+)?(?:\d+(?:\.\d+)?\s*%|rs\.?\s*[\d,]+\/?-?)\s*(?:extra\s+)?(?:off|discount)\s+on\s+(.+)$/i)
    || t.match(/^(?:buy\s*(?:1|one)\s*get\s*(?:1|one)(?:\s*free)?|b1g1|bogo)\s+on\s+(.+)$/i);
  if (!m) return '';
  t = m[1].replace(DAYS_RE, '').replace(/^(?:the\s+)?/i, '').replace(/[\s,&.-]+$/, '').trim();   /* "Dine-in on Every Tuesday" -> "Dine-in"; the days are the offer's days, not its scope */
  if (!t || t.length < 3 || t.length > 80 || /^every\s/i.test(t) || GENERIC.test(t) || new RegExp('^' + DAYW + '$', 'i').test(t)) return '';
  return t;
}
const scopeKey = x => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
/* the offer's notes with "Applies to <scope>" first; unchanged if it is already there or the notes already say it */
export function withScope(notes, scope) {
  notes = String(notes || '').trim(); if (!scope) return notes;
  if (/^applies to /i.test(notes) || scopeKey(notes).includes(scopeKey(scope))) return notes;
  return 'Applies to ' + scope + (notes ? '; ' + notes : '');
}
/* the scope of each app offer, from the bank deal that matches it (same card, same discount; days and cap break ties).
   An offer whose best matches disagree about the scope, or that matches no deal, gets none: nothing is guessed. Returns {offerId: scope} */
export function scopes(offers, cardMap, pages) {
  const want = new Map(Object.entries(cardMap).map(([id, p]) => [id, norm(p)])), out = {};
  for (const o of offers) {
    if (!want.has(o.card)) continue; const pg = pages.get(placeKey(merchantName(o.name))); if (!pg || !pg.checked.has(bankOfProduct(cardMap[o.card]))) continue;
    const ts = pg.offers.filter(t => norm(t.product) === want.get(o.card)), d = appDisc(o.disc);
    const same = ts.filter(t => d === null ? false : d === 'bogo' ? BOGO.test(t.title) || t.disc === 50 : t.disc === d);
    const pool = same.length ? same : d === null && ts.length === 1 ? ts : [];
    if (!pool.length) continue;
    const fit = t => (t.days && daysKey(t.days) === daysKey(o.days) ? 1 : 0) + (t.cap && capNumber(o.cap) === t.cap ? 1 : 0), top = Math.max(...pool.map(fit));
    const sc = new Set(pool.filter(t => fit(t) === top).map(t => scopeOf(t.title)));
    if (sc.size === 1) { const [x] = sc; if (x) out[o.id] = x }
  }
  return out;
}

/* ---------- logos and Instagram (place-info.mjs) ---------- */
/* the key the app uses for a place's logo and info: letters and digits of its name (see geoNorm / mName in index.html) */
export const infoKey = n => String(n || '').replace(/\s*\(campaign\)\s*$/i, '').trim().toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9]/g, '');
/* an Instagram profile link or @handle -> the handle, or '' (posts, reels, tags and anything else are not profiles) */
export function instagramHandle(v) {
  const s = String(v || '').trim(); if (!s) return '';
  const m = s.match(/^https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:\?.*)?$/i) || s.match(/^@?([A-Za-z0-9._]{1,30})$/);
  const h = m ? m[1] : '';
  return /^(p|reel|reels|explore|stories|tv|accounts|about|direct)$/i.test(h) || /^\.|\.$/.test(h) ? '' : h;
}
