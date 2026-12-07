// Read-only Invocation analysis: ordered charges, resource schedule and reference impacts.
import {invocationAnalysis,BOLTS} from './hunting-unified-engine.js?v=4.0';
const finite=Number.isFinite;
export const GCD=2; // conservative same shared action cooldown as Rotation Studio
export function chargeSchedule(snap,charges,{initialEnergy=0,cycles=2}={}){
 const plans=new Map((snap.ctx.plans||[]).map(p=>[p.sp.name,p]));const inv=plans.get('Runic Invocation');
 const required=[...Object.values(BOLTS),'Runic Invocation'];const missing=required.filter(n=>!(plans.get(n)?.rank>0));
 if(missing.length||snap.build.level<15)return {ok:false,reason:'Missing prerequisites: '+(missing.join(', ')||'level 15')};
 if(!Array.isArray(charges)||charges.length!==3||charges.some(e=>!Object.hasOwn(BOLTS,e)))return {ok:false,reason:'Invalid charge sequence.'};
 const talents=new Set((inv.talents||[]).map(t=>t.name)),retain=talents.has('Consolidator');
 const cap=snap.ctx.mana,regen=snap.ctx.manaRegen;if(!finite(cap)||cap<0||!finite(regen)||regen<0)return {ok:false,reason:'Unknown mana pool or regeneration.'};
 const ready=new Map(),events=[],casts=[];let mana=cap,t=0,next=0,last=null,queue=[],spent=0;
 function cast(name,charge){const p=plans.get(name);if(!p||!finite(p.cd)||!finite(p.mana)||p.cd<0||p.mana<0)return 'Missing spell cost or cooldown.';if(p.mana>cap)return name+' costs more than maximum mana.';
  let at=Math.max(t,next,ready.get(name)||0),available=Math.min(cap,mana+(at-t)*regen);
  if(available+1e-8<p.mana){if(regen===0)return 'Insufficient mana and no modeled regeneration.';at+=(p.mana-available)/regen;available=p.mana;}
  mana=Math.max(0,available-p.mana);spent+=p.mana;t=at;next=t+GCD;ready.set(name,t+p.cd);
  if(charge){queue.push(charge);if(queue.length>3)queue.shift();}
  else{if(queue.join('/')!==charges.join('/'))return 'Charge order mismatch.';const energy=talents.has('Runic Energy')?Math.min(30,Math.max(0,Math.floor(last===null?initialEnergy+t:t-last))):0;casts.push({t,energy,spent,charges:[...queue]});last=t;queue=retain?[queue.at(-1)]:[];}
  events.push({name,t,mana,charges:[...queue]});return null;}
 for(let k=0;k<Math.min(2,Math.max(1,cycles));k++){
  // Retained charge can be reused only when it is the next sequence prefix.
  const reuse=queue.length===1&&queue[0]===charges[0];for(const e of charges.slice(reuse?1:0)){const error=cast(BOLTS[e],e);if(error)return {ok:false,reason:error,events,casts};}
  const error=cast('Runic Invocation');if(error)return {ok:false,reason:error,events,casts};
 }
 return {ok:true,events,casts,firstTime:casts[0].t,firstMana:casts[0].spent,repeatTime:casts.length>1?casts[1].t-casts[0].t:null,repeatMana:casts.length>1?casts[1].spent-casts[0].spent:null,retain,spent};
}
export function advancedInvocation(model,snap,codex,opts={}){
 const base=invocationAnalysis(model,snap,codex);if(!base)return null;
 const energy=Math.min(30,Math.max(0,finite(opts.initialEnergy)?opts.initialEnergy:0));const cache=new Map();
 const ref=(type)=>{if(cache.has(type))return cache.get(type);let known=0,sum=0,assumed=false;const targets=model.monsters.map(m=>{const r=snap.engine.invocationReferenceImpact?.(snap.state,snap.ctx,m.source_data,type,{neutral:model.config.neutral})||{status:'unknown',reason:'Update Planner Engine to v4.3.'};if(r.status==='modeled'){known+=m.weight;sum+=m.weight*r.impact;assumed||=!!r.assumed?.length;}return {name:m.name,...r};});const result={impact:known>0&&known===model.total?sum/known:null,coverage:model.total?known/model.total:0,assumed,targets};cache.set(type,result);return result;};
 const rows=base.rows.map(x=>{const schedule=chargeSchedule(snap,x.charges,{initialEnergy:energy});const type=x.damage_types?.[0];const reference=x.damage&&x.damage_types.length===1&&x.flags==='FLAGS_COMBAT_HEALTH_IS_WAND'&&!x.source_parameter_mismatch&&base.rank>0?ref(type):null;
  const coeff=x.coeff.length===1&&finite(x.coeff[0])&&x.coeff[0]>0?x.coeff[0]:null;
  const talentFactor=(base.talents.includes('Consolidator')?1.1:1)*(1+(schedule.ok?schedule.casts[0].energy:0)/100);
  const impact=reference?.impact!=null&&coeff!==null&&schedule.ok?reference.impact*coeff*talentFactor:null;
  const utility=x.effectTypes.some(t=>/Barrier|Healing|Buff|CC|Wall|Cleanse|Trap|Detonation/i.test(t))||x.categories.some(t=>/Support|Utility/i.test(t));
  const effects=[];if(base.talents.includes('Consolidator'))effects.push('Consolidator: retains last charge; +10% Invocation damage.');if(base.talents.includes('Runic Energy'))effects.push('Runic Energy: +1% per second, up to 30%; first cast '+(schedule.ok?schedule.casts[0].energy+'%':'unknown')+'.');if(base.talents.includes('Cosmic Mind')&&new Set(x.charges).size===3)effects.push('Cosmic Mind: +7% all statistics for 60 s.');if(base.talents.includes('Stride to Safety'))effects.push('Stride to Safety: +20% elemental resistances for 2 s; charge bonuses: '+[...new Set(x.charges)].map(e=>({fire:'+10% elemental damage',ice:'+10% elemental resistances',energy:'+50 movement speed',earth:'+10% barrier regeneration'}[e])).join(', ')+' for 10 s.');if(base.talents.includes("Elemental's Call"))effects.push("Elemental's Call: next elemental Bolt +10% damage and penetrates 75% of corresponding resistance.");if(base.talents.includes('Defy Order'))effects.push('Defy Order: can repeat recorded combo, requires three charges; not scheduled in this model.');
  return {...x,schedule,reference,impact,utility,effects};});return {...base,rows};
}
export function sortInvocations(rows,goal){const desc=(a,b)=>a===null?(b===null?0:1):b===null?-1:b-a;return rows.slice().sort((a,b)=>Number(b.schedule.ok)-Number(a.schedule.ok)||(goal==='impact'?desc(a.impact,b.impact):goal==='mana'?(a.schedule.repeatMana??Infinity)-(b.schedule.repeatMana??Infinity):goal==='speed'?(a.schedule.repeatTime??Infinity)-(b.schedule.repeatTime??Infinity):desc(a.factor,b.factor))||a.name.localeCompare(b.name));}
