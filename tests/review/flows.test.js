const {chromium}=require('playwright');const L=require('./lib.js');const {seed,F}=require('./fixture.js');const A=L.assert;
(async()=>{const b=await chromium.launch();let p;
 console.log('## A. bar, sheet, sections');
 p=await L.open(b,seed());
 let st=await L.state(p);A('bar shows 8',/8 offers/.test(st.bar),st.bar);
 await L.sheet(p);st=await L.state(p);A('sheet open, form closed',st.dlg&&!st.form,st);
 A('three sections',JSON.stringify(await p.$$eval('.frsec',a=>a.map(x=>x.textContent.replace(/\s+/g,' ').trim())))===JSON.stringify(['Different on the bank’s page 3','Not on the bank’s page 3','New on the bank’s page 2']),await p.$$eval('.frsec',a=>a.map(x=>x.textContent)));
 A('chips with counts',JSON.stringify(await p.$$eval('.frchips .chip',a=>a.map(x=>x.textContent)))===JSON.stringify(['All8','Update3','Delete3','Add2']),await p.$$eval('.frchips .chip',a=>a.map(x=>x.textContent)));

 console.log('## B. cards show exactly what differs');
 let t=await L.text(p,'c1');A('c1 shows disc, days, cap diffs',L.has(t,'Discount 50% → 40%')&&L.has(t,'Days every day → Tue')&&L.has(t,'Max discount PKR 6,000 → PKR 5,000'),t);
 t=await L.text(p,'c2');A('c2 shows only days',L.has(t,'Days every day → Mon, Tue, Wed, Thu, Fri')&&!L.has(t,'Discount')&&!L.has(t,'Max discount'),t);
 t=await L.text(p,'c3');A('c3 non-% bank deal shown with the bank wording',L.has(t,'Discount Up to 20% → Up to Rs.10,000/- off'),t);
 t=await L.text(p,'m1');A('m1 delete card: your offer + reason',/Your offer: 45% · Tue · max PKR 3,000/.test(t)&&/no deals at this place/.test(t)&&/Delete/.test(t),t);
 t=await L.text(p,'m2');A('m2 names the cards the bank does list',/lists this place only for PayPak Debit Card \(15%\), not for BOP World/.test(t),t);
 t=await L.text(p,'n1');A('n1 add card: what the bank offers, terms, the bank\'s branches for this deal',L.has(t,'The bank offers 30% · max PKR 5,000 on HBL Platinum')&&/Not combinable/.test(t)&&L.has(t,'Branches (from the bank): DHA Phase 4, Gulberg')&&/Add/.test(t),t);
 t=await L.text(p,'n2');A('n2: bank lists no branches → none will be set, nothing copied from other offers',L.has(t,'The bank lists no branches for this offer, so none will be set')&&!L.has(t,'copied'),t);
 A('every card links to the bank page',(await p.$$eval('.frow a',a=>a.length))===8);

 console.log('## C. update: confirm → write → undo (all three fields)');
 await L.card(p,'c1').locator('[data-do=ask]').click();await p.waitForTimeout(150);
 t=await L.text(p,'c1');A('confirm panel names the change',/Update Ranchers on BOP World to discount 40%, days Tue, max discount PKR 5,000\?/.test(t)&&/Yes, update/.test(t)&&/Cancel/.test(t),t);
 A('no write before confirming',(await L.writes(p)).length===0);
 A('focus moves to the Yes button',await p.evaluate(()=>document.activeElement.dataset.do==='yes'));
 await L.card(p,'c1').locator('[data-do=no]').click();await p.waitForTimeout(150);
 A('cancel: no write, back to actions, focus on Update',(await L.writes(p)).length===0&&await p.evaluate(()=>document.activeElement.dataset.do==='ask'));
 await L.card(p,'c1').locator('[data-do=ask]').click();await L.card(p,'c1').locator('[data-do=yes]').click();await p.waitForTimeout(400);
 let w=await L.writes(p);A('exactly one update with the bank values',w.length===1&&w[0][0]==='update'&&w[0][2]==='o1'&&JSON.stringify(w[0][3])===JSON.stringify({disc:'40%',days:[1],cap:'PKR 5,000'}),w);
 st=await L.state(p);A('sheet still open, form never opened',st.dlg&&!st.form,st);
 t=await L.text(p,'c1');A('card shows Updated + Undo',/Updated Ranchers on BOP World/.test(t)&&/Undo/.test(t),t);
 A('count dropped to 7',/7 to review/.test(await p.textContent('.frsum')),await p.textContent('.frsum'));
 A('focus on Undo',await p.evaluate(()=>document.activeElement.dataset.do==='undo'));
 const doc1=await L.doc(p,'discounts','o1');A('data now matches the bank',doc1.disc==='40%'&&JSON.stringify(doc1.days)===JSON.stringify([1])&&doc1.cap==='PKR 5,000'&&doc1.city.includes('Johar Town'),doc1);
 await L.card(p,'c1').locator('[data-do=undo]').click();await p.waitForTimeout(400);
 const doc1b=await L.doc(p,'discounts','o1');A('undo restores the offer exactly',doc1b.disc==='50%'&&doc1b.days.length===0&&doc1b.cap==='PKR 6,000',doc1b);
 t=await L.text(p,'c1');A('card is actionable again after undo',L.has(t,'Update')&&L.has(t,'Discount 50% → 40%'),t);
 st=await L.state(p);A('count back to 8',/8 to review/.test(await p.textContent('.frsum')),await p.textContent('.frsum'));

 console.log('## D. the regression: a bank deal that is not a percentage resolves');
 await L.card(p,'c3').locator('[data-do=ask]').click();await L.card(p,'c3').locator('[data-do=yes]').click();await p.waitForTimeout(400);
 w=await L.writes(p);const last=w[w.length-1];A('c3 patch sets the bank wording',last[2]==='o3'&&JSON.stringify(last[3])===JSON.stringify({disc:'Up to Rs.10,000/- off'}),last);
 A('c3 resolved (finding no longer open)',await p.evaluate(()=>!frOpen(frFind('c3'))));

 console.log('## E. delete: danger confirm → write → undo');
 await L.card(p,'m1').locator('[data-do=ask]').click();await p.waitForTimeout(150);
 t=await L.text(p,'m1');A('delete confirm names the offer',/Delete Speed Sports on BOP World \(45%\) for everyone\?/.test(t)&&/Yes, delete/.test(t),t);
 A('confirm is styled as danger',await L.card(p,'m1').locator('.fc.del').count()===1);
 const before=await L.doc(p,'discounts','o4');
 await L.card(p,'m1').locator('[data-do=no]').click();A('cancel does not delete',await L.doc(p,'discounts','o4')!==null);
 await L.card(p,'m1').locator('[data-do=ask]').click();await L.card(p,'m1').locator('[data-do=yes]').click();await p.waitForTimeout(400);
 A('doc deleted',await L.doc(p,'discounts','o4')===null);
 t=await L.text(p,'m1');A('deleted + Undo shown',/Deleted Speed Sports on BOP World/.test(t)&&/Undo/.test(t),t);
 await L.card(p,'m1').locator('[data-do=undo]').click();await p.waitForTimeout(400);
 A('undo restores the deleted offer exactly',JSON.stringify(await L.doc(p,'discounts','o4'))===JSON.stringify(before),await L.doc(p,'discounts','o4'));

 console.log('## F. add: confirm → write → idempotent → undo');
 await L.card(p,'n1').locator('[data-do=ask]').click();await p.waitForTimeout(150);
 t=await L.text(p,'n1');A('add confirm',/Add 30% · max PKR 5,000 on HBL Platinum to Dumpukht\?/.test(t),t);
 await L.card(p,'n1').locator('[data-do=yes]').dblclick();await p.waitForTimeout(500);   // double tap
 w=await L.writes(p);const adds=w.filter(x=>x[0]==='set'&&x[1]==='discounts'&&x[2]==='rvn1');A('double tap adds once',adds.length===1,w.length);
 const nd=await L.doc(p,'discounts','rvn1');
 A('new offer has the bank data and the app’s own name/branches',nd&&nd.name==='Dumpukht'&&nd.category==='Restaurant'&&nd.disc==='30%'&&nd.cap==='PKR 5,000'&&nd.card==='hbl-plat'&&nd.city==='Branches: DHA Phase 4 (Main Blvd, cleaned by hand); Gulberg Lahore Branch (Bank street address)'&&nd.notes==='Not combinable with other offers'&&nd.until===''&&nd.source.includes('hbl-web')&&nd.by,nd);
 A('days empty = every day',nd&&Array.isArray(nd.days)&&nd.days.length===0);
 await L.card(p,'n2').locator('[data-do=ask]').click();await L.card(p,'n2').locator('[data-do=yes]').click();await p.waitForTimeout(400);
 const nd2=await L.doc(p,'discounts','rvn2');A('an offer the bank gives no branches for is added with none (not Liberty Market from the other offer)',nd2&&nd2.city==='',nd2&&nd2.city);
 await L.card(p,'n2').locator('[data-do=undo]').click();await p.waitForTimeout(300);
 A('add resolved: appears in the app’s list',await p.evaluate(()=>items.some(i=>i.id==='rvn1')));
 await L.card(p,'n1').locator('[data-do=undo]').click();await p.waitForTimeout(400);A('undo removes the added offer',await L.doc(p,'discounts','rvn1')===null);

 console.log('## G. keep mine / not needed');
 await L.card(p,'m3').locator('[data-do=keep]').click();await p.waitForTimeout(400);
 A('dismissed id saved',(await L.doc(p,'freshness','dismissed')).ids.includes('m3'));
 t=await L.text(p,'m3');A('card says Kept + Undo',/Kept your version/.test(t)&&/Undo/.test(t),t);
 A('no data written for keep',(await L.writes(p)).every(x=>x[1]!=='discounts'||x[2]!=='o6'));
 await L.card(p,'m3').locator('[data-do=undo]').click();await p.waitForTimeout(400);A('undo un-hides it',!(await L.doc(p,'freshness','dismissed')).ids.includes('m3'));
 t=await L.text(p,'n2');A('new offers say "Not needed"',/Not needed/.test(t)&&!/Keep mine/.test(t),t);
 await L.card(p,'n2').locator('[data-do=keep]').click();await p.waitForTimeout(300);t=await L.text(p,'n2');A('skipped wording',/Skipped/.test(t),t);

 console.log('\nerrors:',p.errs.filter(e=>!/ERR_FAILED/.test(e)));await b.close();
 console.log(`\n${L.pass}/${L.n} checks passed`);if(L.fails&&L.fails.length){console.log('FAILED:\n - '+L.fails.join('\n - '));process.exit(1)}})();
