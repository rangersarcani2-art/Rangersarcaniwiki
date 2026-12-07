/* Private progress snapshots. Only allowlisted wiki storage keys are copied. */
export const META='ra-player-sync-v1', LIB='ra-player-build-library-v1', LIMIT=112000;
const KEYS=new Set(['ra-adventure-journal-v1','ra-progression-profile-v1','ra-wiki-build-planner','ra-wiki-rotation-v16',LIB]);
const CHECK=/^(?:ra-progression-completed-v1:(?:Elementalist|Warlock|Necromancer|Tracker|Vanguard|Crusader|Monk)|ra-(?:quest-progress-v1|guide-progress):[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12})$/;
const UID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const empty=()=>({version:1,records:{}});
export const supported=k=>KEYS.has(k)||CHECK.test(k);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const bytes=s=>new TextEncoder().encode(s).length;
export const size=x=>bytes(JSON.stringify(x));
function sorted(x){if(Array.isArray(x))return x.map(sorted);if(obj(x))return Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])]));return x;}
export function validate(x,limit=LIMIT){if(!obj(x)||x.version!==1||!obj(x.records)||Object.keys(x).some(k=>!['version','records'].includes(k)))throw Error('Unsupported progress format.');const entries=Object.entries(x.records);if(entries.length>1500||size(x)>limit)throw Error('Progress exceeds the cloud size limit. Export a backup and reduce saved builds or records.');for(const[k,v]of entries){if(!supported(k)||!(KEYS.has(k)?obj(v):Array.isArray(v)&&v.every(s=>typeof s==='string')))throw Error('Unsupported or invalid progress record: '+k);if(k===LIB&&(!Array.isArray(v.entries)||v.entries.length>20))throw Error('Invalid build library.');}return sorted(x);}
export function snapshot(){const records={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!supported(k))continue;try{records[k]=JSON.parse(localStorage.getItem(k));}catch{throw Error('Invalid local progress record: '+k+'. Export or repair it before syncing.');}}return validate({version:1,records},Infinity);}
export async function digest(x){const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sorted(x))));return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');}
export function apply(x){x=validate(x,1000000);const before=new Map();for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(supported(k))before.set(k,localStorage.getItem(k));}for(const k of Object.keys(x.records))if(!before.has(k))before.set(k,null);try{for(const k of before.keys())if(!Object.hasOwn(x.records,k))localStorage.removeItem(k);for(const[k,v]of Object.entries(x.records))localStorage.setItem(k,JSON.stringify(v));}catch(e){for(const[k,v]of before)try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{}throw Error('Could not restore local progress. Keep your exported backup.');}window.dispatchEvent(new CustomEvent('ra-player-local-change'));}
export function meta(){try{const m=JSON.parse(localStorage.getItem(META));return m&&UID.test(m.owner)&&Number.isInteger(m.revision)&&m.revision>=0&&typeof m.hash==='string'?m:null;}catch{return null;}}
function setMeta(m){if(m)localStorage.setItem(META,JSON.stringify(m));else localStorage.removeItem(META);window.dispatchEvent(new CustomEvent('ra-player-sync-change'));}
export const pause=()=>{const m=meta();if(m)setMeta({...m,enabled:false});};
export const disconnect=()=>setMeta(null);
export async function client(){return (await import('./supabase.js')).supabase;}
export async function owner(s){const {data,error}=await s.auth.getSession();if(error)throw Error(error.message);return data?.session?.user?.id||null;}
export async function readCloud(s,uid){if(await owner(s)!==uid)throw Error('Account changed. Sign in again.');const {data,error}=await s.from('ra_player_progress').select('revision,payload,updated_at').eq('owner_id',uid).maybeSingle();if(error)throw Error(error.message);return data?{revision:data.revision,payload:validate(data.payload,131072),updated_at:data.updated_at}:{revision:0,payload:empty(),updated_at:null};}
export async function writeCloud(s,uid,revision,payload){validate(payload);if(await owner(s)!==uid)throw Error('Account changed. Sign in again.');const {data,error}=await s.rpc('ra_player_save',{p_owner:uid,p_expected:revision,p_payload:payload});if(error)throw Error(error.message);if(!['saved','conflict','retry'].includes(data?.status)||!Number.isInteger(data.revision))throw Error('Unexpected cloud response.');return data;}
let chain=Promise.resolve();export function locked(fn){if(navigator.locks?.request)return navigator.locks.request('ra-player-progress-v1',fn);const p=chain.then(fn,fn);chain=p.catch(()=>{});return p;}
export async function connect(s,uid,remote,mode,expectedLocalHash){return locked(async()=>{const m=meta();if(m&&m.owner!==uid)throw Error('This browser contains another account’s workspace. Export and clear it before linking.');if(await owner(s)!==uid)throw Error('Account changed.');const local=snapshot(),hash=await digest(local);if(hash!==expectedLocalHash)throw Error('Local progress changed. Review it again before continuing.');const latest=await readCloud(s,uid);if(latest.revision!==remote.revision)throw Error('Cloud progress changed. Check both versions again.');if(await owner(s)!==uid)throw Error('Account changed.');if(await digest(snapshot())!==hash)throw Error('Local progress changed. Review it again.');if(mode==='cloud'){apply(latest.payload);setMeta({owner:uid,revision:latest.revision,hash:await digest(latest.payload),enabled:true,conflict:false});return 'loaded';}if(mode!=='local')throw Error('Choose a version.');const result=await writeCloud(s,uid,latest.revision,local);if(result.status!=='saved')throw Error(result.status==='retry'?'Cloud write limit. Try again in a few seconds.':'Cloud changed. Review both versions.');if(await owner(s)!==uid)throw Error('Account changed after save. Reopen your account.');setMeta({owner:uid,revision:result.revision,hash,enabled:true,conflict:false});return 'saved';});}
export async function syncNow(s){return locked(async()=>{const m=meta();if(!m?.enabled)return 'paused';if(m.conflict)return 'conflict';if(await owner(s)!==m.owner)return 'account-mismatch';const snap=validate(snapshot()),hash=await digest(snap);if(hash===m.hash)return 'clean';if(!meta()?.enabled||meta()?.owner!==m.owner)return 'paused';const r=await writeCloud(s,m.owner,m.revision,snap);const after=meta();if(after?.owner!==m.owner||!after.enabled||after.revision!==m.revision)return 'changed';if(r.status==='conflict'){setMeta({...after,conflict:true});return 'conflict';}if(r.status==='retry')return 'retry';setMeta({...after,revision:r.revision,hash,conflict:false});return 'saved';});}
export async function clearCloud(s,uid,remote){return locked(async()=>{const m=meta();if(m&&m.owner!==uid)throw Error('Disconnect the other workspace first.');const r=await writeCloud(s,uid,remote.revision,empty());if(r.status!=='saved')throw Error(r.status==='retry'?'Please retry in a few seconds.':'Cloud changed. Check the latest version.');if(m?.owner===uid)setMeta({...m,revision:r.revision,hash:await digest(empty()),enabled:false,conflict:false});return r;});}
let started=false;export function startAuto(){if(started||!meta()?.enabled)return;started=true;let busy=false,last=0;client().then(s=>s.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')pause();})).catch(()=>{});async function tick(){if(busy||document.hidden||!meta()?.enabled||Date.now()-last<25000)return;busy=true;last=Date.now();try{const s=await client();const result=await syncNow(s);window.dispatchEvent(new CustomEvent('ra-player-sync-status',{detail:result}));}catch(e){window.dispatchEvent(new CustomEvent('ra-player-sync-status',{detail:'offline-or-error'}));}finally{busy=false;}}setInterval(tick,30000);window.addEventListener('focus',tick);window.addEventListener('online',tick);document.addEventListener('visibilitychange',tick);tick();}

/* Phase VI: explicit, record-by-record reconciliation. No implicit deletions. */
const canonical=x=>JSON.stringify(sorted(x));
const equal=(a,b)=>canonical(a)===canonical(b);
export function differences(local,cloud){
 local=validate(local,Infinity);cloud=validate(cloud,Infinity);
 const keys=[...new Set([...Object.keys(local.records),...Object.keys(cloud.records)])].sort();
 return keys.filter(k=>!equal(local.records[k],cloud.records[k])).map(key=>({key,local:local.records[key],cloud:cloud.records[key],canUnion:CHECK.test(key)&&Array.isArray(local.records[key])&&Array.isArray(cloud.records[key])}));
}
export function mergeSnapshots(local,cloud,choices){
 local=validate(local,Infinity);cloud=validate(cloud,Infinity);
 const diff=differences(local,cloud), result={...local.records};
 for(const row of diff){
  const choice=Object.hasOwn(choices,row.key)?choices[row.key]:null;
  if(!['local','cloud','union'].includes(choice)||choice==='union'&&!row.canUnion)throw Error('Choose a version for every difference.');
  const value=choice==='local'?row.local:choice==='cloud'?row.cloud:[...new Set([...row.local,...row.cloud])];
  if(value===undefined)delete result[row.key];else result[row.key]=value;
 }
 return validate({version:1,records:result});
}
export async function mergeCloud(s,uid,remote,reviewedLocal,choices){return locked(async()=>{
 const m=meta();if(m&&m.owner!==uid)throw Error('This browser contains another account’s workspace.');
 if(await owner(s)!==uid)throw Error('Account changed.');
 const expected=canonical(validate(reviewedLocal,Infinity));
 if(canonical(snapshot())!==expected)throw Error('Local progress changed. Review both versions again.');
 const latest=await readCloud(s,uid);
 if(latest.revision!==remote.revision||!equal(latest.payload,remote.payload))throw Error('Cloud progress changed. Review both versions again.');
 const merged=mergeSnapshots(reviewedLocal,latest.payload,choices), hash=await digest(merged);
 if(await owner(s)!==uid||canonical(snapshot())!==expected)throw Error('Account or local progress changed. Review both versions again.');
 if(meta()?.owner&&meta().owner!==uid)throw Error('Workspace changed.');
 const result=await writeCloud(s,uid,latest.revision,merged);
 if(result.status!=='saved')throw Error(result.status==='retry'?'Cloud write limit. Try again in a few seconds.':'Cloud changed. Review both versions again.');
 // The server save has succeeded. Never overwrite newer browser work after the network round trip.
 const safePause=()=>{if(meta()?.owner===uid)pause();};
 try{
  if(await owner(s)!==uid||canonical(snapshot())!==expected||(meta()?.owner&&meta().owner!==uid)){
   safePause();return 'saved-local-changed';
  }
  // Mark paused first so failed local application cannot trigger an old autosave.
  safePause();apply(merged);setMeta({owner:uid,revision:result.revision,hash,enabled:true,conflict:false});return 'merged';
 }catch(e){safePause();return 'saved-local-changed';}
});}
