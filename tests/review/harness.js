const {chromium,devices}=require('playwright');const M=require('./mocks.js');const SEED={discounts:{}};
const FB='https://www.gstatic.com/firebasejs/10.14.1/';
exports.open=async(b,{user='editor',ctxOpt={},seed=SEED}={})=>{
 const ctx=await b.newContext(Object.assign({permissions:['geolocation','clipboard-read','clipboard-write'],geolocation:{latitude:31.5204,longitude:74.3587},timezoneId:'Asia/Karachi'},ctxOpt));
 await ctx.addInitScript(([s,u])=>{window.__seed=s;window.__mockUser=u;},[seed,user==='editor'?{uid:'uidEditor00000000000000001',email:'editor@x.com',displayName:'Ed Itor',emailVerified:true}:user==='viewer'?{uid:'u2',email:'viewer@x.com',displayName:'Vi Ewer',emailVerified:true}:null]);
 await ctx.addInitScript(()=>{const D=Date;const fixed=new D('2026-12-15T12:00:00+05:00').getTime();const off=fixed-D.now();
  class FD extends D{constructor(...a){a.length?super(...a):super(D.now()+off)}static now(){return D.now()+off}}window.Date=FD});
 await ctx.route(FB+'**',r=>{const u=r.request().url();const body=u.includes('app.js')?M.app:u.includes('auth.js')?M.auth:M.fs;r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body})});
 await ctx.route('https://maps.googleapis.com/**',r=>r.abort());
 await ctx.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6XqZQAAAABJRU5ErkJggg==','base64')}));
 const p=await ctx.newPage();p.errs=[];
 p.on('console',m=>{if(m.type()==='error')p.errs.push(m.text().slice(0,200))});p.on('pageerror',e=>p.errs.push('PAGEERROR '+e.message));
 await p.goto((process.env.APP_URL||'http://localhost:8765/')+'?nosw'+(ctxOpt.hash||''));await p.waitForTimeout(900);
 return p;
};
// add exact coordinates for the seeded branches to geo.json so map pins appear
const fs=require('fs');
const geoNorm=x=>String(x||'').toLowerCase().replace(/’/g,"'").replace(/[^a-z0-9]/g,'');
function fnv(x){let h=0x811c9dc5;for(const c of new TextEncoder().encode(x)){h^=c;h=Math.imul(h,0x01000193)>>>0}return h.toString(16)}
const geoParse=c=>String(c||'').replace(/^\s*(\d+\s+)?branches?:\s*/i,'').split(';').map(b=>b.trim()).filter(Boolean).map(b=>{const m=b.match(/^(.*?)\s+(?:Lahore\s+)?Branch\s*\((.*)\)$/);const m2=m||b.match(/^(.*?)\s*\((.*)\)$/);return m2?{n:m2[1].trim(),a:m2[2].trim()}:{n:b.replace(/\s*(Lahore\s+)?Branch$/i,''),a:''}});
exports.geo=()=>{const g=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','..','geo.json')));let k=0;
 Object.values(SEED.discounts).forEach(d=>geoParse(d.city).forEach(b=>{g.m[fnv(geoNorm(d.name)+'|'+geoNorm(b.a||b.n))]=[31.50+(k%5)*0.01,74.32+(k++)*0.006,'street']}));return JSON.stringify(g)};
const _open=exports.open;exports.open=async(b,o={})=>{const G=exports.geo();const orig=b.newContext.bind(b);b.newContext=async(...a)=>{const c=await orig(...a);await c.route(/geo\.json/,r=>r.fulfill({status:200,contentType:'application/json',body:G}));return c};const p=await _open(b,o);b.newContext=orig;return p};
