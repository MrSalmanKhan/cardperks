// Unit tests for the freshness watcher helpers:  node --test   (in this folder)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PORTALS,bankOfProduct,portalRef,portalOffers,sourceCity,norm,robotsRules,robotsAllows,sitemapSlugs,slugIndex,findSlug,parseDays,daysKey,appDisc,parsePlace,compare,fkey} from './lib.mjs';

test('robots.txt rules are respected',()=>{
 const r=robotsRules('User-Agent: *\nAllow: /\nDisallow: /api/\nDisallow: /place/*?\nDisallow: /places\n\nUser-agent: other\nDisallow: /');
 assert.ok(robotsAllows(r,'/place/ranchers'));assert.ok(robotsAllows(r,'/sitemap.xml'));
 assert.ok(!robotsAllows(r,'/place/ranchers?city=Lahore'));assert.ok(!robotsAllows(r,'/api/x'));assert.ok(!robotsAllows(r,'/places'));
});
test('merchant names find their Takhfif place',()=>{
 const idx=slugIndex(sitemapSlugs('<loc>https://takhfif.app/place/pizza-hut-pakistan</loc><loc>https://takhfif.app/place/pizza-hut</loc><loc>https://takhfif.app/place/hardee-s</loc><loc>https://takhfif.app/place/avari-lahore</loc><loc>https://takhfif.app/place/grazers-cafe-lahore</loc><loc>https://takhfif.app/place/charles-keith</loc><loc>https://takhfif.app/place/yum-chinese-and-thai</loc><loc>https://takhfif.app/place/the-cracking-kernel-caf-deli</loc><loc>https://takhfif.app/city/lahore</loc>'));
 assert.equal(findSlug(idx,'Pizza Hut Pakistan'),'pizza-hut-pakistan');assert.equal(findSlug(idx,"Hardee's"),'hardee-s');
 assert.equal(findSlug(idx,'Avari Lahore'),'avari-lahore');assert.equal(findSlug(idx,'Avari'),'avari-lahore');
 assert.equal(findSlug(idx,'Grazers Cafe (campaign)'),'grazers-cafe-lahore');
 assert.equal(findSlug(idx,'Charles & Keith'),'charles-keith','& dropped');assert.equal(findSlug(idx,'YUM Chinese & Thai'),'yum-chinese-and-thai','& as and');
 assert.equal(findSlug(idx,'The Cracking Kernel - Café & Deli'),'the-cracking-kernel-caf-deli');assert.equal(findSlug(idx,'Nowhere Diner'),null);
});
test('days are read from offer titles',()=>{
 assert.deepEqual(parseDays('50% off on Every Monday, Tuesday & Wednesday'),[0,1,2]);
 assert.deepEqual(parseDays('30% off on Every Monday to Friday'),[0,1,2,3,4]);
 assert.deepEqual(parseDays('20% off on weekends'),[5,6]);assert.deepEqual(parseDays('15% off on Fri - Sun'),[4,5,6]);
 assert.deepEqual(parseDays('40% off all days'),[]);assert.equal(parseDays('30% off on Regular Menu'),null);assert.equal(parseDays('20% off'),null);
 assert.equal(daysKey([]),'all');assert.equal(daysKey([0,1,2,3,4,5,6]),'all');assert.equal(daysKey([2,0]),'0,2');
});
test('app discounts',()=>{assert.equal(appDisc('50%'),50);assert.equal(appDisc('Up to 30 %'),30);assert.equal(appDisc('Buy 1 Get 1'),'bogo');assert.equal(appDisc('PKR 500 off'),null)});

const page=(offers,rows=[],city='Lahore')=>`<html><title>Place: Up to 50% Off with 3 Bank Cards in ${city} | Takhfif</title><script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@graph':[{'@type':'LocalBusiness',name:'Pizza Hut Pakistan',address:{addressLocality:'Lahore'},offers:offers.map(([bank,card,d,until])=>({'@type':'Offer',description:`${d}% off with ${bank} ${card}`,discount:d,validThrough:until,offeredBy:{name:bank}}))}]})}</script>`
 +`<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify({sections:[...new Set(rows.map(r=>r[4]||'Bank of Punjab'))].map(bank=>({bankName:bank,bankTop:50,bankSourceUrl:'https://bank.example/'+norm(bank),sharedTcLines:['x'],cards:rows.filter(r=>(r[4]||'Bank of Punjab')===bank).map(([card,d,title,cap])=>({id:'x',card_name:card,discount_percent:d,offer_title:title,cap_amount_pkr:cap,min_spend_pkr:null}))}))}))}])</script></html>`;
test('place pages: offers, days and caps',()=>{
 const p=parsePlace(page([['Bank of Punjab','Mastercard World Credit Card',50,'2026-12-31'],['Askari Bank','Askari World Credit Card',30,'2027-03-31']],[['Mastercard World Credit Card',50,'50% off on Every Monday, Tuesday & Wednesday',3000]]));
 assert.equal(p.locality,'Lahore');assert.equal(p.city,'Lahore');assert.equal(p.offers.length,2);
 assert.equal(parsePlace(page([],[],'Rawalpindi')).city,'Rawalpindi');assert.equal(parsePlace(page([],[],'Dera Ghazi Khan')).city,'Dera Ghazi Khan');assert.equal(parsePlace('<title>x</title>').city,'');
 assert.deepEqual(p.offers[0],{bank:'Bank of Punjab',product:'Bank of Punjab Mastercard World Credit Card',disc:50,until:'2026-12-31',title:'50% off on Every Monday, Tuesday & Wednesday',cap:3000,days:[0,1,2],source:'https://bank.example/bankofpunjab'});
 assert.equal(p.offers[1].days,null);assert.equal(parsePlace('<html>nothing</html>').offers.length,0);
});
test('card rows are matched by bank as well as card name',()=>{
 const p=parsePlace(page([['Bank of Punjab','Mastercard World Credit Card',50,''],['Other Bank','Mastercard World Credit Card',50,'']],[['Mastercard World Credit Card',50,'50% off on weekends',1000,'Other Bank'],['Mastercard World Credit Card',50,'50% off on Every Monday',3000,'Bank of Punjab']]));
 assert.deepEqual(p.offers.map(o=>[o.bank,o.cap,o.days]),[['Bank of Punjab',3000,[0]],['Other Bank',1000,[5,6]]]);
});
test('compare: changed, days, missing, new and unchanged',()=>{
 const cardMap={'bop-world':'Bank of Punjab Mastercard World Credit Card','askari-sig':'Askari Bank Askari Visa Signature Debit Card','hbl-plat':'HBL HBL Platinum CreditCard'};
 const pages=new Map([['pizzahut',{slug:'pizza-hut-pakistan',url:'u1',offers:parsePlace(page([['Bank of Punjab','Mastercard World Credit Card',50,''],['Askari Bank','Askari Visa Signature Debit Card',30,'']],[['Mastercard World Credit Card',50,'50% off on Every Monday, Tuesday & Wednesday',3000]])).offers}],
  ['timhortons',{slug:'tim-hortons',url:'u2',offers:parsePlace(page([['Askari Bank','Askari World Credit Card',30,'']])).offers}]]);
 const mine=[{id:'a',name:'Pizza Hut Pakistan',card:'bop-world',disc:'50%',days:[1],category:'Restaurant',city:'Gulberg'},   /* same %, days differ */
  {id:'b',name:'Pizza Hut',card:'askari-sig',disc:'20%',days:[]},                                                                 /* % changed */
  {id:'c',name:'Tim Hortons',card:'bop-world',disc:'20%',days:[]},                                                                 /* not listed for this card */
  {id:'d',name:'Pizza Hut Pakistan',card:'unmapped-card',disc:'10%',days:[]}];                                                     /* card not mapped: ignored */
 const f=compare(mine,cardMap,pages),by=t=>f.filter(x=>x.type+(x.field?':'+x.field:'')===t);
 assert.equal(by('changed:days').length,1);assert.deepEqual(by('changed:days')[0].tk.days,[0,1,2]);assert.equal(by('changed:days')[0].tk.cap,3000);
 assert.equal(by('changed:disc').length,1);assert.equal(by('changed:disc')[0].offerId,'b');assert.equal(by('changed:disc')[0].tk.disc,30);
 assert.equal(by('missing').length,1);assert.equal(by('missing')[0].offerId,'c');
 assert.equal(by('missing')[0].bank,'','Tim Hortons has no Bank of Punjab offers');
 assert.equal(by('new').length,0,'HBL Platinum is not offered at Pizza Hut');
 const f2=compare([{id:'a',name:'Pizza Hut Pakistan',card:'bop-world',disc:'50%',days:[0,1,2],category:'Restaurant',city:'Gulberg'}],cardMap,pages);
 assert.equal(f2.length,1);assert.equal(f2[0].type,'new');assert.equal(f2[0].card,'askari-sig');assert.equal(f2[0].like.city,'Gulberg');
 assert.equal(f.length,new Set(f.map(x=>x.key)).size,'keys are unique');
 assert.notEqual(fkey({...by('changed:disc')[0],tk:{disc:25,days:null}}),by('changed:disc')[0].key,'a new Takhfif value gives a new key');
});
test('no longer listed: shows which cards of the same bank Takhfif lists',()=>{
 const pages=new Map([['burgeroclock',{slug:'burger-o-clock',url:'u',offers:[{bank:'Bank of Punjab',product:'Bank of Punjab PayPak Debit Card',disc:15,title:'15% off',days:null},{bank:'HBL Islamic',product:'HBL Islamic HBL Islamic World Debitcard',disc:20,title:'',days:null}]}]]);
 const f=compare([{id:'x',name:"Burger O'Clock",card:'bop-world',disc:'40%',days:[4]},{id:'y',name:"Burger O'Clock",card:'hbl-debit',disc:'10%',days:[]}],{'bop-world':'Bank of Punjab Mastercard World Credit Card','hbl-debit':'HBL HBL DebitCard'},pages);
 const m=Object.fromEntries(f.filter(x=>x.type==='missing').map(x=>[x.card,x]));
 assert.equal(m['bop-world'].bank,'Bank of Punjab');assert.deepEqual(m['bop-world'].sameBank,[{card:'PayPak Debit Card',disc:15}]);
 assert.equal(m['hbl-debit'].bank,'','HBL Islamic is not HBL');assert.deepEqual(m['hbl-debit'].sameBank,[]);
});
test('offers whose bank link is for another city give no findings',()=>{
 assert.equal(sourceCity('https://bop-web.peekaboo.guru/islamabad/detail/11566/asian-wok'),'islamabad');assert.equal(sourceCity('https://soneri.vouch365.xyz/Lahore/28%2C%2045/carddeal/527/-off'),'lahore');assert.equal(sourceCity('https://bank.example/deals'),'');assert.equal(sourceCity('not a url'),'');
 const map={'bop-world':'Bank of Punjab Mastercard World Credit Card','askari-sig':'Askari Bank Askari Visa Signature Debit Card'};
 const pages=new Map([['asianwok',{slug:'asian-wok',url:'u',offers:[
  {bank:'Bank of Punjab',product:'Bank of Punjab Mastercard World Credit Card',disc:50,title:'',days:null,source:'https://bop-web.peekaboo.guru/islamabad/detail/1/x'},
  {bank:'Askari Bank',product:'Askari Bank Askari World Credit Card',disc:30,title:'',days:null,source:'https://askari-web.peekaboo.guru/islamabad/detail/1/x'},
  {bank:'Askari Bank',product:'Askari Bank Askari Visa Signature Debit Card',disc:30,title:'',days:null,source:'https://askari-web.peekaboo.guru/islamabad/detail/1/x'}]}]]);
 assert.equal(compare([{id:'a',name:'Asian Wok',card:'bop-world',disc:'20%',days:[]}],map,pages).length,0,'no "changed", no "new" from Islamabad');
 const lahore=new Map([['asianwok',{...pages.get('asianwok'),offers:pages.get('asianwok').offers.map(o=>({...o,source:o.source.replace('islamabad','lahore')}))}]]);
 assert.deepEqual(compare([{id:'a',name:'Asian Wok',card:'bop-world',disc:'20%',days:[]}],map,lahore).map(f=>f.type).sort(),['changed','new']);
});
test('portal: ids from Takhfif links, banks, offers from deals',()=>{
 const html='<a href="https://bop-web.peekaboo.guru/islamabad/detail/11566/asian-wok">x</a> "bankSourceUrl":"https:\\/\\/askari-web.peekaboo.guru\\/lahore\\/detail\\/11566\\/asian-wok" https://soneri.vouch365.xyz/Lahore/1/carddeal';
 assert.deepEqual(portalRef(html),{id:'11566',slug:'asian-wok',banks:['Bank of Punjab','Askari Bank']});assert.equal(portalRef('<html></html>'),null);
 assert.equal(bankOfProduct('HBL HBL Platinum CreditCard'),'HBL');assert.equal(bankOfProduct('HBL Islamic HBL Islamic World Debitcard'),'HBL Islamic');assert.equal(bankOfProduct('MCB Islamic Visa Platinum Debit Card'),'MCB Islamic');assert.equal(bankOfProduct('Nowhere Bank Card'),'');
 const deals=[{dealId:1,title:'50% off on Every Monday, Tuesday & Wednesday',percentageValue:50,endDate:'2026-12-31T23:59:00',description:'* Max Discount cap PKR 3,000/-\n* Dining only',associations:[{name:'Mastercard World Credit Card'}]},
  {dealId:2,title:'40% off',percentageValue:40,endDate:'2027-01-31T00:00:00',description:'Maximum discount Rs. 2,500 per transaction',associations:[{name:'Mastercard World Debit Card'},{name:'Mastercard Taqwa World Islamic Debit Card'}]},
  {dealId:3,title:'Buy 1 Get 1 Free',percentageValue:0,endDate:'',description:'',associations:[{name:'PayPak Debit Card'}]}];
 const o=portalOffers('Bank of Punjab',deals,'https://bop-web.peekaboo.guru/lahore/detail/1/x');
 assert.equal(o.length,4);assert.deepEqual(o[0],{bank:'Bank of Punjab',product:'Bank of Punjab Mastercard World Credit Card',disc:50,title:'50% off on Every Monday, Tuesday & Wednesday',until:'2026-12-31',cap:3000,days:[0,1,2],source:'https://bop-web.peekaboo.guru/lahore/detail/1/x'});
 assert.equal(o[1].cap,2500);assert.equal(o[2].product,'Bank of Punjab Mastercard Taqwa World Islamic Debit Card');assert.equal(o[3].disc,null);
});
test('portal mode: findings only for banks whose page was read',()=>{
 const map={'bop-world':'Bank of Punjab Mastercard World Credit Card','hbl-plat':'HBL HBL Platinum CreditCard','askari-sig':'Askari Bank Askari Visa Signature Debit Card'};
 const bopUrl='https://bop-web.peekaboo.guru/lahore/detail/1/x',hblUrl='https://hbl-web.peekaboo.guru/lahore/detail/1/x';
 const offers=portalOffers('Bank of Punjab',[{title:'15% off',percentageValue:15,associations:[{name:'PayPak Debit Card'}]}],bopUrl);   /* BOP lists only PayPak; HBL lists nothing */
 const pages=new Map([['x',{slug:'x',url:'https://takhfif.app/place/x',offers,checked:new Set(['Bank of Punjab','HBL']),bankUrl:{'Bank of Punjab':bopUrl,'HBL':hblUrl}}]]);
 const mine=[{id:'a',name:'X',card:'bop-world',disc:'50%',days:[]},{id:'b',name:'X',card:'hbl-plat',disc:'30%',days:[]},{id:'c',name:'X',card:'askari-sig',disc:'40%',days:[]}];
 const f=compare(mine,map,pages);
 assert.deepEqual(f.map(x=>[x.type,x.card,x.via,x.url]).sort(),[['missing','bop-world','bank',bopUrl],['missing','hbl-plat','bank',hblUrl]],'Askari was not checked: no finding');
 assert.deepEqual(f.find(x=>x.card==='bop-world').sameBank,[{card:'PayPak Debit Card',disc:15}]);assert.deepEqual(f.find(x=>x.card==='hbl-plat').sameBank,[]);
 const pages2=new Map([['x',{...pages.get('x'),offers:portalOffers('Askari Bank',[{title:'40% off',percentageValue:40,associations:[{name:'Askari Visa Signature Debit Card'}]}],'u'),checked:new Set(['Askari Bank'])}]]);
 assert.deepEqual(compare([{id:'a',name:'X',card:'bop-world',disc:'50%',days:[]}],map,pages2).map(x=>[x.type,x.card]),[['new','askari-sig']],'new only for the checked bank');
});
test('Buy 1 Get 1 counts as matching a 50% or B1G1 offer',()=>{
 const pages=new Map([['pizzamax',{slug:'pizza-max',url:'u',offers:[{product:'Bank of Punjab Mastercard World Credit Card',disc:50,title:'Buy 1 Get 1 Free',days:null}]}]]);
 assert.equal(compare([{id:'x',name:'Pizza Max',card:'bop-world',disc:'Buy 1 Get 1',days:[]}],{'bop-world':'Bank of Punjab Mastercard World Credit Card'},pages).length,0);
});
