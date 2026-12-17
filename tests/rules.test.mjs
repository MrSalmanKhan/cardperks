// Tests for ../firestore.rules, run against the Firestore emulator:  cd tests && npm install && npm test   (needs Java)
import {test,before,after,beforeEach} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,serverTimestamp,increment} from 'firebase/firestore';

let env;
const ED={email:'editor@example.com',email_verified:true},ED2={email:'other.editor@example.com',email_verified:true},VIEW={email:'viewer@example.com',email_verified:true};
const db=(uid,tok)=>uid?env.authenticatedContext(uid,tok).firestore():env.unauthenticatedContext().firestore();
const offer={name:'Ranchers',disc:'50%',days:[1],card:'bop-world'};

before(async()=>{env=await initializeTestEnvironment({projectId:'demo-cardperks',firestore:{rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}})});
after(async()=>{await env.cleanup()});
beforeEach(async()=>{await env.clearFirestore();await env.withSecurityRulesDisabled(async c=>{const f=c.firestore();
 await setDoc(doc(f,'meta/editors'),{emails:['editor@example.com','other.editor@example.com']});
 await setDoc(doc(f,'meta/owner'),{uid:'own'});
 await setDoc(doc(f,'discounts/d1'),offer);
 await setDoc(doc(f,'wallets/legacy'),{name:'Salman',cards:['bop-world']});
 await setDoc(doc(f,'wallets/mine'),{name:'Family',cards:[],owner:'ed'})})});

test('signed-out users cannot read anything',async()=>{
 for(const p of ['discounts/d1','wallets/legacy','meta/editors'])await assertFails(getDoc(doc(db(),p)))});
test('any signed-in user can read',async()=>{await assertSucceeds(getDoc(doc(db('v',VIEW),'discounts/d1')))});
test('viewers cannot write',async()=>{const f=db('v',VIEW);
 await assertFails(setDoc(doc(f,'discounts/x'),offer));await assertFails(deleteDoc(doc(f,'discounts/d1')));
 await assertFails(setDoc(doc(f,'cards/c'),{name:'X'}));await assertFails(setDoc(doc(f,'users/v'),{name:'V'}))});
test('editors can add, edit and delete offers',async()=>{const f=db('ed',ED);
 await assertSucceeds(setDoc(doc(f,'discounts/x'),offer));await assertSucceeds(setDoc(doc(f,'discounts/d1'),{disc:'40%'},{merge:true}));
 await assertSucceeds(deleteDoc(doc(f,'discounts/d1')))});
test('editor email is matched case-insensitively',async()=>{await assertSucceeds(setDoc(doc(db('ed',{email:'Editor@Example.com',email_verified:true}),'discounts/x'),offer))});
test('unverified email is not an editor',async()=>{await assertFails(setDoc(doc(db('ed',{email:'editor@example.com',email_verified:false}),'discounts/x'),offer))});
test('blank or spaces-only name or discount is refused',async()=>{const f=db('ed',ED);
 await assertFails(setDoc(doc(f,'discounts/x'),{...offer,name:'   '}));await assertFails(setDoc(doc(f,'discounts/x'),{...offer,disc:''}));
 await assertFails(setDoc(doc(f,'discounts/x'),{disc:'10%'}))});
test('only editors can read the editor list',async()=>{await assertFails(getDoc(doc(db('v',VIEW),'meta/editors')));await assertSucceeds(getDoc(doc(db('ed',ED),'meta/editors')))});
test('visits: people record their own visit, the owner alone reads them all',async()=>{
 const v=db('v',VIEW),mine=doc(v,'visits/v');
 await assertSucceeds(setDoc(mine,{name:'Vi Ewer',first:serverTimestamp(),last:serverTimestamp(),count:1,device:'Android'}));
 await assertSucceeds(getDoc(mine));
 await assertSucceeds(updateDoc(mine,{name:'Vi Ewer',last:serverTimestamp(),count:increment(1),device:'Android'}));   /* what the app does for a returning visitor */
 await assertFails(getDoc(doc(db('ed',ED),'visits/v')));await assertFails(getDoc(doc(db('v2',VIEW),'visits/v')));await assertFails(getDoc(doc(db(),'visits/v')));
 await assertSucceeds(getDoc(doc(db('own',{email:'owner@example.com',email_verified:true}),'visits/v')))});
test('visits: no one else\'s record, no jumps in the count, no extra fields, no deletes',async()=>{
 const v=db('v',VIEW),now=()=>serverTimestamp();
 await assertFails(setDoc(doc(v,'visits/other'),{name:'X',first:now(),last:now(),count:1}));
 await assertFails(setDoc(doc(v,'visits/v'),{name:'X',first:now(),last:now(),count:5}));
 await assertFails(setDoc(doc(v,'visits/v'),{name:'X',first:now(),last:now(),count:1,email:'a@b.c'}));
 await assertFails(setDoc(doc(v,'visits/v'),{name:'x'.repeat(81),first:now(),last:now(),count:1}));
 await assertSucceeds(setDoc(doc(v,'visits/v'),{name:'X',first:now(),last:now(),count:1}));
 await assertFails(updateDoc(doc(v,'visits/v'),{last:now(),count:1}));await assertFails(updateDoc(doc(v,'visits/v'),{first:now(),last:now(),count:increment(1)}));   /* the count goes up by one and the first visit stays */
 await assertFails(deleteDoc(doc(v,'visits/v')))});
test('editor list cannot be changed from the app',async()=>{await assertFails(setDoc(doc(db('ed',ED),'meta/editors'),{emails:['me@x.com']}))});
test('users: an editor writes only their own name',async()=>{const f=db('ed',ED);
 await assertSucceeds(setDoc(doc(f,'users/ed'),{name:'Ed'}));await assertFails(setDoc(doc(f,'users/someone'),{name:'Ed'}));
 await assertFails(setDoc(doc(f,'users/ed'),{name:'Ed',email:'editor@example.com'}))});
test('wallets: creating sets you as owner',async()=>{const f=db('ed',ED);
 await assertSucceeds(setDoc(doc(f,'wallets/w1'),{name:'Mine',cards:[],owner:'ed'}));await assertFails(setDoc(doc(f,'wallets/w2'),{name:'Theirs',cards:[],owner:'ed2'}))});
test('wallets: only the owner changes or removes theirs',async()=>{
 await assertSucceeds(setDoc(doc(db('ed',ED),'wallets/mine'),{cards:['x']},{merge:true}));
 await assertFails(setDoc(doc(db('ed2',ED2),'wallets/mine'),{cards:['y']},{merge:true}));
 await assertFails(deleteDoc(doc(db('ed2',ED2),'wallets/mine')));await assertSucceeds(deleteDoc(doc(db('ed',ED),'wallets/mine')))});
test('wallets: older wallets stay shared and cannot be taken over',async()=>{const f=db('ed2',ED2);
 await assertSucceeds(setDoc(doc(f,'wallets/legacy'),{cards:['a']},{merge:true}));
 await assertFails(setDoc(doc(f,'wallets/legacy'),{owner:'ed2'},{merge:true}));await assertFails(deleteDoc(doc(f,'wallets/legacy'))) });
test('freshness: only editors read the report; they can only write the dismissed list',async()=>{
 await env.withSecurityRulesDisabled(async c=>{await setDoc(doc(c.firestore(),'freshness/report'),{findings:[]})});
 await assertFails(getDoc(doc(db('v',VIEW),'freshness/report')));await assertSucceeds(getDoc(doc(db('ed',ED),'freshness/report')));
 await assertSucceeds(setDoc(doc(db('ed',ED),'freshness/dismissed'),{ids:['a1','b2']}));
 await assertFails(setDoc(doc(db('v',VIEW),'freshness/dismissed'),{ids:['a1']}));
 await assertFails(setDoc(doc(db('ed',ED),'freshness/report'),{findings:[]}));
 await assertFails(setDoc(doc(db('ed',ED),'freshness/dismissed'),{ids:['a'],other:1}));
});
