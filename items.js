import {journalControls} from './journal-controls.js?v=1.0';
import {url,restoreFilters,filterBar,shareButton,toolbar,action,mapLink,guideActions,monsterQuestPanel} from './connected-wiki.js?v=1.0';
import {mountAcquisition} from './acquisition.js?v=1.0';
import {sprite} from './planner-assets/wiki-item-sprite.js';
import {$,el,link,all,getItem,stat,pretty,rarities,colors} from './item-common.js';
let items=[],variants=[],page=0,request=0;const limit=24;
const color=r=>colors[rarities.indexOf(r)]||'#b6e5ff';
function artwork(item,quality,large=false){
 const frame=el('div',null,'item-artwork'+(large?' detail-artwork':''));
 const img=sprite(item);frame.append(img);
 if(img.tagName==='IMG'){
  const b=el('button',null,'artwork-zoom');b.type='button';b.textContent='⤢';b.title='Enlarge item artwork';b.setAttribute('aria-label','Enlarge item artwork');
  b.onclick=()=>{const dialog=document.createElement('dialog');dialog.className='artwork-viewer';const close=el('button','Close ×');close.type='button';close.onclick=()=>dialog.close();const picture=img.cloneNode();picture.loading='eager';dialog.style.setProperty('--rarity-color',frame.style.getPropertyValue('--rarity-color'));dialog.append(close,picture,el('p',item.name));document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();};frame.append(b);
 }
 setArtworkQuality(frame,quality);return frame;
}
function setArtworkQuality(frame,quality){frame.style.setProperty('--rarity-color',quality?color(quality):'#52758e');frame.dataset.rarity=quality||'';}
function opts(id,list){for(const x of list){const o=el('option',x);o.value=x;$(id).append(o);}}
function draw(){const s=$('search').value.toLowerCase().trim(),c=$('category').value,v=$('vocation').value,r=$('quality').value,l=$('level').value;const filtered=items.filter(x=>(!s||`${x.name} ${x.item_id}`.toLowerCase().includes(s))&&(!c||x.category===c)&&(!v||x.vocations.includes(v))&&(!r||variants.some(y=>y.item_id===x.item_id&&y.rarity===r))&&(!l||(x.required_level!=null&&x.required_level<=Number(l))));page=Math.max(0,Math.min(page,Math.ceil(filtered.length/limit)-1));$('cards').replaceChildren();$('status').textContent=`${filtered.length} items · ${items.length} in archive`;$('page').textContent=`${page+1} / ${Math.max(1,Math.ceil(filtered.length/limit))}`;$('prev').disabled=page===0;$('next').disabled=(page+1)*limit>=filtered.length;for(const x of filtered.slice(page*limit,(page+1)*limit)){const card=el('article',null,'item-card'),h=el('div',null,'item-title'),name=el('div');name.append(el('small',`ITEM #${x.item_id}`),el('h3',x.name));const recorded=rarities.filter(k=>variants.some(y=>y.item_id===x.item_id&&y.rarity===k));const displayed=r||recorded.at(-1);const art=artwork(x,displayed);h.append(name);const q=el('div',null,'qualities');for(const r of rarities.filter(r=>variants.some(y=>y.item_id===x.item_id&&y.rarity===r))){const b=el('small',r);b.style.color=color(r);q.append(b);}const b=el('button','View item →');b.onclick=()=>open(x.item_id,r||null);card.append(art,h,el('small',[x.category,x.vocations.join(', '),x.tier!=null?'Tier '+x.tier:null].filter(Boolean).join(' · ')),q,b);$('cards').append(card);}}
// Tooltip-inspired codex. All fields are optional; zero is a recorded value.
const known=v=>v!==null&&v!==undefined&&v!==''&&(!Array.isArray(v)||v.length>0)&&(!(typeof v==='object'&&!Array.isArray(v))||Object.keys(v).length>0);
const fmt=v=>Array.isArray(v)?v.map(fmt).join(', '):v&&typeof v==='object'?Object.entries(v).filter(([,x])=>known(x)).map(([k,x])=>pretty(k)+': '+fmt(x)).join(' · '):String(v);
const present=(...vals)=>vals.find(known);
function codexSection(title){const s=el('section',null,'codex-section');s.append(el('h2',title,'codex-section-title'));return s;}
function codexRow(parent,label,val,icon='◇',cls=''){if(!known(val))return;const row=el('div',null,'codex-stat '+cls),symbol=el('span',icon,'codex-symbol');symbol.setAttribute('aria-hidden','true');row.append(symbol,el('span',label,'codex-label'),el('strong',fmt(val),'codex-value'));parent.append(row);}
const unit=(v,s)=>known(v)?`${v}${s}`:null;
function codexCard(x,selected,initialView){
 const panel=el('article',null,'item-codex'),head=el('div',null,'codex-header'),art=artwork(x,null,true),n=el('div',null,'codex-name');
 const id=el('small',`ITEM #${x.item_id}`,'codex-id'),title=el('h1',x.name),category=el('p',x.category||'','codex-category'),level=el('p',null,'codex-level'),rarityLabel=el('p',null,'rarity-label');
 n.append(id,title,category,level,rarityLabel);head.append(art,n);panel.append(head);
 const tabs=el('div',null,'codex-tabs qualities');tabs.setAttribute('aria-label','Item quality');panel.append(tabs);
 const content=el('div',null,'codex-content');
 const acquisition=el('section');acquisition.hidden=true;let currentQuality=null;
 const sourceUI=mountAcquisition(acquisition,x,()=>currentQuality);
 const switcher=el('div',null,'acq-main-tabs');switcher.setAttribute('aria-label','Item view');
 const statsBtn=el('button','Item stats'),sourceBtn=el('button','Where to get it');
 function switchView(showSources){panel.classList.toggle('acq-active',showSources);statsBtn.setAttribute('aria-pressed',String(!showSources));sourceBtn.setAttribute('aria-pressed',String(showSources));content.hidden=showSources;acquisition.hidden=!showSources;if(showSources)sourceUI.open();}
 statsBtn.type=sourceBtn.type='button';statsBtn.onclick=()=>switchView(false);sourceBtn.onclick=()=>switchView(true);statsBtn.setAttribute('aria-pressed','true');sourceBtn.setAttribute('aria-pressed','false');switcher.append(statsBtn,sourceBtn);panel.append(switcher,content,acquisition);
 const fields=['damage_min','damage_max','rarity','tier','weight','required_level','vocations','category','upgrade_level','range','attack_speed_seconds','attack_speed','damage_type','sphere_regeneration_seconds','sphere_regeneration','maximum_spheres','max_spheres','double_hit_rating','double_hit_percent','physical_damage_bonus_percent','magic_damage_bonus_percent','familiar_damage_percent','socketed_jewels_efficiency_percent','crafted_by','statistics_display','stat_total_current','stat_total_max','smelting_second_material_chance_percent','smelting_first_material_displayed_amount','npc_value','source','source_time_seconds','sprite','image_data','item_id','name','status','image_url','updated_at'];
 const used=new Set(fields);
 function show(r){
  currentQuality=r;sourceUI.qualityChanged();panel.querySelector('.aj-controls')?.dispatchEvent(new Event('aj-refresh'));
  const d=x.details||{},v=x.variants.find(y=>y.rarity===r)||{},data={...d,...Object.fromEntries(Object.entries(v).filter(([,val])=>known(val)))};
  panel.style.setProperty('--codex-accent',r?color(r):'#7892a6');setArtworkQuality(art,r);rarityLabel.textContent=r||'Quality not recorded';rarityLabel.style.color=r?color(r):'#a8b8c4';
  title.textContent=x.name+(known(data.upgrade_level)&&Number(data.upgrade_level)>0&&!/\+\d+\s*$/.test(x.name)?` +${data.upgrade_level}`:'');
  const req=present(data.required_level,x.required_level);level.replaceChildren();if(known(req))level.append(document.createTextNode('Required Level: '),el('strong',String(req)));level.hidden=!known(req);category.hidden=!x.category;
  for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.textContent===r));content.replaceChildren();
  const base=codexSection('Item attributes');
  if(known(data.damage_min)||known(data.damage_max))codexRow(base,'Damage',`${data.damage_min??'?'} – ${data.damage_max??'?'}`,'⚔','emphasis');
  codexRow(base,'Rarity',r,'◆','rarity-stat');codexRow(base,'Tier',present(data.tier,x.tier),'✦');codexRow(base,'Weight',data.weight,'⚖');
  const voc=present(data.vocations,x.vocations);if(known(voc)){const prof=el('div',null,'codex-profession');prof.append(el('small','Only be wielded properly by'),el('strong',fmt(voc)));base.append(prof);}if(base.children.length>1)content.append(base);
  const combat=codexSection('Combat & bonuses');
  codexRow(combat,'Range',data.range,'↗');codexRow(combat,'Attack speed',present(unit(data.attack_speed_seconds,' seconds'),data.attack_speed),'⏱');codexRow(combat,'Sphere regeneration',present(unit(data.sphere_regeneration_seconds,' seconds'),data.sphere_regeneration),'◉');codexRow(combat,'Maximum spheres',present(data.maximum_spheres,data.max_spheres),'◉');codexRow(combat,'Damage type',data.damage_type,'✦');
  codexRow(combat,'Double hit rating',known(data.double_hit_rating)?`${data.double_hit_rating}${known(data.double_hit_percent)?` (${data.double_hit_percent}%)`:''}`:unit(data.double_hit_percent,'%'),'⚔');
  for(const [k,label,icon] of [['physical_damage_bonus_percent','Physical damage bonus','⚔'],['magic_damage_bonus_percent','Magic damage bonus','✧'],['familiar_damage_percent','Familiar damage','✦'],['socketed_jewels_efficiency_percent','Socketed jewels efficiency','◆']])codexRow(combat,label,unit(data[k],'%'),icon);
  for(const [k,val] of Object.entries(data))if(!used.has(k)&&!k.startsWith('smelting_')&&known(val))codexRow(combat,pretty(k),val);
  if(combat.children.length>1)content.append(combat);
  const effects=codexSection('Special effects');
  for(const [k,e] of Object.entries(x.effects||{})){
   if(!known(e))continue;const box=el('div',null,'codex-effect');box.append(el('h3',pretty(k)));
   if(k==='bleeding'&&['chance_percent','damage_min','damage_max','interval_seconds','duration_seconds'].every(k=>known(e[k]))){box.append(el('p',`${e.chance_percent}% chance to inflict ${e.damage_min}–${e.damage_max} bleeding damage every ${e.interval_seconds} seconds for ${e.duration_seconds} seconds.`));for(const [a,b] of Object.entries(e))if(!['chance_percent','damage_min','damage_max','interval_seconds','duration_seconds'].includes(a))codexRow(box,pretty(a),b);}
   else if(typeof e==='object')for(const [a,b] of Object.entries(e))codexRow(box,pretty(a),b);else box.append(el('p',fmt(e)));
   effects.append(box);
  }if(effects.children.length>1)content.append(effects);
  let progress=typeof data.statistics_display==='string'?data.statistics_display.match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/):null;
  const current=progress?Number(progress[1]):data.stat_total_current,max=progress?Number(progress[2]):data.stat_total_max;
  if(known(current)&&known(max)&&Number.isFinite(Number(current))&&Number.isFinite(Number(max))&&Number(max)>0&&Number(current)>=0){const section=codexSection('Sum of all statistics');const meter=el('div',null,'codex-meter');meter.setAttribute('role','progressbar');meter.setAttribute('aria-label','Sum of all statistics');meter.setAttribute('aria-valuemin','0');meter.setAttribute('aria-valuemax',String(max));meter.setAttribute('aria-valuenow',String(Math.min(Number(current),Number(max))));const fill=el('div',null,'codex-meter-fill');fill.style.width=`${Math.min(100,Number(current)/Number(max)*100)}%`;meter.append(fill,el('span',`${current}/${max}`));section.append(meter);content.append(section);}
  else if(known(data.statistics_display)){const section=codexSection('Sum of all statistics');codexRow(section,'Recorded value',data.statistics_display,'✦');content.append(section);}
  const craft=codexSection('Smelting & provenance');codexRow(craft,'Second material chance',unit(data.smelting_second_material_chance_percent,'%'),'◆');codexRow(craft,'First material amount',data.smelting_first_material_displayed_amount,'◆');for(const [k,val] of Object.entries(data))if(k.startsWith('smelting_')&&!used.has(k))codexRow(craft,pretty(k),val,'◆');codexRow(craft,'Crafted by',data.crafted_by,'⚒');
  const npc=data.npc_value;if(npc&&typeof npc==='object'){codexRow(craft,npc.npc?`NPC value · ${npc.npc}`:'NPC value',npc.value,'◈');codexRow(craft,'Transaction type',npc.transaction_type);}else codexRow(craft,'NPC value',npc,'◈');if(craft.children.length>1)content.append(craft);
  if(!r)content.append(el('p','No quality variants recorded yet.','codex-empty'));
 }
 for(const r of rarities.filter(r=>x.variants.some(y=>y.rarity===r))){const b=el('button',r);b.type='button';b.style.color=color(r);b.onclick=()=>show(r);tabs.append(b);}tabs.hidden=!tabs.children.length;
 show(selected&&x.variants.some(v=>v.rarity===selected)?selected:tabs.firstChild?.textContent);
 if(initialView==='sources')switchView(true);
 toolbar(panel,[shareButton(()=>url("items.html",{id:x.item_id,quality:currentQuality,view:acquisition.hidden?null:"sources"}),"Share item & quality")]);
 head.after(journalControls(()=>({kind:'item',id:x.item_id,title:x.name,quality:currentQuality})));
 return panel;
}
async function open(id,selected,initialView){const token=++request;if(!$('detail').open)$('detail').showModal();const body=$('detailBody');body.replaceChildren(el('p','Loading…'));try{const x=await getItem(id,true);if(token!==request)return;body.replaceChildren(codexCard(x,selected,initialView));}catch(e){if(token===request)body.replaceChildren(el('p',e.message||'Item unavailable','error'));}}
$('close').onclick=()=>$('detail').close();$('detail').addEventListener('close',()=>request++);for(const id of ['search','category','vocation','quality','level'])$(id).addEventListener('input',()=>{page=0;draw()});$('prev').onclick=()=>{page--;draw()};$('next').onclick=()=>{page++;draw()};try{[items,variants]=await Promise.all([all('items','*',true),all('item_variants','item_id,rarity')]);items.sort((a,b)=>a.name.localeCompare(b.name));opts('category',[...new Set(items.map(x=>x.category).filter(Boolean))].sort());opts('vocation',[...new Set(items.flatMap(x=>x.vocations))].sort());opts('quality',rarities);const fields={search:'q',category:'category',vocation:'vocation',quality:'quality',level:'level'};restoreFilters(fields);filterBar(document.querySelector('main'),fields,{character:true,onApply:()=>{page=0;draw()},reset:()=>{for(const id of Object.keys(fields))$(id).value='';page=0;draw()}});const bar=document.querySelector('main > .ra-connect-bar');$('status').before(bar);draw();const id=Number(new URLSearchParams(location.search).get('id'));if(id>0)open(id,new URLSearchParams(location.search).get('quality'),new URLSearchParams(location.search).get('view'));}catch(e){$('status').textContent=e.message;$('status').className='error';}
