import {el,link,rarities} from './item-common.js';
import {all,monsterImage} from './monster-common.js';
const quality=r=>rarities.find(q=>q.toLowerCase()===String(r||'').toLowerCase())||'Unspecified';
const itemMatches=(l,id)=>Array.isArray(l.i)?l.i.includes(id):l.i===id;
const labelRate=(c,pool=false)=>typeof c==='number'&&Number.isFinite(c)?(c>=0&&c<=100?`${c}%${pool?' pool chance':''}`:`Source value ${c} (not a probability)`):'Chance not recorded';
const number=v=>v==null?'':Number(v).toLocaleString('en-US');
const published=m=>m&&m.status==='published';
let chestPromise,plannerPromise;
const fetchJson=url=>fetch(url).then(r=>{if(!r.ok)throw Error('Data unavailable');return r.json();});
function cachedChest(){return chestPromise??=fetchJson('assets/chests.json').catch(e=>{chestPromise=null;throw e;});}
function cachedPlanner(){return plannerPromise??=fetchJson('planner-assets/planner.json').then(d=>new Map(d.seed.items.map(i=>[i.id,i]))).catch(e=>{plannerPromise=null;throw e;});}
const columns='id,name,family,health,experience,image_url,status,source_data';
const spotColumns='id,title,location,recommended_level,status';
export function mergeMonsterLoot(id,source,linked){
 const map=new Map();const get=m=>{if(!map.has(m.id))map.set(m.id,{monster:m,rolls:[],spots:[]});return map.get(m.id);};
 for(const m of source){if(!published(m))continue;for(const l of m.source_data?.lo||[]){if(!itemMatches(l,id))continue;get(m).rolls.push({quality:'Unspecified',pool:Array.isArray(l.i)&&l.i.length>1,quantity:l.x!=null?`Up to ${l.x} ×`:'Quantity not recorded',chance:l.c,origin:'Bestiary',poolSize:Array.isArray(l.i)?l.i.length:0});}}
 for(const l of linked){if(!published(l.monsters)||l.item_id!==id)continue;const group=get(l.monsters);const direct=group.rolls.filter(r=>r.origin==='Bestiary'&&!r.pool);if(l.source_imported&&direct.length===1)continue;
 const min=l.quantity_min,max=l.quantity_max;const quantity=min==null&&max==null?'Quantity not recorded':min==null?`Up to ${max} ×`:max==null?`At least ${min} ×`:min===max?`${min} ×`:`${min}–${max} ×`;
 const row={quality:quality(l.rarity),pool:false,quantity,chance:l.chance,origin:l.source_imported?'Linked Bestiary':'Wiki record',notes:l.notes};
 // A manually edited unspecified record supersedes one direct imported reference, never a pool or repeated roll.
 if(!l.source_imported&&row.quality==='Unspecified'&&direct.length===1)group.rolls.splice(group.rolls.indexOf(direct[0]),1);
 group.rolls.push(row);
 }
 return [...map.values()];
}
async function monsterSources(id){
 const result=await Promise.allSettled([
 all('monsters',columns,q=>q.eq('status','published').contains('source_data',{lo:[{i:id}]})),
 all('monsters',columns,q=>q.eq('status','published').contains('source_data',{lo:[{i:[id]}]})),
 all('monster_loot',`id,item_id,monster_id,rarity,quantity_min,quantity_max,chance,notes,source_imported,monsters(${columns})`,q=>q.eq('item_id',id).eq('monsters.status','published'))
 ]);
 if(result.every(r=>r.status==='rejected'))throw Error('Monster loot unavailable');
 const source=[...new Map([...result.slice(0,2).flatMap(r=>r.status==='fulfilled'?r.value:[]),...(result[2].status==='fulfilled'?result[2].value.map(l=>l.monsters).filter(published):[])].map(m=>[m.id,m])).values()];
 const groups=mergeMonsterLoot(id,source,result[2].status==='fulfilled'?result[2].value:[]);
 let spotError=false;
 // Only request EXP links for matching monsters; never guess locations from monster names.
 try{for(let i=0;i<groups.length;i+=40){const batch=groups.slice(i,i+40),byId=new Map(batch.map(g=>[g.monster.id,g]));const rows=await all('exp_spot_monsters',`monster_id,exp_spot_id,exp_spots(${spotColumns})`,q=>q.in('monster_id',batch.map(g=>g.monster.id)).eq('exp_spots.status','published'),'exp_spot_id');for(const row of rows){const g=byId.get(row.monster_id);if(g&&published(row.exp_spots)&&!g.spots.some(s=>s.id===row.exp_spots.id))g.spots.push(row.exp_spots);}}}catch(e){spotError=true;console.warn('EXP source links:',e);}
 return {groups,partial:result.some(r=>r.status==='rejected'),spotError};
}
async function questSources(id){const rows=await all('quest_item_rewards','quest_id,item_id,rarity,quantity,quests(id,title,required_level,location,status)',q=>q.eq('item_id',id).eq('quests.status','published'),'quest_id');return rows.filter(r=>published(r.quests));}
async function treasureSources(id){const rows=await cachedChest();return rows.flatMap(c=>{const rewards=c.rewards.filter(r=>r.itemIds.includes(id));return rewards.length?[{...c,rewards}]:[];});}
function button(text,fn){const b=el('button',text);b.type='button';b.onclick=fn;return b;}
function meta(text){return el('p',text,'acq-muted');}
function qtag(r){const s=el('span',r==='Unspecified'?'Quality unspecified':r,'acq-quality');s.dataset.quality=r;return s;}
function matches(r,f){return f==='All'||r===f||r==='Unspecified';}
function routeLink(text,path,id){return link(text,`${path}?id=${encodeURIComponent(id)}`);}
function details(title,body){const d=el('details',null,'acq-group');d.append(el('summary',title),body);return d;}
function rateRank(g){return Math.max(-1,...g.rolls.filter(r=>!r.pool&&typeof r.chance==='number'&&r.chance>=0&&r.chance<=100).map(r=>r.chance));}
export function mountAcquisition(host,item,getQuality){
 let active='monsters',filter='All',sort='chance',page=0;const limit=8;const states={monsters:{},quests:{},treasures:{},planner:{}};
 const intro=el('div',null,'acq-intro');intro.append(el('div','ITEM ACQUISITION','acq-kicker'),el('h2','Where to get this item'),meta('Explore recorded sources and compare the item with your current build.'));
 const controls=el('div',null,'acq-controls');const f=el('select');f.setAttribute('aria-label','Reward quality');for(const r of ['All',...rarities]){const o=el('option',r==='All'?'All reward qualities':r+' + unspecified');o.value=r;f.append(o);}f.onchange=()=>{filter=f.value;page=0;draw();};const fLabel=el('label','Reward quality');fLabel.append(f);controls.append(fLabel);
 const tabs=el('div',null,'acq-tabs'),content=el('div',null,'acq-body');content.setAttribute('aria-live','polite');
 const names={monsters:'Monster drops',quests:'Quest rewards',treasures:'Treasures',planner:'Build preview'};const loaders={monsters:()=>monsterSources(item.item_id),quests:()=>questSources(item.item_id),treasures:()=>treasureSources(item.item_id),planner:()=>cachedPlanner().then(m=>m.get(item.item_id)||null)};
 function count(key){const s=states[key];if(s.status==='error')return ' · !';if(s.status!=='ready'||key==='planner')return '';return ' · '+(key==='monsters'?s.data.groups.length:key==='quests'?new Set(s.data.map(x=>x.quest_id)).size:s.data.length);}
 function renderTabs(){for(const [k,n] of Object.entries(names)){let b=tabs.querySelector(`[data-key="${k}"]`);if(!b){b=button(n,()=>{active=k;page=0;load(k);draw();});b.dataset.key=k;tabs.append(b);}b.textContent=n+count(k);b.setAttribute('aria-pressed',String(k===active));}}
 async function load(k,force=false){const s=states[k];if(s.status==='loading'||(!force&&s.status==='ready'))return;s.status='loading';renderTabs();if(active===k)draw();try{s.data=await loaders[k]();s.status='ready';}catch(e){s.status='error';console.warn('Acquisition '+k,e);}renderTabs();if(active===k)draw();}
 function rowsPage(rows,renderer){const pages=Math.max(1,Math.ceil(rows.length/limit));page=Math.max(0,Math.min(page,pages-1));for(const row of rows.slice(page*limit,(page+1)*limit))content.append(renderer(row));if(pages>1){const prev=button('← Previous',()=>{page--;draw();}),next=button('Next →',()=>{page++;draw();});prev.disabled=page===0;next.disabled=page+1>=pages;const nav=el('div',null,'acq-pager');nav.append(prev,el('span',`${page+1} / ${pages}`),next);content.append(nav);}}
 function empty(text){content.append(meta(text));}
 function draw(){renderTabs();controls.hidden=active==='planner';content.replaceChildren();const state=states[active];if(state.status==='loading'){empty('Loading '+names[active].toLowerCase()+'…');return;}if(state.status==='error'){empty('This source is temporarily unavailable. Other categories are still accessible.');content.append(button('Retry',()=>load(active,true)));return;}if(state.status!=='ready')return;
 if(active==='monsters'){
 const {groups,partial,spotError}=state.data;
 if(partial)content.append(el('p','Some loot records could not be loaded; results may be incomplete.','acq-warning'));
 if(spotError)content.append(el('p','Some linked hunting grounds could not be loaded.','acq-warning'));
 const rows=groups.map(g=>({...g,rolls:g.rolls.filter(r=>matches(r.quality,filter))})).filter(g=>g.rolls.length);
 rows.sort((a,b)=>sort==='name'?a.monster.name.localeCompare(b.monster.name):sort==='level'?(a.monster.source_data?.lv??Infinity)-(b.monster.source_data?.lv??Infinity)||a.monster.name.localeCompare(b.monster.name):rateRank(b)-rateRank(a)||a.monster.name.localeCompare(b.monster.name));
 const bar=el('div',null,'acq-list-head');const sel=el('select');sel.setAttribute('aria-label','Sort monsters');for(const [v,t] of [['chance','Highest recorded direct chance'],['level','Lowest monster level'],['name','Name A–Z']]){const o=el('option',t);o.value=v;sel.append(o);}sel.value=sort;sel.onchange=()=>{sort=sel.value;page=0;draw();};bar.append(el('strong',`${rows.length} matching monsters`),sel);content.append(bar,meta('Each chance is a separate recorded roll; pool chances are not individual item probabilities. Unspecified quality is not a guarantee of your chosen quality.'));
 if(!rows.length)empty('No matching monster drops recorded.');
 rowsPage(rows,g=>{const m=g.monster,card=el('article',null,'acq-card'),head=el('div',null,'acq-monster-head'),title=el('div');title.append(routeLink(m.name,'monsters.html',m.id),meta([m.source_data?.lv!=null?'Level '+m.source_data.lv:'',m.health!=null?'HP '+number(m.health):'',m.experience!=null?'EXP '+number(m.experience):''].filter(Boolean).join(' · ')));head.append(monsterImage(m),title);card.append(head);for(const r of g.rolls){const line=el('div',null,'acq-roll');line.append(el('strong',labelRate(r.chance,r.pool)),qtag(r.quality),meta([r.quantity,r.pool?`Shared pool (${r.poolSize} entries)`:r.origin,r.notes].filter(Boolean).join(' · ')));card.append(line);}if(g.spots.length){const body=el('div',null,'acq-spots');for(const s of g.spots){const row=el('div');row.append(routeLink(s.title,'exp-spot.html',s.id),meta([s.location,s.recommended_level!=null?'Recommended level '+s.recommended_level:''].filter(Boolean).join(' · ')));body.append(row);}card.append(details(`Linked hunting grounds (${g.spots.length})`,body));}else card.append(meta(spotError?'Hunting grounds not fully loaded.':'No published hunting grounds linked yet.'));return card;});
 }else if(active==='quests'){
 const grouped=new Map();for(const r of state.data.filter(r=>matches(quality(r.rarity),filter))){if(!grouped.has(r.quest_id))grouped.set(r.quest_id,{q:r.quests,rewards:[]});grouped.get(r.quest_id).rewards.push(r);}const rows=[...grouped.values()].sort((a,b)=>(a.q.required_level??Infinity)-(b.q.required_level??Infinity)||a.q.title.localeCompare(b.q.title));content.append(el('strong',`${rows.length} matching quests`),meta('Only published quests with a structured reward linked to this item ID are listed. Text-only rewards may be missing.'));if(!rows.length)empty('No matching quest rewards recorded.');rowsPage(rows,({q,rewards})=>{const c=el('article',null,'acq-card');c.append(el('h3',q.title),meta([q.required_level!=null?'Level '+q.required_level:'',q.location].filter(Boolean).join(' · ')));for(const r of rewards){const row=el('div',null,'acq-roll');row.append(el('strong',`${r.quantity} ×`),qtag(quality(r.rarity)));c.append(row);}c.append(routeLink('Open quest →','quest.html',q.id));return c;});
 }else if(active==='treasures'){
 const rows=state.data.map(c=>({...c,rewards:c.rewards.filter(r=>matches(quality(r.quality),filter))})).filter(c=>c.rewards.length).sort((a,b)=>a.title.localeCompare(b.title));content.append(el('strong',`${rows.length} matching treasures`),meta('Treasure locations and rewards may contain spoilers. Shared reward pools do not guarantee this specific item.'));if(!rows.length)empty('No matching treasure rewards recorded.');rowsPage(rows,c=>{const card=el('article',null,'acq-card');card.append(el('h3',c.title));for(const r of c.rewards){const row=el('div',null,'acq-roll');row.append(el('strong',`${r.amount} ×`),qtag(quality(r.quality)),meta([r.itemIds.length>1?'Shared reward pool':'',r.vocation?'Class restriction: '+r.vocation.replace(/^is/,''):'',r.questItem?'Quest item':''].filter(Boolean).join(' · ')));card.append(row);}const actions=el('div',null,'acq-actions');actions.append(routeLink('Open treasure →','chests.html',c.id));if(c.mapAvailable&&c.position)actions.append(link('Show on World Map',`world-map.html?chest=${encodeURIComponent(c.id)}`));else actions.append(meta('Map position unavailable.'));card.append(actions);return card;});
 }else{
 const it=state.data;if(!it){empty('This item is not in the current Build Planner dataset. It may be a quest item, material, or newer equipment.');content.append(link('Open Build Planner','planner.html'));return;}
 const slots={neck:[['neck','Amulet']],head:[['head','Helmet']],armor:[['armor','Armor']],legs:[['legs','Legs']],feet:[['feet','Boots']],ring:[['ring1','Ring 1'],['ring2','Ring 2']],hand:[['lhand','Left hand'],['rhand','Right hand']],two:[['lhand','Weapon slot']]};const choices=it.wtype==='ammo'?[['ammo','Ammunition']]:slots[it.slot];
 if(!choices){empty('This item is present in the planner data but has no supported equipment slot.');return;}
 content.append(el('h3',it.name),meta([it.level!=null?'Required level '+it.level:'',it.tier!=null?'Tier '+it.tier:'',(it.voc||[]).map(v=>v.replace('VOCATION_','')).join(', ')||'All classes'].filter(Boolean).join(' · ')),meta('Preview the item against your current character. No equipment changes are made until you explicitly click Equip selected item.'));
 const sel=el('select');sel.setAttribute('aria-label','Equipment slot');for(const [v,t] of choices){const o=el('option',t);o.value=v;sel.append(o);}const l=el('label','Equipment slot');l.append(sel);const a=link('Preview in Build Planner →','#');const update=()=>{const q=getQuality();a.href=`planner.html?previewItem=${encodeURIComponent(item.item_id)}&quality=${encodeURIComponent(q||'Normal')}&slot=${encodeURIComponent(sel.value)}`;};sel.onchange=update;update();content.append(l,a,meta('Uses the planner’s existing item dataset and approximate stat calculations. The item’s Codex quality is carried into the preview.'));
 }}
 host.append(intro,tabs,controls,content);host.classList.add('acq-panel');
 return {open(){load(active);draw();},qualityChanged(){if(active==='planner'&&states.planner.status==='ready')draw();}};
}
