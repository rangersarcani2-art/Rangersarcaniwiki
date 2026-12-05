import {supabase} from './supabase.js';
export {supabase};
export const $=id=>document.getElementById(id);
export const rarities=['Unspecified','Normal','Rare','Perfect','Legendary','Mythic'];
export const colors={Normal:'#8bc775',Rare:'#73b9ff',Perfect:'#bb99f5',Legendary:'#f0b05a',Mythic:'#ff8787',Unspecified:'#a4bacd'};
export function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
export function btn(text,fn){const b=el('button',text);b.type='button';b.onclick=fn;return b;}
export function link(text,url){const a=el('a',text,'mb-btn');a.href=url;return a;}
export async function all(table,columns='*',filter=q=>q,order='id') {const out=[];for(let offset=0;;offset+=500){const {data,error}=await filter(supabase.from(table).select(columns)).order(order).range(offset,offset+499);if(error)throw error;out.push(...data);if(data.length<500)return out;}}
function placeholder(){const p=el('div','◇','mb-art mb-placeholder');p.setAttribute('aria-label','No image');return p;}
export function atlasIcon(index,name,kind='monster'){
 const cols=kind==='monster'?32:64, rows=kind==='monster'?20:45;
 if(!Number.isInteger(index)||index<0||index>=cols*rows)return placeholder();
 const cell=el('span',null,'mb-art mb-atlas mb-atlas-'+kind);cell.setAttribute('role','img');cell.setAttribute('aria-label',name||kind);
 const pic=el('span',null,'mb-sprite');pic.style.backgroundImage=`url(${new URL(kind==='monster'?'./assets/monster-icons.webp':'./planner-assets/item-icons.webp',import.meta.url).href})`;
 pic.style.backgroundSize=`${cols*100}% ${rows*100}%`;pic.style.backgroundPosition=`${(index%cols)/(cols-1)*100}% ${Math.floor(index/cols)/(rows-1)*100}%`;cell.append(pic);return cell;
}
export function image(url,name,index,kind='monster'){let safe;try{const u=new URL(url);if(u.protocol==='https:')safe=u.href;}catch{}const fallback=()=>atlasIcon(index,name,kind);if(!safe)return fallback();const i=el('img',null,'mb-art');i.src=safe;i.alt=name;i.loading='lazy';i.onerror=()=>i.replaceWith(fallback());return i;}
export const monsterImage=m=>image(m.image_url,m.name,m.source_data?.s);
let itemMapPromise;function itemMap(){return itemMapPromise??=import('./planner-assets/item-icon-map.js').then(x=>x.itemIcons).catch(()=>({}));}
let publishedItemsPromise;export function publishedItems(){return publishedItemsPromise??=all('items','item_id,name,image_url',q=>q.eq('status','published'),'item_id').then(a=>new Map(a.map(x=>[x.item_id,x]))).catch(e=>{publishedItemsPromise=null;throw e;});}
export function dropRow(l,index){const item=l.items;if(!item)return null;const row=el('div',null,'mb-row'),body=el('div');body.append(link(item.name,`items.html?id=${encodeURIComponent(item.item_id)}`));if(l.rarity!=='Unspecified'){const r=el('span',' · '+l.rarity,'mb-rarity');r.style.color=colors[l.rarity];body.append(r);}if(l.notes)body.append(el('div',l.notes,'mb-muted'));const quantities=l.quantity_min==null&&l.quantity_max==null?'':l.quantity_min==null?`Up to ${l.quantity_max}`:l.quantity_max==null?`Min. ${l.quantity_min}`:l.quantity_min===l.quantity_max?`×${l.quantity_min}`:`×${l.quantity_min}–${l.quantity_max}`;row.append(image(item.image_url,item.name,index,'item'),body,el('span',[quantities,l.chance==null?'':`${l.chance}%`].filter(Boolean).join(' · '),'mb-drop'));return row;}
export function monsterCard(m){const card=el('div',null,'mb-card'),head=el('div',null,'mb-head'),title=el('div');title.append(el('div',m.family||'Monster','mb-kicker'),el('h3',m.name));head.append(monsterImage(m),title);card.append(head);const stats=[m.source_data?.lv==null?null:`Level ${m.source_data.lv}`,m.health==null?null:`HP ${Number(m.health).toLocaleString('en-US')}`,m.experience==null?null:`EXP ${Number(m.experience).toLocaleString('en-US')}`].filter(Boolean);if(stats.length)card.append(el('div',stats.join(' · '),'mb-muted'));card.append(link('View monster →',`monsters.html?id=${encodeURIComponent(m.id)}`));return card;}
export async function lootFor(id,published=true){return all('monster_loot','*,items(item_id,name,image_url,status)',q=>q.eq('monster_id',id)).then(rows=>rows.filter(r=>r.items&&(!published||r.items.status==='published')));}
// Reference entries retain pools, repeated rolls and source values outside 0–100.
export async function renderMonsterLoot(host,m,linked){
 const src=Array.isArray(m.source_data?.lo)?m.source_data.lo:[], map=await itemMap();
 let items;try{items=await publishedItems();}catch{items=new Map();}
 const counts=new Map();for(const l of src){if(Number.isInteger(l.i))counts.set(l.i,(counts.get(l.i)||0)+1);}
 const represented=new Set();let n=0;
 for(const r of linked){const l=src.find(x=>x.i===r.item_id);const row=dropRow(r,l?.s??map[r.item_id]);if(row){host.append(row);n++;if(r.rarity==='Unspecified')represented.add(r.item_id);}}
 for(const l of src){if(Number.isInteger(l.i)&&counts.get(l.i)===1&&represented.has(l.i)&&l.c>=0&&l.c<=100)continue;
  const row=el('div',null,'mb-row'),body=el('div'),ids=Array.isArray(l.i)?l.i:[l.i];
  const item=ids.length===1?items.get(ids[0]):null;
  if(item)body.append(link(l.n,`items.html?id=${encodeURIComponent(item.item_id)}`));else body.append(el('strong',l.n));
  if(ids.length>1){const group=el('div',null,'mb-source-links');for(const id of ids){const x=items.get(id);if(x)group.append(link(x.name,`items.html?id=${encodeURIComponent(id)}`));}body.append(el('div','Shared loot pool · chance applies to the whole entry','mb-muted'),group);}
  else if(!item)body.append(el('div',`Item #${ids[0]} · not in the published Item Codex`,'mb-muted'));
  const rate=typeof l.c==='number'?(l.c>100||l.c<0?`Source value ${l.c}% (not a probability)`:`${l.c}%`):'';
  row.append(image(item?.image_url,l.n,l.s,'item'),body,el('span',[l.x!=null?`Up to ${l.x}×`:'',rate].filter(Boolean).join(' · '),'mb-drop'));host.append(row);n++;
 }
 if(!n)host.append(el('p','No loot recorded yet.','mb-muted'));
}
export async function showSpotMonsters(host,id){const section=el('section',null,'mb-section');section.append(el('div','BESTIARY','mb-kicker'),el('h2','Monsters & Loot'));try{const rows=await all('exp_spot_monsters','*,monsters(*)',q=>q.eq('exp_spot_id',id),'sort_order');const ms=rows.map(r=>r.monsters).filter(m=>m&&m.status==='published');if(!ms.length)return;const grid=el('div',null,'mb-grid');for(const m of ms)grid.append(monsterCard(m));section.append(grid,el('h3','Recorded loot'));const lootHost=el('div','Loading loot…','mb-muted');section.append(lootHost);host.append(section);try{const groups=await Promise.all(ms.map(async m=>[m,await lootFor(m.id)]));lootHost.replaceChildren();for(const [m,loot] of groups){const sub=el('div');sub.append(el('h3',m.name));await renderMonsterLoot(sub,m,loot);lootHost.append(sub);}}catch(e){lootHost.textContent='Loot temporarily unavailable.';console.error(e);}}catch(e){console.error(e);}}
