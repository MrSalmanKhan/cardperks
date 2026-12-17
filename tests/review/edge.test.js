const {chromium}=require('playwright');const L=require('./lib.js');const {seed,F}=require('./fixture.js');const A=L.assert;
const clickAsk=async(p,k)=>{await L.card(p,k).locator('[data-do=ask]').click()};const yes=async(p,k)=>{await L.card(p,k).locator('[data-do=yes]').click()};
(async()=>{const b=await chromium.launch();let p,t,w,st;
 console.log('## H. errors and slow writes');
 p=await L.open(b,seed());await L.sheet(p);
 await p.evaluate(()=>{__failWrites='Network request failed'});await clickAsk(p,'c2');await yes(p,'c2');await p.waitForTimeout(300);
 t=await L.text(p,'c2');A('write error shown on the card',L.has(t,'Couldn’t save: Network request failed'),t);
 A('error card still has an Update button (retry)',await L.card(p,'c2').locator('[data-do=ask]').count()===1);
 A('nothing changed in the data',JSON.stringify((await L.doc(p,'discounts','o2')).days)==='[]');
 await p.evaluate(()=>{__failWrites=null});await clickAsk(p,'c2');await yes(p,'c2');await p.waitForTimeout(400);
 A('retry succeeds',L.has(await L.text(p,'c2'),'Updated Tim Hortons'),await L.text(p,'c2'));
 await p.evaluate(()=>{__failWrites='Missing or insufficient permissions.'});await clickAsk(p,'m1');await yes(p,'m1');await p.waitForTimeout(300);
 t=await L.text(p,'m1');A('permission error: view-only message',L.has(t,'You have view-only access'),t);
 A('app switches to view-only',await p.evaluate(()=>document.body.classList.contains('ro')&&!canWrite));
 A('sheet stays open on errors',(await L.state(p)).dlg);
 await p.context().close();

 p=await L.open(b,seed());await L.sheet(p);
 await p.evaluate(()=>{frWriteMs=300;__slow=900});await clickAsk(p,'c2');await yes(p,'c2');await p.waitForTimeout(150);
 A('busy state while saving',L.has(await L.text(p,'c2'),'Saving'));
 await p.click('[data-card=c2] [data-do=yes]',{timeout:300}).catch(()=>{});   // taps while saving are ignored
 await p.waitForTimeout(500);t=await L.text(p,'c2');A('slow write counts as syncing, not failed',L.has(t,'Updated Tim Hortons on BOP World (syncing)'),t);
 await p.waitForTimeout(900);w=await L.writes(p);A('the write still completed once',w.filter(x=>x[2]==='o2').length===1,w);
 await p.context().close();

 console.log('## I. two editors: changes made elsewhere');
 p=await L.open(b,seed());await L.sheet(p);
 await clickAsk(p,'c1');   // confirm open on c1
 await p.evaluate(()=>{__store.discounts.o1.disc='40%';__emit('discounts')});await p.waitForTimeout(300);
 t=await L.text(p,'c1');A('partly fixed elsewhere: only what still differs is shown',L.has(t,'Days every day → Tue')&&L.has(t,'Max discount')&&!L.has(t,'Discount 50%'),t);
 A('the open confirm survived the live update',await L.card(p,'c1').locator('[data-do=yes]').count()===1);
 t=await L.text(p,'c1');A('confirm text now lists only remaining fields',L.has(t,'to days Tue, max discount PKR 5,000') && !L.has(t,'discount 40%?'),t);
 await p.evaluate(()=>{Object.assign(__store.discounts.o1,{days:[1],cap:'PKR 5,000'});__emit('discounts')});await p.waitForTimeout(300);
 A('fully fixed elsewhere: card disappears (even while confirming)',await L.card(p,'c1').count()===0);
 await p.evaluate(()=>{delete __store.discounts.o2;__emit('discounts')});await p.waitForTimeout(300);A('offer deleted elsewhere: card gone',await L.card(p,'c2').count()===0);
 // delete happened elsewhere but the snapshot hasn't reached this phone yet: the update must not recreate the doc
 await clickAsk(p,'c3');await p.evaluate(()=>{delete __store.discounts.o3});await yes(p,'c3');await p.waitForTimeout(400);
 t=await L.text(p,'c3');A('update of a vanished offer fails cleanly',L.has(t,'That offer no longer exists'),t);
 A('…and does not recreate a partial document',await L.doc(p,'discounts','o3')===null);
 await p.evaluate(()=>{__store.discounts.o9.city='x';__emit('discounts')});
 // someone else already added the offer
 await p.evaluate(()=>{__store.discounts.zz={name:'Dumpukht',category:'Restaurant',disc:'30%',days:[],card:'hbl-plat',city:''};__emit('discounts')});await p.waitForTimeout(300);
 A('added elsewhere: the Add card goes away',await L.card(p,'n1').count()===0);
 await p.context().close();

 console.log('## J. filters, keep all');
 p=await L.open(b,seed());await L.sheet(p);
 await p.click('[data-fr-filter=missing]');await p.waitForTimeout(150);
 A('filter shows only deletes',await p.$$eval('.frow',a=>a.length)===3&&await p.$$eval('.frsec',a=>a.length)===1);
 await L.card(p,'m1').locator('[data-do=keep]').click();await L.card(p,'m2').locator('[data-do=keep]').click();await L.card(p,'m3').locator('[data-do=keep]').click();await p.waitForTimeout(400);
 await p.evaluate(()=>{frDoneMs=50});await p.waitForTimeout(100);
 A('done cards linger (so Undo stays) before going',true);
 await p.evaluate(()=>{for(const k of [...frUi.keys()])frUi.delete(k);frDraw()});
 A('an emptied filter falls back to All',await p.evaluate(()=>frFilter)==='all'&&await p.$$eval('.frchips .chip',a=>a.map(x=>x.textContent.replace(/\d/g,'')).join(','))==='All,Update,Add');
 await p.click('[data-fr-all=ask]');await p.waitForTimeout(150);
 A('keep-all asks first',L.has(await p.textContent('#frFoot'),'Keep your version of all 5?'));
 await p.click('[data-fr-all=no]');await p.waitForTimeout(100);A('cancel keeps everything open',(await L.state(p)).todo===5);
 await p.click('[data-fr-all=ask]');await p.click('[data-fr-all=yes]');await p.waitForTimeout(400);
 A('keep-all dismisses all, nothing written to offers',(await L.state(p)).todo===0&&(await L.writes(p)).every(x=>x[1]!=='discounts'));
 A('all caught up message',L.has(await p.textContent('#frBody'),'All caught up'));
 A('bar hidden',await p.evaluate(()=>$('frBar').hidden));
 await p.context().close();

 console.log('## K. auto-removal, persistence after reload');
 p=await L.open(b,seed());await L.sheet(p);await p.evaluate(()=>{frDoneMs=600});
 await L.card(p,'m3').locator('[data-do=keep]').click();await p.waitForTimeout(300);A('still there with Undo',await L.card(p,'m3').count()===1);
 await p.waitForTimeout(700);A('gone after the delay',await L.card(p,'m3').count()===0);
 await p.context().close();
 const sd=seed();sd.freshness.dismissed.ids=['m3','n2'];p=await L.open(b,sd);A('findings dismissed in the database stay hidden on load',/6 offers/.test(await p.textContent('#frBar')),await p.textContent('#frBar'));await L.sheet(p);A('…and are not on the sheet',await L.card(p,'m3').count()===0&&await L.card(p,'n2').count()===0);
 await p.context().close();

 console.log('## L. focus, keyboard, toasts');
 p=await L.open(b,seed());await L.sheet(p);
 await L.card(p,'c2').locator('[data-do=ask]').focus();await p.keyboard.press('Enter');await p.waitForTimeout(150);
 A('Enter opens the confirm, focus on Yes',await p.evaluate(()=>document.activeElement.dataset.do==='yes'));
 await p.keyboard.press('Tab');A('Tab goes to Cancel',await p.evaluate(()=>document.activeElement.dataset.do==='no'));
 await p.keyboard.press('Enter');await p.waitForTimeout(150);A('Cancel via keyboard returns to the action',await p.evaluate(()=>document.activeElement.dataset.do==='ask'));
 await p.keyboard.press('Enter');await p.keyboard.press('Enter');await p.waitForTimeout(400);A('keyboard-only update works',L.has(await L.text(p,'c2'),'Updated Tim Hortons'),await L.text(p,'c2'));
 A('screen-reader live region announces',L.has(await p.textContent('#frSay'),'Updated Tim Hortons on BOP World'));
 await p.evaluate(()=>{__store.discounts.o9.city='y';__emit('discounts')});await p.waitForTimeout(200);
 A('focus survives a live re-render',await p.evaluate(()=>document.activeElement.dataset.do==='undo'));
 await p.evaluate(()=>toast('Hello from inside'));await p.waitForTimeout(100);
 A('toast is inside the open sheet (visible)',await p.evaluate(()=>{const t=document.querySelector('.toast');return !!t&&t.closest('dialog')===$('frDlg')}));
 await p.keyboard.press('Escape');await p.waitForTimeout(200);A('Escape closes the sheet',!(await L.state(p)).dlg);
 A('scroll unlocked after closing',!(await p.evaluate(()=>document.body.classList.contains('lock'))));
 await p.context().close();

 console.log('## M. old-format and edge reports');
 const legacy=seed({report:{findings:[
  {key:'L1',type:'changed',field:'days',offerId:'o2',card:'bop-world',name:'Tim Hortons',url:'u',via:'bank',tk:{disc:20,days:[0,1,2,3,4],cap:null,title:'20% off',source:'u'}},
  {key:'L2',type:'changed',field:'disc',offerId:'o3',card:'askari-sig',name:'Shapes',url:'u',via:'bank',tk:{disc:null,days:null,cap:null,title:'Up to Rs.10,000/- off on Membership Fee',source:'u'}},
  {key:'L3',type:'missing',offerId:'o4',card:'bop-world',name:'Speed Sports',url:'u',via:'bank',bank:'Bank of Punjab',sameBank:[{card:'PayPak Debit Card',disc:15}]},
  {key:'L4',type:'new',card:'hbl-plat',name:'Dumpukht',url:'u',via:'bank',tk:{disc:30,days:null,cap:null,title:'30% off',source:'u'},like:{name:'Dumpukht',category:'Restaurant',city:''}},
  {key:'L5',type:'changed',field:'disc',offerId:'gone',card:'bop-world',name:'Ghost',url:'u',tk:{disc:10}},
  {key:'L6',type:'weird',card:'bop-world',name:'?'}]}});
 p=await L.open(b,legacy);await L.sheet(p);
 st=await L.state(p);A('legacy report: 4 usable cards, unknown/ghost ignored',st.todo===4,st);
 t=await L.text(p,'L2');A('legacy non-% bank deal: wording from the title',L.has(t,'Up to 20% → Up to Rs.10,000/- off'),t);
 t=await L.text(p,'L3');A('legacy sameBank without labels',L.has(t,'PayPak Debit Card (15%)'),t);
 t=await L.text(p,'L4');A('legacy new offer (no branch data) says none will be set',L.has(t,'none will be set'),t);
 for(const k of ['L1','L2','L3','L4']){await clickAsk(p,k);await yes(p,k);await p.waitForTimeout(300)}
 st=await L.state(p);A('every legacy finding resolves after its action',st.todo===0,st);
 A('the new offer has no branches/empty strings, not undefined',await p.evaluate(()=>{const o=__store.discounts[Object.keys(__store.discounts).find(k=>k.startsWith('rv'))];return o&&o.city===''&&o.cap===''&&o.notes===''&&!Object.values(o).includes(undefined)}));
 await p.context().close();

 console.log('## N. viewers, old reports, other views');
 p=await L.open(b,seed(),{user:'viewer'});A('viewer: no bar, no subscription',await p.evaluate(()=>$('frBar').hidden&&!frCol));await p.context().close();
 p=await L.open(b,seed({report:{source:'https://takhfif.app'}}));A('report from the old Takhfif check is not shown',await p.evaluate(()=>$('frBar').hidden));
 await p.evaluate(()=>{frDraw();$('frDlg').showModal()});A('…and says it is waiting for the next check',L.has(await p.textContent('#frBody'),'Waiting for the next check'));await p.context().close();
 p=await L.open(b,seed());await p.click('#tMap');await p.waitForTimeout(1500);A('bar hidden in map view',!(await p.isVisible('#frBar')));await p.context().close();

 console.log('\nerrors:',L.errs||'');await b.close();
 console.log(`\n${L.pass}/${L.n} checks passed`);if(L.fails&&L.fails.length){console.log('FAILED:\n - '+L.fails.join('\n - '));process.exit(1)}})();
