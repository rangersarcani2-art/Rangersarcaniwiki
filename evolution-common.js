export const $=id=>document.getElementById(id);
export function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=String(text);if(cls)n.className=cls;return n}
export function button(text,fn){const n=el('button',text);n.type='button';n.onclick=fn;return n}
export function link(text,url){const n=el('a',text,'button');n.href=url;return n}
export const vocName=s=>String(s||'').replace(/^VOCATION_/,'').toLowerCase().replace(/^./,x=>x.toUpperCase());
export const fmt=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:2}):'Not recorded';
export async function json(path){const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error(`${path}: HTTP ${r.status}`);return r.json()}
export async function db(){return (await import('./supabase.js')).supabase}
export async function admin(){const s=await db(),{data,error}=await s.auth.getUser();if(error||!data?.user)throw Error('Administrator sign-in required.');const check=await s.rpc('is_wiki_admin');if(check.error||check.data!==true)throw Error('Administrator access required.');return s}
export async function rows(s,table,fields,order='id',published=true){const out=[];for(let i=0;i<100000;i+=500){let q=s.from(table).select(fields).order(order);if(published)q=q.eq('status','published');const {data,error}=await q.range(i,i+499);if(error)throw Error(error.message);if(!Array.isArray(data))throw Error('Invalid response');out.push(...data);if(data.length<500)return out}throw Error('Source exceeds safe row limit')}
export function download(name,data){const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
export function savedBuild(){try{const x=JSON.parse(localStorage.getItem('ra-wiki-build-planner'));return x?.build||x||null}catch{return null}}
export const vocs=['VOCATION_ELEMENTALIST','VOCATION_WARLOCK','VOCATION_NECROMANCER','VOCATION_TRACKER','VOCATION_VANGUARD','VOCATION_CRUSADER','VOCATION_MONK'];
export function validateBuild(x){const b=x?.format==='rangers-arcani-build'&&x.version===1?x.build:x;if(!b||!vocs.includes(b.cls)||!Number.isInteger(b.level)||b.level<1||b.level>999||!b.equip||typeof b.equip!=='object'||Array.isArray(b.equip)||!b.spells||typeof b.spells!=='object'||Array.isArray(b.spells)||!Array.isArray(b.tree?.alloc)||!Array.isArray(b.runes))throw Error('Invalid or unsupported Planner build.');if(JSON.stringify(b).length>60000)throw Error('Build too large.');return b}
