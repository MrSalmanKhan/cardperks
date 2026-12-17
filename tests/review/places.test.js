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
 console.log(`\n${L.pass}/${L.n} checks passed`);if(L.fails&&L.fails.length){console.log('FAILED:\n - '+L.fails.join('\n - '));process.exit(1)}await b.close()})();
