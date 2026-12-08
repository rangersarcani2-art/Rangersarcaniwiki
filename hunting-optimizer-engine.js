// v5.0 — bounded, read-only multi-step what-if search. No storage/network writes.
import {slots,eligible,replacement,metrics,rankValue} from './hunting-equipment-engine.js?v=4.2';
import {variants,talentOptions,talentKey,sockets} from './hunting-upgrade-engine.js?v=4.4-tree1.5';
import {checkRawRequirements} from './planner-assets/spell-requirements.js?v=1.5';
import {advancedInvocation} from './hunting-invocation-engine.js?v=4.3';
const finite=Number.isFinite, copy=structuredClone;
export const categories=['Equipment','Spells','Talents','Passive Tree','Runes','Runewords','Jewels'];
const key=b=>JSON.stringify(b, function(k,v){return v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(x=>[x,v[x]])):v;});
function sample(a,n,offset=0){if(a.length<=n)return a;return Array.from({length:n},(_,i)=>a[(Math.floor(i*a.length/n)+offset)%a.length]);}
function weave(groups){const out=[];for(let i=0;groups.some(g=>g.length>i);i++)for(const g of groups)if(g[i])out.push(g[i]);return out;}
export function validSnapshot(s){
 const b=s.build,sp=s.state.spells.filter(x=>x.voc===b.cls&&!x.via), counts=new Map();
 if(s.spellUsed>s.spellBudget||s.tree?.dead||s.tree?.live.size>Math.min(150,b.level)+(b.tree.bonus||0)||new Set(b.tree.alloc).size!==b.tree.alloc.length)return false;
 if(!b.runes.every((r,i)=>!r||(b.level>=(i+1)*5&&counts.set(r.id,(counts.get(r.id)||0)+1).get(r.id)<=5)))return false;
 const active=new Set(s.engine.equipped(s.state,s.items).map(x=>x.k));
 if(Object.keys(b.equip).some(k=>{const it=s.items.get(b.equip[k].id);return !active.has(k)||!it||!s.engine.fitsVoc(it,b.cls)||Number(it.level||0)>b.level||!s.engine.candidates(s.state,s.items,k).some(c=>c.id===it.id);}))return false;
 for(const p of sp){const x=b.spells[p.id];if(!x)continue;if(x.rank>p.level.filter(l=>l<=b.level).length||new Set(x.tal).size!==x.tal.length)return false;for(const name of x.tal){const t=p.talents.find(t=>t.name===name);if(!t||!x.rank||t.level>b.level||b.cls==='VOCATION_NECROMANCER'&&!(t.req||[]).every(n=>sp.some(r=>r.name===n&&b.spells[r.id]?.rank>0)))return false;}}
 if(b.cls!=='VOCATION_NECROMANCER'&&checkRawRequirements(s.data.seed,b).length)return false;
 const defs=new Map(s.data.jewels.map(j=>[j.id,j]));const checkJewel=j=>{if(!j)return true;const d=defs.get(j.id);return !!d&&j.attrs.length<=d.tier&&new Set(j.attrs).size===j.attrs.length&&j.attrs.every(a=>d.pool[a]&&!(d.pool[a][3]>j.level));};if(Object.values(b.equip).some(e=>e.jewels.some(j=>!checkJewel(j)))||Object.entries(b.tree.jewels).some(([id,j])=>j&&(!s.tree?.live.has(+id)||s.tree.M.get(+id)?.kind!=='jewel'||!checkJewel(j))))return false;
 return true;
}
function spellVariants(s){const b=s.build,ps=s.state.spells.filter(p=>p.voc===b.cls&&!p.via),out=[];const donors=ps.filter(p=>(b.spells[p.id]?.rank||0)>1);for(const p of ps){const rank=b.spells[p.id]?.rank||0;if(rank>=p.level.filter(l=>l<=b.level).length)continue;const donorsToUse=s.spellUsed<s.spellBudget?[null]:donors.filter(d=>d.id!==p.id);for(const d of donorsToUse){const n=copy(b);if(d)n.spells[d.id].rank--;n.spells[p.id]={...(n.spells[p.id]||{tal:[],on:true}),rank:rank+1};out.push({label:`${p.name}: rank ${rank} → ${rank+1}${d?' (transfer from '+d.name+')':''}`,build:n});}}return out;}
// Stratified sample across slots and categories, not an exhaustive Cartesian search.
export function candidates(s,enabled,round=0,{runeQuality=0,jewelLevel=1}={}){
 const groups=[],b=s.build;const add=(cat,rows)=>{if(enabled.includes(cat)&&rows.length)groups.push(rows.map(x=>({...x,category:cat})));};
 const get=(o,n=12)=>sample(variants(s,o),n,round*7);
 if(enabled.includes('Equipment'))add('Equipment',weave(Object.keys(slots).map(slot=>sample(eligible(s,slot).filter(it=>it.id!==b.equip[slot]?.id),8,round*7).flatMap(it=>{try{const x=replacement(s,slot,it,b.equip[slot]?.q??0);if(x.needsAmmo)return [];const entry=x.build.equip[x.dest];if(x.dest!=='ammo'&&entry){const a=s.engine.itemAt(it,[0,1,2,2,3][entry.q]).a;entry.sockets=Math.max(0,a.filter(r=>r[0]==='ITEM_JEWEL_SLOTS').reduce((n,r)=>n+(Number(r[2])||0),0)+[0,1,1,0,1][entry.q]);}return [{label:slots[slot]+': '+it.name,build:x.build,info:x.changes.map(c=>`${c.slot}: ${c.before||'empty'} → ${c.after||'empty'}${c.lostJewels?' (loses '+c.lostJewels+' jewels)':''}`).join('; ')}];}catch{return [];}}))));
 if(enabled.includes('Spells'))add('Spells',sample(spellVariants(s),24,round*7));
 if(enabled.includes('Talents')){const t=s.spellUsed<s.spellBudget?[null]:sample(talentOptions(s).filter(x=>x.selected),3,round);add('Talents',weave(t.map(d=>get({kind:'talent',donor:d?talentKey(d):''},16))));}
 if(enabled.includes('Passive Tree'))add('Passive Tree',get({kind:'passive'},24));
 if(enabled.includes('Runes'))add('Runes',weave(Array.from({length:10},(_,i)=>get({kind:'rune',slot:i,quality:b.runes[i]?.q??runeQuality},6))));
 if(enabled.includes('Runewords'))add('Runewords',weave([0,1].map(i=>get({kind:'word',slot:i,quality:runeQuality},20))));
 if(enabled.includes('Jewels')){const locs=sample(sockets(s),5,round);const defs=sample(s.data.jewels.filter(x=>x.tier===1),4,round*3);add('Jewels',weave(locs.map(loc=>{const j=loc.jewel;return weave((j?[{id:j.id,level:j.level,affix:0},...j.attrs.slice(1).map((_,i)=>({id:j.id,level:j.level,affix:i+1}))]:defs.map(d=>({id:d.id,level:jewelLevel,affix:0}))).map(d=>get({kind:'jewel',socket:loc.key,jewel:d.id,level:d.level,affix:d.affix},5).map(x=>({...x,label:loc.label+': '+x.label}))))})));}
 return weave(groups);
}
export function evaluateMetrics(model,s,codex,combo,rotation=null){const m=metrics(model,s);m.activeWords=(s.words||[]).filter(w=>w.rw).map(w=>w.rw.name);
 if(combo||codex?.optimizeAll){const ready=s.ctx.plans.some(p=>p.sp.name==='Runic Invocation'&&p.rank>0&&p.on!==false)&&['Flame Bolt','Frost Bolt','Lightning Bolt','Terra Bolt'].every(n=>s.ctx.plans.some(p=>p.sp.name===n&&p.rank>0&&p.on!==false));const rows=ready?(advancedInvocation(model,s,combo?{combinations:[combo]}:codex)?.rows||[]):[];const inv=rows.filter(x=>x.schedule?.ok&&finite(x.impact)).sort((a,b)=>b.impact-a.impact||a.name.localeCompare(b.name))[0];const fixed=combo?rows[0]:inv;m.invImpact=inv?.impact??null;m.invRepeat=fixed?.schedule?.ok?fixed.schedule.repeatTime:null;m.invName=fixed?.name??null;}
 if(rotation){const R=globalThis.RAAdvancedRotation;const m0=rotation.monster;if(R?.run&&m0&&finite(s.ctx.mana)&&finite(s.ctx.manaRegen)&&s.ctx.env?.T===1){const result=R.run({engine:s.engine,state:s.state,ctx:s.ctx,monster:m0,codex,seconds:rotation.seconds||30,neutral:model.config.neutral,auto:!!rotation.auto});m.timedDps=finite(result.partialDps)?result.partialDps:null;m.timedMana=result.manaEnd;m.timedUnknown=result.unknown;m.timedStop=result.stop;}else m.timedDps=null;}
 return m;}
function score(m,goal){const n=rankValue(m,goal);return finite(n)?(['ttk','invRepeat'].includes(goal)?-n:n):null;}
export async function optimize(model,start,{evaluate,codex=null,combo=null,rotation=null,goal='dps',enabled=categories,budget=120,depth=3,width=2,runeQuality=0,jewelLevel=1,minHealth=0,cancelled=()=>false,onProgress=()=>{}}={}){
 if(!validSnapshot(start))throw Error('Selected build has invalid equipment, ranks, talents, passive points or runes. Correct it in Planner first.');
 budget=Math.max(1,Math.min(480,Math.floor(budget)||120));depth=Math.max(1,Math.min(4,Math.floor(depth)||3));width=Math.max(1,Math.min(3,Math.floor(width)||2));
 const bm=evaluateMetrics(model,start,codex,combo,rotation),bs=score(bm,goal);if(bm.needsAmmo)throw Error('Selected build needs compatible ammunition. Equip it in Planner first.');if(bs===null)throw Error('Baseline has no comparable '+goal+' result. Choose a different objective or correct missing data.');
 const base={build:copy(start.build),metrics:bm,score:bs,steps:[],snap:start},seen=new Set([key(start.build)]),counts={},errors=[];let frontier=[base],best=[base],tested=0,rejected=0,unknown=0,rounds=0;
 const order=(a,b)=>b.score-a.score||a.steps.length-b.steps.length;
 const report=stopped=>({base:{...base,snap:undefined},results:best.filter(x=>x.steps.length&&x.score>bs+1e-8).slice(0,5).map(x=>({...x,snap:undefined})),tested,rejected,unknown,counts,errors,rounds,budget,cancelled:stopped});
 for(let r=0;r<depth&&tested<budget&&frontier.length;r++){
  const quota=Math.ceil((budget-tested)/(depth-r));const pool=weave(frontier.map(p=>candidates(p.snap,enabled,r,{runeQuality,jewelLevel}).map(c=>({p,c}))));const next=[],byCategory=new Map();let used=0;rounds++;
  for(const {p,c} of pool){if(cancelled())return report(true);if(used>=quota||tested>=budget)break;const k=key(c.build);if(seen.has(k))continue;seen.add(k);tested++;used++;counts[c.category]=(counts[c.category]||0)+1;
   try{const s=await evaluate(copy(c.build));if(!validSnapshot(s)){rejected++;}else{const m=evaluateMetrics(model,s,codex,combo,rotation),v=score(m,goal);if(v===null){unknown++;}else if(m.needsAmmo||m.hp<minHealth){rejected++;}else{const x={build:copy(s.build),metrics:m,score:v,snap:s,steps:[...p.steps,{category:c.category,label:c.label,info:c.info||''}]};next.push(x);next.sort(order);if(next.length>width)next.pop();const prior=byCategory.get(c.category);if(!prior||order(x,prior)<0)byCategory.set(c.category,x);best.push(x);best.sort(order);best=best.slice(0,6);}}}catch(e){if(errors.length<10)errors.push(c.label+': '+e.message);rejected++;}
   if(tested%4===0){onProgress({tested,budget,round:r+1,best:best[0].score,counts:{...counts}});await new Promise(r=>setTimeout(r,0));}
  }
  // Retain a small set of promising candidates, including neutral/worse intermediate steps.
  const diverse=[...byCategory.values()].sort(order);frontier=diverse.slice(0,width);for(const x of next)if(frontier.length<width&&!frontier.includes(x))frontier.push(x);frontier.sort(order);
 }
 onProgress({tested,budget,round:rounds,best:best[0].score,counts:{...counts}});return report(cancelled());
}
export function buildDiff(a,b,items,data=null){const out=[];for(const k of Object.keys(slots)){const x=a.equip[k],y=b.equip[k];if(key(x??null)!==key(y??null))out.push(`${slots[k]}: ${items.get(x?.id)?.name||'empty'} → ${items.get(y?.id)?.name||'empty'} (quality ${x?['Normal','Rare','Perfect','Legendary','Mythic'][x.q]:'—'} → ${y?['Normal','Rare','Perfect','Legendary','Mythic'][y.q]:'—'}; jewels ${x?.jewels?.filter(Boolean).length||0} → ${y?.jewels?.filter(Boolean).length||0})`);}for(const id of new Set([...Object.keys(a.spells),...Object.keys(b.spells)])){const x=a.spells[id],y=b.spells[id];if(key(x??null)!==key(y??null))out.push(`${id.split(':').slice(1).join(':')}: rank ${x?.rank||0} → ${y?.rank||0}; talents ${(x?.tal||[]).join(', ')||'none'} → ${(y?.tal||[]).join(', ')||'none'}`);}const added=b.tree.alloc.filter(id=>!a.tree.alloc.includes(id)),removed=a.tree.alloc.filter(id=>!b.tree.alloc.includes(id));if(added.length||removed.length)out.push('Passive nodes: +'+(added.join(', ')||'none')+' / −'+(removed.join(', ')||'none'));const runeName=r=>r?((data?.runes.find(x=>x.id===r.id)?.name||'#'+r.id)+' (quality '+(r.q+1)+')'):'empty';for(let i=0;i<10;i++)if(key(a.runes[i])!==key(b.runes[i]))out.push('Rune '+(i+1)+': '+runeName(a.runes[i])+' → '+runeName(b.runes[i]));const jewels=(x)=>Object.fromEntries([...Object.entries(x.equip).flatMap(([k,e])=>e.jewels.map((j,i)=>[k+' / socket '+(i+1),j])),...Object.entries(x.tree.jewels).map(([id,j])=>['Passive socket '+id,j])]);const aj=jewels(a),bj=jewels(b),jname=j=>j?((data?.jewels.find(d=>d.id===j.id)?.name||'#'+j.id)+' Lv '+j.level+' [affix indexes '+j.attrs.join(', ')+']'):'empty';for(const k of new Set([...Object.keys(aj),...Object.keys(bj)]))if(key(aj[k]??null)!==key(bj[k]??null))out.push(k+': '+jname(aj[k])+' → '+jname(bj[k]));return out;}
