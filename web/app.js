'use strict';
/* ---------- icons ---------- */
const P={plus:'<path d="M5 12h14M12 5v14"/>',search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',x:'<path d="M18 6 6 18M6 6l12 12"/>',back:'<path d="m15 18-6-6 6-6"/>',chev:'<path d="m9 18 6-6-6-6"/>',
shelf:'<path d="m16 6 4 14M12 6v14M8 8v12M4 4v16"/>',done:'<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',check:'<path d="M20 6 9 17l-5-5"/>',
more:'<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',ext:'<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
read:'<path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
play:'<path d="M6 3v18l15-9z"/>',skip:'<path d="m5 4 10 8-10 8zM19 5v14"/>',undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
copy:'<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',trash:'<path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
tag:'<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5"/>',
shuffle:'<path d="m18 14 4 4-4 4M18 2l4 4-4 4M2 18h1.97a4 4 0 0 0 3.3-1.7l5.46-8.6A4 4 0 0 1 16.03 6H22M2 6h1.97a4 4 0 0 1 3.3 1.7l.58.9M22 18h-5.97a4 4 0 0 1-3.3-1.7l-.58-.9"/>',
settings:'<path d="M20 7h-9M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',type:'<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
refresh:'<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
up:'<path d="m18 15-6-6-6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',
headphones:'<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>'};
P.list='<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>';
P.playf='<path d="M7 4v16l13-8z" fill="currentColor" stroke="none"/>';P.pause='<g fill="currentColor" stroke="none"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></g>';
const icon=(n,c='i')=>`<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n]||''}</svg>`;
const hydrate=r=>r.querySelectorAll('svg[data-i]').forEach(s=>{s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.innerHTML=P[s.dataset.i]||''});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);

/* ---------- settings ---------- */
const DEFAULTS={textSize:18,font:'sans',spacing:'normal',width:'normal',theme:'system',autoReading:true,mode:'read',listenVoice:'af_heart',listenSpeed:1,listenAhead:true};
let settings={...DEFAULTS};
try{Object.assign(settings,JSON.parse(localStorage.getItem('rs-settings')||'{}'))}catch(e){}
const mq=matchMedia('(prefers-color-scheme: dark)');
function applySettings(){const r=document.documentElement.style;
  r.setProperty('--read-size',settings.textSize+'px');
  r.setProperty('--read-lh',{tight:1.5,normal:1.7,loose:1.9}[settings.spacing]||1.7);
  r.setProperty('--read-w',{narrow:'58ch',normal:'68ch',wide:'82ch'}[settings.width]||'68ch');
  r.setProperty('--read-font',settings.font==='serif'?'var(--serif)':'var(--sans)');
  const dark=settings.theme==='dark'||(settings.theme==='system'&&mq.matches);
  document.documentElement.dataset.theme=dark?'dark':'light';
  document.querySelectorAll('meta[name=theme-color]').forEach(m=>m.content=dark?'#0f0f0e':'#ffffff')}
applySettings();mq.addEventListener('change',applySettings);
let settingsT;
function saveSettings(){try{localStorage.setItem('rs-settings',JSON.stringify(settings))}catch(e){}applySettings();
  clearTimeout(settingsT);settingsT=setTimeout(()=>api('PUT','/api/settings',settings).catch(()=>{}),600)}

/* ---------- api ---------- */
async function api(method,path,body){
  const r=await fetch(path,{method,headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin'});
  let j={};try{j=await r.json()}catch(e){}
  if(!r.ok){const err=new Error(j.error||`Error ${r.status}`);err.status=r.status;err.data=j;throw err}
  return j}

/* ---------- state ---------- */
const KINDS={article:'Article',video:'Video',podcast:'Podcast',course:'Course',research:'Research',book:'Book',digest:'Digest',note:'Note'};
const SS='substack-saved';
let items=[],loaded=false;
const S={tab:'shelf',searching:false,q:'',kind:'',tag:'',sort:'new',doneSeg:'read',readId:null,book:'',budget:15,pickIx:0};
const byId=id=>items.find(i=>i.id===id);
const kindName=k=>KINDS[k]||(k?k[0].toUpperCase()+k.slice(1):'Other');
const allKinds=()=>[...new Set([...Object.keys(KINDS),...items.map(i=>i.kind)])];
const openItems=()=>Books.units().filter(i=>i.status==='unread'||i.status==='reading');
const inColl=i=>i.tags.includes(SS);
const days=d=>Math.floor((Date.now()-new Date(d))/864e5);
const isNew=i=>i.status==='unread'&&days(i.added_at)<4&&!inColl(i);
const pct=i=>Math.round((i.progress||0)*100);
function ago(d){const n=days(d),dt=new Date(d);if(n<=0)return'today';if(n===1)return'yesterday';if(n<7)return n+'d ago';
  return dt.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:dt.getFullYear()===new Date().getFullYear()?undefined:'numeric'})}
const mins=m=>m>=60?(m%60?Math.floor(m/60)+'h '+m%60+'m':m/60+' h'):m+' min';

/* ---------- rows ---------- */
function meta(i){return `<div class="meta"><span>${esc(kindName(i.kind))}</span><span>${mins(i.minutes)}</span>${i.status==='reading'&&pct(i)>0?`<span>${pct(i)}% read</span>`:''}<span>${ago(i.added_at)}</span>${i.added_by==='claude'?'<span>from Claude</span>':''}${typeof Listen!=='undefined'?Listen.rowNote(i):''}</div>`}
function rowHTML(i,o={}){if(i.ch)return Books.row(i);return `<div class="rowwrap" data-row="${esc(i.id)}"><div class="reveal">${icon('check','i sm')}Read</div><div class="rowin">
  <button class="row" data-read="${esc(i.id)}"><div class="t">${isNew(i)?'<i class="dot" title="New"></i>':''}<span>${esc(i.title)}</span></div>
  ${i.why?`<div class="w">${esc(i.why)}</div>`:''}${meta(i)}
  ${o.now?`<div class="bar" aria-label="${pct(i)}% read"><i style="width:${Math.max(2,pct(i))}%"></i></div>`:''}</button>
  <button class="iconbtn more" data-menu="${esc(i.id)}" aria-label="Actions for ${esc(i.title)}">${icon('more')}</button></div></div>`}

/* ---------- shelf ---------- */
function upNext(){let l=openItems().filter(i=>i.status!=='reading');
  if(S.tag!==SS)l=l.filter(i=>!inColl(i));
  if(S.kind)l=l.filter(i=>i.kind===S.kind);
  if(S.tag)l=l.filter(i=>i.tags.includes(S.tag));
  return l.sort(S.sort==='old'?(a,b)=>new Date(a.added_at)-new Date(b.added_at):S.sort==='short'?(a,b)=>a.minutes-b.minutes:(a,b)=>new Date(b.added_at)-new Date(a.added_at))}
function renderShelf(){
  const now=Books.units().filter(i=>i.status==='reading').sort((a,b)=>new Date(b.opened_at||0)-new Date(a.opened_at||0));
  const l=upNext(),ss=openItems().filter(inColl).length,nf=(S.kind?1:0)+(S.tag?1:0)+(S.sort!=='new'?1:0);
  return `<nav class="sources phone-only" aria-label="Open elsewhere">${SOURCES.map(s=>`<a class="chip small" href="${s.u}" target="_blank" rel="noopener">${icon('ext','i sm')}${s.n}</a>`).join('')}</nav>
  <section><div class="sechead"><span class="label">Reading now</span></div>
    ${now.length?`<div class="list">${now.map(i=>rowHTML(i,{now:1})).join('')}</div>`:`<p class="empty">Nothing in progress. Open something below to start.</p>`}</section>
  <section><div class="pickline"><span>Not sure what to read?</span>${[[5,'5 min'],[15,'15 min'],[60,'Longer']].map(([v,t])=>`<button class="chip small" data-pick="${v}">${t}</button>`).join('')}</div></section>
  <section><div class="sechead"><span class="label">Up next <span class="cnt">${l.length}</span></span><button class="textbtn" data-act="filter">${icon('settings','i sm')}Filter${nf?` <span class="n">${nf}</span>`:''}</button></div>
    ${nf?`<div class="activef">${S.kind?`<button class="chip small" aria-pressed="true" data-clear="kind">${esc(kindName(S.kind))} ${icon('x','i sm')}</button>`:''}${S.tag?`<button class="chip small" aria-pressed="true" data-clear="tag">#${esc(S.tag)} ${icon('x','i sm')}</button>`:''}${S.sort!=='new'?`<button class="chip small" aria-pressed="true" data-clear="sort">${S.sort==='old'?'Oldest':'Shortest'} first ${icon('x','i sm')}</button>`:''}</div>`:''}
    <div class="list">${l.length?l.map(i=>rowHTML(i)).join(''):`<p class="empty">Nothing matches.<br><button class="btn ghost" data-act="clear">Clear filters</button></p>`}</div>
    ${!nf&&ss?`<button class="coll" data-settag="${SS}"><div class="body"><div class="t">Substack saved</div><div class="s">${ss} articles from your Substack list</div></div>${icon('chev','i sm')}</button>`:''}</section>
`}
function renderDone(){const all=Books.units(),l=all.filter(i=>i.status===S.doneSeg).sort((a,b)=>new Date(b.finished_at||b.opened_at||b.added_at)-new Date(a.finished_at||a.opened_at||a.added_at));
  return `<section><div class="seg" role="group" style="max-width:320px">${[['read','Read'],['skipped','Skipped']].map(([v,t])=>`<button aria-pressed="${S.doneSeg===v}" data-seg="${v}">${t} <span class="cnt">${all.filter(i=>i.status===v).length}</span></button>`).join('')}</div>
  <div class="list" style="margin-top:8px">${l.length?l.map(i=>rowHTML(i)).join(''):'<p class="empty">Nothing here yet.</p>'}</div></section>`}
function renderSearch(){const q=S.q.trim().toLowerCase();
  if(!q)return `<p class="empty">Search titles, notes, links and tags. Finished items too.</p>`;
  const words=q.split(/\s+/);
  const l=Books.units().filter(i=>{const h=(i.title+' '+(i.ch?i.ch.map(c=>c.chapter).join(' ')+' ':'')+i.why+' '+i.url+' '+i.tags.join(' ')+' '+i.kind).toLowerCase();return words.every(w=>h.includes(w))})
    .sort((a,b)=>(a.status==='read'||a.status==='skipped')-(b.status==='read'||b.status==='skipped')||new Date(b.added_at)-new Date(a.added_at));
  return `<section><div class="sechead"><span class="label">${l.length} found</span></div><div class="list">${l.length?l.map(i=>rowHTML(i)).join(''):'<p class="empty">Nothing found.</p>'}</div></section>`}
function render(){
  if(!loaded)return;
  const v=$('view');
  $('title').textContent=S.tab==='done'?'Finished':'Reading';
  const bk=S.searching?'':S.book;$('title').hidden=S.searching||!!bk;for(const x of['bookBack','bookGap','bookMore'])$(x).hidden=!bk;$('topSet').hidden=!!bk;$('searchbar').hidden=!S.searching;$('searchBtn').hidden=S.searching;
  v.innerHTML=S.searching?renderSearch():bk?Books.page(bk):S.tab==='done'?renderDone():renderShelf();
  bindRows(v);
  document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-current',b.dataset.tab===S.tab&&!S.readId&&!S.searching?'page':'false'));
  document.querySelectorAll('[data-count=open]').forEach(e=>e.textContent=openItems().filter(i=>!inColl(i)).length);
  document.querySelectorAll('[data-count=done]').forEach(e=>e.textContent=Books.units().filter(i=>i.status==='read').length);
  Books.paint()}

/* ---------- data ---------- */
// Plain https links: on a phone with the app installed, iOS and Android open the app; otherwise a new browser tab.
const SOURCES=[{n:'YouTube Watch later',u:'https://www.youtube.com/playlist?list=WL'},{n:'Substack saved',u:'https://substack.com/inbox/saved'},
  {n:'Substack',u:'https://substack.com/home'},{n:'Threads',u:'https://www.threads.com/'},{n:'LinkedIn',u:'https://www.linkedin.com/feed/'}];
async function load(){try{const [a,b]=await Promise.all([api('GET','/api/items'),api('GET','/api/settings')]);
    items=a.items;if(b.settings&&Object.keys(b.settings).length){Object.assign(settings,b.settings);try{localStorage.setItem('rs-settings',JSON.stringify(settings))}catch(e){}applySettings()}
    loaded=true}catch(e){if(!loaded)$('view').innerHTML=`<p class="empty">Could not load your shelf. ${esc(e.message)}<br><button class="btn ghost" data-act="reload">Try again</button></p>`;return}
  if(!S.readId)render()}
async function patch(id,fields,msg,undoFields){const it=byId(id);if(!it)return;const prev={};for(const k in fields)prev[k]=it[k];
  Object.assign(it,fields);if(fields.status==='reading')it.opened_at=new Date().toISOString();if(fields.status==='read'){it.progress=1;it.finished_at=new Date().toISOString()}
  refresh();
  try{const r=await api('PATCH','/api/items/'+encodeURIComponent(id),fields);Object.assign(it,r.item);
    if(msg)toast(msg,()=>patch(id,undoFields||prev))}catch(e){Object.assign(it,prev);refresh();toast('Not saved: '+e.message)}}
function refresh(){render();if(S.readId&&$('reader').classList.contains('open'))renderReaderHead()}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')load()});
setInterval(()=>{if(document.visibilityState==='visible'&&!sheet.classList.contains('open'))load()},120000);

/* ---------- reader ---------- */
const reader=$('reader');let readerItem=null,readerFull=null,progT,pollT;
/* One view for reading and listening: the text is always the normal page. Listen adds a player at the top and lights the spoken sentence. */
function renderReaderBody(){const full=readerFull;if(!full||S.readId!==full.id)return;$('rText').innerHTML=bodyHTML(full);Listen.show(full,$('rText'));if(F.open)runFind()}
// Saved pages are not ours: without data-* and ids they cannot pose as one of the app's own buttons.
function mdToHtml(md){const d=document.createElement('div');d.innerHTML=DOMPurify.sanitize(marked.parse(md||''),{ALLOW_DATA_ATTR:false,FORBID_ATTR:['id','name']});
  d.querySelectorAll('a[href]').forEach(a=>{const h=a.getAttribute('href');if(/^https?:/.test(h)){a.target='_blank';a.rel='noopener'}else if(!/^#(read|note)\//.test(h))a.removeAttribute('href')});
  return d.innerHTML}
function renderReaderHead(){const it=readerItem&&byId(readerItem.id);if(!it)return;const h=$('rHead');if(!h)return;
  if(Books.isCh(it)){h.innerHTML=Books.readerHead(it);const e=$('rEnd');if(e)e.innerHTML=Books.readerEnd(it);return Books.paint()}
  h.innerHTML=`<div class="label meta-line"><span>${esc(kindName(it.kind))}</span><span>${mins(it.minutes)}</span><span>added ${ago(it.added_at)}${it.added_by==='claude'?' by Claude':''}</span></div><h1>${esc(it.title)}</h1>${it.why?`<p class="why">${esc(it.why)}</p>`:''}
  <div class="acts">${it.status!=='reading'&&it.status!=='read'?`<button class="btn primary" data-status="reading" data-id="${esc(it.id)}">${icon('play','i sm')}Start reading</button>`:''}${it.url?`<a class="btn ghost" href="${esc(it.url)}" target="_blank" rel="noopener">${icon('ext','i sm')}Original</a>`:''}</div>
  ${it.tags.length?`<div class="tags">${it.tags.map(t=>`<span>#${esc(t)}</span>`).join('')}</div>`:''}`;
  const e=$('rEnd');if(e)e.hidden=it.status==='read'}
function bodyHTML(it){const st=it.body_status;
  if(it.body_md)return `${st==='preview'?`<div class="notice">${esc(it.body_note)}</div>`:''}<div class="prose">${mdToHtml(it.body_md)}</div>`;
  if(st==='pending')return `<div class="notice">Saving a readable copy. It shows up here in a minute.</div>`;
  return `<div class="notice">${esc(it.body_note||'No readable copy for this one.')}${it.url?`<br><a class="btn primary" href="${esc(it.url)}" target="_blank" rel="noopener">${icon('ext','i sm')}Open original</a>${st==='failed'?`<button class="btn ghost" data-act="refetch" data-id="${esc(it.id)}">${icon('refresh','i sm')}Try again</button>`:''}`:''}</div>`}
async function openReader(id){
  const it=byId(id);if(!it)return closeReader();
  if(S.readId!==id)closeFind();
  S.readId=id;readerItem=it;document.body.classList.add('reading');clearTimeout(pollT);
  $('rTitle').textContent=Books.isCh(it)?Books.chName(it):it.title;Books.readerBar(it);$('rMore').hidden=false;$('rListen').hidden=false;readerFull=null;
  $('rBody').innerHTML=`<div class="head" id="rHead"></div><div id="rText"><p class="empty">Loading…</p></div>${Books.isCh(it)?'<div id="rEnd"></div>':`<div class="endbox" id="rEnd"><p>Done with this one?</p><button class="btn primary" data-act="finish" data-id="${esc(id)}">${icon('check','i sm')}Mark as read</button></div>`}`;
  renderReaderHead();reader.classList.add('open');reader.scrollTop=0;onReaderScroll();
  try{const full=(await api('GET','/api/items/'+encodeURIComponent(id))).item;if(S.readId!==id)return;Object.assign(it,full,{body_md:undefined});
    readerFull=full;renderReaderBody();renderReaderHead();
    if(full.body_status==='pending')pollT=setTimeout(()=>S.readId===id&&openReader(id),6000);
    if(S.listenNext){S.listenNext=false;Listen.start()}
    else if(Listen.playingItem()!==id)requestAnimationFrame(()=>{const max=reader.scrollHeight-reader.clientHeight;
      if(it.progress>.02&&it.progress<.98&&max>0){reader.scrollTop=it.progress*max;toast(`Back where you stopped, ${pct(it)}%`)}onReaderScroll()});
    api('PATCH','/api/items/'+encodeURIComponent(id),{opened_at:new Date().toISOString()}).then(r=>Object.assign(it,r.item)).catch(()=>{})}
  catch(e){$('rText').innerHTML=`<div class="notice">Could not load the text. ${esc(e.message)}</div>`}}
async function openNote(slug){Books.readerBar(null);closeFind();S.readId=null;readerItem=null;readerFull=null;Listen.leave();document.body.classList.add('reading');$('rMore').hidden=true;$('rListen').hidden=true;
  $('rBody').innerHTML='<p class="empty">Loading…</p>';reader.classList.add('open');reader.scrollTop=0;
  try{const d=(await api('GET','/api/docs/'+encodeURIComponent(slug))).doc;$('rTitle').textContent=d.title;
    $('rBody').innerHTML=`<div class="head"><div class="label">Linked note</div><h1>${esc(d.title)}</h1></div><div class="prose">${mdToHtml(d.body_md)}</div>`}
  catch(e){$('rBody').innerHTML=`<div class="notice">Could not load this note.</div>`}onReaderScroll()}
function closeReader(){closeFind();reader.classList.remove('open');document.body.classList.remove('reading');S.readId=null;readerItem=null;readerFull=null;Listen.leave();clearTimeout(pollT);render()}
function onReaderScroll(){const max=reader.scrollHeight-reader.clientHeight,f=max>0?Math.min(1,reader.scrollTop/max):1;
  $('rProg').style.width=(f*100)+'%';paintPos(f);$('rBar').classList.toggle('scrolled',reader.scrollTop>80);closePop();
  const it=S.readId&&byId(S.readId);if(!it||max<=0||!$('rText')?.querySelector('.prose:not(.ltext)'))return;
  if(Listen.playing()&&Listen.isOpenFor(it.id))return; // while the voice plays, it moves the bookmark
  clearTimeout(progT);progT=setTimeout(()=>{if(S.readId!==it.id)return;const body={progress:f};
    if(settings.autoReading&&it.status==='unread'&&f>.1){body.status='reading';it.status='reading';it.opened_at=new Date().toISOString();toast('Moved to Reading now',()=>patch(it.id,{status:'unread'}));renderReaderHead()}
    it.progress=f;api('PATCH','/api/items/'+encodeURIComponent(it.id),body).catch(()=>{})},1200)}
/* Where you are: percent, and minutes left from the item's reading time. On a phone only the percent fits. */
function paintPos(f){const e=$('rPos'),it=S.readId&&byId(S.readId);
  if(!it||!$('rText')?.querySelector('.prose')){e.textContent='';return}
  const p=Math.round(f*100),left=it.minutes?Math.ceil(it.minutes*(1-f)):0;
  e.innerHTML=`<b>${p}%</b>${left>0&&p<100?`<span class="left">, ${mins(left)} left</span>`:''}`;e.setAttribute('aria-label',`${p}% read`)}
reader.addEventListener('scroll',onReaderScroll,{passive:true});
// The mini player sits right under the reader's bar, which grows when the find row opens.
new ResizeObserver(()=>{const h=$('rBar').offsetHeight;if(h)document.documentElement.style.setProperty('--rbarh',h+'px')}).observe($('rBar'));

/* ---------- find in text ---------- */
// Matches are drawn over the text, like the spoken sentence, so the page and the voice's map stay untouched.
const FHL=!!(window.CSS&&CSS.highlights&&window.Highlight);
const F={open:false,ranges:[],ix:-1};let findT;
// Same length in and out, so offsets line up: lower case, plain quotes, any space is a space.
function fnorm(x){let o='';for(const ch of x){const l=ch.toLowerCase();o+=l.length===ch.length?l:ch}
  return o.replace(/[\u2018\u2019\u02bc]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/\s/g,' ')}
function findRanges(q){const nodes=[],starts=[];let s='';
  const w=document.createTreeWalker($('rBody'),NodeFilter.SHOW_TEXT);
  for(let n;(n=w.nextNode());){if(!n.parentElement.closest('.prose'))continue;starts.push(s.length);nodes.push(n);s+=n.nodeValue}
  const at=i=>{let lo=0,hi=starts.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(starts[m]<=i)lo=m;else hi=m-1}return[nodes[lo],i-starts[lo]]};
  const t=fnorm(s),out=[];let i=t.indexOf(q);
  while(i>=0&&out.length<2000){const[a,ao]=at(i),[b,bo]=at(i+q.length-1),r=document.createRange();r.setStart(a,ao);r.setEnd(b,bo+1);out.push(r);i=t.indexOf(q,i+q.length)}
  return out}
const barBottom=()=>$('rBar').getBoundingClientRect().bottom;
function runFind(){const q=fnorm($('fq').value).replace(/ +/g,' ').trim();
  F.ranges=q?findRanges(q):[];
  // start at the first match from where you are, not from the top
  const top=barBottom();F.ix=F.ranges.length?Math.max(0,F.ranges.findIndex(r=>r.getBoundingClientRect().bottom>top)):-1;
  paintFind(true)}
function paintFind(scroll){const n=F.ranges.length,q=$('fq').value.trim();
  $('fCount').textContent=!q?'':n?`${F.ix+1}/${n}${n>=2000?'+':''}`:'No match';
  $('fPrev').disabled=$('fNext').disabled=n<2;
  if(FHL){if(n){CSS.highlights.set('find',new Highlight(...F.ranges));const h=new Highlight(F.ranges[F.ix]);h.priority=1;CSS.highlights.set('findnow',h)}
    else{CSS.highlights.delete('find');CSS.highlights.delete('findnow')}}
  if(!scroll||!n)return;
  const r=F.ranges[F.ix].getBoundingClientRect(),top=barBottom(),vh=window.visualViewport?visualViewport.height:innerHeight;
  if(r.top<top+8||r.bottom>vh-24){const d=r.top-(top+(vh-top)*.3);
    if(Listen.playing())Listen.unfollow(); // the page stays on the match; "Back to the voice" brings it back
    reader.scrollBy({top:d,behavior:Math.abs(d)>innerHeight*2?'auto':'smooth'})}}
function stepFind(d){const n=F.ranges.length;if(!n)return;F.ix=(F.ix+d+n)%n;paintFind(true)}
function openFind(){if(!reader.classList.contains('open'))return;closePop();closeSheet();F.open=true;$('rFind').hidden=false;
  const q=$('fq');q.focus();q.select();if(q.value.trim())runFind()}
function closeFind(){if(!F.open)return;F.open=false;$('rFind').hidden=true;$('fq').value='';F.ranges=[];F.ix=-1;paintFind(false);
  if(document.activeElement===$('fq'))$('fq').blur()}
$('fq').addEventListener('input',()=>{clearTimeout(findT);findT=setTimeout(runFind,150)});
$('fq').addEventListener('keydown',e=>{
  if(e.key==='Enter'){e.preventDefault();clearTimeout(findT);
    if(!F.ranges.length||$('fCount').textContent==='')runFind();else stepFind(e.shiftKey?-1:1)}
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeFind()}});
$('rMore').onclick=e=>S.readId&&openMenu(S.readId,e.currentTarget);

/* ---------- sheet ---------- */
const sheet=$('sheet'),scrim=$('scrim');let lastFocus=null,sheetKind='';
function openSheet(kind,title,body,foot,focusSel){closePop();$('toast').classList.remove('show');lastFocus=document.activeElement;sheetKind=kind;
  $('shTitle').textContent=title;$('shBody').innerHTML=body;$('shFoot').innerHTML=foot||'';sheet.classList.toggle('menu-mode',kind==='menu');
  sheet.style.transform='';sheet.classList.add('open');scrim.classList.add('open');document.body.style.overflow='hidden';
  setTimeout(()=>{const f=focusSel&&sheet.querySelector(focusSel);(f||sheet.querySelector('[data-act=close]')).focus({preventScroll:true})},60)}
function closeSheet(){if(!sheet.classList.contains('open'))return;sheet.classList.remove('open');scrim.classList.remove('open');document.body.style.overflow='';sheet.style.transform='';sheetKind='';
  lastFocus&&lastFocus.focus&&lastFocus.focus({preventScroll:true})}

/* ---------- item menu ---------- */
const pop=$('pop');
function menuItems(it){const a=[],id=esc(it.id);
  if(S.readId===it.id){a.push(`<button class="mi" data-act="find">${icon('search','i sm')}Find in text</button>`);
    if(Listen.isOpenFor(it.id))a.push(`<button class="mi" data-act="settings" data-reading="1">${icon('type','i sm')}Text size and font</button>`,`<button class="mi" data-act="stop-listen">${icon('x','i sm')}Stop listening</button>`);
    a.push('<div class="msep"></div>')}
  if(Books.isCh(it))return a.join('')+Books.chMenuItems(it);
  if(S.readId!==it.id)a.push(`<button class="mi" data-read="${id}" data-as="read">${icon('read','i sm')}Read</button>`);
  if(S.readId!==it.id&&(it.has_body||it.listen))a.push(`<button class="mi" data-read="${id}" data-as="listen">${icon('headphones','i sm')}Listen</button>`);
  if(it.url)a.push(`<a class="mi" href="${esc(it.url)}" target="_blank" rel="noopener">${icon('ext','i sm')}Open original</a>`);
  a.push('<div class="msep"></div>');
  if(it.status!=='reading')a.push(`<button class="mi" data-status="reading" data-id="${id}">${icon('play','i sm')}Start reading</button>`);
  if(it.status!=='read')a.push(`<button class="mi" data-status="read" data-id="${id}">${icon('check','i sm')}Mark as read</button>`);
  if(it.status==='unread'||it.status==='reading')a.push(`<button class="mi" data-status="skipped" data-id="${id}">${icon('skip','i sm')}Skip</button>`);
  if(it.status!=='unread')a.push(`<button class="mi" data-status="unread" data-id="${id}">${icon('undo','i sm')}Back to unread</button>`);
  a.push('<div class="msep"></div>');
  a.push(`<button class="mi" data-edit="${id}">${icon('tag','i sm')}Tags, kind and notes</button>`);
  if(it.url)a.push(`<button class="mi" data-act="copy" data-id="${id}">${icon('copy','i sm')}Copy link</button>`);
  a.push(`<button class="mi danger" data-act="remove" data-id="${id}">${icon('trash','i sm')}Remove</button>`);
  return a.join('')}
function openMenu(id,anchor,x,y){const bk=id.startsWith('book:')?Books.get(id.slice(5)):null,it=bk||byId(id);if(!it)return;
  const html=bk?Books.menuItems(bk.book):menuItems(it);
  if(innerWidth<=760)return openSheet('menu',Books.isCh(it)?Books.chName(it):it.title,html);
  closePop();pop.innerHTML=html;pop.classList.add('open');
  if(anchor){const r=anchor.getBoundingClientRect();x=r.right-pop.offsetWidth;y=r.bottom+4}
  x=Math.max(8,Math.min(x,innerWidth-pop.offsetWidth-8));y=Math.min(y,innerHeight-pop.offsetHeight-8);
  pop.style.left=x+'px';pop.style.top=Math.max(8,y)+'px';pop.querySelector('.mi').focus({preventScroll:true})}
function closePop(){pop.classList.remove('open')}

/* ---------- edit ---------- */
function editSheet(id){const it=byId(id);if(!it)return;
  const all=[...new Set(items.flatMap(i=>i.tags))].filter(t=>!it.tags.includes(t)&&t!==SS).sort();
  openSheet('edit','Tags, kind and notes',`<div class="field"><div class="flabel">Kind</div><div class="chips">${allKinds().map(k=>`<button class="chip small" aria-pressed="${it.kind===k}" data-setkind="${esc(k)}" data-id="${esc(id)}">${esc(kindName(k))}</button>`).join('')}</div>
    <div class="inrow"><input class="input" id="newKind" placeholder="Other kind, e.g. thread" enterkeyhint="done" autocomplete="off"></div></div>
  <div class="field"><div class="flabel">Tags</div><div class="chips">${it.tags.length?it.tags.map(t=>`<button class="chip small" aria-pressed="true" data-untag="${esc(t)}" data-id="${esc(id)}" aria-label="Remove tag ${esc(t)}">#${esc(t)} ${icon('x','i sm')}</button>`).join(''):'<span class="hint">No tags yet.</span>'}</div>
    <div class="inrow"><input class="input" id="newTag" placeholder="Add a tag" enterkeyhint="done" autocomplete="off" autocapitalize="off"><button class="btn ghost" data-act="addtag" data-id="${esc(id)}">Add</button></div>
    ${all.length?`<div class="chips" style="margin-top:10px">${all.slice(0,16).map(t=>`<button class="chip small" data-addtag="${esc(t)}" data-id="${esc(id)}">+ ${esc(t)}</button>`).join('')}</div>`:''}</div>
  <div class="field"><label for="ewhy">Why read it</label><textarea id="ewhy" rows="2">${esc(it.why)}</textarea></div>
  <div class="field"><label for="place">Stopped at</label><input id="place" placeholder="Heading, page or minute" value="${esc(it.place||'')}" enterkeyhint="done"></div>`,
  `<button class="btn primary block" data-act="save-edit" data-id="${esc(id)}">Done</button>`);
  $('newTag').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addTag(id,$('newTag').value)}};
  $('newKind').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();const k=$('newKind').value.trim().toLowerCase();if(k){patch(id,{kind:k});editSheet(id)}}}}
function addTag(id,v){const it=byId(id);v=v.trim().toLowerCase().replace(/^#/,'').replace(/\s+/g,'-');if(!v||it.tags.includes(v))return;
  patch(id,{tags:[...it.tags,v]});editSheet(id);setTimeout(()=>$('newTag').focus(),80)}

/* ---------- add ---------- */
let addKind=null;
function guessKind(u){u=u.toLowerCase();if(/youtu|vimeo|loom/.test(u))return'video';if(/spotify|podcast|overcast/.test(u))return'podcast';if(/\.pdf($|\?)/.test(u))return'research';if(u&&!/^https?:/.test(u))return'book';return'article'}
function addSheet(){addKind=null;
  openSheet('add','Add to shelf',`<div class="field"><label for="aUrl">Link or title</label><input id="aUrl" inputmode="url" autocomplete="off" autocapitalize="off" placeholder="Paste a link, or type a book title" enterkeyhint="next"></div>
  <div class="field"><label for="aWhy">Why read it</label><textarea id="aWhy" rows="2" placeholder="Optional"></textarea></div>
  <div class="field"><div class="flabel">Kind</div><div class="chips" id="aKinds">${allKinds().filter(k=>k!=='digest').map(k=>`<button class="chip small" data-akind="${esc(k)}" aria-pressed="false">${esc(kindName(k))}</button>`).join('')}</div></div>
  <div class="field"><label for="aTags">Tags</label><input id="aTags" placeholder="e.g. agents, career" autocomplete="off" autocapitalize="off" enterkeyhint="done"></div>
  <label class="swrow"><span>Start reading now</span><input type="checkbox" class="switch" id="aNow"></label>
  <p class="hint">Links get a readable copy saved, so you can read them here.</p>`,
  `<button class="btn primary block" data-act="save-add" disabled id="aSave">Save to shelf</button>`,'#aUrl');
  const u=$('aUrl');const upd=()=>{const v=u.value.trim();$('aSave').disabled=!v;const k=addKind||guessKind(v);sheet.querySelectorAll('[data-akind]').forEach(b=>b.setAttribute('aria-pressed',!!v&&b.dataset.akind===k))};
  u.oninput=upd;u.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('aWhy').focus()}};
  $('aKinds').onclick=e=>{const b=e.target.closest('[data-akind]');if(b){addKind=b.dataset.akind;upd()}}}
async function saveAdd(){const v=$('aUrl').value.trim();if(!v)return;const btn=$('aSave');btn.disabled=true;btn.textContent='Saving…';
  const isUrl=/^https?:\/\//i.test(v)||/^[\w-]+(\.[\w-]+)+\//.test(v);const url=isUrl?(/^https?:/i.test(v)?v:'https://'+v):'';
  const body={url,title:url?'':v,why:$('aWhy').value.trim(),kind:addKind||guessKind(v),status:$('aNow').checked?'reading':'unread',
    tags:$('aTags').value.split(',').map(t=>t.trim()).filter(Boolean)};
  try{const r=await api('POST','/api/items',body);items.unshift(r.item);closeSheet();S.searching=false;S.tab='shelf';location.hash='shelf';render();
    toast('Added to shelf',async()=>{await api('DELETE','/api/items/'+encodeURIComponent(r.item.id));items=items.filter(i=>i.id!==r.item.id);render()});
    setTimeout(load,15000)}
  catch(e){btn.disabled=false;btn.textContent='Save to shelf';
    if(e.status===409&&e.data.item){closeSheet();toast('Already on your shelf');location.hash='read/'+e.data.item.id}else toast(e.message)}}

/* ---------- filter, pick, settings ---------- */
function tagCounts(){const m={};openItems().forEach(i=>i.tags.forEach(t=>m[t]=(m[t]||0)+1));return Object.entries(m).sort((a,b)=>b[1]-a[1])}
function filterSheet(){const kinds=allKinds().filter(k=>openItems().some(i=>i.kind===k&&!inColl(i)));
  openSheet('filter','Filter',`<div class="field"><div class="flabel">Sort</div><div class="seg">${[['new','Newest'],['old','Oldest'],['short','Shortest']].map(([v,t])=>`<button aria-pressed="${S.sort===v}" data-sort="${v}">${t}</button>`).join('')}</div></div>
  <div class="field"><div class="flabel">Kind</div><div class="chips"><button class="chip small" aria-pressed="${!S.kind}" data-fkind="">All</button>${kinds.map(k=>`<button class="chip small" aria-pressed="${S.kind===k}" data-fkind="${esc(k)}">${esc(kindName(k))}</button>`).join('')}</div></div>
  <div class="field"><div class="flabel">Tag</div><div class="chips"><button class="chip small" aria-pressed="${!S.tag}" data-ftag="">All</button>${tagCounts().slice(0,30).map(([t,n])=>`<button class="chip small" aria-pressed="${S.tag===t}" data-ftag="${esc(t)}">#${esc(t)} <span class="mono">${n}</span></button>`).join('')}</div></div>`,
  `<button class="btn ghost" data-act="clear" style="flex:1">Clear</button><button class="btn primary" data-act="close" style="flex:2">Show ${upNext().length}</button>`)}
function pickSheet(){const b=S.budget;const pk=openItems().filter(i=>i.status==='unread'&&(b===5?i.minutes<=5:b===15?i.minutes<=15:i.minutes>15)&&(!inColl(i)||i.tags.includes('top-pick')))
    .sort((a,c)=>isNew(c)-isNew(a)||new Date(c.added_at)-new Date(a.added_at));
  const p=pk[S.pickIx%Math.max(1,pk.length)];
  openSheet('pick',b===60?'Something longer':`Something for ${b} min`,p?`<div class="t" style="font-size:20px;font-weight:700;letter-spacing:-.02em;line-height:1.25">${esc(p.title)}</div>${p.why?`<p style="color:var(--body);margin-top:6px">${esc(p.why)}</p>`:''}${meta(p)}`:'<p class="empty">Nothing that fits. Try another length.</p>',
    p?`<button class="btn ghost" data-act="another" style="flex:1" ${pk.length<2?'disabled':''}>${icon('shuffle','i sm')}Another</button><button class="btn primary" ${p.ch?`data-book="${esc(p.book)}"`:`data-read="${esc(p.id)}"`} style="flex:2">${icon('read','i sm')}${p.ch?'Open':'Read'}</button>`:'')}
function settingsSheet(readingOnly){const seg=(key,opts)=>`<div class="seg">${opts.map(([v,t])=>`<button aria-pressed="${settings[key]===v}" data-set="${key}" data-val="${v}">${t}</button>`).join('')}</div>`;
  openSheet('settings',readingOnly?'Text':'Settings',`<div class="group"><div class="preview">The quick read: short sentences, easy on the eyes, at the size you like.</div>
    <div class="field"><div class="flabel">Text size</div><div class="stepper"><button class="btn ghost" data-act="size" data-d="-1" aria-label="Smaller text">A−</button><output id="sizeOut">${settings.textSize}px</output><button class="btn ghost" data-act="size" data-d="1" aria-label="Larger text">A+</button></div></div>
    <div class="field"><div class="flabel">Font</div>${seg('font',[['sans','Sans'],['serif','Serif']])}</div>
    <div class="field"><div class="flabel">Line spacing</div>${seg('spacing',[['tight','Tight'],['normal','Normal'],['loose','Loose']])}</div>
    <div class="field"><div class="flabel">Line width</div>${seg('width',[['narrow','Narrow'],['normal','Normal'],['wide','Wide']])}</div></div>
  ${readingOnly?'':`<div class="group"><div class="field"><div class="flabel">Theme</div>${seg('theme',[['system','System'],['light','Light'],['dark','Dark']])}</div>
    <label class="swrow"><span>Move to Reading now when I scroll<small>After about 10% of a note.</small></span><input type="checkbox" class="switch" id="autoR" ${settings.autoReading?'checked':''}></label></div>
  <div class="group"><div class="flabel">Listening</div>
    <button class="swrow" data-act="voice" style="width:100%"><span>Default voice<small>For new audio. You can pick another each time.</small></span><span class="mono">${esc(Listen.vname())} ›</span></button>
    <label class="swrow"><span>Make audio ahead for new items<small>Anything added from now on, up to an hour long. Older items get a button.</small></span><input type="checkbox" class="switch" id="autoL" ${settings.listenAhead!==false?'checked':''}></label></div>
  <div class="group"><p class="hint">Claude can add for you: say "add this to my reading list" in Claude Code or the Claude app.</p></div>`}`);
  const a=$('autoR');if(a)a.onchange=()=>{settings.autoReading=a.checked;saveSettings()}
  const l=$('autoL');if(l)l.onchange=()=>{settings.listenAhead=l.checked;saveSettings()}}

/* ---------- toast ---------- */
let tt;function toast(msg,undo,label='Undo'){const t=$('toast');$('toastMsg').textContent=msg;const ub=$('toastUndo');ub.style.display=undo?'':'none';ub.textContent=label;
  ub.onclick=()=>{t.classList.remove('show');undo()};t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),4000)}
const MSG={reading:'Moved to Reading now',read:'Marked as read',skipped:'Skipped',unread:'Back to unread'};

/* ---------- gestures: swipe left = read, long-press = menu ---------- */
let swallow=0;
function bindRows(root){// Books and chapters get the long press too, but no swipe: one slip should not finish a whole book.
  root.querySelectorAll('[data-row]>.rowin,.ch[data-row]').forEach(r=>{let x0,y0,dx=0,lock=null,pid,lp;const own=r.classList.contains('rowin')?r.parentNode:r,id=own.dataset.row,swipe=!own.matches('.bookrow,.ch');
  r.onpointerdown=e=>{if(e.pointerType==='mouse')return;x0=e.clientX;y0=e.clientY;dx=0;lock=null;pid=e.pointerId;
    lp=setTimeout(()=>{if(!lock){swallow=Date.now();x0=null;getSelection()?.removeAllRanges();navigator.vibrate&&navigator.vibrate(12);openMenu(id,null,e.clientX,e.clientY)}},480)};
  r.onpointermove=e=>{if(x0==null||e.pointerId!==pid)return;const mx=e.clientX-x0,my=e.clientY-y0;
    if(!lock&&Math.hypot(mx,my)>8){clearTimeout(lp);lock=Math.abs(mx)>Math.abs(my)?'x':'y';if(lock==='x'&&swipe){r.setPointerCapture(pid);r.parentNode.classList.add('swiping')}}
    if(lock==='x'&&swipe){dx=Math.min(0,mx);r.style.transition='none';r.style.transform=`translateX(${dx}px)`}};
  r.onpointerup=r.onpointercancel=()=>{clearTimeout(lp);if(x0==null)return;r.style.transition='';
    if(lock==='x'&&swipe){swallow=Date.now();if(dx<-r.offsetWidth*.35){r.style.transform='translateX(-100%)';setTimeout(()=>patch(id,{status:'read'},MSG.read),180)}else{r.style.transform='';setTimeout(()=>r.parentNode.classList.remove('swiping'),200)}}
    x0=null}})}
document.addEventListener('contextmenu',e=>{const r=e.target.closest('[data-row]');if(!r)return;e.preventDefault();if(Date.now()-swallow<800)return;openMenu(r.dataset.row,null,e.clientX,e.clientY)});
document.addEventListener('selectstart',e=>{if(e.target.closest&&e.target.closest('.rowwrap,.ch'))e.preventDefault()});

/* sheet: drag down to close */
(()=>{let y0=null,dy=0;[$('grab'),$('shHead')].forEach(el=>{
  el.addEventListener('pointerdown',e=>{if(e.target.closest('button')||innerWidth>760)return;y0=e.clientY;dy=0;sheet.style.transition='none';el.setPointerCapture(e.pointerId)});
  el.addEventListener('pointermove',e=>{if(y0==null)return;dy=Math.max(0,e.clientY-y0);sheet.style.transform=`translateY(${dy}px)`});
  el.addEventListener('pointerup',()=>{if(y0==null)return;sheet.style.transition='';y0=null;if(dy>100)closeSheet();else sheet.style.transform=''})})})();

/* ---------- search ---------- */
function openSearch(){if(S.readId)location.hash='shelf';S.searching=true;render();const q=$('q');q.value=S.q;setTimeout(()=>q.focus(),30)}
function closeSearch(){S.searching=false;S.q='';$('q').value='';render()}
$('q').addEventListener('input',e=>{S.q=e.target.value;render()});
$('q').addEventListener('keydown',e=>{if(e.key==='Escape')closeSearch()});

/* ---------- clicks ---------- */
document.addEventListener('click',e=>{
  if(Date.now()-swallow<350&&e.target.closest('[data-row]')){e.preventDefault();return}
  if(pop.classList.contains('open')&&!e.target.closest('#pop')&&!e.target.closest('[data-menu],#bookMore')&&e.target.closest('#rMore')==null)closePop();
  const t=e.target.closest('[data-act],[data-read],[data-menu],[data-tab],[data-status],[data-seg],[data-edit],[data-setkind],[data-untag],[data-addtag],[data-settag],[data-clear],[data-fkind],[data-ftag],[data-sort],[data-pick],[data-set],a.mi');if(!t)return;
  const d=t.dataset;
  if(t.matches('a.mi')){closePop();closeSheet();return}
  if(d.read){closeSheet();closePop();if(S.searching){S.searching=false}S.listenNext=d.as==='listen';location.hash='read/'+encodeURIComponent(d.read)}
  else if(d.menu)openMenu(d.menu,t);
  else if(d.tab){S.searching=false;S.book='';S.tab=d.tab;location.hash=d.tab;render()}
  else if(d.status){closePop();if(sheetKind==='menu')closeSheet();patch(d.id,{status:d.status},MSG[d.status])}
  else if(d.seg){S.doneSeg=d.seg;render()}
  else if(d.edit)editSheet(d.edit);
  else if(d.setkind){patch(d.id,{kind:d.setkind});editSheet(d.id)}
  else if(d.untag){const it=byId(d.id);patch(d.id,{tags:it.tags.filter(x=>x!==d.untag)});editSheet(d.id)}
  else if(d.addtag)addTag(d.id,d.addtag);
  else if(d.settag){S.tag=d.settag;render();scrollTo(0,0)}
  else if(d.clear){if(d.clear==='sort')S.sort='new';else S[d.clear]='';render()}
  else if(d.fkind!==undefined){S.kind=d.fkind;render();filterSheet()}
  else if(d.ftag!==undefined){S.tag=d.ftag;render();filterSheet()}
  else if(d.sort){S.sort=d.sort;render();filterSheet()}
  else if(d.pick){S.budget=+d.pick;S.pickIx=0;pickSheet()}
  else if(d.set){settings[d.set]=d.val;saveSettings();sheet.querySelectorAll(`[data-set="${d.set}"]`).forEach(b=>b.setAttribute('aria-pressed',b===t))}
  else switch(d.act){
    case'add':addSheet();break;
    case'voice':Listen.voiceSheet();break;
    case'stop-listen':closePop();closeSheet();Listen.close();break;
    case'reload':location.reload();break;
    case'close':closeSheet();break;
    case'search':openSearch();break;
    case'find':openFind();break;
    case'find-close':closeFind();break;
    case'find-prev':stepFind(-1);break;
    case'find-next':stepFind(1);break;
    case'search-close':closeSearch();break;
    case'settings':settingsSheet(!!d.reading);break;
    case'size':settings.textSize=Math.min(26,Math.max(14,settings.textSize+(+d.d)));$('sizeOut').textContent=settings.textSize+'px';saveSettings();break;
    case'filter':filterSheet();break;
    case'clear':S.kind='';S.tag='';S.sort='new';render();if(sheetKind==='filter')closeSheet();break;
    case'another':S.pickIx++;pickSheet();break;
    case'book-back':location.hash=S.tab==='done'?'done':'shelf';break;
    case'back':if(S.readId&&Books.isCh(byId(S.readId))){location.hash=Books.href(byId(S.readId).book);break}location.hash=S.searching?'shelf':(S.tab==='done'?'done':'shelf');break;
    case'finish':patch(d.id,{status:'read'},MSG.read);location.hash=S.tab==='done'?'done':'shelf';break;
    case'refetch':api('POST','/api/items/'+encodeURIComponent(d.id)+'/refetch').then(()=>{byId(d.id).body_status='pending';openReader(d.id)}).catch(err=>toast(err.message));break;
    case'addtag':addTag(d.id,$('newTag').value);break;
    case'save-edit':{const it=byId(d.id),f={};const w=$('ewhy').value.trim(),p=$('place').value.trim();if(w!==it.why)f.why=w;if(p!==(it.place||''))f.place=p;if(Object.keys(f).length)patch(d.id,f);closeSheet();break}
    case'save-add':saveAdd();break;
    case'copy':{const u=byId(d.id).url;closePop();closeSheet();(navigator.clipboard?navigator.clipboard.writeText(u):Promise.reject()).then(()=>toast('Link copied'),()=>toast(u));break}
    case'remove':{const id=d.id,ix=items.findIndex(i=>i.id===id),it=items[ix];closePop();closeSheet();items.splice(ix,1);
      if(S.readId===id)location.hash='shelf';else render();
      api('DELETE','/api/items/'+encodeURIComponent(id)).then(()=>toast('Removed',async()=>{await api('POST','/api/items/'+encodeURIComponent(id)+'/restore');items.splice(ix,0,it);render()}))
        .catch(err=>{items.splice(ix,0,it);render();toast('Not removed: '+err.message)});break}
  }});
scrim.onclick=closeSheet;
document.addEventListener('keydown',e=>{
  const inReader=reader.classList.contains('open')&&!sheet.classList.contains('open');
  if(inReader&&(e.metaKey||e.ctrlKey)&&!e.altKey&&e.key.toLowerCase()==='f'){e.preventDefault();return openFind()}
  if(e.key==='Escape'){if(pop.classList.contains('open'))return closePop();if(sheet.classList.contains('open'))return closeSheet();if(F.open)return closeFind();if(reader.classList.contains('open')){const it=S.readId&&byId(S.readId);return void(location.hash=Books.isCh(it)?Books.href(it.book):'shelf')}if(S.searching)return closeSearch();if(S.book)return void(location.hash=S.tab)}
  if(/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==='n'||e.key==='N'){e.preventDefault();addSheet()}else if(e.key==='/'){e.preventDefault();inReader?openFind():openSearch()}});
addEventListener('scroll',()=>{$('top').classList.toggle('scrolled',scrollY>4);closePop()},{passive:true});
if(window.visualViewport)visualViewport.addEventListener('resize',()=>document.documentElement.style.setProperty('--kb',Math.max(0,innerHeight-visualViewport.height-visualViewport.offsetTop)+'px'));

/* ---------- routing ---------- */
async function route(){const h=decodeURIComponent(location.hash.slice(1));closeSheet();closePop();
  if(h.startsWith('read/')){if(!loaded)await load();return openReader(h.slice(5))}
  if(h.startsWith('note/'))return openNote(h.slice(5));
  closeFind();reader.classList.remove('open');document.body.classList.remove('reading');S.readId=null;readerItem=null;readerFull=null;Listen.leave();
  const was=S.book;S.book=h.startsWith('book/')?h.slice(5):'';if(S.book){S.searching=false;render();if(was!==S.book)scrollTo(0,0);return}
  S.tab=h==='done'?'done':'shelf';render()}
addEventListener('hashchange',route);
$('sideSources').innerHTML=SOURCES.map(s=>`<a class="navi" href="${s.u}" target="_blank" rel="noopener">${s.n}</a>`).join('');
hydrate(document);
load().then(route);
