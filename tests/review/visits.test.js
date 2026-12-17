const {chromium}=require('playwright');const L=require('./lib.js');const {seed}=require('./fixture.js');const A=L.assert;
const NOW=new Date('2026-12-15T12:00:00+05:00').getTime();
const ts=ms=>({__ts:NOW-ms});
const withVisits=(owner)=>{const s=seed();s.meta=Object.assign({},s.meta,owner?{owner:{uid:'uidEditor00000000000000001'}}:{});
 s.visits={a:{name:'Ahmad',first:ts(30*864e5),last:ts(3*36e5),count:12,device:'Android'},b:{name:'Bilal',first:ts(9*864e5),last:ts(5*864e5),count:3,device:'iOS'},c:{name:'Chand',first:ts(40*864e5),last:ts(20*864e5),count:1,device:'Desktop'}};return s};
(async()=>{const b=await chromium.launch();let p;
 console.log('## T. Visits');
 /* a visitor is recorded once per half hour, with a name and device only */
 p=await L.open(b,seed(),{user:'viewer'});
 let w=await L.allWrites(p);const v=w.filter(x=>x[1]==='visits');
 A('a visit is recorded under the person\'s own id',v.length===1&&v[0][2]==='u2',v);
 const d=v[0]&&v[0][3]||{};
 A('with name, first and last visit, count 1 and a device kind',d.name==='Vi Ewer'&&d.count===1&&d.device==='Desktop'&&d.first&&d.last,d);
 A('and nothing else (no email)',Object.keys(d).sort().join()==='count,device,first,last,name'&&!JSON.stringify(d).includes('@'),d);
 await p.reload();await p.waitForTimeout(900);
 A('opening again within half an hour records nothing more',(await L.allWrites(p)).filter(x=>x[1]==='visits').length===0);
 A('a viewer has no Visitors button',await p.locator('#visBtn').count()===0);
 await p.context().close();
 const s2=seed();s2.visits={u2:{name:'Vi Ewer',first:ts(5*864e5),last:ts(2*864e5),count:4,device:'Android'}};
 p=await L.open(b,s2,{user:'viewer'});
 const u=(await L.allWrites(p)).filter(x=>x[1]==='visits');
 A('a returning visitor\'s record is updated (count + 1, name and device refreshed)',u.length===1&&u[0][0]==='update'&&u[0][3].count&&u[0][3].count.n===1&&!('first' in u[0][3]),u);
 await p.context().close();
 /* an editor who is not the owner cannot open the list */
 p=await L.open(b,withVisits(false),{user:'editor'});await p.waitForTimeout(500);
 A('an editor who is not the owner sees no Visitors button',await p.locator('#visBtn').count()===0);
 await p.context().close();
 /* the owner */
 p=await L.open(b,withVisits(true),{user:'editor'});await p.waitForTimeout(500);
 A('the owner has a Visitors button',await p.locator('#visBtn').count()===1);
 await p.click('#visBtn');await p.waitForTimeout(400);
 const t=await p.$eval('#visBody',e=>e.innerText.replace(/\s+/g,' '));
 const names=await p.$$eval('#visBody .vrow b',e=>e.map(x=>x.textContent));
 A('the list opens with a summary',/4 people/.test(t)&&/2 in the last 24 h|1 in the last 24 h/.test(t),t);
 A('newest visit first, with the owner marked',names[0]==='Ahmad'&&names.includes('Ed Itor (you)')||names[0]==='Ed Itor (you)',names);
 A('shows how long ago, visit counts and the device',/3 h ago/.test(t)&&/12 visits/.test(t)&&/Android/.test(t)&&/1 visit\b/.test(t),t);
 await p.screenshot({path:process.env.SHOT||'/tmp/visitors.png'});
 await p.click('#visX');A('closes',!(await p.$eval('#visDlg',e=>e.open)));
 console.log(`\n${L.pass}/${L.n} checks passed`);if(L.fails&&L.fails.length){console.log('FAILED:\n - '+L.fails.join('\n - '));process.exit(1)}await b.close()})();
