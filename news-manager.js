import {supabase} from './supabase.js';
const $=id=>document.getElementById(id),labels={news:'News',update:'Wiki Update',announcement:'Announcement',maintenance:'Maintenance'};
let rows=[],editing=null,busy=false,newsReady=false,discordReady=false;
const explain=e=>[e?.message||String(e),e?.code?`Code: ${e.code}`:null,e?.details,e?.hint].filter(Boolean).join("\n");
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
function notice(id,text,error=false){$(id).textContent=text;$(id).className='notice'+(error?' error':'');}
async function admin(){const {data,error}=await supabase.auth.getUser();if(error||!data?.user)throw Error('Sign in via login.html first.');const r=await supabase.rpc('is_wiki_admin');if(r.error)throw r.error;if(r.data!==true)throw Error('Administrator access required.');}
function lock(value){
 busy=value;
 document.querySelectorAll('#admin-content button,#admin-content input,#admin-content select,#admin-content textarea').forEach(e=>e.disabled=value);
 if(!value){
  if(!newsReady) document.querySelectorAll('#news-form button,#news-form input,#news-form textarea,#news-form select').forEach(e=>e.disabled=true);
  if(!discordReady) document.querySelectorAll('#discord-form input,#discord-form button[type=submit]').forEach(e=>e.disabled=true);
 }
}
async function load(){let all=[];for(let start=0;;start+=100){const r=await supabase.from('wiki_news').select('*').order('created_at',{ascending:false}).order('id',{ascending:true}).range(start,start+99);if(r.error)throw r.error;all.push(...r.data);if(r.data.length<100)break;}rows=all;draw();}
function draw(){const q=$('filter').value.toLowerCase(),found=rows.filter(x=>`${x.title} ${x.body}`.toLowerCase().includes(q));$('posts').replaceChildren();$('count').textContent=`${found.length} / ${rows.length} posts`;if(!found.length)$('posts').append(make('p','No posts yet.','muted'));for(const x of found){const a=make('article',null,'admin-item');a.append(make('div',`${labels[x.kind]} · ${x.status.toUpperCase()}${x.pinned?' · PINNED':''}`,'muted'),make('h3',x.title),make('p',x.body.slice(0,120)+(x.body.length>120?'…':''),'muted'));const actions=make('div',null,'actions'),edit=make('button','Edit'),del=make('button','Delete','danger');edit.type=del.type='button';edit.disabled=del.disabled=busy;edit.onclick=()=>fill(x);del.onclick=()=>remove(x);actions.append(edit,del);a.append(actions);$('posts').append(a);}}
function clear(){editing=null;$('news-form').reset();$('editor-title').textContent='Create news';notice('save-status','');}
function fill(x){if(busy)return;editing=x.id;$('news-title').value=x.title;$('body').value=x.body;$('kind').value=x.kind;$('url').value=x.link_url||'';$('pinned').checked=x.pinned;$('editor-title').textContent='Edit news';notice('save-status',`Editing ${x.status} post`);$('news-title').focus();}
async function remove(x){if(busy||!confirm(`Delete “${x.title}”?`))return;lock(true);try{await admin();const r=await supabase.from('wiki_news').delete().eq('id',x.id).select('id').single();if(r.error)throw r.error;if(editing===x.id)clear();await load();notice('list-status','Post deleted.');}catch(e){notice('list-status',explain(e),true);}finally{lock(false);}}
$('news-form').onsubmit=async e=>{e.preventDefault();if(busy||!newsReady)return;const status=e.submitter?.value==='published'?'published':'draft',title=$('news-title').value.trim(),body=$('body').value.trim(),url=$('url').value.trim();if(!title||!body){notice('save-status','Title and content are required.',true);return;}if(url){try{if(new URL(url).protocol!=='https:')throw Error();}catch{notice('save-status','Use an HTTPS link.',true);return;}}
 const payload={title,body,kind:$('kind').value,link_url:url||null,pinned:$('pinned').checked,status};if(editing&&rows.find(x=>x.id===editing)?.status==='published'&&status==='draft'&&!confirm('Unpublish this post and save as draft?'))return;
 lock(true);try{await admin();const query=editing?supabase.from('wiki_news').update(payload).eq('id',editing):supabase.from('wiki_news').insert(payload);const r=await query.select('id').single();if(r.error)throw r.error;editing=r.data.id;$('editor-title').textContent='Edit news';notice('save-status',status==='published'?'Published successfully.':'Draft saved.');await load();}catch(err){notice('save-status',explain(err),true);}finally{lock(false);}};
async function loadSettings(){const r=await supabase.from('wiki_community_settings').select('*').eq('id',1).single();if(r.error)throw r.error;$('server-id').value=r.data.discord_server_id||'';$('invite').value=r.data.discord_invite_url||'';}
$('discord-form').onsubmit=async e=>{e.preventDefault();if(busy||!discordReady)return;const id=$('server-id').value.trim(),invite=$('invite').value.trim().replace(/\/$/,'');if(id&&!/^[0-9]{17,20}$/.test(id)){notice('discord-status','Enter a valid Discord Server ID.',true);return;}if(invite&&!/^https:\/\/(discord\.gg\/[A-Za-z0-9_-]+|discord\.com\/invite\/[A-Za-z0-9_-]+)$/.test(invite)){notice('discord-status','Use a public discord.gg or discord.com/invite link.',true);return;}lock(true);try{await admin();const r=await supabase.from('wiki_community_settings').update({discord_server_id:id||null,discord_invite_url:invite||null}).eq('id',1).select('id').single();if(r.error)throw r.error;notice('discord-status','Discord settings saved.');}catch(err){notice('discord-status',explain(err),true);}finally{lock(false);}};
$('reset').onclick=()=>{if(confirm('Clear the current editor? Unsaved edits will be lost.'))clear();};
$('filter').oninput=draw;
async function reloadNews(){
 newsReady=false;
 try { await load(); newsReady=true; notice('list-status','List refreshed.'); notice('save-status',''); }
 catch(e){notice('list-status','Unable to load news: '+explain(e)+'\nCheck community.sql in Supabase, then click Refresh.',true);notice('save-status','News editor disabled until the list loads successfully.',true);}
}
async function reloadDiscord(){
 discordReady=false;
 try{await loadSettings();discordReady=true;notice('discord-status','Settings loaded.');}
 catch(e){notice('discord-status','Unable to load Discord settings: '+explain(e)+'\nCheck community.sql, then click Reload settings.',true);}
}
$('refresh').onclick=async()=>{if(busy)return;lock(true);try{await admin();await reloadNews();}catch(e){notice('list-status',explain(e),true);}finally{lock(false);}};
$('reload-discord').onclick=async()=>{if(busy)return;lock(true);try{await admin();await reloadDiscord();}catch(e){notice('discord-status',explain(e),true);}finally{lock(false);}};
try{
 await admin();
 $('gate').hidden=true;$('admin-content').hidden=false;
 lock(true);
 try{await Promise.all([reloadNews(),reloadDiscord()]);}finally{lock(false);}
}catch(e){
 $('admin-content').hidden=true;$('gate').hidden=false;
 notice('gate',explain(e)+'\nCheck that you are signed in as a wiki administrator. If the RPC is missing, verify your existing admin setup.',true);
 const a=make('a',' Sign in');a.href='login.html';$('gate').append(a);
}
