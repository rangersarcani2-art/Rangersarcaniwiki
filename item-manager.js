import {supabase,$,el,link,all,getItem,sprite,normalize,normalizePack} from './item-common.js?v=1.3';
let items=[],pack=[],editing=null,busy=false,sourceKeys=null;
const report=(id,msg,error=false)=>{$(id).textContent=msg;$(id).className='notice'+(error?' error':'');};
async function admin(){const {data,error}=await supabase.auth.getUser();if(error||!data?.user)throw Error('Sign in as an administrator via login.html');const a=await supabase.rpc('is_wiki_admin');if(a.error||a.data!==true)throw Error('Administrator access required');}
function lock(v){busy=v;for(const id of ['create','refresh','file','update','save','close'])$(id).disabled=v;$('import').disabled=v||!pack.length;draw();}
async function load(){items=await all('items');items.sort((a,b)=>a.name.localeCompare(b.name));draw();}
function draw(){const s=$('search').value.toLowerCase();const found=items.filter(x=>`${x.name} ${x.item_id}`.toLowerCase().includes(s));$('count').textContent=`${found.length} / ${items.length} items`;$('list').replaceChildren();for(const x of found){const row=el('div',null,'row listrow'),h=el('div',null,'item-title'),t=el('div');t.append(el('strong',x.name),el('div',`#${x.item_id} · ${x.category||'Uncategorized'} · ${x.status}`,'muted'));h.append(sprite(x),t);const actions=el('div',null,'actions'),edit=el('button','Edit'),del=el('button','Delete','danger');edit.disabled=del.disabled=busy;edit.onclick=async()=>{try{await editor(await getItem(x.item_id));}catch(e){report('report',e.message,true);}};del.onclick=async()=>{if(!confirm(`Delete ${x.name} and its variants?`))return;lock(true);try{await admin();const r=await supabase.from('items').delete().eq('item_id',x.item_id);if(r.error)throw r.error;await load();}catch(e){report('report',e.message,true);}finally{lock(false);}};if(x.status==='published')actions.append(link('View',`items.html?id=${x.item_id}`));actions.append(edit,del);row.append(h,actions);$('list').append(row);}}
// Keep original pixels and transparency; never guess which pixels are background.
async function optimizeSprite(blob){
 if(!['image/png','image/webp','image/jpeg'].includes(blob.type)||blob.size>2097152)throw Error('Use PNG, WebP or JPEG up to 2 MB');
 const url=URL.createObjectURL(blob);
 try{
  const img=new Image();img.src=url;await img.decode();
  const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h||w*h>16000000)throw Error('Image is too large to decode (maximum 16 megapixels)');
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image optimization unavailable');
  ctx.imageSmoothingEnabled=false;
  // Fit inside a transparent square. Integer enlargement for small pixel sprites.
  const ratio=256/Math.max(w,h),scale=ratio>=1?Math.max(1,Math.floor(ratio)):ratio;
  const dw=Math.max(1,Math.round(w*scale)),dh=Math.max(1,Math.round(h*scale));
  ctx.drawImage(img,Math.floor((256-dw)/2),Math.floor((256-dh)/2),dw,dh);
  const encode=(type,quality)=>new Promise(resolve=>canvas.toBlob(resolve,type,quality));
  const webp=await encode('image/webp',0.96);const out=webp?.type==='image/webp'?webp:await encode('image/png');
  if(!out)throw Error('Could not encode sprite');
  // Reuse already optimized WebP, avoiding a second lossy encoding pass.
  if(w===256&&h===256&&blob.type==='image/webp'&&blob.size<=out.size)return blob;
  return out;
 }finally{URL.revokeObjectURL(url);}
}
async function persist(item,update,replace){
 const payload={...item};delete payload.image_data;
 let path=null;
 if(item.image_data){const res=await fetch(item.image_data),blob=await optimizeSprite(await res.blob());const ext=blob.type==='image/webp'?'webp':'png';path=`${item.item_id}/${crypto.randomUUID()}.${ext}`;const up=await supabase.storage.from('item-images').upload(path,blob,{contentType:blob.type,upsert:false});if(up.error)throw up.error;payload.image_url=supabase.storage.from('item-images').getPublicUrl(path).data.publicUrl;}
 const r=await supabase.rpc('import_wiki_item',{p_item:payload,p_update:update,p_replace:replace});
 // Only remove a fresh upload on a definitive database rejection, not an ambiguous network error.
 if(r.error){if(path&&/^([0-9A-Z]{5})$/.test(r.error.code||'')&&!String(r.error.code).startsWith('08')){try{await supabase.storage.from('item-images').remove([path]);}catch{}}throw r.error;}return r.data;
}
// A full equipment export is authoritative for source stats, not for user artwork or notes.
function mergeEquipment(item,old,oldVariants,oldEffects,keys){
 if(!old)return item;
 const variants=item.variants.map(v=>{
  const prev=oldVariants.find(p=>p.rarity===v.rarity)||{};
  const keep=Object.fromEntries(Object.entries(prev).filter(([k])=>k!=='rarity'&&!keys.has(k)));
  if(prev.double_hit_rating!==v.double_hit_rating||v.double_hit_rating==null)delete keep.double_hit_percent;
  return {...keep,...v};
 });
 const out={...item,details:{...old.details,...item.details},variants,effects:{...oldEffects,...item.effects},status:old.status};
 if(old.image_url)out.image_url=old.image_url;
 return out;
}
async function readFile(file){
 if(!file||busy)return;pack=[];sourceKeys=null;$('import').disabled=true;
 try{
  if(file.size>30*1024*1024)throw Error('Maximum import file size: 30 MB');
  const raw=JSON.parse(await file.text());
  const parsed=normalizePack(raw);
  if(raw.format==='rangers-equipment-v2'){
   if(!Array.isArray(raw.managed_stat_keys)||raw.managed_stat_keys.length>2000||raw.managed_stat_keys.some(k=>typeof k!=='string'||!/^[a-z0-9_]+$/.test(k)))throw Error('Invalid equipment source fields');
   if(parsed.some(x=>x.image_data||x.image_url))throw Error('Equipment data pack must not contain artwork');
   sourceKeys=new Set(raw.managed_stat_keys);
   $('update').checked=true;
  }
  pack=parsed;
  const exists=new Set(items.map(x=>x.item_id));const conflicts=pack.filter(x=>exists.has(x.item_id));
  report('preview',`${pack.length} valid items · ${pack.length-conflicts.length} new · ${conflicts.length} existing\n${pack.reduce((n,x)=>n+x.variants.length,0)} quality variants${sourceKeys?' · Equipment update: existing images, status and additional details preserved':''}\n`+pack.slice(0,20).map(x=>`#${x.item_id} ${x.name} — ${x.variants.length} variants${exists.has(x.item_id)?' (existing)':''}`).join('\n')+(pack.length>20?'\n…':''));
  $('import').disabled=false;
 }catch(e){pack=[];sourceKeys=null;report('preview',e.message,true);}
}
$('file').onchange=()=>readFile($('file').files[0]);$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('drag');};$('drop').ondragleave=()=>$('drop').classList.remove('drag');$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');readFile(e.dataTransfer.files[0]);};
$('import').onclick=async()=>{
 if(busy||!pack.length)return;
 const update=$('update').checked,todo=[...pack],keys=sourceKeys;
 if(!confirm(`Import ${todo.length} items? Existing IDs will be ${update?(keys?'updated from the equipment export (existing artwork preserved)':'updated'):'skipped'}.`))return;
 lock(true);let ok=0,skip=0,errors=[];const failed=new Set();
 try{
  await admin();await load();
  const known=new Map(items.map(x=>[x.item_id,x])),vs=new Map(),es=new Map();
  if(keys&&update){
   // Fetch the archive once, then merge and replace each individual item's stats atomically.
   report('report','Reading existing quality data and effects…');
   const [oldVariants,oldEffects]=await Promise.all([all('item_variants'),all('item_effects')]);
   for(const v of oldVariants){if(!vs.has(v.item_id))vs.set(v.item_id,[]);vs.get(v.item_id).push({rarity:v.rarity,...v.stats});}
   for(const e of oldEffects){if(!es.has(e.item_id))es.set(e.item_id,{});es.get(e.item_id)[e.effect_key]=e.data;}
  }
  let next=0;
  async function worker(){
   while(next<todo.length){
    const x=todo[next++],old=known.get(x.item_id);
    if(!update&&old)skip++;
    else try{
     const replace=Boolean(keys&&update&&old);
     const payload=replace?mergeEquipment(x,old,vs.get(x.item_id)||[],es.get(x.item_id)||{},keys):x;
     await persist(payload,update,replace);ok++;
    }catch(e){failed.add(x.item_id);errors.push(`#${x.item_id}: ${e.message||String(e)}`);}
    report('report',`Imported ${ok} · Skipped ${skip} · Failed ${errors.length} / ${todo.length}\n${errors.slice(-10).join('\n')}`);
   }
  }
  // Limited concurrency: no bulk server change, each item and its qualities save together.
  await Promise.all(Array.from({length:keys?4:1},()=>worker()));
  await load();pack=todo.filter(x=>failed.has(x.item_id));
  if(!pack.length){$('file').value='';sourceKeys=null;report('preview','Import finished. Choose another file.');}
  else report('preview',`${pack.length} failed items ready to retry. Check errors below.`,true);
  report('report',`Imported ${ok} · Skipped ${skip} · Failed ${errors.length}\n${errors.join('\n')}`,errors.length>0);
 }catch(e){report('report',e.message||String(e),true);}finally{lock(false);}
};
async function editor(x=null){editing=x;$('editorTitle').textContent=x?'Edit Item':'Item Creator';for(const k of ['item_id','name','category','tier','required_level'])$(k).value=x?.[k]??'';$('item_id').readOnly=!!x;$('vocations').value=x?.vocations?.join(', ')||'';$('status').value=x?.status||'draft';$('image').value='';$('removeImage').checked=false;$('imagePreview').replaceChildren(...(x?[sprite(x)]:[]));for(const k of ['details','variants','effects'])$(k).value=JSON.stringify(x?.[k]??(k==='variants'?[]:{}),null,2);report('editStatus','');$('editor').showModal();}
$('create').onclick=()=>editor();$('close').onclick=()=>$('editor').close();$('editor').addEventListener('cancel',e=>{if(busy)e.preventDefault();});$('form').onsubmit=async e=>{e.preventDefault();if(busy)return;lock(true);try{await admin();const raw={};for(const k of ['item_id','name','category','tier','required_level','status'])raw[k]=$(k).value;raw.vocations=$('vocations').value.split(',').map(s=>s.trim()).filter(Boolean);for(const k of ['details','variants','effects'])raw[k]=JSON.parse($(k).value);raw.image_url=$('removeImage').checked?null:editing?.image_url;if($('image').files[0]){const f=$('image').files[0];if(f.size>2097152)throw Error('Image exceeds 2 MB');raw.image_data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f);});}await persist(normalize(raw),!!editing,true);$('editor').close();await load();report('report','Item saved.');}catch(e){report('editStatus',e.message,true);}finally{lock(false);}};
$('search').oninput=draw;$('refresh').onclick=async()=>{lock(true);try{await admin();await load();}catch(e){report('report',e.message,true);}finally{lock(false);}};try{await admin();$('auth').hidden=true;$('app').hidden=false;await load();}catch(e){report('auth',e.message,true);$('auth').hidden=false;$('app').hidden=true;}
