// fake Firebase SDK modules, served in place of gstatic URLs
exports.app=`export function initializeApp(c){return {c}}`;
exports.auth=`
const W=window;W.__authCbs=[];
export function getAuth(){return {}}
export class GoogleAuthProvider{setCustomParameters(){}}
export function onAuthStateChanged(a,cb){W.__authCbs.push(cb);setTimeout(()=>cb(W.__mockUser||null),50)}
export async function signInWithPopup(){W.__mockUser={uid:'uidEditor00000000000000001',email:'editor@x.com',displayName:'Ed Itor',emailVerified:true};W.__authCbs.forEach(f=>f(W.__mockUser))}
export async function signInWithRedirect(){}
export async function signOut(){W.__mockUser=null}`;
exports.fs=`
const W=window;const S=W.__store=W.__store||JSON.parse(JSON.stringify(W.__seed||{}));const L={};W.__writes=[];
const R=(d,old)=>{const o=JSON.parse(JSON.stringify(d||{}));for(const k in o){const v=o[k];if(v&&v.__sv==='ts')o[k]={__ts:Date.now()+(W.__tsShift||0)};else if(v&&v.__sv==='inc')o[k]=((old&&old[k])||0)+v.n}return o};
const V=d=>{if(!d)return d;const o={};for(const k in d){const v=d[k];o[k]=v&&v.__ts?{toDate:()=>new Date(v.__ts)}:v}return o};
export function serverTimestamp(){return {__sv:'ts'}}
export function increment(n){return {__sv:'inc',n}}
const emit=cn=>(L[cn]||[]).forEach(f=>f());
export function initializeFirestore(){return {}}
export function persistentLocalCache(){return {}}
export function persistentMultipleTabManager(){return {}}
export function collection(fs,cn){return {cn}}
export function doc(fs,cn,id){return {cn,id}}
export async function setDoc(r,d,o){if(W.__failWrites)throw new Error(W.__failWrites);if(W.__slow)await new Promise(x=>setTimeout(x,W.__slow));W.__writes.push(['set',r.cn,r.id,d,o&&o.merge?'merge':'']);S[r.cn]=S[r.cn]||{};S[r.cn][r.id]=o&&o.merge?Object.assign({},S[r.cn][r.id],R(d,S[r.cn][r.id])):R(d,null);setTimeout(()=>emit(r.cn),10)}
export async function updateDoc(r,d){if(W.__failWrites)throw new Error(W.__failWrites);if(W.__slow)await new Promise(x=>setTimeout(x,W.__slow));if(!(S[r.cn]||{})[r.id])throw new Error('No document to update: '+r.id);W.__writes.push(['update',r.cn,r.id,d]);Object.assign(S[r.cn][r.id],R(d,S[r.cn][r.id]));setTimeout(()=>emit(r.cn),10)}
export async function deleteDoc(r){if(W.__failWrites)throw new Error(W.__failWrites);if(W.__slow)await new Promise(x=>setTimeout(x,W.__slow));W.__writes.push(['del',r.cn,r.id]);delete (S[r.cn]||{})[r.id];setTimeout(()=>emit(r.cn),10)}
export async function getDoc(r){const v=(S[r.cn]||{})[r.id];return {exists:()=>!!v,data:()=>V(v)}}
export async function getDocs(c){const o=S[c.cn]||{};return {docs:Object.keys(o).map(id=>({id,data:()=>V(o[id])}))}}
W.__emit=emit;
export function onSnapshot(c,ok,err){const f=()=>{const o=S[c.cn]||{};const docs=Object.keys(o).map(id=>({id,data:()=>o[id]}));ok({metadata:{fromCache:false},empty:!docs.length,docs})};(L[c.cn]=L[c.cn]||[]).push(f);setTimeout(f,30);return ()=>{}}`;
