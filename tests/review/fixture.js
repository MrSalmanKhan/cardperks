// A small, fully known world for the review sheet. Today = Tue 15 Dec 2026 (the harness clock).
const BU='https://bop-web.peekaboo.guru/lahore/detail/1/x',AU='https://askari-web.peekaboo.guru/lahore/detail/1/x',HU='https://hbl-web.peekaboo.guru/lahore/detail/1/x';
const offers={
 o1:{name:'Ranchers',category:'Restaurant',disc:'50%',days:[],cap:'PKR 6,000',city:'Branches: Johar Town (Main Blvd)',card:'bop-world'},
 o2:{name:'Tim Hortons',category:'Café',disc:'20%',days:[],cap:'',city:'Branches: Gulberg (MM Alam)',card:'bop-world'},
 o3:{name:'Shapes Active LifeStyle',category:'Sports',disc:'Up to 20%',days:[],cap:'',city:'Branches: DHA (Phase 5)',card:'askari-sig'},
 o4:{name:'Speed Sports',category:'Sports',disc:'45%',days:[1],cap:'PKR 3,000',city:'Branches: Liberty',card:'bop-world',notes:'Old note'},
 o5:{name:"Burger O'Clock",category:'Restaurant',disc:'40%',days:[4],cap:'',city:'Branches: Gulberg',card:'bop-world'},
 o6:{name:'Mocca',category:'Café',disc:'10%',days:[0,1,2,3,4],cap:'',city:'Branches: Gulberg 3',card:'bop-world'},
 o7:{name:'Dumpukht',category:'Restaurant',disc:'50%',days:[2],cap:'PKR 6,000',city:'Branches: DHA Phase 4 (Main Blvd, cleaned by hand)',card:'bop-world'},
 o8:{name:'Liberty Books',category:'Retail',disc:'15%',days:[],cap:'',city:'Branches: Liberty Market',card:'bop-world'},
 o9:{name:'Cafe Latte',category:'Café',disc:'40%',days:[],cap:'',city:'Branches: Gulberg',card:'askari-sig'},
};
const cards={'bop-world':{name:'BOP Mastercard World Credit Card',short:'BOP World',bank:'BOP',kind:'Credit',order:0},'askari-sig':{name:'Askari Visa Signature Debit Card',short:'Askari Signature',bank:'Askari Bank',kind:'Debit',order:1},'hbl-plat':{name:'HBL Platinum Credit Card',short:'HBL Platinum',bank:'HBL',kind:'Credit',order:2}};
const F=[
 {key:'c1',type:'changed',field:'disc',fields:['disc','days','cap'],offerId:'o1',card:'bop-world',name:'Ranchers',place:'ranchers',url:BU,via:'bank',tk:{disc:40,label:'40%',days:[1],cap:5000,title:'40% off on Every Tuesday',notes:'',source:BU}},
 {key:'c2',type:'changed',field:'days',fields:['days'],offerId:'o2',card:'bop-world',name:'Tim Hortons',place:'tim',url:BU,via:'bank',tk:{disc:20,label:'20%',days:[0,1,2,3,4],cap:null,title:'20% off on Every Monday to Friday',notes:'',source:BU}},
 {key:'c3',type:'changed',field:'disc',fields:['disc'],offerId:'o3',card:'askari-sig',name:'Shapes Active LifeStyle',place:'shapes',url:AU,via:'bank',tk:{disc:null,label:'Up to Rs.10,000/- off',days:null,cap:null,title:'Up to Rs.10,000/- off on Membership Fee',notes:'Gym',source:AU}},
 {key:'m1',type:'missing',offerId:'o4',card:'bop-world',name:'Speed Sports',place:'speed',url:BU,via:'bank',bank:'Bank of Punjab',sameBank:[]},
 {key:'m2',type:'missing',offerId:'o5',card:'bop-world',name:"Burger O'Clock",place:'burger',url:BU,via:'bank',bank:'Bank of Punjab',sameBank:[{card:'PayPak Debit Card',disc:15,label:'15%'}]},
 {key:'m3',type:'missing',offerId:'o6',card:'bop-world',name:'Mocca',place:'mocca',url:BU,via:'bank',bank:'Bank of Punjab',sameBank:[]},
 {key:'n1',type:'new',card:'hbl-plat',name:'Dumpukht',place:'dumpukht',url:HU,via:'bank',tk:{disc:30,label:'30%',days:null,cap:5000,title:'30% off',notes:'Not combinable with other offers',branches:'Branches: DHA Phase 4 (Main Blvd, cleaned by hand); Gulberg Lahore Branch (Bank street address)',branchesKnown:true,source:HU},like:{name:'Dumpukht',category:'Restaurant',city:'Branches: DHA Phase 4 (Main Blvd, cleaned by hand)'}},
 {key:'n2',type:'new',card:'askari-sig',name:'Liberty Books',place:'liberty',url:AU,via:'bank',tk:{disc:40,label:'40%',days:[],cap:null,title:'40% off',notes:'',branches:'',branchesKnown:true,source:AU},like:{name:'Liberty Books',category:'Retail',city:'Branches: Liberty Market'}},
];
exports.seed=(extra={})=>({meta:{editors:{emails:['editor@x.com']}},cards,discounts:JSON.parse(JSON.stringify(offers)),freshness:{report:Object.assign({checkedAt:'2026-12-15T02:00:00Z',source:'bank-portals',city:'Lahore',placesChecked:300,pages:{read:500},findings:JSON.parse(JSON.stringify(F))},extra.report||{}),dismissed:{ids:[]}}});
exports.F=F;exports.offers=offers;
