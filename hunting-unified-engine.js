// Shared read-only analysis primitives. No storage or database writes.
import {validateBuild} from './evolution-common.js';
import {elementName} from './hunting-intelligence-engine.js?v=2.0';
const valid=x=>{try{return structuredClone(validateBuild(x));}catch{return null;}};
const read=(storage,key)=>{try{return JSON.parse(storage.getItem(key));}catch{return null;}};
export function localBuildSources(storage=globalThis.localStorage){
 const active=read(storage,'ra-wiki-build-planner'), b=valid(active?.build||active),out=[];
 if(b)out.push({key:'active',name:'My Active Build',build:b,source:'Active Planner save'});
 const entries=read(storage,'ra-player-build-library-v1')?.entries;
 if(Array.isArray(entries))for(const e of entries.slice(0,20)){const x=valid(e?.build);if(x&&typeof e.id==='string'&&typeof e.name==='string'&&!out.some(o=>o.key==='saved:'+e.id))out.push({key:'saved:'+e.id,name:e.name,build:x,source:'My Saved Builds'});}
 return out;
}
export function communityBuildSources(rows){const out=[];for(const e of rows||[]){const b=valid(e?.build);if(e?.status==='published'&&b&&e.id!=null&&!out.some(o=>o.key==='community:'+e.id))out.push({key:'community:'+e.id,name:String(e.title||'Untitled')+' — '+String(e.nickname||'Community'),build:b,source:'Community Builds'});}return out;}
export const BOLTS={fire:'Flame Bolt',ice:'Frost Bolt',energy:'Lightning Bolt',earth:'Terra Bolt'};
export function invocationAnalysis(model,snap,codex){
 if(snap.build.cls!=='VOCATION_ELEMENTALIST')return null;
 const plans=new Map((snap.ctx.plans||[]).map(p=>[p.sp.name,p]));const p=plans.get('Runic Invocation'),rank=p?.rank||0;
 const missing=Object.values(BOLTS).filter(n=>!(plans.get(n)?.rank>0));
 const ready=rank>0&&!missing.length&&snap.build.level>=15;
 const rows=(codex?.combinations||[]).filter(c=>c.documented&&c.charges?.length===3).map(c=>{
  const types=[...new Set((c.damage_types||[]).map(elementName).filter(Boolean))];
  const damage=!!c.damage_indices?.length&&types.length>0;
  const e=types.length===1&&damage?model.elements.find(x=>x.name===types[0]):null;
  const factor=e?.coverage===1?e.factor:null;
  const coeff=rank? (c.damage_indices||[]).map(i=>{const v=c.formula?.[i-1]?.[rank-1];return Number.isFinite(v)?v*(c.extraMultiplier?.[i-1]??1):null;}):[];
  return {...c,effectTypes:c.types||[],types,damage,factor,immune:e?.coverage===1?e.immune:null,assumed:!!e?.assumed,coeff,sequence:c.charges.map(x=>BOLTS[x]),ready};
 });
 rows.sort((a,b)=>(b.factor??-Infinity)-(a.factor??-Infinity)||(a.immune??1)-(b.immune??1)||Number(!a.categories?.includes('AoE'))-Number(!b.categories?.includes('AoE'))||a.name.localeCompare(b.name));
 return {rank,ready,missing,rows,enabled:p?.on!==false,talents:(p?.talents||[]).map(t=>t.name)};
}
export function equipmentRows(snap){return Object.entries({lhand:'Weapon',rhand:'Off-hand',head:'Helmet',armor:'Armor',legs:'Legs',feet:'Boots',neck:'Amulet',ring1:'Ring 1',ring2:'Ring 2',ammo:'Ammunition'}).map(([slot,label])=>{const x=snap.build.equip[slot];return {slot,label,item:x?snap.items.get(x.id):null,quality:x?.q,sockets:x?.sockets||0,jewels:(x?.jewels||[]).filter(Boolean)};});}
