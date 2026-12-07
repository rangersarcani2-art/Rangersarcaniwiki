// Admin-only UI integration. No database writes; existing RLS is unchanged.
const mapRoot = new URL('./assets/minimap/', import.meta.url);
const images = new Map(); let metadataPromise;
export function validPoint(p){return !!p && ['x','y','z'].every(k=>Number.isSafeInteger(p[k])) && p.x>=0&&p.x<=16383&&p.y>=0&&p.y<=16383&&p.z>=0&&p.z<=15;}
export function parseCoordinates(value){
  const s=String(value??'');
  const m=s.match(/\bX\s*[:=]?\s*(\d+)\s*[,;]\s*Y\s*[:=]?\s*(\d+)\s*[,;]\s*Z\s*[:=]?\s*(\d+)(?![\d.])\b/i);
  const t=s.match(/\bZ\s*(\d+)\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/i);
  const p=m?{x:+m[1],y:+m[2],z:+m[3]}:t?{x:+t[2],y:+t[3],z:+t[1]}:null;
  return validPoint(p)?p:null;
}
export function spotPoint(spot){
  for(const [source,value] of [['Location',spot.location],['Title',spot.title],['Imported guide marker',spot.marker]]){
    const p=parseCoordinates(value); if(p)return {...p,source};
  }return null;
}
export function mapHref(p,label='',base=globalThis.location?.href){
  if(!validPoint(p))return null;
  const u=new URL('world-map.html',base);for(const k of ['x','y','z'])u.searchParams.set(k,String(p[k]));
  if(label)u.searchParams.set('label',String(label).slice(0,100));return u.href;
}
export function covered(p,b){return validPoint(p)&&Array.isArray(b)&&b.length===4&&p.x>=b[0]&&p.y>=b[1]&&p.x<b[0]+b[2]&&p.y<b[1]+b[3];}
export function project(p,view){return {x:(p.x+.5-view.cx)*view.scale+view.w/2,y:(p.y+.5-view.cy)*view.scale+view.h/2};}
function meta(){if(!metadataPromise)metadataPromise=fetch(new URL('floors.json',mapRoot)).then(r=>{if(!r.ok)throw Error('Floor metadata unavailable');return r.json()}).catch(e=>{metadataPromise=null;throw e});return metadataPromise;}
function image(z){if(!images.has(z)){images.set(z,new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('Map image unavailable'));i.src=new URL(z+'.png',mapRoot).href}).catch(e=>{images.delete(z);throw e}));}return images.get(z);}
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
function button(text,fn){const b=el('button',text);b.type='button';b.onclick=fn;return b;}
function link(text,href){const a=el('a',text,'ram-link');a.href=href;a.target='_blank';a.rel='noopener';return a;}
const coords=p=>`X ${p.x}, Y ${p.y}, Z ${p.z}`;
export function mountReview(host,{overview=false}={}){
  host.replaceChildren();host.classList.add('ram-review');
  const head=el('h3',overview?'Hunting Grounds — Map Review':'Hunting Ground — Map Review');
  const desc=el('p',overview?'Select a floor, then a marker or a spot from the list. Drafts are visible here to administrators.':'Review the stored marker on the original game map before publishing. To keep the marker available in the manager when renaming the spot, keep XYZ in Location (for example: Crystal Cave — X 1234, Y 567, Z 7).');
  const toolbar=el('div',null,'ram-toolbar'),floor=el('select');floor.setAttribute('aria-label','Map floor');
  const picker=el('select');picker.setAttribute('aria-label','Select hunting ground');
  const canvas=el('canvas');canvas.width=960;canvas.height=540;canvas.setAttribute('aria-label','Game map with hunting ground markers');
  const status=el('p',null,'ram-status');status.setAttribute('role','status');const details=el('div',null,'ram-details');
  const actions=el('div',null,'ram-toolbar');const ctx=canvas.getContext('2d');
  let records=[],selected=null,z=7,bounds=null,img=null,seq=0,drag=null,view={cx:0,cy:0,scale:1,w:960,h:540};
  function local(){return records.filter(r=>r.p.z===z&&covered(r.p,bounds));}
  function draw(){if(!ctx)return;ctx.fillStyle='#08131e';ctx.fillRect(0,0,960,540);if(!img||!bounds)return;ctx.imageSmoothingEnabled=false;ctx.drawImage(img,(bounds[0]-view.cx)*view.scale+480,(bounds[1]-view.cy)*view.scale+270,img.width*view.scale,img.height*view.scale);for(const r of local()){const q=project(r.p,view),active=r===selected;if(q.x< -20||q.x>980||q.y< -20||q.y>560)continue;ctx.beginPath();ctx.arc(q.x,q.y,active?12:5.5,0,Math.PI*2);ctx.fillStyle=active?'#ffde82':r.status==='published'?'#86dfa9':'#6dc8f8';ctx.fill();ctx.strokeStyle='#07131d';ctx.lineWidth=2;ctx.stroke();if(active){ctx.beginPath();ctx.moveTo(q.x-20,q.y);ctx.lineTo(q.x+20,q.y);ctx.moveTo(q.x,q.y-20);ctx.lineTo(q.x,q.y+20);ctx.strokeStyle='#ffde82';ctx.lineWidth=2;ctx.stroke();ctx.beginPath();ctx.arc(q.x,q.y,3,0,Math.PI*2);ctx.fillStyle='#07131d';ctx.fill();}}}
  function fit(){if(!bounds)return;if(!overview&&selected){view.cx=selected.p.x+.5;view.cy=selected.p.y+.5;view.scale=4;}else{const a=local();if(a.length===1){view.cx=a[0].p.x+.5;view.cy=a[0].p.y+.5;view.scale=4;}else if(a.length){const xs=a.map(r=>r.p.x),ys=a.map(r=>r.p.y);view.cx=(Math.min(...xs)+Math.max(...xs)+1)/2;view.cy=(Math.min(...ys)+Math.max(...ys)+1)/2;view.scale=Math.min(4,900/(Math.max(...xs)-Math.min(...xs)+60),480/(Math.max(...ys)-Math.min(...ys)+60));}else{view.cx=bounds[0]+bounds[2]/2;view.cy=bounds[1]+bounds[3]/2;view.scale=Math.min(900/bounds[2],480/bounds[3]);}}draw();}
  function detail(){details.replaceChildren();actions.replaceChildren();if(!selected)return;details.append(el('strong',selected.title||'Hunting ground'),el('p',`${coords(selected.p)} · ${selected.p.source}${selected.status?' · '+selected.status:''}`));actions.append(link('Open in World Atlas ↗',mapHref(selected.p,selected.title)),button('Copy XYZ',async()=>{try{await navigator.clipboard.writeText(coords(selected.p));status.textContent='Coordinates copied.'}catch{status.textContent=coords(selected.p)}}));if(overview&&selected.id){const a=el('a','Edit EXP Spot','ram-link');a.href='exp-spot-creator.html?id='+encodeURIComponent(selected.id);actions.append(a);}if(bounds&&!covered(selected.p,bounds))details.append(el('p','Marker is outside the available floor image. Check the source coordinates.'));}
  function selectRecord(r,center=true){selected=r;picker.value=r?.key??'';detail();if(center&&r&&covered(r.p,bounds)){view.cx=r.p.x+.5;view.cy=r.p.y+.5;view.scale=Math.max(3,view.scale);}draw();}
  async function loadFloor(){const token=++seq;z=Number(floor.value);img=null;bounds=null;draw();status.textContent=`Loading floor Z${z}…`;picker.replaceChildren(new Option('Select a hunting ground',''));for(const r of records.filter(r=>r.p.z===z))picker.add(new Option(`${r.title} — ${r.p.x}, ${r.p.y}`,r.key));if(selected?.p.z!==z)selected=null;picker.value=selected?.key??'';detail();try{const [m,i]=await Promise.all([meta(),image(z)]);if(token!==seq)return;bounds=m[z];if(!Array.isArray(bounds)||bounds[2]!==i.width||bounds[3]!==i.height)throw Error('Floor image and coordinate metadata do not match');img=i;fit();const all=records.filter(r=>r.p.z===z).length;status.textContent=`Z${z} · ${local().length} of ${all} markers within map coverage · Gold = selected, blue = draft, green = published`;detail();}catch(e){if(token===seq){img=null;draw();status.textContent=e.message;}}}
  function zoom(f){view.scale=Math.max(.04,Math.min(32,view.scale*f));draw();}
  floor.onchange=loadFloor;picker.onchange=()=>selectRecord(records.find(r=>r.key===picker.value)||null);
  toolbar.append(floor,button('+',()=>zoom(1.4)),button('−',()=>zoom(1/1.4)),button('Fit',fit));if(overview)toolbar.append(picker);else floor.hidden=true;
  canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId)});
  canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const rect=canvas.getBoundingClientRect();view.cx-=(e.clientX-drag.x)*960/rect.width/view.scale;view.cy-=(e.clientY-drag.y)*540/rect.height/view.scale;drag.x=e.clientX;drag.y=e.clientY;draw()});
  canvas.addEventListener('pointerup',e=>{if(!drag||drag.id!==e.pointerId)return;const moved=Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY);drag=null;if(!overview||moved>5)return;const b=canvas.getBoundingClientRect(),x=(e.clientX-b.left)*960/b.width,y=(e.clientY-b.top)*540/b.height;const hits=local().map(r=>({r,d:Math.hypot(project(r.p,view).x-x,project(r.p,view).y-y)})).filter(a=>a.d<=16).sort((a,b)=>a.d-b.d);if(hits.length)selectRecord(hits[0].r,false)});
  canvas.addEventListener('pointercancel',()=>drag=null);canvas.addEventListener('lostpointercapture',()=>drag=null);
  host.append(head,desc,toolbar,canvas,status,details,actions,el('small','Source markers indicate an approximate hunting area, not a confirmed walkable tile, entrance or route.'));
  function setSpots(spots){const oldZ=z;records=spots.map((s,i)=>({...s,p:spotPoint(s),key:String(i)})).filter(r=>r.p);selected=overview?null:records[0]||null;floor.replaceChildren();const floors=[...new Set(records.map(r=>r.p.z))].sort((a,b)=>a-b);for(const f of floors)floor.add(new Option('Floor Z'+f,f));if(!records.length){++seq;img=null;bounds=null;draw();toolbar.hidden=canvas.hidden=true;status.textContent='No valid XYZ coordinates found. Enter X 1234, Y 567, Z 7 in Location.';detail();return;}toolbar.hidden=canvas.hidden=false;floor.value=String(selected?.p.z??(floors.includes(oldZ)?oldZ:floors[0]));loadFloor();}
  return {setSpots};
}
