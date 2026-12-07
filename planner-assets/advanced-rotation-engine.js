/* RA v4.5: deterministic read-only cast timeline using Planner hit/resistance formulas.
   No storage writes; no claims of live game DPS. */
(function(g){'use strict';
const GCD=2, BOLTS={'Flame Bolt':'fire','Frost Bolt':'ice','Lightning Bolt':'energy','Terra Bolt':'earth'};
const finite=Number.isFinite, clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const elements=Object.values(BOLTS), isInvocation=n=>n==='Runic Invocation'||n==='Defy Order';
function impact(engine,state,ctx,raw,plan,hit,neutral){
 if(!raw)return {value:null,reason:'Select a Bestiary target.'};
 try{const r=engine.combatEstimate(state,{...ctx,basicHitsOut:[],rate:0,rateFight:0,extras:[],spells:[{sp:plan.sp,rate:1,hitsOut:[{...hit,hits:1,eff:1,tgt:hit.tgt??1}]}]},raw,{neutral});
 return r.status==='modeled'?{value:r.dps,assumed:r.assumed||[]}:{value:null,reason:r.reason+(r.missing?.length?' ('+r.missing.join(', ')+')':'')};}catch(e){return {value:null,reason:'Hit model unavailable: '+e.message};}
}
function run({engine,state,ctx,monster,codex,sequence=[],mode='priority',seconds=60,neutral=false,auto=false,initialMana=100,initialEnergy=0}){
 const horizon=clamp(finite(+seconds)?+seconds:60,10,180), cap=ctx?.mana,regen=ctx?.manaRegen;
 const result={duration:horizon,events:[],damage:0,reference:0,spent:0,casts:0,ticks:0,autoHits:0,unknown:0,assumed:[],issues:[],firstCrossing:null,stop:null,manaWait:0,idle:0,perSpell:{}};
 const issueSet=new Set(),assumed=new Set(),addIssue=x=>issueSet.add(x);const finish=()=>({...result,issues:[...issueSet],assumed:[...assumed],partialDps:result.damage/horizon,manaEnd:mana,charges:[...charges]});
 let mana=finite(cap)?clamp(cap*clamp(+initialMana||0,0,100)/100,0,cap):null,t=0,charges=[],lastInv=null,recorded=null,idx=0;
 if(!engine?.combatEstimate||!ctx||!finite(cap)||cap<0||!finite(regen)||regen<0){result.stop='Missing valid Planner damage or mana model.';return finish();}
 if(ctx.env?.T!==1){result.stop='Use a single-target Planner context.';return finish();}
 const plans=new Map((ctx.plans||[]).filter(p=>p.rank>0).map(p=>[p.sp.name,p]));const inv=plans.get('Runic Invocation');const talents=new Set((inv?.talents||[]).map(x=>x.name));
 const comboMap=new Map((codex?.combinations||[]).filter(x=>x.documented&&x.charges?.length===3).map(x=>[x.charges.join('/'),x]));
 const valid=p=>p&&p.on!==false&&finite(p.cd)&&p.cd>=0&&finite(p.mana)&&p.mana>=0;
 const defaultOrder=[...plans.values()].filter(p=>valid(p)&&!isInvocation(p.sp.name)&&p.hitsOut?.some(h=>h.dmg>0)).sort((a,b)=>(b.dpc||0)-(a.dpc||0)||a.sp.name.localeCompare(b.sp.name)).map(p=>p.sp.name);
 const seq=(sequence.length?sequence:mode==='priority'?defaultOrder:[]).slice(0,100).map(s=>typeof s==='string'?{name:s}:s);
 const ready=new Map(),pending=[],cache=new Map();let nextAuto=0;
 const noteUnknown=(name,why)=>{result.unknown++;addIssue(name+': '+why);};
 const add=(at,name,kind,amount,extra={})=>{if(result.events.length<5000)result.events.push({t:at,name,kind,damage:amount,...extra});if(finite(amount)){result.damage+=amount;result.perSpell[name]=(result.perSpell[name]||0)+amount;if(result.firstCrossing===null&&finite(monster?.hp)&&monster.hp>0&&result.damage>=monster.hp)result.firstCrossing=at;}};
 const autoRate=ctx.rate;let autoImpact=null;
 if(auto&&finite(autoRate)&&autoRate>0&&ctx.basicHitsOut?.length&&monster){try{const r=engine.combatEstimate(state,{...ctx,rate:1,rateFight:1,spells:[],extras:[]},monster,{neutral});if(r.status==='modeled'){autoImpact=r.dps;(r.assumed||[]).forEach(x=>assumed.add(x));}else noteUnknown('Auto attack',r.reason);}catch(e){noteUnknown('Auto attack',e.message);}}
 else if(auto)noteUnknown('Auto attack','No target or positive modeled attack rate.');
 function flush(until){while(true){pending.sort((a,b)=>a.t-b.t);const dot=pending[0],at=autoImpact!==null?nextAuto:Infinity;const d=dot?.t??Infinity;const n=Math.min(d,at);if(n>until||n>=horizon||!finite(n))break;if(d<=at){pending.shift();result.ticks++;add(d,dot.name,'tick',dot.value);}else{result.autoHits++;add(at,'Auto attack','auto',autoImpact);nextAuto+=1/autoRate;if(result.autoHits>=2000){autoImpact=null;addIssue('Auto attack event limit reached.');}}}}
 function advance(to){const z=Math.min(horizon,Math.max(t,to));flush(z);mana=Math.min(cap,mana+(z-t)*regen);t=z;}
 function resolve(p,h,i){const key=p.sp.name+'#'+i;if(!cache.has(key))cache.set(key,impact(engine,state,ctx,monster,p,h,neutral));const x=cache.get(key);(x.assumed||[]).forEach(e=>assumed.add(e));return x;}
 function invocation(name){if(!inv?.rank||Object.keys(BOLTS).some(n=>!plans.has(n)))return 'All four elemental Bolts and Runic Invocation must be learned.';if(name==='Defy Order'&&(!talents.has('Defy Order')||!recorded))return 'Defy Order requires its talent and a previously recorded combination.';if(charges.length!==3)return 'Three charges required.';return null;}
 function spec(s){if(s.name==='Wait')return {wait:clamp(+s.wait||2,.1,60)};const p=plans.get(s.name==='Defy Order'?'Runic Invocation':s.name);if(!valid(p))return {error:'Spell is not learned/enabled or has unknown cost/cooldown.'};if(isInvocation(s.name)){const err=invocation(s.name);if(err)return {error:err};}const cost=s.name==='Defy Order'?100:p.mana,cd=s.name==='Defy Order'?10:p.cd; // v4.3 documented Defy Order values
 if(cost>cap)return {error:'Mana cost exceeds maximum mana.'};return {p,cost,cd};}
 const timeFor=(s,x)=>{const a=Math.max(t,ready.get(s.name)||0),available=Math.min(cap,mana+(a-t)*regen);return available+1e-8>=x.cost?a:regen>0?a+(x.cost-available)/regen:Infinity;};
 function cast(s,x){const {p,cost,cd}=x,name=s.name;mana=Math.max(0,mana-cost);result.spent+=cost;result.casts++;ready.set(name,t+cd);let ref=null,why=null,amount=0;
 if(isInvocation(name)){
 const used=name==='Defy Order'?[...recorded]:[...charges],c=comboMap.get(used.join('/'));const rank=inv.rank;
 const energy=name==='Runic Invocation'&&talents.has('Runic Energy')?clamp(Math.floor(lastInv===null?clamp(+initialEnergy||0,0,30)+t:t-lastInv),0,30):0;
 if(name==='Runic Invocation'){recorded=[...used];lastInv=t;charges=talents.has('Consolidator')?[used.at(-1)]:[];}else charges=[];
 if(c?.damage_indices?.length===1&&c.damage_types?.length===1&&c.flags==='FLAGS_COMBAT_HEALTH_IS_WAND'&&!c.source_parameter_mismatch&&monster&&name==='Runic Invocation'){
 const k=c.damage_indices[0]-1,v=c.formula?.[k]?.[rank-1],r=engine.invocationReferenceImpact?.(state,ctx,monster,c.damage_types[0],{neutral});if(finite(v)&&v>0&&r?.status==='modeled'){ref=r.impact*v*(c.extraMultiplier?.[k]??1)*(talents.has('Consolidator')?1.1:1)*(1+energy/100);result.reference+=ref;(r.assumed||[]).forEach(e=>assumed.add(e));}}
 why=(c?.name||used.join('/'))+' · '+(ref!==null?'single reference impact only; not included in modeled damage':'full impact not modeled');noteUnknown(name,why);
 }else{
 // A cast can produce multiple expected hit parts; only simple documented base DoTs are scheduled.
 const dynamic=['Primordial Bolt','Elemental Nova','Dragon Breath'].includes(name);if(dynamic){noteUnknown(name,'Adaptive/charge-dependent element not resolved in timed damage.');why='Adaptive damage omitted.';}
 else if(!(p.hitsOut||[]).some(h=>h.dmg>0)){noteUnknown(name,'No positive modeled damage; utility effects are not simulated.');why='Utility / unmodeled damage.';}
 else for(const [i,h] of (p.hitsOut||[]).entries()){
 if(!(h.dmg>0)||!(h.tgt>0))continue;
 const val=resolve(p,h,i);if(val.value===null){noteUnknown(name,val.reason);continue;}
 if(h.dot){const d=h.rotationDot;if(!d||!finite(d.every)||d.every<=0||!Number.isInteger(d.ticks)||d.ticks<1||d.ticks>300){noteUnknown(name,'Periodic part has no unambiguous single-effect timing.');continue;}
 // Refresh rule for a single non-stacking base condition. Same-time old ticks land before reapplication.
 for(let j=pending.length-1;j>=0;j--)if(pending[j].key===name+'#'+i)pending.splice(j,1);
 for(let k=1;k<=d.ticks;k++){const at=t+k*d.every;if(at<horizon)pending.push({t:at,name,value:val.value,key:name+'#'+i});}
 }else{const count=h.eff??h.hits;if(finite(count)&&count>=0)amount+=val.value*count;else noteUnknown(name,'Missing hit count.');}}
 if(inv?.rank&&Object.keys(BOLTS).every(n=>plans.has(n))){let el=BOLTS[name];if(name==='Primordial Bolt'&&elements.includes(s.element))el=s.element;if(el){charges.push(el);if(charges.length>3)charges.shift();}if(name==='Dragon Breath'&&p.talents?.some(a=>a.name==='Runic Mastery'))charges.pop();if(name==='Barricade'&&p.talents?.some(a=>a.name==='Torrent of Invocation'))charges.shift();}
 }
 add(t,name,'cast',amount,{mana,charges:[...charges],reference:ref,note:why});
 }
 if(!seq.length){result.stop='No usable spells selected.';advance(horizon);return finish();}
 for(let loops=0;t<horizon&&loops<2000;loops++){
 let s,x,at;
 if(mode==='sequence') {s=seq[idx++%seq.length];x=spec(s);if(x.wait){result.idle+=Math.min(x.wait,horizon-t);add(t,'Wait','wait',null,{note:x.wait+' s'});advance(t+x.wait);continue;}if(x.error){result.stop=s.name+': '+x.error;break;}at=timeFor(s,x);}
 else{const opts=seq.map(s=>({s,x:spec(s)})).filter(a=>!a.x.error&&!a.x.wait).map(a=>({...a,at:timeFor(a.s,a.x)}));const a=opts.find(a=>a.at<=t+1e-8)||opts.reduce((b,c)=>!b||c.at<b.at?c:b,null);if(!a){result.stop='No eligible priority spells.';break;}({s,x,at}=a);}
 if(!finite(at)){result.stop='Insufficient mana; no modeled regeneration.';break;}if(at>=horizon){result.idle+=horizon-t;break;}
 const cdReady=Math.max(t,ready.get(s.name)||0);result.manaWait+=Math.max(0,at-cdReady);result.idle+=at-t;advance(at);if(mana+1e-6<x.cost){result.stop='Mana unavailable.';break;}cast(s,x);advance(t+GCD);
 }
 advance(horizon);if(ctx.extras?.length)addIssue('Planner proc/item extras are excluded from timeline.');
 addIssue('Planner average critical/conditional buff assumptions remain frozen; no timed buff/debuff recalculation, refunds, enemy healing, movement or target count model. Direct multi-hit parts are grouped at cast time.');
 if(result.events.length>=5000)addIssue('Timeline display truncated at 5000 events.');
 if(result.reference)addIssue('Invocation reference impacts are separate and excluded from timeline damage.');
 return finish();
}
g.RAAdvancedRotation={run,GCD};
})(typeof window==='undefined'?globalThis:window);
