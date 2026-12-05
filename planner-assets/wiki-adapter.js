/* Wiki adapter for the supplied Rangers Arcani planner. Safe DOM helpers; no external calls. */
window.RAWikiArt={keystones:true,portraits:true,spells:true};
(function(){
 const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 function append(e,v){if(v===null||v===undefined||v===false)return;if(Array.isArray(v)){v.forEach(x=>append(e,x));return;}e.append(v instanceof Node?v:document.createTextNode(String(v)));}
 function h(tag,attrs,...kids){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(v==null)continue;if(k==='text'){e.textContent=v;continue;}if(k.startsWith('on')&&typeof v==='function'){e.addEventListener(k.slice(2),v);continue;}if(['checked','selected','disabled','hidden','multiple'].includes(k)){e[k]=!!v;continue;}if(k==='class'){e.className=v;continue;}e.setAttribute(k,String(v));}kids.forEach(v=>append(e,v));return e;}
 function markup(t){const f=document.createDocumentFragment();String(t??'').split(/(\[v\]|\[\/v\]|\[c=[^\]]+\]|\[\/c\])/g).reduce((parent,s)=>{if(s==='[v]'||s.startsWith('[c=')){const span=h('span',{class:'fx-value'});f.append(span);return span;}if(s==='[/v]'||s==='[/c]')return f;parent.append(document.createTextNode(s));return parent;},f);return f;}
 function iconSprite(src,idx,cols,size){size=+size||32;const e=h('span',{class:'wiki-icon','aria-hidden':'true'});e.style.width=e.style.height=size+'px';if(idx==null||!cols||(/keystone-icons/.test(src)&&!RAWikiArt.keystones)||(/spell-icons/.test(src)&&!RAWikiArt.spells)){e.textContent='◇';return e;}e.style.backgroundImage=`url(${new URL(src,document.baseURI).href})`;e.style.backgroundSize=cols*size+'px auto';e.style.backgroundPosition=`-${idx%cols*size}px -${Math.floor(idx/cols)*size}px`;return e;}
 function itemIcon(idx,cols,size){return iconSprite('planner-assets/item-icons.webp',idx,cols,size);}
 function search(id,placeholder,value,fn){return h('input',{id,type:'search',class:'fx-search',placeholder,value,'aria-label':placeholder,oninput:e=>fn(e.target.value)});}
 async function load(name){if(!['planner','keystones'].includes(name))throw Error('Unknown resource');const r=await fetch('planner-assets/'+name+'.json');if(!r.ok)throw Error('Could not load '+name);return r.json();}
 window.RangersArcaniFeatures={util:{h,markup,norm,iconSprite,itemIcon,search,load,loading:(e,t)=>e.replaceChildren(h('p',{class:'fx-muted',text:t})),reveal:e=>{e.hidden=false;}}};
})();
