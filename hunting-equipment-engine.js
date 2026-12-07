// Equipment Intelligence v4.2. Read-only single-slot what-if calculations.
const finite=Number.isFinite;
export const slots={lhand:'Weapon / left hand',rhand:'Off-hand / right hand',head:'Helmet',armor:'Armor',legs:'Legs',feet:'Boots',neck:'Amulet',ring1:'Ring 1',ring2:'Ring 2',ammo:'Ammunition'};
const q4=[0,1,2,2,3];
export const qualities=['Normal','Rare','Perfect','Legendary','Mythic'];
export function eligible(snap,slot){
 const {engine:E,state,items,build}=snap;
 if(!Object.hasOwn(slots,slot)||slot==='ammo'&&!E.ammoNeed(state,items))return [];
 return E.candidates(state,items,slot).filter(it=>E.fitsVoc(it,build.cls)&&finite(Number(it.level??0))&&Number(it.level??0)<=build.level&&!/depleted/i.test(it.name)&&!(slot==='rhand'&&it.slot==='two')&&it.q?.some(x=>Array.isArray(x)&&x.length));
}
export function replacement(snap,slot,item,q){
 if(!Number.isInteger(q)||q<0||q>4||!eligible(snap,slot).some(x=>x.id===item.id))throw Error('Item is not eligible for this slot, profession or level.');
 const {engine:E,items,build,state}=snap;
 const b=structuredClone(build),st={...state,equip:structuredClone(state.equip)};
 E.equipItem(st,items,slot,item.id);
 const dest=item.slot==='two'?'lhand':slot;
 // A new item has no transferred jewels. Other unchanged items keep their original jewels and quality.
 for(const k of Object.keys(b.equip))if(!st.equip[k]||st.equip[k].id!==b.equip[k].id)delete b.equip[k];
 b.equip[dest]={id:item.id,q,sockets:0,jewels:[]};
 st.equip[dest]={id:item.id,q:q4[q]};
 const need=E.ammoNeed(st,items);
 if(st.equip.ammo&&(!need||items.get(st.equip.ammo.id)?.ammo!==need)){delete st.equip.ammo;delete b.equip.ammo;}
 const active=new Set(E.equipped(st,items).map(x=>x.k));
 for(const k of Object.keys(b.equip))if(!active.has(k))delete b.equip[k];
 const changes=Object.keys(slots).filter(k=>JSON.stringify(build.equip[k])!==JSON.stringify(b.equip[k])).map(k=>({slot:k,before:build.equip[k]?items.get(build.equip[k].id)?.name:null,after:b.equip[k]?items.get(b.equip[k].id)?.name:null,lostJewels:(build.equip[k]?.jewels||[]).filter(Boolean).length}));
 return {build:b,changes,dest,needsAmmo:!!need&&!b.equip.ammo,qualityUsed:E.itemAt(item,q4[q]).used};
}
export function metrics(model,snap){
 const {ctx,state,engine:E}=snap;
 const needsAmmo=!!E.ammoNeed(state,snap.items)&&!snap.build.equip.ammo;
 const targets=model.monsters.map(m=>({name:m.name,weight:m.weight,...E.combatEstimate(state,ctx,m.source_data,{neutral:model.config.neutral})}));
 if(needsAmmo)for(const t of targets){t.status='unknown';t.reason='Missing compatible ammunition.';t.dps=null;t.killTime=null;}
 const known=targets.filter(t=>t.status==='modeled'),weight=known.reduce((n,t)=>n+t.weight,0),coverage=model.total?weight/model.total:0,complete=coverage>=1-1e-9&&weight>0;
 const resist={};for(const a of model.attacks){const k=a.name.toLowerCase(),s=ctx.sc;resist[a.name]={flat:(s['g_resistances_'+k]||0)+(s['k_resistances_'+k]||0),rating:(s['g_resistances_rating_'+k]||0)+(s['k_resistances_rating_'+k]||0)};}
 return {needsAmmo,dps:complete?known.reduce((n,t)=>n+t.weight*t.dps,0)/weight:null,ttk:complete&&known.every(t=>finite(t.killTime))?known.reduce((n,t)=>n+t.weight*t.killTime,0)/weight:null,coverage,assumed:known.some(t=>t.assumed.length),hp:ctx.hp,barrier:ctx.barrier,armor:ctx.sc.armor,mana:ctx.mana,sustain:finite(ctx.manaRegen)&&finite(ctx.manaNeed)?ctx.manaRegen-ctx.manaNeed:null,resist,targets,sets:(snap.sets||[]).map(x=>({name:x.set.name,pieces:x.n,bonuses:x.on.length}))};
}
export function rankValue(m,sort){if(sort.startsWith('flat:'))return m.resist[sort.slice(5)]?.flat;if(sort.startsWith('rating:'))return m.resist[sort.slice(7)]?.rating;return m[sort];}
export function ordered(results,sort){return results.slice().sort((a,b)=>{const x=rankValue(a.metrics,sort),y=rankValue(b.metrics,sort);return (finite(y)?y:-Infinity)-(finite(x)?x:-Infinity)||a.item.name.localeCompare(b.item.name)||a.item.id-b.item.id;});}
export async function scanEquipment(model,snap,{slot,q=null,evaluate,onProgress=()=>{},cancelled=()=>false,yieldEvery=8}={}){
 const active=new Set(snap.engine.equipped(snap.state,snap.items).map(x=>x.k));
 const inactive=Object.keys(snap.build.equip).filter(k=>!active.has(k));
 if(inactive.length)throw Error('Selected build contains inactive equipment: '+inactive.join(', ')+'. Remove incompatible items in Planner and save a valid build before comparing.');
 const base=metrics(model,snap),items=eligible(snap,slot),results=[],errors=[];let tested=0;
 for(const item of items){if(cancelled())return {cancelled:true,base,results,errors,tested,total:items.length};
  const quality=q===null?(snap.build.equip[slot]?.q??0):q;
  if(item.id===snap.build.equip[slot]?.id&&quality===snap.build.equip[slot]?.q){tested++;continue;}
  try{const swap=replacement(snap,slot,item,quality),next=await evaluate(swap.build);results.push({item,q:quality,...swap,metrics:metrics(model,next)});}catch(e){errors.push({id:item.id,message:e.message});}
  tested++;if(tested%yieldEvery===0){onProgress(tested,items.length);await new Promise(r=>setTimeout(r,0));}
 }
 onProgress(tested,items.length);return {cancelled:false,base,results,errors,tested,total:items.length};
}
