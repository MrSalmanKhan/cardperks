/* CardPerks service worker: faster repeat visits and offline start-up.
   - the page itself is always fetched from the network first, so a new deploy shows up immediately;
   - Firebase SDK files (versioned URLs), the map libraries and icons are served from cache;
   - geo.json / logos.json / places.json are served from cache and refreshed in the background.
   Firestore, sign-in and Google Maps traffic is never touched (Firestore has its own offline storage).
   Bump V when files under vendor/ or icons/ change. Add ?nosw to the page URL to switch this off. */
const V='cp-v19';
/* geo.json / logos.json are listed with the same ?v= the page asks for (loadGeo / loadLogos in index.html), so these copies are the ones used; keep the two in step */
const PRECACHE=['./','manifest.webmanifest','logos.json?v=8','places.json?v=1','geo.json?v=10','icons/icon-192.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(V).then(c=>Promise.all(PRECACHE.map(u=>c.add(u).catch(()=>{})))))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const put=async(req,res)=>{if(res&&res.ok){try{const c=await caches.open(V);await c.put(req,res.clone())}catch(e){}}return res};
const timeout=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(new Error('timeout')),ms))]);
async function pageFirst(req){
 const key=new Request(new URL('./',self.registration.scope).href);
 try{const res=await timeout(fetch(req),6000);const home=new URL(req.url).pathname===new URL(key.url).pathname||/\/index\.html$/.test(new URL(req.url).pathname);
  if(res.ok){if(home)put(key,res.clone());return res}
  if(res.status>=500){const hit=await caches.match(key);if(hit)return hit}
  return res}
 catch(e){return (await caches.match(key))||Response.error()}
}
async function cacheFirst(req){const hit=await caches.match(req);if(hit)return hit;return put(req,await fetch(req))}
async function swr(req){
 const hit=await caches.match(req);
 const net=fetch(req).then(r=>put(req,r)).catch(()=>null);
 return hit||(await net)||Response.error();
}
self.addEventListener('fetch',e=>{
 const r=e.request;if(r.method!=='GET')return;
 const u=new URL(r.url);
 if(r.mode==='navigate'&&u.origin===location.origin){e.respondWith(pageFirst(r));return}
 if(u.hostname==='www.gstatic.com'&&u.pathname.startsWith('/firebasejs/')){e.respondWith(cacheFirst(r));return}
 if(u.origin!==location.origin)return;
 if(/\/(vendor|icons|logos)\//.test(u.pathname)||u.pathname.endsWith('manifest.webmanifest')){e.respondWith(cacheFirst(r));return}
 if(/\/(geo|logos|places)\.json$/.test(u.pathname)){e.respondWith(swr(r))}
});
