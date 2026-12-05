import {supabase} from './supabase.js';
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const labels={news:'News',update:'Wiki Update',announcement:'Announcement',maintenance:'Maintenance'};
const list=$('community-news'),more=$('community-more'),discord=$('community-discord'),invite=$('community-invite');
let offset=0,busy=false;const pageSize=6;
function card(row){
 const entry=make('article',null,'community-news-entry'),meta=make('div',null,'community-news-meta');
 meta.append(make('span',labels[row.kind]||'News','community-kind'),make('time',new Date(row.published_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})));
 if(row.pinned)meta.append(make('span','◆ Pinned'));
 entry.append(meta,make('h4',row.title));const body=row.body||'';
 if(body.length>350){const details=make('details'),summary=make('summary','Read full update');details.append(summary,make('p',body,'community-news-body'));entry.append(make('p',body.slice(0,350)+'…','community-news-body'),details);details.addEventListener('toggle',()=>{details.previousElementSibling.hidden=details.open;});}
 else entry.append(make('p',body,'community-news-body'));
 if(row.link_url){try{const url=new URL(row.link_url);if(url.protocol==='https:'){const a=make('a','Read more ↗','community-link');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';entry.append(a);}}catch{}}
 return entry;
}
async function loadNews(){if(busy)return;busy=true;more.disabled=true;
 try{const r=await supabase.from('wiki_news').select('id,title,body,kind,pinned,published_at,link_url').eq('status','published').lte('published_at',new Date().toISOString()).order('pinned',{ascending:false}).order('published_at',{ascending:false}).order('id',{ascending:true}).range(offset,offset+pageSize);
 if(r.error)throw r.error;if(offset===0)list.replaceChildren();const rows=r.data.slice(0,pageSize);rows.forEach(x=>list.append(card(x)));offset+=rows.length;more.hidden=r.data.length<=pageSize;more.textContent='Load more updates';if(!offset)list.append(make('p','No updates published yet. Check back soon.','community-empty'));
 }catch(e){if(!offset)list.replaceChildren(make('p','Updates are temporarily unavailable.','community-error'));more.hidden=false;more.textContent='Retry loading updates';console.error(e);}finally{busy=false;more.disabled=false;}}
async function loadDiscord(){try{const r=await supabase.from('wiki_community_settings').select('discord_server_id,discord_invite_url').eq('id',1).maybeSingle();if(r.error)throw r.error;const x=r.data||{};discord.replaceChildren();
 if(/^[0-9]{17,20}$/.test(x.discord_server_id||'')){const frame=make('iframe',null,'community-discord-frame');frame.title='Discord server widget';frame.loading='lazy';frame.src=`https://discord.com/widget?id=${x.discord_server_id}&theme=dark`;frame.setAttribute('sandbox','allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts');discord.append(frame,make('p','Live server widget provided by Discord.','community-discord-note'));}
 else discord.append(make('p',x.discord_invite_url?'Join our Discord community using the link below.':'Discord community link coming soon.','community-empty'));
 if(/^https:\/\/(discord\.gg\/[A-Za-z0-9_-]+|discord\.com\/invite\/[A-Za-z0-9_-]+)$/.test(x.discord_invite_url||'')){invite.href=x.discord_invite_url;invite.hidden=false;}
 }catch(e){discord.replaceChildren(make('p','Discord information is temporarily unavailable.','community-error'));console.error(e);}}
more.addEventListener('click',loadNews);loadNews();loadDiscord();
