// Shared pure library: persisted placement wins; legacy grouping is read-only.
export const text=v=>String(v??'').trim();
const norm=v=>text(v).normalize('NFKC').toLowerCase();
export const sortRows=(a,b)=>(a.sort_order??0)-(b.sort_order??0)||text(a.name).localeCompare(text(b.name),'en',{numeric:true})||text(a.id).localeCompare(text(b.id));
export function legacyNames(q,category){
 const cat=text(category?.name)||'Other quests';
 const loc=text(q.location);
 // Known city labels from existing archive. Prefer explicit city in category or location.
 const known=['Chaeck','Cirith'];
 const city=known.find(c=>new RegExp(`\\b${c}\\b`,'i').test(cat))||known.find(c=>new RegExp(`\\b${c}\\b`,'i').test(loc))||loc||'Other locations';
 let folder=cat.replace(new RegExp(`^${city.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\s*[-–—:]\\s*`,'i'),'').replace(new RegExp(`\\s*[-–—:]\\s*${city.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}$`,'i'),'').replace(/[.“”"\s]+$/g,'').replace(/^[“".\s]+/g,'');
 if(/the beginning/i.test(cat))folder='The Beginning';
 return {city,folder:folder||'Other quests'};
}
const virtual=(type,...names)=>`legacy:${type}:${names.map(n=>encodeURIComponent(norm(n))).join(':')}`;
export const part=q=>{const m=text(q.title).match(/\b(?:part|chapter|stage)\s*\.?\s*(\d+)\b/i);return m?Number(m[1]):null;};
export function compareQuests(a,b){
 const ao=a.placement?.sort_order,bo=b.placement?.sort_order;
 if(ao!=null||bo!=null){const d=(ao??1e9)-(bo??1e9);if(d)return d;}
 const ap=part(a),bp=part(b); if(ap!=null&&bp!=null&&ap!==bp)return ap-bp;
 return (a.required_level??1e9)-(b.required_level??1e9)||text(a.title).localeCompare(text(b.title),'en',{numeric:true})||text(a.id).localeCompare(text(b.id));
}
export function library({quests=[],categories=[],cities=[],folders=[],entries=[]}, {admin=false}={}){
 const cs=new Map(cities.filter(c=>admin||c.status==='published').map(c=>[c.id,{...c,folders:[]} ]));
 const fs=new Map();const cats=new Map(categories.map(c=>[c.id,c]));const assignments=new Map(entries.map(e=>[e.quest_id,e]));
 for(const f of folders){if(!cs.has(f.city_id)||(!admin&&f.status!=='published'))continue;fs.set(f.id,{...f,quests:[]});}
 const byName=new Map([...cs.values()].map(c=>[norm(c.name),c]));
 const byFolder=new Map([...fs.values()].map(f=>[`${f.city_id}\u0000${norm(f.name)}`,f]));
 const hidden=[],unassigned=[];
 for(const q of quests){if(!admin&&q.status&&q.status!=='published')continue;const a=assignments.get(q.id);
  if(a){if(fs.has(a.folder_id))fs.get(a.folder_id).quests.push({...q,placement:a});else hidden.push(q);continue;}
  unassigned.push(q);const cat=cats.get(q.category_id);const n=legacyNames(q,cat);let c=byName.get(norm(n.city));
  if(!c){c={id:virtual('city',n.city),name:n.city,virtual:true,sort_order:10000,folders:[]};cs.set(c.id,c);byName.set(norm(c.name),c);}
  const k=`${c.id}\u0000${norm(n.folder)}`;let f=byFolder.get(k);
  if(!f){f={id:virtual('folder',c.id,n.folder),city_id:c.id,name:n.folder,virtual:true,sort_order:/^the beginning$/i.test(n.folder)?-10:/^introduction$/i.test(n.folder)?-5:10000,cover_url:cat?.image_url,quests:[]};fs.set(f.id,f);byFolder.set(k,f);}
  f.quests.push(q);
 }
 for(const f of fs.values()){f.quests.sort(compareQuests);if(f.virtual&&!f.cover_url)f.cover_url=f.quests.find(q=>q.thumbnail)?.thumbnail;cs.get(f.city_id)?.folders.push(f);}
 for(const c of cs.values()){c.folders.sort(sortRows);if(c.virtual&&!c.cover_url)c.cover_url=c.folders.find(f=>f.cover_url)?.cover_url;}
 return {cities:[...cs.values()].sort(sortRows),folders:fs,hidden,unassigned};
}
export function searchQuests(quests,categories,q,category='all'){
 const cats=new Map(categories.map(c=>[c.id,c.name]));const needle=norm(q);
 return quests.filter(x=>(!x.status||x.status==='published')&&(category==='all'||(category==='uncategorized'?!cats.has(x.category_id):x.category_id===category))&&norm([x.title,x.description,x.location,x.quest_giver,x.required_level,cats.get(x.category_id)].join(' ')).includes(needle)).sort(compareQuests);
}
