const {chromium}=require('playwright');const L=require('./lib.js');const {seed}=require('./fixture.js');const A=L.assert;
(async()=>{const b=await chromium.launch();let p,t;
 console.log('## Q. Instagram links on cards');
 for(const user of ['editor','viewer']){
  p=await L.open(b,seed(),{user});
  await p.evaluate(()=>{PINFO={ranchers:{ig:'ranchers.pk'},timhortons:{ig:'https://evil.example/x'},mocca:{ig:'javascript:alert(1)'},speedsports:{ig:'a b'},cafelatte:{ig:'<img src=x onerror=window.__x=1>'},shapesactivelifestyle:{ig:'shapes_gym'}};window.__x=undefined;sel=1;dayAll=true;render()});await p.waitForTimeout(400);
  const links=await p.$$eval('#list a.ig',a=>a.map(x=>({href:x.href,rel:x.rel,target:x.target,label:x.getAttribute('aria-label')})));
  const names=await p.$$eval('#list article',a=>a.map(x=>[x.querySelector('.name>span:last-child').textContent,!!x.querySelector('a.ig')]));
  A(`${user}: a valid handle becomes an Instagram link`,links.some(l=>l.href==='https://www.instagram.com/ranchers.pk/'&&l.target==='_blank'&&/noopener/.test(l.rel)&&/Ranchers on Instagram/.test(l.label)),links);
  A(`${user}: another site, javascript:, spaces and markup never become links`,links.every(l=>/^https:\/\/www\.instagram\.com\/[A-Za-z0-9._]+\/$/.test(l.href)),links);
  A(`${user}: places without a handle show no icon`,names.filter(([n])=>['Mocca','Tim Hortons','Speed Sports','Cafe Latte'].includes(n)).every(([,has])=>!has),names);
  A(`${user}: nothing ran`,await p.evaluate(()=>window.__x)===undefined);
  A(`${user}: icon is a 40px tap target`,await p.$$eval('#list a.ig',a=>a.every(x=>x.getBoundingClientRect().width>=40&&x.getBoundingClientRect().height>=40)));
  await p.context().close()}
 console.log('## S. Logos come from the bank portals');
 p=await L.open(b,seed(),{user:'editor'});
 await p.evaluate(()=>{LOGOS={ranchers:{u:'logoImages/a.jpeg'},timhortons:{u:'logoImages/wide.jpeg',w:1},mocca:{f:'old'}};sel=1;dayAll=true;render()});await p.waitForTimeout(300);
 const lg=await p.$$eval('#list article',a=>a.map(x=>({n:x.querySelector('.name>span:last-child').textContent,src:(x.querySelector('.clg img')||{}).src||'',wide:!!x.querySelector('.clg.lw'),ref:(x.querySelector('.clg img')||{}).referrerPolicy})));
 A('a place with a logo shows the Peekaboo image',lg.some(l=>l.n==='Ranchers'&&l.src==='https://pkb-imgrepo-v2.peekaboo.guru/logoImages/a.jpeg'&&l.ref==='no-referrer'),lg);
 A('a wide logo gets the wide badge',lg.some(l=>l.n==='Tim Hortons'&&l.wide),lg);
 A('an entry without a portal path shows no logo (no local file is used)',lg.filter(l=>l.n==='Mocca').every(l=>!l.src),lg);
 A('no request goes to a local logos/ folder',!(await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>/\/logos\/[^/]+\.webp/.test(r.name)))));
 await p.evaluate(()=>{items.find(i=>i.name==='Ranchers').notes='Applies to Room Rack Rates; Not combinable with other offers';sel=1;dayAll=true;render()});await p.waitForTimeout(300);
 const sc=await p.$$eval('#list article',a=>{const x=a.find(y=>/Ranchers/.test(y.querySelector('.name').textContent));return {info:x.querySelector('.info').textContent,terms:(x.querySelector('details')||{}).textContent||''}});
 A('"Applies to" shows as the offer\'s scope line',/Room Rack Rates/.test(sc.info),sc);
 A('and is not repeated among the terms',!/Applies to/i.test(sc.terms)&&/Not combinable/.test(sc.terms),sc);
 A('Surprise me never offers an expired deal',await p.evaluate(()=>{items.forEach(i=>{i.until='2020-01-01'});const e=surPool().length;items.forEach(i=>{i.until=''});return e===0&&surPool().length>0}));
 await p.context().close();
 console.log(`\n${L.pass}/${L.n} checks passed`);if(L.fails&&L.fails.length){console.log('FAILED:\n - '+L.fails.join('\n - '));process.exit(1)}await b.close()})();
