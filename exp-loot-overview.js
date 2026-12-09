import {all,el,link,lootFor,renderMonsterLoot} from './monster-common.js';
import {plannerData} from './exp-guide-tips.js?v=1.2';
const norm=v=>String(v??'').trim().toUpperCase().replace(/^VOCATION_/,'').replace(/[^A-Z0-9]/g,'');
const idOf=v=>Number.isSafeInteger(Number(v))&&Number(v)>0?Number(v):null;
const gearSlots=new Set(['hand','two','armor','head','neck','feet','backpack','legs','ring']);
// Merge individual rolls, shared pools and Wiki-edited loot links by item ID, not name or chance.
export function collectDropIds(monsters,linked){const ids=new Set();for(const m of monsters)for(const l of m.source_data?.lo||[])for(const v of Array.isArray(l.i)?l.i:[l.i]){const id=idOf(v);if(id!==null)ids.add(id);}for(const l of linked){const id=idOf(l.item_id);if(id!==null)ids.add(id);}return ids;}
export function summarizeLoot(ids,publishedItems,seed){
 const vocs=seed?.voc||[],classes=new Map(vocs.map(v=>[norm(v.id),{id:v.id,name:v.name,count:0,items:[]} ]));const planner=new Map((seed?.items||[]).map(i=>[idOf(i.id),i]));const db=new Map(publishedItems.filter(i=>i.status==='published').map(i=>[idOf(i.item_id),i]));let classified=0,shared=0,unclassified=0,unpublished=0;
 for(const id of new Set(ids)){const item=db.get(id);if(!item){unpublished++;continue;}const src=planner.get(id);const explicit=Array.isArray(item.vocations)&&item.vocations.length?item.vocations:null;
 // Planner equipment slot or explicit equipment category. Never infer class from item name.
 const equipment=gearSlots.has(src?.slot)||/^(?:equipment|weapons?|armor|armour|helmets?|headgear|legs|boots|shields?|quivers?|rings?|amulets?|necklaces?|backpacks?|wands?|staff|staves|swords?|axes|bows?|crossbows?|gloves|gauntlets)$/i.test(String(item.category||'').trim());
 if(!equipment){unclassified++;continue;}
 const raw=explicit??(Array.isArray(src?.voc)?src.voc:null);if(raw===null){unclassified++;continue;}const keys=[...new Set(raw.map(norm))];if(!keys.length||keys.every(k=>['ALL','ALLCLASSES','ALLVOCATIONS','ANY'].includes(k))||(classes.size&&keys.length===classes.size&&keys.every(k=>classes.has(k)))){shared++;continue;}
 const valid=keys.filter(k=>classes.has(k));if(!valid.length){unclassified++;continue;}classified++;for(const k of valid){const c=classes.get(k);c.count++;c.items.push(item);}
 }
 return {classes:[...classes.values()].filter(c=>c.count).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)),classified,shared,unclassified,unpublished};
}
const note=t=>el('p',t,'mb-muted');
async function loadOverview(monsters){
 const [planner,linked]=await Promise.all([plannerData(),(async()=>{const out=[];for(let i=0;i<monsters.length;i+=40){const batch=monsters.slice(i,i+40);out.push(...await all('monster_loot','item_id,monster_id',q=>q.in('monster_id',batch.map(m=>m.id))));}return out;})()]);
 const ids=collectDropIds(monsters,linked),items=[];const list=[...ids];for(let i=0;i<list.length;i+=100){const part=list.slice(i,i+100);items.push(...await all('items','item_id,name,category,vocations,status',q=>q.in('item_id',part).eq('status','published'),'item_id'));}return {ids,summary:summarizeLoot(ids,items,planner.seed)};
}
export function mountLootOverview(host,monsters){
 host.classList.add('ra-loot-overview');host.replaceChildren(el('h3','Loot Overview'),note('Loading recorded class equipment…'));
 void loadOverview(monsters).then(({ids,summary:s})=>{if(!host.isConnected)return;host.replaceChildren(el('h3','Loot Overview'));if(!ids.size){host.append(note('No loot recorded yet.'));return;}
 if(s.classes.length){const top=s.classes.filter(c=>c.count===s.classes[0].count);host.append(el('strong','Most class-specific equipment: '+top.map(c=>c.name).join(' / '),'ra-loot-leading'));const grid=el('div',null,'ra-loot-class-grid');for(const c of s.classes){const card=el('div',null,'ra-loot-class-card');card.append(el('strong',c.name),el('span',`${c.count} distinct equipment item${c.count===1?'':'s'}`,'mb-muted'));const d=el('details');d.append(el('summary','View items'));for(const i of c.items.sort((a,b)=>a.name.localeCompare(b.name)))d.append(link(i.name,`items.html?id=${encodeURIComponent(i.item_id)}&view=sources`));card.append(d);grid.append(card);}host.append(grid,note('Based on distinct published equipment with documented class requirements, not drop frequency, market value or build performance. Multi-class items count once for each eligible class.'));}
 else host.append(note('No reliable class preference can be established from the recorded equipment.'));
 if(s.shared)host.append(note(`${s.shared} shared equipment item${s.shared===1?'':'s'} recorded.`));if(s.unclassified||s.unpublished)host.append(note('Other drops include materials, items without a verified equipment classification, or items not in the published Item Codex.'));
 appendDetails(host,monsters);
 }).catch(e=>{console.error(e);if(host.isConnected){host.replaceChildren(el('h3','Loot Overview'),note('Class loot overview temporarily unavailable.'));appendDetails(host,monsters);}});
}
function appendDetails(host,monsters){const outer=el('details',null,'lib-loot ra-loot-full');outer.append(el('summary','View recorded loot'),note('Drop chances refer to individual monsters or shared pools, not the entire hunting spot.'));for(const m of monsters){const d=el('details',null,'lib-loot'),content=el('div',null,'lib-loot-body');d.append(el('summary',m.name),content);let loaded=false,loading=false;d.addEventListener('toggle',async()=>{if(!d.open||loaded||loading)return;loading=true;content.textContent='Loading loot…';try{const loot=await lootFor(m.id);content.replaceChildren();await renderMonsterLoot(content,m,loot);loaded=true;}catch(e){content.textContent='Loot temporarily unavailable. Close and reopen to retry.';console.error(e);}finally{loading=false;}});outer.append(d);}host.append(outer);}
