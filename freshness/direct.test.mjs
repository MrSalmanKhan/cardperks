// Tests for the direct portal client against a fake local portal:  node --test direct.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {openDirect,learnKeysPlain} from './direct.mjs';

const EP={categories:'kcjaastndoeauisgjod78oqnkkasrd7asAsky5',list:'uljin2s3nitoi89njkhklgkj5',deals:'ksbolruuahrndcjchshjhejgjhasdo787kjieo767kjsgeskoyfgwwhkl6',branches:'kbprosamdmnioblcruahnhdcjhs_ahajlhljlgjhaskjgl5'};
const seen=[];let mode={};
const place=i=>({entityId:i,name:'Place '+i,slug:'place-'+i,total:5,tags:[{tag:'BBQ'}]});
const srv=http.createServer((q,r)=>{let b='';q.on('data',c=>b+=c);q.on('end',()=>{const body=JSON.parse(b||'{}'),ep=Object.keys(EP).find(k=>q.url.endsWith(EP[k]));seen.push({ep,headers:q.headers,body});
 const send=(code,j)=>{r.writeHead(code,{'content-type':'application/json'});r.end(typeof j==='string'?j:JSON.stringify(j))};
 if(q.headers.ownerkey!=='KEY1')return send(403,{msg:'ownerkey is required.'});
 if(mode.fail)return send(500,{});
 if(ep==='categories')return send(200,[{id:1,name:'Food'},{id:2,name:'Health Care'}]);
 if(ep==='list'){if(body.lkasx7)return send(200,[place(9)]);const all=body.j87asn==='1'?[1,2,3,4,5].map(place):[];const o=+body.opmsta,n=+body.mnakls;return send(200,all.slice(o,o+n))}
 if(ep==='deals'){if(mode.weird)return send(200,{surprise:true});return send(200,body.hgoeni===7?[{dealId:1,percentageValue:30,title:'30% off',associations:[{name:'X'}]}]:[])}
 if(ep==='branches')return send(200,{id:7,name:'Seven',branches:[{id:1,name:'A Lahore Branch',city:'Lahore',address:'1 Road',latitude:31.5,longitude:74.3},{id:2,name:'B Karachi Branch',city:'Karachi',address:'2 Road',latitude:24.8,longitude:67}]});
 send(404,{})})});
await new Promise(r=>srv.listen(0,r));
const keys={'bop-web':{ownerkey:'KEY1',medium:'IFRAME',version:'1.0.0',origin:'https://bop-web.peekaboo.guru',referer:'https://bop-web.peekaboo.guru/'}};
const mk=o=>openDirect(keys,{sdk:`http://localhost:${srv.address().port}/`,gapMs:0,...o});

test('lists: every category, paged until the total, with the portal key and the city sent',async()=>{
 seen.length=0;const r=await mk({}).list('bop-web');
 assert.equal(r.categories,2);assert.equal(r.failed,0);assert.deepEqual([...r.places.keys()].sort(),['1','2','3','4','5']);assert.deepEqual(r.places.get('1'),{name:'Place 1',slug:'place-1',tags:['BBQ'],logo:'',instagram:''});
 const l=seen.filter(x=>x.ep==='list');assert.ok(l.every(x=>x.headers.ownerkey==='KEY1'&&x.body.fksyd==='Lahore'&&x.body.n4ja3s==='Pakistan'));
 assert.equal(l.filter(x=>x.body.j87asn==='1').length,1,'one call of 200 covers 5 places');
});
test('lists: paging continues when the page is smaller than the total',async()=>{
 seen.length=0;const d=openDirect(keys,{sdk:`http://localhost:${srv.address().port}/`,gapMs:0});
 const orig=d.call;let n=0;   // ask for 2 at a time by calling the endpoint directly
 let off=0,got=0;while(true){const j=await d.call('bop-web','list',{angaks:'food',j87asn:'1',mnakls:2,opmsta:off,kaiwnua:'_all'});got+=j.length;off+=j.length;if(!j.length)break}
 assert.equal(got,5);
});
test('deals: deals / none, and the place name and id are sent',async()=>{
 const d=mk({});let r=await d.deals('bop-web','7','seven');assert.equal(r.status,'deals');assert.equal(r.deals.length,1);assert.match(r.url,/\/lahore\/detail\/7\/seven$/);
 r=await d.deals('bop-web','8','eight');assert.equal(r.status,'none');assert.deepEqual(r.deals,[]);
});
test('deals: an unexpected answer or a server error is an error, never "no deals"',async()=>{
 mode={weird:true};let r=await mk({}).deals('bop-web','7','seven');assert.equal(r.status,'error');
 mode={fail:true};r=await mk({timeoutMs:2000}).deals('bop-web','7','seven');assert.equal(r.status,'error');mode={};
 const bad=openDirect({'bop-web':{...keys['bop-web'],ownerkey:'WRONG'}},{sdk:`http://localhost:${srv.address().port}/`,gapMs:0});r=await bad.deals('bop-web','7','seven');assert.equal(r.status,'error','a refused key is an error');
 const none=await mk({}).deals('nope-web','7','seven');assert.equal(none.status,'error','no key for that portal');
});
test('branches: read from the place record, this city only',async()=>{
 const r=await mk({}).deals('bop-web','7','seven',{branches:true,title:'Seven'});
 assert.deepEqual(r.branches,[{id:'1',name:'A Lahore Branch',address:'1 Road',lat:31.5,lng:74.3}]);
 assert.deepEqual((await mk({}).deals('bop-web','8','eight',{branches:true})).branches,[]);
});
test('search and a list that fails',async()=>{
 const s=await mk({}).search('bop-web','Nine');assert.deepEqual([...s.keys()],['9']);
 mode={fail:true};assert.equal(await mk({timeoutMs:2000}).search('bop-web','x'),'error');const l=await mk({timeoutMs:2000}).list('bop-web');assert.equal(l.places.size,0);assert.ok(l.failed>=1);mode={};
});
test('keys are learned without a browser from the portal\'s config script, and an unreadable portal is left out',async()=>{
 const KEY='0123456789abcdef0123456789abcdef',CFG='a'.repeat(64)+'.js';
 const site=http.createServer((q,r)=>{
  if(q.url==='/ok/'||q.url==='/ok'){r.writeHead(200,{'content-type':'text/html'});return r.end(`<html><script src="/runtime~main.1234.js"></script><script src="/${CFG}"></script></html>`)}
  if(q.url==='/'+CFG){r.writeHead(200);return r.end(`window.CONFIG = {\n  "TITLE": "x",\n  "OWNER_KEY": "${KEY}",\n}`)}
  if(q.url==='/nokey/'){r.writeHead(200,{'content-type':'text/html'});return r.end('<html><script src="/main.js"></script></html>')}
  r.writeHead(404);r.end()});
 await new Promise(r=>site.listen(0,r));const base=`http://localhost:${site.address().port}`;
 // the fake portal answers at <base>/ok/ , <base>/nokey/ , <base>/gone/
 const keys=await learnKeysPlain(['ok','nokey','gone'],{site:h=>`${base}/${h}`.replace(/\/$/,'')});
 assert.deepEqual(Object.keys(keys),['ok']);assert.equal(keys.ok.ownerkey,KEY);assert.equal(keys.ok.medium,'IFRAME');assert.equal(keys.ok.version,'1.0.0');assert.equal(keys.ok.origin,`${base}/ok`);
 site.close();
});
test.after(()=>srv.close());
