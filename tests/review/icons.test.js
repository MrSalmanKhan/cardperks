const {chromium}=require('playwright');const L=require('./lib.js');const {seed}=require('./fixture.js');const A=L.assert;
(async()=>{const b=await chromium.launch();let p;
 console.log('## R. Share is an icon on every card');
 const s=seed();   // two cards at one place -> a grouped card
 s.discounts.g1={name:'Group Place',category:'Restaurant',disc:'30%',days:[],card:'bop-world',city:''};s.discounts.g2={name:'Group Place',category:'Restaurant',disc:'20%',days:[],card:'askari-sig',city:''};
 for(const user of ['editor','viewer']){
  p=await L.open(b,s,{user});
  await p.evaluate(()=>{localStorage.setItem('cardSel2',JSON.stringify(['*']))});await p.reload();await p.waitForTimeout(1200);await p.evaluate(()=>{PINFO={ranchers:{ig:'ranchers.pk'},groupplace:{ig:'groupplace'}};render()});await p.click('#dayBar [data-d=all]');await p.waitForTimeout(300);
  const m=await p.evaluate(()=>{const sh=[...document.querySelectorAll('#list article button[data-act=share],#list article button[data-act=shareg]')];
   return {n:sh.length,withText:sh.filter(x=>x.textContent.trim()).length,svg:sh.filter(x=>x.querySelector('svg')).length,labels:sh.every(x=>/^Share /.test(x.getAttribute('aria-label'))&&x.title),size:sh.map(x=>Math.round(x.getBoundingClientRect().width)+'x'+Math.round(x.getBoundingClientRect().height)).filter((v,i,a)=>a.indexOf(v)===i),stillOldText:document.body.innerText.includes('Share this place')||/↗/.test(document.querySelector('#list').innerText)}});
  A(`${user}: every card has a Share icon button`,m.n>=9&&m.svg===m.n,m);A(`${user}: no text on it, accessible name and tooltip kept`,m.withText===0&&m.labels,m);A(`${user}: 40px tap target; old "Share this place" text gone`,m.size.length===1&&m.size[0]==='40x40'&&!m.stillOldText,m);
  A(`${user}: the grouped card has Instagram and Share side by side`,await p.evaluate(()=>{const g=document.querySelector('.gcard .gsh');return !!g&&!!g.querySelector('a.ig')&&!!g.querySelector('button[data-act=shareg]')}));
  // sharing still works
  await p.evaluate(()=>{window.__shared=null;navigator.share=async d=>{window.__shared=d}});
  await p.locator('#list article:has-text("Ranchers") button[data-act=share]').click();await p.waitForTimeout(200);A(`${user}: tapping the icon shares the offer`,(await p.evaluate(()=>window.__shared&&window.__shared.title))==='Ranchers');
  await p.locator('.gcard button[data-act=shareg]').click();await p.waitForTimeout(200);A(`${user}: tapping the group icon shares the place`,(await p.evaluate(()=>window.__shared&&window.__shared.title))==='Group Place');
  if(user==='editor'){await p.addScriptTag({path:require.resolve('axe-core/axe.min.js')});A('accessibility: cards with icons',(await p.evaluate(async()=>(await axe.run(document.querySelector('#list'))).violations.map(v=>v.id))).length===0,await p.evaluate(async()=>(await axe.run(document.querySelector('#list'))).violations.map(v=>v.id)));await p.screenshot({path:'/tmp/claude-0/s/159205716891/scratchpad/icons-shot.png'})}
  await p.context().close()}
 console.log(`\n${L.pass}/${L.n} checks passed`);if(L.fails&&L.fails.length){console.log('FAILED:\n - '+L.fails.join('\n - '));process.exit(1)}await b.close()})();
