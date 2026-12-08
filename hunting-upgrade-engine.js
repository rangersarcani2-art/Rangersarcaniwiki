// v4.4: isolated what-if variants; all actual calculations use the existing Planner adapter.
import {metrics,rankValue} from './hunting-equipment-engine.js?v=4.2';
import {checkRawRequirements} from './planner-assets/spell-requirements.js?v=1.5';
import {advancedInvocation} from './hunting-invocation-engine.js?v=4.3';
const copy=structuredClone, finite=Number.isFinite;
const qMap=[0,1,2,2,3];
const learned=s=>s.ctx.plans.filter(p=>p.rank>0&&!p.sp.via);
export function talentOptions(s){return learned(s).flatMap(p=>p.sp.talents.filter(t=>t.level<=s.build.level).map(t=>({id:p.sp.id,name:t.name,label:p.sp.name+' — '+t.name,selected:p.talents.some(x=>x.name===t.name),req:t.req||[]})));}
const token=t=>JSON.stringify([t.id,t.name]);
export const talentKey=token;
function talentOK(s,b){if(b.cls!=='VOCATION_NECROMANCER')return checkRawRequirements(s.data.seed,b).length===0;const ps=s.state.spells.filter(p=>p.voc===b.cls&&!p.via);return ps.every(p=>(b.spells[p.id]?.tal||[]).every(n=>{const t=p.talents.find(x=>x.name===n);return t&&b.spells[p.id].rank>0&&t.level<=b.level&&(t.req||[]).every(name=>{const req=ps.find(x=>x.name===name);return !!req&&!!b.spells[req.id]?.rank;});}));}
function runeOK(b){const counts=new Map();return b.runes.every((r,i)=>!r||(b.level>=(i+1)*5&&counts.set(r.id,(counts.get(r.id)||0)+1).get(r.id)<=5));}
export function sockets(s){const out=[];for(const {k,it} of s.engine.equipped(s.state,s.items)){const x=s.build.equip[k];if(!x||k==='ammo')continue;for(let i=0;i<x.sockets;i++)out.push({key:`gear:${k}:${i}`,label:`${it.name} — socket ${i+1}`,jewel:x.jewels[i]||null});}for(const id of s.tree?.live||[]){const node=s.tree.M.get(id);if(node?.kind==='jewel')out.push({key:`tree:${id}`,label:`Passive socket ${id}`,jewel:s.build.tree.jewels[id]||null});}return out;}
function placeJewel(b,key,j){const [kind,k,i]=key.split(':');if(kind==='tree')b.tree.jewels[k]=j;else{const arr=b.equip[k].jewels;while(arr.length<=+i)arr.push(null);arr[+i]=j;}}
function attrLabel(p){return [p[0].replace(/^ITEM_/,'').replaceAll('_',' ').toLowerCase(),p[1]?.replace(/^COMBAT_/,'').replace(/DAMAGE$/,'').toLowerCase(),p[2]].filter(x=>x!=null).join(' ');}
export function variants(s,o){const b=s.build,out=[];const add=(label,info,edit)=>{const next=copy(b);edit(next);if(JSON.stringify(next)!==JSON.stringify(b))out.push({label,info,build:next});};
 if(o.kind==='talent'){
  const ts=talentOptions(s),donor=ts.find(t=>t.selected&&token(t)===o.donor);if(o.donor&&!donor)throw Error('Selected donor talent is no longer available.');
  if(!donor&&s.spellUsed>=s.spellBudget)return out;
  for(const t of ts.filter(x=>!x.selected&&(!o.spell||x.id===o.spell))){add(t.label,donor?'Remove '+donor.label+'; add this talent.':'Spend one free spell point.',n=>{if(donor)n.spells[donor.id].tal=n.spells[donor.id].tal.filter(x=>x!==donor.name);n.spells[t.id].tal=[...new Set([...(n.spells[t.id].tal||[]),t.name])];});}return out.filter(x=>talentOK(s,x.build));
 }
 if(o.kind==='passive'){
  const t=s.tree;if(!t||t.dead||t.live.size>=Math.min(150,b.level)+(b.tree.bonus||0))return out;
  const adjacent=new Set();for(const id of [t.start,...t.live])for(const x of t.M.get(id)?.adj||[])if(!t.live.has(x)&&!b.tree.alloc.includes(x)&&t.M.get(x)?.kind!=='start')adjacent.add(x);
  for(const id of adjacent){const node=t.M.get(id);if(!node)continue;add((node.name||'Passive')+' #'+id,node.desc||'Allocate one connected passive point.',n=>n.tree.alloc.push(id));}return out;
 }
 if(o.kind==='rune'||o.kind==='word'){
  const q=Number(o.quality),i=Number(o.slot);if(!Number.isInteger(q)||q<0||q>4)throw Error('Invalid rune quality.');
  if(o.kind==='rune'){if(!Number.isInteger(i)||i<0||i>9||b.level<(i+1)*5)return out;for(const r of s.data.runes.filter(r=>r.q[qMap[q]]?.length))add(r.name,`Rune slot ${i+1}; quality ${q+1}.`,n=>n.runes[i]={id:r.id,q});}
  else{if(![0,1].includes(i)||b.level<(i+1)*25)return out;const map=new Map();for(const r of s.data.runes)if(r.q[qMap[q]]?.length&&!map.has(r.word))map.set(r.word,r);for(const w of s.data.runewords){const rs=w.name.split(' ').map(x=>map.get(x));if(rs.length!==5||rs.some(x=>!x))continue;add(w.name,'Replace all five runes in row '+(i+1)+'.',n=>rs.forEach((r,j)=>n.runes[i*5+j]={id:r.id,q}));}}
  return out.filter(x=>runeOK(x.build));
 }
 if(o.kind==='jewel'){
  const loc=sockets(s).find(x=>x.key===o.socket);if(!loc)return out;const current=loc.jewel;
  const def=s.data.jewels.find(x=>x.id===Number(o.jewel));if(!def)return out;
  const lv=Number(o.level),idx=Number(o.affix);if(!Number.isInteger(lv)||lv<1||lv>150)throw Error('Jewel level must be 1–150.');
  const same=!!current&&current.id===def.id;const prior=same?current.attrs.slice():[];
  // New multi-affix jewels need actual complete rolls, not invented combinations.
  if(!same&&def.tier!==1)throw Error('Select an existing jewel type to reroll, or a tier-1 replacement.');
  if(!Number.isInteger(idx)||idx<0||idx>=def.tier||idx>prior.length)throw Error('Choose an existing attribute or the next unfilled attribute.');
  for(const [a,p] of def.pool.entries()){if(p[3]>lv||prior.some((v,i)=>i!==idx&&(v===a||def.pool[v]?.[3]>lv)))continue;const roll=prior.slice();roll[idx]=a;add(def.name+' — '+attrLabel(p),`Jewel level ${lv}; attribute ${idx+1}; ${same?'other attributes retained':'tier-1 replacement'}. Hypothetical roll, not guaranteed loot.`,n=>placeJewel(n,loc.key,{id:def.id,level:lv,attrs:roll}));}return out;
 }
 throw Error('Unknown comparison type.');
}
function snapshotValid(s){return s.spellUsed<=s.spellBudget&&!s.tree?.dead&&(!s.tree||s.tree.live.size<=Math.min(150,s.build.level)+(s.build.tree.bonus||0))&&runeOK(s.build);}
function wordNames(s){return (s.words||[]).filter(w=>w.rw).map(w=>w.rw.name);}
function measure(model,s,combo){const m=metrics(model,s);if(combo){const x=advancedInvocation(model,s,{combinations:[combo]})?.rows[0];m.invImpact=x?.impact??null;m.invRepeat=x?.schedule?.ok?x.schedule.repeatTime:null;m.invMana=x?.schedule?.ok?x.schedule.repeatMana:null;}return m;}
export async function scanUpgrades(model,s,{evaluate,onProgress=()=>{},cancelled=()=>false,combo=null,...options}){
 if(!snapshotValid(s))throw Error('The saved build exceeds a point budget, has disconnected passives, locked runes or more than five copies of a rune. Correct it in Planner first.');
 const active=new Set(s.engine.equipped(s.state,s.items).map(x=>x.k));if(Object.keys(s.build.equip).some(k=>!active.has(k)))throw Error('Correct inactive equipment in the selected build first.');
 const base=measure(model,s,combo),candidates=variants(s,options),results=[],errors=[];let tested=0,skipped=0;
 for(const c of candidates){if(cancelled())return {cancelled:true,base,results,errors,tested,skipped,total:candidates.length};try{const next=await evaluate(c.build);if(!snapshotValid(next)||options.kind==='talent'&&!talentOK(next,next.build)||options.kind==='word'&&!next.words?.[Number(options.slot)]?.rw){skipped++;}else{const before=wordNames(s),after=wordNames(next);results.push({...c,metrics:measure(model,next,combo),lostWords:before.filter(w=>!after.includes(w)),gainedWords:after.filter(w=>!before.includes(w))});}}catch(e){errors.push({label:c.label,message:e.message});}tested++;if(tested%5===0){onProgress(tested,candidates.length);await new Promise(r=>setTimeout(r,0));}}
 onProgress(tested,candidates.length);return {cancelled:false,base,results,errors,tested,skipped,total:candidates.length};
}
export function sortUpgrades(rows,goal){const lower=['ttk','invRepeat','invMana'].includes(goal);return rows.filter(r=>finite(rankValue(r.metrics,goal))).sort((a,b)=>(lower?1:-1)*(rankValue(a.metrics,goal)-rankValue(b.metrics,goal))||a.label.localeCompare(b.label));}
