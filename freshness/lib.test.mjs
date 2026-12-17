// Unit tests for the freshness watcher helpers:  npm test   (in this folder)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {placeKey,infoKey,instagramHandle,branchesText,branchText,appOffer,category,categoryFromText,isOnline,terms,scopeOf,withScope,scopes,nameKeys,placeIndex,findPlaces,parseDays,daysKey,appDisc,bankOfProduct,portalOffers,compare,fkey,capNumber} from './lib.mjs';

test('app place names find the portal places',()=>{
 const ix=placeIndex([[74446,{name:'Pizza Hut Pakistan',slug:'pizza-hut-pakistan'}],[282,{name:"Hardee's",slug:'hardee-s'}],[1,{name:'Charles & Keith',slug:'charles-keith'}],
  [2,{name:'YUM Chinese and Thai',slug:'yum-chinese-and-thai'}],[3,{name:'The Cracking Kernel - Café & Deli',slug:'the-cracking-kernel-cafe-deli'}],[4,{name:'Avari Lahore',slug:'avari-lahore'}],
  [5,{name:'Baked',slug:'baked'}],[6,{name:'Baked',slug:'baked-2'}],[7,{name:'Cafe Aylanto - Z-Block DHA Lahore',slug:'a'}],[8,{name:'Cafe Aylanto -  Gulberg 3 Lahore',slug:'b'}],
  [9,{name:"Salt'n Pepper Express Lahore",slug:'c'}],[10,{name:"Salt'n Pepper Restaurant Lahore",slug:'d'}],[11,{name:'Pointbreak Cafe',slug:'e'}],[12,{name:'Cafe Aylantos Bakery',slug:'f'}]]);
 const ids=n=>findPlaces(ix,n).map(r=>r.id).sort();
 assert.deepEqual(findPlaces(ix,'Pizza Hut Pakistan'),[{id:'74446',slug:'pizza-hut-pakistan'}]);assert.deepEqual(ids('Pizza Hut Pakistan (campaign)'),['74446']);
 assert.deepEqual(ids("Hardee’s"),['282']);assert.deepEqual(ids('Charles & Keith'),['1']);assert.deepEqual(ids('YUM Chinese & Thai'),['2']);
 assert.deepEqual(ids('The Cracking Kernel - Café & Deli'),['3']);assert.deepEqual(ids('Avari'),['4']);assert.deepEqual(ids('Baked'),['5','6'],'same name: all entries');
 assert.deepEqual(ids('Cafe Aylanto'),['7','8'],'per-branch entries, not "Cafe Aylantos"');assert.deepEqual(ids("Salt'n Pepper"),['10','9']);
 assert.deepEqual(ids('The Point'),[],'"Pointbreak" is not "The Point"');assert.deepEqual(ids('Nowhere Diner'),[]);
 assert.ok(nameKeys('Salt & Pepper').includes('saltandpepper')&&nameKeys('Salt & Pepper').includes('saltpepper'));
});
test('loose matching: a bank that names the place more briefly',()=>{
 const ix=placeIndex([[12,{name:'Fuchsia',slug:'fuchsia'}],[13,{name:'Kababjees',slug:'kababjees'}],[14,{name:'Spice',slug:'spice'}],[15,{name:'Desi Table',slug:'desi-table'}]]);
 assert.deepEqual(findPlaces(ix,'Fuchsia Kitchen').map(r=>r.id),[],'strict: no match');assert.deepEqual(findPlaces(ix,'Fuchsia Kitchen',{loose:true}).map(r=>r.id),['12']);
 assert.deepEqual(findPlaces(ix,'Kababjees Pizza',{loose:true}).map(r=>r.id),['13']);assert.deepEqual(findPlaces(ix,'Desi Table Lahore',{loose:true}).map(r=>r.id),['15']);
 assert.deepEqual(findPlaces(ix,'Spice Bazaar',{loose:true}).map(r=>r.id),[],'a short generic bank name (under 6 letters) is never a stand-in');
 assert.deepEqual(findPlaces(ix,'Fuchsiana',{loose:true}).map(r=>r.id),[],'whole words only');
});
test('days are read from offer titles',()=>{
 assert.deepEqual(parseDays('50% off on Every Monday, Tuesday & Wednesday'),[0,1,2]);assert.deepEqual(parseDays('30% off on Every Monday to Friday'),[0,1,2,3,4]);
 assert.deepEqual(parseDays('20% off on weekends'),[5,6]);assert.deepEqual(parseDays('15% off on Fri - Sun'),[4,5,6]);assert.deepEqual(parseDays('40% off all days'),[]);
 assert.equal(parseDays('30% off on Regular Menu'),null);assert.equal(parseDays('20% off'),null);
 assert.equal(daysKey([]),'all');assert.equal(daysKey([0,1,2,3,4,5,6]),'all');assert.equal(daysKey([2,0]),'0,2');
});
test('app discounts',()=>{assert.equal(appDisc('50%'),50);assert.equal(appDisc('Up to 30 %'),30);assert.equal(appDisc('Buy 1 Get 1'),'bogo');assert.equal(appDisc('PKR 500 off'),null)});
test('banks and portal deals',()=>{
 assert.equal(bankOfProduct('HBL HBL Platinum CreditCard'),'HBL');assert.equal(bankOfProduct('HBL Islamic HBL Islamic World Debitcard'),'HBL Islamic');
 assert.equal(bankOfProduct('MCB Islamic Visa Platinum Debit Card'),'MCB Islamic');assert.equal(bankOfProduct('Nowhere Bank Card'),'');
 const u='https://bop-web.peekaboo.guru/lahore/detail/1/x';
 const o=portalOffers('Bank of Punjab',[{title:'50% off on Every Monday, Tuesday & Wednesday',percentageValue:50,endDate:'2026-12-31T23:59:00',description:'* Max Discount cap PKR 3,000/-\n* Dining only',associations:[{name:'Mastercard World Credit Card'}]},
  {title:'40% off',percentageValue:40,endDate:'2027-01-31T00:00:00',description:'Maximum discount Rs. 2,500 per transaction',associations:[{name:'Mastercard World Debit Card'},{name:'Mastercard Taqwa World Islamic Debit Card'}]},
  {title:'Buy 1 Get 1 Free',percentageValue:0,associations:[{name:'PayPak Debit Card'}]}],u);
 assert.equal(o.length,4);assert.deepEqual(o[0],{bank:'Bank of Punjab',product:'Bank of Punjab Mastercard World Credit Card',disc:50,label:'50%',title:'50% off on Every Monday, Tuesday & Wednesday',until:'2026-12-31',cap:3000,days:[0,1,2],notes:'Dining only',branchIds:[],source:u});
 assert.equal(portalOffers('Askari Bank',[{title:'Up to Rs.10,000/- off on Membership Fee',percentageValue:0,associations:[{name:'X'}]}],u)[0].label,'Up to Rs.10,000/- off');
 assert.equal(o[1].cap,2500);assert.equal(o[2].product,'Bank of Punjab Mastercard Taqwa World Islamic Debit Card');assert.equal(o[3].disc,null);
});

const MAP={'bop-world':'Bank of Punjab Mastercard World Credit Card','hbl-plat':'HBL HBL Platinum CreditCard','askari-sig':'Askari Bank Askari Visa Signature Debit Card'};
const BOP='https://bop-web.peekaboo.guru/lahore/detail/1/x',HBL='https://hbl-web.peekaboo.guru/lahore/detail/1/x',ASK='https://askari-web.peekaboo.guru/lahore/detail/1/x';
const page=(banks)=>{const pg={slug:'x',offers:[],checked:new Set(),bankUrl:{}};for(const [bank,url,deals] of banks){pg.checked.add(bank);pg.bankUrl[bank]=url;pg.offers.push(...portalOffers(bank,deals,url))}return new Map([['x',pg]])};
test('compare: changed discount, changed days, unchanged',()=>{
 const pages=page([['Bank of Punjab',BOP,[{title:'50% off on Every Monday, Tuesday & Wednesday',percentageValue:50,description:'cap PKR 3,000',associations:[{name:'Mastercard World Credit Card'}]}]],['Askari Bank',ASK,[{title:'40% off',percentageValue:40,associations:[{name:'Askari Visa Signature Debit Card'}]}]]]);
 const f=compare([{id:'a',name:'X',card:'bop-world',disc:'50%',days:[1]},{id:'b',name:'X',card:'askari-sig',disc:'30%',days:[]}],MAP,pages);
 assert.deepEqual(f.map(x=>[x.type,x.fields.join('+'),x.offerId,x.url]).sort(),[['changed','days+cap','a',BOP],['changed','disc','b',ASK]],'one finding per offer, with every field that differs');
 assert.deepEqual(f.find(x=>x.offerId==='a').tk.days,[0,1,2]);assert.equal(f.find(x=>x.offerId==='a').tk.cap,3000);assert.equal(f.find(x=>x.offerId==='b').tk.disc,40);assert.equal(f.find(x=>x.offerId==='b').tk.label,'40%');
 assert.equal(compare([{id:'a',name:'X',card:'bop-world',disc:'50%',days:[0,1,2],cap:'PKR 3,000 per transaction'}],MAP,pages).filter(x=>x.type!=='new').length,0,'matching offer (discount, days, cap): no finding');
});
test('compare: no longer listed, and only for banks whose page was read',()=>{
 const pages=page([['Bank of Punjab',BOP,[{title:'15% off',percentageValue:15,associations:[{name:'PayPak Debit Card'}]}]],['HBL',HBL,[]]]);   /* BOP: other cards only; HBL: no deals; Askari: not read */
 const f=compare([{id:'a',name:'X',card:'bop-world',disc:'50%',days:[]},{id:'b',name:'X',card:'hbl-plat',disc:'30%',days:[]},{id:'c',name:'X',card:'askari-sig',disc:'40%',days:[]}],MAP,pages);
 assert.deepEqual(f.map(x=>[x.type,x.card]).sort(),[['missing','bop-world'],['missing','hbl-plat']]);
 assert.deepEqual(f.find(x=>x.card==='bop-world').sameBank,[{card:'PayPak Debit Card',disc:15,label:'15%'}]);assert.deepEqual(f.find(x=>x.card==='hbl-plat').sameBank,[]);
});
test('compare: new offers on your cards, from banks whose page was read',()=>{
 const pages=page([['Askari Bank',ASK,[{title:'40% off',percentageValue:40,associations:[{name:'Askari Visa Signature Debit Card'},{name:'Askari World Credit Card'}]}]]]);
 const f=compare([{id:'a',name:'X',card:'bop-world',disc:'50%',days:[],category:'Café',city:'Gulberg'}],MAP,pages);
 assert.deepEqual(f.map(x=>[x.type,x.card,x.tk.disc,x.url]),[['new','askari-sig',40,ASK]]);assert.deepEqual(f[0].like,{name:'X',category:'Café',city:'Gulberg'});
 assert.equal(f.length,new Set(f.map(x=>x.key)).size);assert.notEqual(fkey({...f[0],tk:{disc:30,days:null}}),f[0].key,'a different bank value gives a new key');
});
test('branch pages that repeat the same deals give one finding',()=>{
 const deal=[{title:'40% off',percentageValue:40,associations:[{name:'Askari Visa Signature Debit Card'}]},{title:'15% off',percentageValue:15,associations:[{name:'Askari Visa Gold Debit Card'}]}];
 const pages=page([['Askari Bank',ASK,[...deal,...deal]]]);
 assert.deepEqual(compare([{id:'a',name:'X',card:'bop-world',disc:'50%',days:[]}],MAP,pages).map(x=>[x.type,x.card,x.tk.disc]),[['new','askari-sig',40]],'one "new", not two');
 const f=compare([{id:'a',name:'X',card:'bop-world',disc:'50%',days:[]},{id:'b',name:'X',card:'askari-sig',disc:'30%',days:[]}],{...MAP,'askari-gold':'Askari Bank Askari Visa Gold Debit Card'},pages);
 assert.deepEqual(f.map(x=>[x.type,x.card]).sort(),[['changed','askari-sig'],['new','askari-gold']]);
});
test('compare: caps, and a bank deal that is not a percentage',()=>{
 assert.equal(capNumber('PKR 3,000 per transaction'),3000);assert.equal(capNumber(''),0);assert.equal(capNumber(undefined),0);
 const pages=page([['Bank of Punjab',BOP,[{title:'50% off',percentageValue:50,description:'Max Discount cap PKR 3,000/-',associations:[{name:'Mastercard World Credit Card'}]}]],
  ['Askari Bank',ASK,[{title:'Up to Rs.10,000/- off on Membership Fee',percentageValue:0,description:'Gym membership',associations:[{name:'Askari Visa Signature Debit Card'}]}]]]);
 const f=compare([{id:'a',name:'X',card:'bop-world',disc:'50%',days:[],cap:'PKR 6,000'},{id:'b',name:'X',card:'bop-world',disc:'50%',days:[],cap:''},{id:'c',name:'X',card:'askari-sig',disc:'Up to 20%',days:[]}],MAP,pages);
 const by=Object.fromEntries(f.map(x=>[x.offerId,x]));
 assert.deepEqual(by.a.fields,['cap']);assert.equal(by.a.tk.cap,3000);assert.deepEqual(by.b.fields,['cap'],'no cap in the app, a cap at the bank');
 assert.deepEqual(by.c.fields,['disc']);assert.equal(by.c.tk.disc,null);assert.equal(by.c.tk.label,'Up to Rs.10,000/- off');assert.equal(by.c.tk.notes,'Gym membership');
 assert.equal(compare([{id:'a',name:'X',card:'bop-world',disc:'50%',days:[],cap:'3000'}],MAP,pages).filter(x=>x.type==='changed').length,0,'same cap, written differently');
});
test('the loader keeps every compared field (a missing cap once flagged 94 false alerts)',()=>{
 const o=appOffer('x',{name:'Ranchers',card:'bop-world',disc:'50%',days:[1],cap:'PKR 6,000 per transaction',category:'Restaurant',city:'Branches: Johar Town',extra:'ignored'});
 assert.deepEqual(o,{id:'x',name:'Ranchers',card:'bop-world',disc:'50%',days:[1],cap:'PKR 6,000 per transaction',category:'Restaurant',city:'Branches: Johar Town',notes:''});
 assert.deepEqual(appOffer('y',{name:'A'}),{id:'y',name:'A',card:'bop-world',disc:'',days:[],cap:'',category:'',city:'',notes:''});
 const pages=page([['Bank of Punjab',BOP,[{title:'50% off',percentageValue:50,description:'Max Discount cap PKR 6,000/-',associations:[{name:'Mastercard World Credit Card'}]}]]]);
 assert.equal(compare([appOffer('a',{name:'X',card:'bop-world',disc:'50%',cap:'PKR 6,000 per transaction'})],MAP,pages).filter(x=>x.type==='changed').length,0,'a matching cap through the loader gives no finding');
});
test('an added offer lists the bank\'s branches for that deal, keeping the app\'s cleaned addresses',()=>{
 const bank=[{name:'DHA Phase 4 Lahore Branch',address:'Plot 5 messy, DHA'},{name:'Gulberg Lahore Branch',address:'Bank street, Gulberg'}];
 assert.equal(branchesText(bank,''),'Branches: DHA Phase 4 Lahore Branch (Plot 5 messy, DHA); Gulberg Lahore Branch (Bank street, Gulberg)');
 assert.equal(branchesText(bank,'Branches: DHA Phase 4 Lahore Branch (Main Blvd, cleaned by hand); Liberty (not on this deal)'),'Branches: DHA Phase 4 Lahore Branch (Main Blvd, cleaned by hand); Gulberg Lahore Branch (Bank street, Gulberg)','same branch → the app\'s text; a branch the deal does not cover is never added');
 assert.equal(branchesText([],'Branches: Liberty'),'');assert.equal(branchText({name:'A;(B)',address:'C (D)'}),'A B (C D)');
 const o=portalOffers('Bank of Punjab',[{title:'30%',percentageValue:30,targetBranches:{'11':'A','12':'B'},associations:[{name:'Mastercard World Credit Card'}]}],'u');
 assert.deepEqual(o[0].branchIds,['11','12']);assert.deepEqual(portalOffers('Bank of Punjab',[{title:'30%',percentageValue:30,associations:[{name:'X'}]}],'u')[0].branchIds,[]);
});
test('logo/info keys and Instagram handles',()=>{
 assert.equal(infoKey("Hardee's"),'hardees');assert.equal(infoKey('Hardee’s'),'hardees');assert.equal(infoKey('Grazers Cafe (campaign)'),'grazerscafe');assert.equal(infoKey('Sugar & Dough - Defence Raya'),'sugaranddoughdefenceraya'.replace('and',''));
 assert.equal(instagramHandle('https://instagram.com/LegendsArena.pk'),'LegendsArena.pk');assert.equal(instagramHandle('https://www.instagram.com/fedex/'),'fedex');assert.equal(instagramHandle('https://instagram.com/fedex?igshid=1'),'fedex');assert.equal(instagramHandle('@moccacoffee.gulberg'),'moccacoffee.gulberg');
 for(const bad of ['','https://instagram.com/p/ABC123/','https://instagram.com/reel/x','https://instagram.com/explore/tags/food','https://example.com/fedex','javascript:alert(1)','https://instagram.com/a b','https://instagram.com/'+'x'.repeat(40)])assert.equal(instagramHandle(bad),'',bad);
});
test('a chain whose branches have their own days: each of your offers is compared with its best-matching bank deal',()=>{
 const pages=page([['Bank of Punjab',BOP,[{title:'50% off on Every Friday & Saturday',percentageValue:50,description:'Max Discount cap PKR 6,000/-',associations:[{name:'Mastercard World Credit Card'}]},{title:'50% off on Every Friday',percentageValue:50,description:'Max Discount cap PKR 6,000/-',associations:[{name:'Mastercard World Credit Card'}]}]]]);
 const mine=[{id:'a',name:'X',card:'bop-world',disc:'50%',days:[4,5],cap:'PKR 6,000'},{id:'b',name:'X',card:'bop-world',disc:'50%',days:[4],cap:'PKR 6,000'}];
 assert.equal(compare(mine,MAP,pages).filter(x=>x.type==='changed').length,0,'both offers match one of the bank deals');
 const f=compare([{id:'c',name:'X',card:'bop-world',disc:'50%',days:[1],cap:'PKR 6,000'}],MAP,pages).filter(x=>x.type==='changed');assert.equal(f.length,1,'a day that no bank deal has is still reported');
});
test('an outlet of a place the app already covers is not "new"',()=>{
 const map={'mcb-plat':'MCB Islamic Visa Platinum Debit Card','bop-world':'Bank of Punjab Mastercard World Credit Card'};
 const mk=(slug,name,disc)=>[placeKey(name),{slug,offers:portalOffers('MCB Islamic',[{title:disc+'% off',percentageValue:disc,associations:[{name:'Visa Platinum Debit Card'}]}],'u'),checked:new Set(['MCB Islamic']),bankUrl:{'MCB Islamic':'u'}}];
 const pages=new Map([mk('roof','The Roof - Defence Raya Golf & Country Club',40),mk('rl','Red Lotus - Four Points by Sheraton',20),mk('big','Big Roof - Defence Raya Golf & Country Club',60),mk('sesame','Sesame - Breakfast, Brunch & Coffee',25)]);
 const mine=[{id:'p',name:'Defence Raya Golf & Country Club',card:'mcb-plat',disc:'40%',days:[]},{id:'f',name:'Four Points by Sheraton Lahore',card:'mcb-plat',disc:'Up to 50%',days:[]},
  {id:'r',name:'The Roof - Defence Raya Golf & Country Club',card:'bop-world',disc:'10%',days:[]},{id:'b',name:'Big Roof - Defence Raya Golf & Country Club',card:'bop-world',disc:'10%',days:[]},
  {id:'l',name:'Red Lotus - Four Points by Sheraton',card:'bop-world',disc:'10%',days:[]},{id:'s',name:'Sesame - Breakfast, Brunch & Coffee',card:'bop-world',disc:'10%',days:[]}];
 const f=compare(mine,map,pages).filter(x=>x.type==='new').map(x=>x.name+' / '+x.tk.disc);
 assert.deepEqual(f.sort(),['Big Roof - Defence Raya Golf & Country Club / 60','Sesame - Breakfast, Brunch & Coffee / 25'],'covered outlets (equal or lower discount than the parent offer) are skipped; a higher discount, or no parent offer, is still reported');
});
test('Buy 1 Get 1 matches a B1G1 or 50% deal',()=>{
 const pages=page([['Bank of Punjab',BOP,[{title:'Buy 1 Get 1 Free',percentageValue:0,associations:[{name:'Mastercard World Credit Card'}]}]]]);
 assert.equal(compare([{id:'x',name:'X',card:'bop-world',disc:'Buy 1 Get 1',days:[]}],MAP,pages).length,0);
});
test('import: categories from portal tags, and clean terms',()=>{
 assert.equal(category(['Bakery','Cakes','Dine-in']),'Bakery');assert.equal(category(['Coffee','Tea']),'Café');assert.equal(category(['Coffee','Burgers']),'Restaurant');
 assert.equal(category(['Hotels','Buffet']),'Hotel');assert.equal(category(['Labs']),'Health');assert.equal(category(['Footwear','Bags']),'Retail');assert.equal(category(['Airline']),'Travel');assert.equal(category([]),'Other');
 assert.equal(terms('* Payment shall be made through Meezan Bank Debit Card\n* Maximum Four discounted transaction allowed per card per month. (No Daily Limit)\n* This offer is not valid in conjunction with any other promotions and discount program.\n* Discount will not be applicable on govt. taxes (like GST etc.)\n* Max discount cap Rs. 2,500\n* Meezan Bank reserves the right to discontinue'),
  'Maximum Four discounted transaction allowed per card per month, (No Daily Limit); Not combinable with other offers; Discount will not be applicable on govt taxes (like GST etc)');
});
test('import: category from the name and terms when tags don\'t say; online deals',()=>{
 assert.equal(categoryFromText('The Toast Cafe',''),'Café');assert.equal(categoryFromText('Shandur Grill',''),'Restaurant');assert.equal(categoryFromText('Mad Max','Discount is applicable on Regular Menu'),'Restaurant');
 assert.equal(categoryFromText('Millennium Hotels and Resorts','Stay 3 nights'),'Hotel');assert.equal(categoryFromText('Trip.com','Use Promo Code'),'Travel');assert.equal(categoryFromText('Salin Care','International Consultation'),'Health');
 assert.equal(categoryFromText('Lafanzo','Offer valid online only; Please visit https://www.lafanzo.com'),'Retail');assert.equal(categoryFromText('DynamicNord Pakistan','25% off'),'Other');
 assert.ok(isOnline('Lafanzo','Offer valid online only'));assert.ok(isOnline('Booking.com',''));assert.ok(!isOnline('Emirates','Valid at sales offices'));
});

test('scopeOf: what a deal title says the offer applies to',()=>{
 assert.equal(scopeOf('FLAT 50% off on Room Rack Rates'),'Room Rack Rates');
 assert.equal(scopeOf('25% off on Restaurants'),'Restaurants');
 assert.equal(scopeOf('Up to Rs.10,000/- off on Membership Fee'),'Membership Fee');
 assert.equal(scopeOf('Buy 1 Get 1 Free on Pizzas'),'Pizzas');
 assert.equal(scopeOf('20% off on Dine-in on Every Tuesday & Thursday'),'Dine-in');   /* days are not a scope */
 for(const t of ['50% off on Every Monday, Tuesday & Wednesday','40% off Everyday','15% off on Monday to Thursday','25% off on Every Monday to Friday.','30% off on Total Bill','30% off on All Services','Get 20% off at Outplay','20% off (Saudia Arabia)','',null])assert.equal(scopeOf(t),'',String(t));
});
test('withScope: scope first, never twice, never when the notes already say it',()=>{
 assert.equal(withScope('Not combinable with other offers','Restaurants'),'Applies to Restaurants; Not combinable with other offers');
 assert.equal(withScope('','Restaurants'),'Applies to Restaurants');
 assert.equal(withScope('Applies to Restaurants; x','Restaurants'),'Applies to Restaurants; x');
 assert.equal(withScope('Valid on Gym only','Gym'),'Valid on Gym only');
 assert.equal(withScope('x',''),'x');
});
test('scopes: matches by card and discount, never guesses',()=>{
 const T=(title,disc,extra={})=>({product:'Meezan Bank World',title,disc,days:null,cap:null,...extra});
 const pages=new Map([['royalswiss',{slug:'r',checked:new Set(['Meezan Bank']),offers:[T('FLAT 50% off on Room Rack Rates',50),T('25% off on Restaurants',25,{cap:3000}),T('FLAT 20% off on Other Services',20)]}],
  ['twin',{slug:'t',checked:new Set(['Meezan Bank']),offers:[T('20% off on Lunch',20),T('20% off on Dinner',20)]}],
  ['unread',{slug:'u',checked:new Set(),offers:[T('20% off on Lunch',20)]}]]);
 const o=(id,name,disc,extra={})=>({id,name,card:'c',disc,days:[],cap:'',...extra});
 const r=scopes([o('a','Royal Swiss','50%'),o('b','Royal Swiss','25%',{cap:'PKR 3,000'}),o('c','Royal Swiss','30%'),o('d','Twin','20%'),o('e','Unread','20%')],{c:'Meezan Bank World'},pages);
 assert.deepEqual(r,{a:'Room Rack Rates',b:'Restaurants'});   /* c: no deal at 30%; d: two equal deals disagree; e: the bank's page was not read */
});
