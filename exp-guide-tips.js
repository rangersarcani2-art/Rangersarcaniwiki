import * as E from './hunting-intelligence-engine.js?v=2.0';
import {classPlan} from './hunting-class-intelligence.js?v=1.2';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const note=t=>el('p',t,'hi-muted');
const link=(text,path,params={})=>{const a=el('a',text,'hi-link');const q=new URLSearchParams(params);a.href=path+(q.size?'?'+q:'');return a;};
let plannerPromise,codexPromise,mediaPromise;
const json=async path=>{const r=await fetch(path);if(!r.ok)throw Error('Data unavailable');return r.json();};
export const plannerData=()=>plannerPromise??=json('planner-assets/planner.json').catch(e=>{plannerPromise=null;throw e;});
const codexData=()=>codexPromise??=json('planner-assets/runic-invocation-codex.json?v=2.0').catch(e=>{codexPromise=null;throw e;});
const mediaData=()=>mediaPromise??=json('planner-assets/invocation-animations.json?v=2.0').then(d=>d.animations||{}).catch(()=>({}));
function card(label,title,body){const c=el('div',null,'hi-card ra-guide-card');c.append(el('small',label),el('strong',title),note(body));return c;}
export function elementTips(m){
 const full=m.full.filter(e=>e.immune===0&&e.weak>0&&e.factor>1+1e-9);const best=full.length?full.filter(e=>Math.abs(e.factor-full[0].factor)<1e-9):[];
 const immune=m.elements.filter(e=>e.immune>0);const resisted=m.elements.filter(e=>e.immune===0&&e.coverage===1&&e.factor<1-1e-9).sort((a,b)=>a.factor-b.factor).slice(0,2);
 return {best,immune,resisted};
}
const aoeNames=new Set(['Terra Bolt','Frost Bolt','Flame Bolt','Lightning Bolt','Spirit Plague','Scarlet Rain','Goal of All Life is Death','Multishot','Hail of Arrows','Power Shot','Grenade Rain','Dancing Strikes','Acid Flask','Blast Wave','Explosion Barrage','Front Sweep','Whirlwind','Mill','Cyclone Strike','Ground Reave','Static Ground','Graveyard Call']);
const focusNames=new Set(['Word Power','Bonepiercer','Rapid Fire','Smite','Spirit Blade']);
export function buildTip(plan){
 const usable=plan.direct.filter(s=>s.factor!==0&&s.immune===0);const area=usable.find(s=>aoeNames.has(s.name)),focus=usable.find(s=>focusNames.has(s.name));
 if(plan.voc==='VOCATION_NECROMANCER'&&plan.special.some(s=>s.name==='Arise'))return ['Summon-focused / Hybrid','Choose summons by their actual damage types. Use focused attacks for dangerous targets and area damage only when the group is safe.'];
 if(area&&focus)return ['Hybrid',`Try ${area.name} for manageable groups and ${focus.name} for isolated or dangerous targets.`];
 if(area)return ['AoE / controlled pulls',`Try ${area.name} when enemies can be grouped safely. Start with small pulls and scale only when recovery is comfortable.`];
 if(focus)return ['Single Target',`Try ${focus.name} for isolated targets. Increase the pull only when damage and recovery are comfortable.`];
 return ['Sustain / cautious pulls','Use your learned attacks against individual targets, keep recovery available, and increase pull size only after testing.'];
}
export function pickInvocations(m,codex,level){const eligible={...codex,combinations:(codex?.combinations||[]).filter(c=>c.damage_types?.length===1&&m.elements.some(e=>e.name===E.elementName(c.damage_types[0])&&e.immune===0))};return E.invocationIdeas(m,eligible,level).slice(0,2);}
async function renderInvocations(host,m,level){
 host.append(el('h3','Recommended Invocations'),note('Up to two resistance-compatible combinations; not a DPS ranking.'));
 try{const [codex,media]=await Promise.all([codexData(),mediaData()]);if(!host.isConnected)return;const picks=pickInvocations(m,codex,level);if(!picks.length){host.append(note('No fully covered non-immune damage combination recorded.'));return;}
 const grid=el('div',null,'ra-guide-grid');for(const x of picks){const c=card('Runic Invocation',x.combination+' · '+x.damageType,x.description||x.name);const stage=el('div',null,'hi-invocation-stage');const symbols={fire:'🔥',ice:'❄',energy:'⚡',earth:'◆'};for(const [j,charge] of [...x.charges,'invoke'].entries()){const step=el('div',null,'hi-invocation-step');step.dataset.element=charge;step.style.setProperty('--step',String(j));step.append(el('span',symbols[charge]||'✦','hi-invocation-orb'),el('span',charge==='invoke'?'Invoke':charge[0].toUpperCase()+charge.slice(1),'hi-invocation-step-label'));stage.append(step);}stage.setAttribute('aria-label',x.charges.join(', then ')+', then Runic Invocation');const replay=el('button','Preview charge order','hi-button');replay.type='button';replay.onclick=()=>{stage.classList.remove('hi-invocation-playing');void stage.offsetWidth;stage.classList.add('hi-invocation-playing');};c.append(stage,replay);const key=x.charges.join('-');const raw=media[key]??media[x.charges.join('/')]??media[x.name];const path=typeof raw==='string'?raw:raw?.src??raw?.path??raw?.file;if(typeof path==='string'&&/^planner-assets\/invocation-animations\/[a-zA-Z0-9_-]+\.(gif|webp|mp4|webm)$/i.test(path)){const vid=/\.(mp4|webm)$/i.test(path);const image=el(vid?'video':'img');image.src=path;image.className='ra-invocation-media';if(vid){image.controls=true;image.muted=true;image.preload='none';}else{image.alt=x.name+' invocation animation';image.loading='lazy';}image.onerror=()=>image.remove();c.append(image);}else c.append(note('Gameplay footage not included; charge-order animation is available above.'));c.append(link('Open Rotation Studio ↗','planner.html',{workspace:'rotation',invocation:x.charges.join('/')}));grid.append(c);}host.append(grid);
 }catch{if(host.isConnected)host.append(note('Invocation Codex temporarily unavailable.'));}
}
export function renderGuideTips(host,monsters,config,level){
 const m=E.analyze(monsters,config);host.replaceChildren();host.classList.add('hi-panel','hi-strategy-redesign','ra-guide-tips');
 const heading=el('div',null,'hi-strategy-header');heading.append(el('span','✦','hi-strategy-emblem'),el('h2','Hunting Strategy'));host.append(heading);
 if(!m.config.enabled){host.append(note('Automatic strategy is disabled.'));return;}if(!m.monsters.length){host.append(note('No linked published Bestiary monsters.'));if(m.config.notes)host.append(note(m.config.notes));return;}
 const {best,immune,resisted}=elementTips(m);host.append(el('h3','Elemental Tips'));const grid=el('div',null,'ra-guide-grid');grid.append(card('Recommended damage',best.length?best.map(x=>x.name).join(' / '):'No clear advantage',best.length?'These damage types match recorded weaknesses without known immune encounters.':'Check individual Bestiary records and use your learned attacks.'));
 if(immune.length||resisted.length)grid.append(card('Damage to review',[...immune,...resisted].map(x=>x.name).join(' / '),[immune.length?'Some enemies are immune to '+immune.map(x=>x.name).join(', ')+'.':'',resisted.length?'Resistance reduces '+resisted.map(x=>x.name).join(', ')+' damage.':''].filter(Boolean).join(' ')));
 if(m.attacks.length)grid.append(card('Combat tip','Controlled pulls','Watch for '+m.attacks.slice(0,3).map(a=>a.name).join(', ')+' attacks. Keep healing available.'));host.append(grid);
 if(m.elements.some(e=>e.assumed>0||e.coverage<1))host.append(note('Some resistance records are incomplete or assumed neutral. Test recommendations in game.'));
 const panel=el('section',null,'hi-profession-panel');panel.append(el('h3','Class-specific Hunting Strategy'),note('Loading class strategies…'));host.append(panel);
 if(m.config.notes){const author=el('div',null,'hi-editor-note');author.append(el('h3','Guide author’s advice'),el('p',m.config.notes,'hi-notes'));host.append(author);}
 void plannerData().then(p=>{if(!panel.isConnected)return;const vocs=p.seed?.voc||[];const lv=Math.max(1,Math.floor(Number(level)||1));panel.replaceChildren(el('h3','Class-specific Hunting Strategy'),note(`Suggestions for the spot’s recommended level (${lv}+). Choose your profession.`));if(!vocs.length){panel.append(note('Class data unavailable.'));return;}
 const choices=el('div',null,'hi-class-choices'),body=el('div',null,'ra-class-body');choices.setAttribute('role','group');choices.setAttribute('aria-label','Profession');const buttons=[];const glyph={VOCATION_ELEMENTALIST:'✦',VOCATION_WARLOCK:'☾',VOCATION_TRACKER:'➶',VOCATION_CRUSADER:'✚',VOCATION_MONK:'◇',VOCATION_VANGUARD:'⚙',VOCATION_NECROMANCER:'☠'};
 function choose(v){for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.voc===v.id));body.replaceChildren();const plan=classPlan(m,p.seed,v.id,lv);if(!plan){body.append(note('No class-specific advice available.'));return;}const g=el('div',null,'ra-guide-grid');if(plan.best){const s=plan.best;g.append(card('Attack to consider',s.name+' · '+s.element,s.advice+(s.immune>0?' Some enemies are immune; bring an alternative.':'')));}else g.append(card('Attack to consider','Use learned abilities','No reliable fixed-damage recommendation at this level. Review the Bestiary.'));const [name,tip]=buildTip(plan);g.append(card('Build Tips',name,tip));const heal=plan.utility.find(s=>/heal|recovery/i.test(s.advice));if(heal)g.append(card('Survival',heal.name,heal.advice));body.append(g);if(v.id==='VOCATION_ELEMENTALIST'&&plan.special.some(s=>s.name==='Runic Invocation')){const inv=el('section');body.append(inv);void renderInvocations(inv,m,lv);}}
 for(const v of vocs){const b=el('button',null,'hi-class-choice');b.type='button';b.dataset.voc=v.id;const icon=el('span',glyph[v.id]||'◇','hi-class-glyph');icon.setAttribute('aria-hidden','true');b.append(icon,el('span',v.name));b.onclick=()=>choose(v);buttons.push(b);choices.append(b);}panel.append(choices,body);choose(vocs[0]);
 }).catch(()=>{if(panel.isConnected)panel.replaceChildren(el('h3','Class-specific Hunting Strategy'),note('Class data temporarily unavailable.'));});
 host.append(link('Open Smart Build Planner ↗','planner.html'));
}
