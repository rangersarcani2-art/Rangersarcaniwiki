/* Adventure Journal: local-only storage. Existing quest and planner keys are preserved. */
export const VOCATIONS=['Elementalist','Warlock','Necromancer','Tracker','Vanguard','Crusader','Monk'];
export const KEY='ra-adventure-journal-v1', DONE='ra-progression-completed-v1:', STEPS='ra-quest-progress-v1:';
const PROFILE='ra-progression-profile-v1', uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const kinds={item:'items.html',monster:'monsters.html',quest:'quest.html',chest:'chests.html',exp:'exp-spot.html',guide:'guide.html'};
const qualities=['Normal','Rare','Perfect','Legendary','Mythic'];
export const read=(k,f=null)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
export const currentVocation=()=>{const v=read(PROFILE,{})?.vocation;return VOCATIONS.includes(v)?v:'Elementalist'};
export const validID=(kind,id)=>['item','chest'].includes(kind)?/^\d{1,12}$/.test(String(id)):uuid.test(String(id));
const cleanText=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
export function ref(x){if(!x||!Object.hasOwn(kinds,x.kind)||!validID(x.kind,x.id))return null;return {kind:x.kind,id:String(x.id),title:cleanText(x.title,200)||`${x.kind} #${x.id}`,quality:x.kind==='item'&&qualities.includes(x.quality)?x.quality:null};}
export const refKey=x=>`${x.kind}:${x.id}${x.quality?':'+x.quality:''}`;
export function entryURL(x){const r=ref(x);if(!r)return 'journal.html';const q=new URLSearchParams({id:r.id});if(r.quality)q.set('quality',r.quality);return kinds[r.kind]+'?'+q;}
const safeNum=(x,max=100000000)=>Number.isFinite(Number(x))?Math.max(0,Math.min(max,Math.floor(Number(x)))):0;
function array(x,max=5000){return Array.isArray(x)?x.slice(0,max):[]}
function unique(a,key){return [...new Map(a.map(x=>[key(x),x])).values()]}
export function normalize(raw={}){return {version:1,favorites:unique(array(raw?.favorites).map(ref).filter(Boolean),refKey),goals:unique(array(raw?.goals).filter(x=>x&&typeof x.id==='string'&&/^[\w-]{1,100}$/.test(x.id)&&cleanText(x.title,200)).map(x=>({id:x.id,title:cleanText(x.title,200),done:x.done===true,ref:ref(x.ref),note:cleanText(x.note,1000)})),x=>x.id),treasures:unique(array(raw?.treasures).map(ref).filter(x=>x?.kind==='chest'),x=>x.id),monsters:unique(array(raw?.monsters).filter(x=>ref(x)?.kind==='monster').map(x=>({...ref(x),kills:safeNum(x.kills),target:safeNum(x.target)||null})),x=>x.id)};}
export const state=()=>normalize(read(KEY,{}));
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
function notify(){window.dispatchEvent(new CustomEvent('ra-journal-change'))}
export function update(fn){const s=state();fn(s);if(!write(KEY,normalize(s)))return false;notify();return true;}
export const hasFavorite=x=>state().favorites.some(y=>refKey(y)===refKey(x));
export function toggleFavorite(x){const r=ref(x);return !!r&&update(s=>{const k=refKey(r);if(s.favorites.some(y=>refKey(y)===k))s.favorites=s.favorites.filter(y=>refKey(y)!==k);else s.favorites.push(r)})}
export const found=id=>state().treasures.some(x=>x.id===String(id));
export function setFound(x,yes){const r=ref(x);return r?.kind==='chest'&&update(s=>{s.treasures=s.treasures.filter(y=>y.id!==r.id);if(yes)s.treasures.push(r)})}
export function recordKills(x,kills,target){const r=ref(x);return r?.kind==='monster'&&update(s=>{s.monsters=s.monsters.filter(y=>y.id!==r.id);s.monsters.push({...r,kills:safeNum(kills),target:safeNum(target)||null})})}
export function addGoal(title,r=null,note=''){title=cleanText(title,200);if(!title)return false;const link=ref(r);return update(s=>{if(link&&s.goals.some(g=>!g.done&&g.ref&&refKey(g.ref)===refKey(link)))return;s.goals.push({id:globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`,title,ref:link,note,done:false})})}
export function questDone(v){return new Set(array(read(DONE+v,[]),20000).filter(x=>typeof x==='string'&&uuid.test(x)))}
export function markQuest(v,id,yes){if(!VOCATIONS.includes(v)||!uuid.test(String(id)))return false;const s=questDone(v);yes?s.add(String(id)):s.delete(String(id));if(!write(DONE+v,[...s]))return false;notify();return true;}
export const stepCount=id=>array(read(STEPS+id,[]),20000).filter(x=>typeof x==='string').length;
export function backup(){const records={};for(const v of VOCATIONS)records[DONE+v]=[...questDone(v)];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(STEPS)&&uuid.test(k.slice(STEPS.length)))records[k]=array(read(k,[]),20000).filter(x=>typeof x==='string');}return {format:'rangers-arcani-adventure-journal',version:1,exportedAt:new Date().toISOString(),journal:state(),records};}
export function restore(b){if(b?.format!=='rangers-arcani-adventure-journal'||b.version!==1||!b.journal||typeof b.journal!=='object'||!b.records||typeof b.records!=='object')throw Error('Not a supported journal backup.');const incoming=normalize(b.journal),old=state(),merged=normalize({favorites:[...old.favorites,...incoming.favorites],goals:[...incoming.goals,...old.goals],treasures:[...old.treasures,...incoming.treasures],monsters:[...incoming.monsters,...old.monsters]});const writes=[[KEY,merged]];for(const [k,v]of Object.entries(b.records)){if(!(VOCATIONS.some(x=>k===DONE+x)||k.startsWith(STEPS)&&uuid.test(k.slice(STEPS.length)))||!Array.isArray(v))continue;const values=v.filter(x=>typeof x==='string'&&(k.startsWith(DONE)?uuid.test(x):x.length<=200000));writes.push([k,[...new Set([...array(read(k,[]),20000),...values])].slice(0,20000)])}const previous=writes.map(([k])=>[k,localStorage.getItem(k)]);try{for(const[k,v]of writes)localStorage.setItem(k,JSON.stringify(v))}catch(e){for(const[k,v]of previous){try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{}}throw Error('Storage full or unavailable. Import could not be completed.')}notify();return true;}
