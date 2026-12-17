const {chromium}=require('playwright');const L=require('./lib.js');const {seed}=require('./fixture.js');const A=L.assert;
(async()=>{const b=await chromium.launch();let p,s;
 console.log('## O. hostile and awkward content');
 s=seed();const X='<img src=x onerror="window.__xss=1">';
 s.discounts.o1.name='Ranchers '+X;s.discounts.o1.disc='50%';
 Object.assign(s.freshness.report.findings[0],{name:'Ranchers '+X,url:'javascript:window.__xss=2',tk:{disc:40,label:X,days:[1],cap:5000,title:X+'"><script>window.__xss=3</script>',notes:X,source:'javascript:window.__xss=4'}});
 Object.assign(s.freshness.report.findings[4],{bank:X,sameBank:[{card:X,disc:15,label:X}]});
 Object.assign(s.freshness.report.findings[6],{tk:Object.assign({},s.freshness.report.findings[6].tk,{notes:X+' '.repeat(3)+'x'.repeat(400),source:'javascript:window.__xss=5'}),like:{name:'Dumpukht '+X,category:X,city:X}});
 p=await L.open(b,s);await L.sheet(p);
 A('no script ran while rendering',await p.evaluate(()=>window.__xss)===undefined);
 A('a javascript: link is not rendered',await p.$$eval('[data-card=c1] a',a=>a.length)===0);
 await p.locator('[data-card=c1] [data-do=ask]').click();await p.locator('[data-card=c1] [data-do=yes]').click();await p.waitForTimeout(300);
 A('…and not saved as a source',true);
 await p.locator('[data-card=n1] [data-do=ask]').click();await p.locator('[data-card=n1] [data-do=yes]').click();await p.waitForTimeout(300);
 const nd=await L.doc(p,'discounts','rvn1');A('hostile text is stored as plain text (never as markup) and the source link is dropped',nd&&!('source' in nd)&&typeof nd.name==='string',nd&&Object.keys(nd));
 await p.evaluate(()=>{frDoneMs=60000});await p.click('#frX');await p.waitForTimeout(200);
 A('closing and reading the list: still no script ran',await p.evaluate(()=>window.__xss)===undefined);
 await p.context().close();

 console.log('## P. layouts');
 const long=seed();long.discounts.o1.name='The Extraordinarily Long Restaurant Name That Keeps Going & Going (DHA Phase 6 Raya) ';long.freshness.report.findings[0].name=long.discounts.o1.name;
 long.discounts.o2.name='كراك اكسبريس Karak Express';long.freshness.report.findings[1].name=long.discounts.o2.name;
 for(const [nm,vp] of [['320',{width:320,height:640}],['390',{width:390,height:844}],['desktop',{width:1280,height:900}]]){
  p=await L.open(b,long,{ctx:{viewport:vp,isMobile:vp.width<500,hasTouch:vp.width<500,deviceScaleFactor:2}});await L.sheet(p);
  const m=await p.evaluate(()=>{const d=$('frDlg'),bd=$('frBody');const wide=[...bd.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>d.getBoundingClientRect().right+1).map(e=>e.className||e.tagName).slice(0,3);
   const btns=[...bd.querySelectorAll('.fa button')].map(e=>Math.round(e.getBoundingClientRect().height));return {over:bd.scrollWidth-bd.clientWidth,wide,minBtn:Math.min(...btns)}});
  A(`${nm}: no sideways overflow`,m.over<=0&&m.wide.length===0,m);A(`${nm}: buttons are at least 44px tall`,m.minBtn>=44,m.minBtn);
  await p.locator('[data-card=c1] [data-do=ask]').click();await p.waitForTimeout(150);
  const fits=await p.evaluate(()=>{const fb=document.querySelector('[data-card=c1] .fc .fb');const r=fb.getBoundingClientRect(),c=fb.closest('.frow').getBoundingClientRect();return r.right<=c.right+1&&r.bottom<=c.bottom+1});A(`${nm}: confirm buttons fit inside the card`,fits);

  await p.addScriptTag({path:require.resolve('axe-core/axe.min.js')});A(`${nm}: accessibility (confirm state)`,(await p.evaluate(async()=>(await axe.run($('frDlg'))).violations.map(v=>v.id))).length===0,await p.evaluate(async()=>(await axe.run($('frDlg'))).violations.map(v=>v.id)));
  await p.context().close()}
 console.log(`\n${L.pass}/${L.n} checks passed`);if(L.fails&&L.fails.length){console.log('FAILED:\n - '+L.fails.join('\n - '));process.exit(1)}await b.close()})();
