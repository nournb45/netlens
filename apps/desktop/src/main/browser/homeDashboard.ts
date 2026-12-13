/**
 * Page d'accueil « netlens://home » : une page web autonome (HTML + CSS + JS
 * inline) servie par le protocole personnalisé (voir netlensProtocol.ts).
 *
 * Choix d'architecture pédagogique : cette page est du contenu WEB ordinaire,
 * exécuté dans un onglet sandboxé SANS preload — elle n'a donc pas accès à
 * `window.api`. Elle parle à NetLens exactement comme une page parlerait à un
 * serveur : par `fetch('netlens://home/api/...')`, que le processus principal
 * traite côté « serveur » (lecture / suppression dans l'historique SQLite).
 * Les préférences et favoris, eux, vivent dans le localStorage de l'origine
 * netlens://home (stockage navigateur classique, persistant entre sessions).
 *
 * Sécurité : les titres de pages viennent de sites tiers (donc non fiables) ;
 * le script construit le DOM avec textContent / setAttribute, jamais avec
 * innerHTML, pour qu'un titre malveillant ne puisse pas injecter de code.
 */

const CSS = String.raw`
:root{
  --neon:#22d3ee; --accent2:#a855f7;
  --bg0:#030816; --bg1:#07123a; --bg2:#0b1f5c;
  --text:#e8f1ff; --muted:#93a8d1;
  --glass:rgba(10,24,64,.55); --glass-b:color-mix(in srgb,var(--neon) 35%,transparent);
  --shadow:0 0 22px color-mix(in srgb,var(--neon) 35%,transparent);
  color-scheme:dark;
}
:root[data-mode=light]{
  --bg0:#eaf3ff; --bg1:#d6e6ff; --bg2:#c3d9ff; --text:#0b1f4a; --muted:#46618f;
  --glass:rgba(255,255,255,.65); --glass-b:color-mix(in srgb,var(--neon) 55%,#5b7cc0);
  color-scheme:light;
}
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{font-family:Inter,"Segoe UI",system-ui,sans-serif;color:var(--text);background:var(--bg0);overflow-x:hidden}
button{font:inherit;color:inherit;cursor:pointer}
.bg{position:fixed;inset:0;z-index:0;overflow:hidden;
  background:radial-gradient(1200px 700px at 50% 0%,var(--bg2),var(--bg1) 45%,var(--bg0) 100%)}
.bg .photo{position:absolute;inset:0;background-size:cover;background-position:center;opacity:.55}
.bg .violet{position:absolute;right:-20%;bottom:-10%;width:70%;height:75%;
  background:radial-gradient(closest-side,color-mix(in srgb,var(--accent2) 55%,transparent),transparent);filter:blur(20px)}
.bg canvas{position:absolute;inset:0;width:100%;height:100%}
.bg svg.circuit{position:absolute;inset:0;width:100%;height:100%;opacity:.8}
.circuit path{fill:none;stroke:var(--neon);stroke-width:1.4;stroke-dasharray:6 14;animation:flow 6s linear infinite;
  filter:drop-shadow(0 0 4px var(--neon))}
.circuit circle{fill:var(--neon);filter:drop-shadow(0 0 6px var(--neon));animation:pulse 3s ease-in-out infinite}
@keyframes flow{to{stroke-dashoffset:-200}}
@keyframes pulse{50%{opacity:.35}}
.floor{position:absolute;left:-50%;right:-50%;bottom:0;height:42%;transform:perspective(420px) rotateX(62deg);transform-origin:bottom;
  background-image:linear-gradient(var(--neon) 1px,transparent 1px),linear-gradient(90deg,var(--neon) 1px,transparent 1px);
  background-size:70px 70px;opacity:.35;animation:grid 3s linear infinite;
  -webkit-mask-image:linear-gradient(to top,#000,transparent);mask-image:linear-gradient(to top,#000,transparent)}
@keyframes grid{to{background-position:0 70px}}

main{position:relative;z-index:1;max-width:1120px;margin:0 auto;padding:28px 24px 90px}
.tools{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:12px}
.pill{display:inline-flex;align-items:center;gap:8px;background:var(--glass);border:1px solid var(--glass-b);border-radius:999px;
  padding:9px 16px;backdrop-filter:blur(12px);box-shadow:var(--shadow);transition:.2s}
.pill:hover{transform:translateY(-2px);background:color-mix(in srgb,var(--neon) 16%,var(--glass))}
.pill svg{width:18px;height:18px}
.pill.on{background:color-mix(in srgb,var(--neon) 28%,var(--glass))}
.group{display:flex;gap:6px}
.hero{text-align:center;margin:18px 0 26px;animation:float 6s ease-in-out infinite}
@keyframes float{50%{transform:translateY(-5px)}}
.hero h1{font-size:clamp(40px,7vw,68px);margin:0;font-weight:700;letter-spacing:-.02em;color:var(--text);
  text-shadow:0 0 18px color-mix(in srgb,var(--neon) 70%,transparent),0 0 46px color-mix(in srgb,var(--neon) 45%,transparent)}
.hero p{margin:6px 0 0;font-size:clamp(16px,2.4vw,22px);color:var(--text);opacity:.92}
form.search{display:flex;align-items:center;max-width:820px;margin:0 auto 34px;border-radius:999px;padding:6px 6px 6px 22px;
  background:var(--glass);border:1.5px solid var(--neon);backdrop-filter:blur(14px);
  box-shadow:0 0 0 1px color-mix(in srgb,var(--neon) 30%,transparent),0 0 28px color-mix(in srgb,var(--neon) 55%,transparent),inset 0 0 22px color-mix(in srgb,var(--neon) 14%,transparent)}
form.search svg{width:24px;height:24px;color:var(--neon);flex:none}
form.search input{flex:1;background:none;border:0;outline:0;color:var(--text);font-size:19px;padding:14px;min-width:0}
form.search input::placeholder{color:var(--muted)}
form.search button{width:56px;height:48px;border-radius:999px;border:0;background:color-mix(in srgb,var(--neon) 18%,transparent);color:var(--neon);display:grid;place-items:center}
form.search button svg{width:26px;transition:transform .25s}
form.search button:hover svg{transform:translateX(5px)}
.favs{display:flex;flex-wrap:wrap;justify-content:center;gap:18px 14px;margin-bottom:38px}
.fav{position:relative;width:104px;text-align:center;text-decoration:none;color:var(--text);font-size:14px;cursor:pointer;transition:.2s}
.fav .tile{width:78px;height:78px;margin:0 auto 8px;border-radius:20px;display:grid;place-items:center;background:var(--glass);
  border:1.5px solid var(--glass-b);backdrop-filter:blur(8px);box-shadow:var(--shadow);transition:.2s;overflow:hidden}
.fav:hover .tile{transform:translateY(-6px) scale(1.06);border-color:var(--neon);box-shadow:0 0 30px var(--neon)}
.fav.dragging{opacity:.35}.fav.over .tile{border-color:#fff}
.fav .x{position:absolute;top:-6px;right:12px;width:22px;height:22px;border-radius:50%;border:0;background:#ef4444;color:#fff;display:none;line-height:1;font-size:14px}
body.edit .fav .x{display:block}
.fav.add .tile{border-style:dashed;color:var(--neon)}
.ico{width:44px;height:44px;border-radius:12px;object-fit:contain;display:grid;place-items:center;font-weight:700;font-size:22px;color:#fff}
.panel{background:var(--glass);border:1px solid var(--glass-b);border-radius:22px;padding:20px 22px;backdrop-filter:blur(16px);box-shadow:var(--shadow)}
.panel .head{display:flex;justify-content:space-between;align-items:center;margin-bottom:16px}
.panel h2{margin:0;font-size:20px;display:flex;align-items:center;gap:10px;font-weight:600}
.panel h2 svg{width:22px;height:22px}
.link{background:none;border:0;color:var(--neon);display:inline-flex;align-items:center;gap:6px;font-size:16px}
.link svg{width:18px;height:18px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:14px}
.card{position:relative;border-radius:16px;overflow:visible;background:color-mix(in srgb,var(--bg2) 55%,transparent);
  border:1px solid var(--glass-b);cursor:pointer;transition:.2s;text-align:left;padding:0}
.card:hover{transform:translateY(-4px);border-color:var(--neon);box-shadow:var(--shadow)}
.card .top{height:88px;display:grid;place-items:center;border-radius:16px 16px 0 0;background:color-mix(in srgb,var(--neon) 8%,transparent)}
.card .meta{padding:10px 14px 12px}
.card .name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card .when{font-size:13px;color:var(--muted);letter-spacing:.04em;margin-top:2px}
.dots{position:absolute;top:6px;right:6px;width:30px;height:30px;border-radius:50%;border:0;background:rgba(0,0,0,.28);color:#fff;display:grid;place-items:center;opacity:0;transition:.15s}
.card:hover .dots,.dots:focus,.dots.open{opacity:1}
.dots svg{width:16px;height:16px}
.menu{position:fixed;z-index:50;min-width:210px;background:var(--bg1);border:1px solid var(--neon);border-radius:12px;padding:6px;box-shadow:0 10px 40px rgba(0,0,0,.5)}
:root[data-mode=light] .menu{background:#fff}
.menu button{display:flex;gap:10px;align-items:center;width:100%;background:none;border:0;padding:9px 12px;border-radius:8px;text-align:left;font-size:14px}
.menu button:hover{background:color-mix(in srgb,var(--neon) 20%,transparent)}
.menu svg{width:16px;height:16px;color:var(--neon)}
.empty{color:var(--muted);padding:18px 4px}
.fabs{position:fixed;left:18px;bottom:18px;z-index:5}
/* Page historique */
#view-history{display:none}
body.history #view-home{display:none}body.history #view-history{display:block}
.hbar{display:flex;gap:10px;align-items:center;margin-bottom:16px;flex-wrap:wrap}
.hbar input{flex:1;min-width:200px;background:var(--glass);border:1px solid var(--glass-b);border-radius:999px;color:var(--text);padding:11px 18px;font-size:15px;outline:0}
.hbar input:focus{border-color:var(--neon)}
.day{margin:18px 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
.row{display:flex;align-items:center;gap:12px;padding:8px 10px;border-radius:12px;cursor:pointer}
.row:hover{background:color-mix(in srgb,var(--neon) 12%,transparent)}
.row .ico{width:30px;height:30px;font-size:15px;border-radius:8px}
.row .t{flex:1;min-width:0}.row .t b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500}
.row .t small{color:var(--muted);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row time{color:var(--muted);font-size:13px;white-space:nowrap}
.ibtn{background:none;border:0;color:var(--muted);width:32px;height:32px;border-radius:8px;display:grid;place-items:center}
.ibtn:hover{color:var(--neon);background:color-mix(in srgb,var(--neon) 15%,transparent)}
.ibtn.del:hover{color:#f87171}.ibtn svg{width:17px;height:17px}
/* Tiroir de personnalisation */
.drawer{position:fixed;top:0;right:0;bottom:0;width:min(400px,100%);z-index:40;background:var(--bg1);border-left:1px solid var(--neon);
  padding:20px;overflow:auto;transform:translateX(105%);transition:transform .25s}
:root[data-mode=light] .drawer{background:#f6faff}
.drawer.open{transform:none;box-shadow:-20px 0 60px rgba(0,0,0,.45)}
.drawer h3{margin:22px 0 10px;font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
.drawer .head{display:flex;justify-content:space-between;align-items:center}
.opts{display:flex;flex-wrap:wrap;gap:8px}
.opt{border:1px solid var(--glass-b);background:none;border-radius:10px;padding:8px 12px;font-size:14px}
.opt.sel{background:color-mix(in srgb,var(--neon) 25%,transparent);border-color:var(--neon)}
.drawer input[type=text],.drawer input[type=url],.drawer select{background:var(--glass);border:1px solid var(--glass-b);color:var(--text);border-radius:8px;padding:8px 10px;font-size:14px;min-width:0}
.sw{width:30px;height:30px;border-radius:50%;border:2px solid transparent}.sw.sel{border-color:#fff}
.frow{display:flex;align-items:center;gap:8px;padding:5px 0}.frow span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.addrow{display:flex;gap:6px;margin-top:8px}.addrow input{flex:1}
.toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:var(--bg1);border:1px solid var(--neon);padding:10px 18px;border-radius:999px;z-index:60;box-shadow:var(--shadow)}
@media(max-width:640px){.fav{width:84px}.fav .tile{width:64px;height:64px}.tools .pill span{display:none}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
`

const JS = String.raw`
(function(){
var KEY='netlens-home-v1';
var ENGINES={ddg:['DuckDuckGo','https://duckduckgo.com/?q='],google:['Google','https://www.google.com/search?q='],bing:['Bing','https://www.bing.com/search?q='],brave:['Brave','https://search.brave.com/search?q='],ecosia:['Ecosia','https://www.ecosia.org/search?q=']};
var THEMES={cyber:{neon:'#22d3ee',a2:'#a855f7',label:'Cyber'},aurora:{neon:'#34d399',a2:'#38bdf8',label:'Aurore'},sunset:{neon:'#fb7185',a2:'#f59e0b',label:'Couchant'},plasma:{neon:'#c084fc',a2:'#ec4899',label:'Plasma'}};
var NEONS=['#22d3ee','#3b82f6','#34d399','#facc15','#fb7185','#c084fc'];
var DEFAULT_FAVS=[['YouTube','https://www.youtube.com/'],['Google','https://www.google.com/'],['Gmail','https://mail.google.com/'],['WhatsApp','https://web.whatsapp.com/'],['Facebook','https://www.facebook.com/'],['Instagram','https://www.instagram.com/'],['Netflix','https://www.netflix.com/']];
var ICONS={
search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',palette:'<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2a10 10 0 1 0 0 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2H18a4 4 0 0 0 4-4c0-5-4.5-9-10-9Z"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',moon:'<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
plus:'<path d="M12 5v14M5 12h14"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',dots:'<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>',
ext:'<path d="M15 3h6v6M10 14 21 3M18 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/>',tab:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M8 5v4"/>',
star:'<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8 5.8 21.1 7 14.2 2 9.3l6.9-1Z"/>',trash:'<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',copy:'<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
x:'<path d="M6 6l12 12M18 6 6 18"/>',back:'<path d="M19 12H5M11 18l-6-6 6-6"/>',up:'<path d="m6 15 6-6 6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',pen:'<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'};
function icon(n){var s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','2');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');s.innerHTML=ICONS[n];return s}
function h(tag,attrs,kids){var e=document.createElement(tag);for(var k in (attrs||{})){var v=attrs[k];if(k==='text')e.textContent=v;else if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),v);else if(v!==false&&v!=null)e.setAttribute(k,v)}
 (kids||[]).forEach(function(c){if(c==null)return;e.appendChild(typeof c==='string'?document.createTextNode(c):c)});return e}
function $(id){return document.getElementById(id)}

/* ---------- état persistant ---------- */
var state;
function load(){try{state=JSON.parse(localStorage.getItem(KEY))}catch(e){state=null}
 if(!state||!Array.isArray(state.favorites)){state={favorites:DEFAULT_FAVS.map(function(f,i){return{id:'d'+i,name:f[0],url:f[1]}}),prefs:{}}}
 var p=state.prefs;p.theme=p.theme||'cyber';p.neon=p.neon||THEMES[p.theme].neon;p.mode=p.mode||'dark';p.engine=p.engine||'ddg';p.bg=p.bg||null}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){toast('Stockage plein : image non enregistrée')}}
function applyPrefs(){var p=state.prefs,r=document.documentElement,t=THEMES[p.theme]||THEMES.cyber;
 r.style.setProperty('--neon',p.neon);r.style.setProperty('--accent2',t.a2);r.setAttribute('data-mode',p.mode);
 $('photo').style.backgroundImage=p.bg?'url("'+p.bg.replace(/"/g,'%22')+'")':'none';
 $('modeBtn').replaceChildren(icon(p.mode==='dark'?'sun':'moon'),h('span',{text:p.mode==='dark'?'Clair':'Sombre'}))}

/* ---------- utilitaires ---------- */
function toast(m){var t=h('div',{class:'toast',text:m});document.body.appendChild(t);setTimeout(function(){t.remove()},1800)}
function hostOf(u){try{return new URL(u).hostname.replace(/^www\./,'')}catch(e){return u}}
function colorOf(s){var n=0;for(var i=0;i<s.length;i++)n=(n*31+s.charCodeAt(i))>>>0;return 'hsl('+(n%360)+',60%,45%)'}
function siteIcon(url,name,cls){var host=hostOf(url),box=h('div',{class:cls||'ico',style:'background:'+colorOf(host)},[(name||host||'?').trim().charAt(0).toUpperCase()]);
 try{var o=new URL(url);if(o.protocol==='http:'||o.protocol==='https:'){var im=new Image();im.onload=function(){box.style.background='#fff';box.textContent='';box.appendChild(im);im.style.cssText='width:80%;height:80%;object-fit:contain'};im.src=o.origin+'/favicon.ico'}}catch(e){}return box}
function parseDate(s){return new Date(String(s).replace(' ','T')+'Z')}
function ago(s){var d=(Date.now()-parseDate(s).getTime())/1000;if(d<60)return "à l'instant";if(d<3600)return 'il y a '+Math.floor(d/60)+' min';if(d<86400)return 'il y a '+Math.floor(d/3600)+' h';return 'il y a '+Math.floor(d/86400)+' j'}
function normalize(raw){raw=raw.trim();if(!raw)return null;
 if(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw))return raw;
 if(!/\s/.test(raw)&&(/^localhost(:\d+)?(\/|$)/i.test(raw)||/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(raw)||/^[^\s/]+\.[a-z]{2,}(:\d+)?(\/|$)/i.test(raw))){
  var local=/^(localhost|\d{1,3}(\.\d{1,3}){3})(:|\/|$)/i.test(raw)||/^[^/:]+\.lab(:|\/|$)/i.test(raw);return (local?'http://':'https://')+raw}
 return null}
function go(u){location.href=u}
function newTab(u){var w=window.open(u,'_blank');if(!w)toast('Ouverture bloquée')}
function copy(t){var ok=function(){toast('Lien copié')};if(navigator.clipboard)navigator.clipboard.writeText(t).then(ok,function(){fallback()});else fallback();
 function fallback(){var a=h('textarea');a.value=t;document.body.appendChild(a);a.select();try{document.execCommand('copy');ok()}catch(e){toast('Copie impossible')}a.remove()}}

/* ---------- API d'historique (côté main) ---------- */
function api(path,method,body){return fetch('netlens://home/api/'+path,{method:method||'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined}).then(function(r){return r.json()})}
var history=[];
function loadHistory(){return api('history?limit=500').then(function(l){history=l;renderRecent();renderHistory()}).catch(function(){})}

/* ---------- favoris ---------- */
function isFav(url){return state.favorites.some(function(f){return hostOf(f.url)===hostOf(url)})}
function addFav(name,url){if(isFav(url)){toast('Déjà dans les favoris');return}
 state.favorites.push({id:'f'+Date.now(),name:name||hostOf(url),url:url});save();renderFavs();renderDrawer();renderRecent();renderHistory();toast('Ajouté aux favoris')}
function removeFav(id){state.favorites=state.favorites.filter(function(f){return f.id!==id});save();renderFavs();renderDrawer();renderRecent();renderHistory()}
var dragId=null;
function renderFavs(){var box=$('favs');box.replaceChildren();
 state.favorites.forEach(function(f){
  var el=h('a',{class:'fav',href:f.url,draggable:'true',title:f.url,ondragstart:function(e){dragId=f.id;el.classList.add('dragging');e.dataTransfer.effectAllowed='move'},
   ondragend:function(){dragId=null;el.classList.remove('dragging')},ondragover:function(e){e.preventDefault();el.classList.add('over')},ondragleave:function(){el.classList.remove('over')},
   ondrop:function(e){e.preventDefault();el.classList.remove('over');moveFav(dragId,f.id)},
   onclick:function(e){e.preventDefault();go(f.url)},onauxclick:function(e){if(e.button===1){e.preventDefault();newTab(f.url)}}},
   [h('div',{class:'tile'},[siteIcon(f.url,f.name)]),h('div',{text:f.name}),h('button',{class:'x',title:'Retirer des favoris',onclick:function(e){e.preventDefault();e.stopPropagation();removeFav(f.id)}},['×'])]);
  box.appendChild(el)});
 var add=h('a',{class:'fav add',href:'#',onclick:function(e){e.preventDefault();openDrawer(true)}},[h('div',{class:'tile'},[icon('plus')]),h('div',{text:'Ajouter'})]);add.querySelector('svg').style.cssText='width:34px;height:34px';box.appendChild(add)}
function moveFav(from,to){if(!from||from===to)return;var a=state.favorites,i=a.findIndex(function(x){return x.id===from}),j=a.findIndex(function(x){return x.id===to});if(i<0||j<0)return;var it=a.splice(i,1)[0];a.splice(j,0,it);save();renderFavs();renderDrawer()}

/* ---------- menu contextuel d'une carte ---------- */
var openMenu=null;
function closeMenu(){if(openMenu){openMenu.el.remove();openMenu.btn&&openMenu.btn.classList.remove('open');openMenu=null}}
function showMenu(btn,entry){closeMenu();
 var fav=isFav(entry.url);
 function item(ic,label,fn){return h('button',{onclick:function(e){e.stopPropagation();closeMenu();fn()}},[icon(ic),label])}
 var m=h('div',{class:'menu'},[item('ext','Ouvrir le site',function(){go(entry.url)}),item('tab','Ouvrir dans un nouvel onglet',function(){newTab(entry.url)}),
  item('star',fav?'Retirer des favoris':'Ajouter aux favoris',function(){if(fav){var f=state.favorites.find(function(x){return hostOf(x.url)===hostOf(entry.url)});if(f)removeFav(f.id)}else addFav(entry.title,entry.url)}),
  item('trash',"Supprimer de l'historique",function(){delHistory(entry.url)}),item('copy',"Copier l'URL",function(){copy(entry.url)})]);
 document.body.appendChild(m);var r=btn.getBoundingClientRect();m.style.top=Math.min(r.bottom+4,innerHeight-m.offsetHeight-8)+'px';m.style.left=Math.max(8,Math.min(r.right-m.offsetWidth,innerWidth-m.offsetWidth-8))+'px';
 btn.classList.add('open');openMenu={el:m,btn:btn}}
document.addEventListener('click',closeMenu);document.addEventListener('keydown',function(e){if(e.key==='Escape'){closeMenu();$('drawer').classList.remove('open')}});

function delHistory(url){return api('history/delete','POST',{url:url}).then(function(){history=history.filter(function(h){return h.url!==url});renderRecent();renderHistory();toast("Supprimé de l'historique")})}

/* ---------- sites récents ---------- */
function renderRecent(){var box=$('recent');box.replaceChildren();var list=history.slice(0,5);
 if(!list.length){box.appendChild(h('div',{class:'empty',text:'Aucun site visité pour le moment. Ouvre une page : elle apparaîtra ici automatiquement.'}));return}
 list.forEach(function(e){var dots=h('button',{class:'dots',title:'Actions',onclick:function(ev){ev.stopPropagation();showMenu(dots,e)}},[icon('dots')]);
  var c=h('div',{class:'card',tabindex:'0',role:'link',title:e.url,onclick:function(){go(e.url)},onauxclick:function(ev){if(ev.button===1)newTab(e.url)},onkeydown:function(ev){if(ev.key==='Enter')go(e.url)}},
   [h('div',{class:'top'},[siteIcon(e.url,e.title)]),dots,h('div',{class:'meta'},[h('div',{class:'name',text:e.title||hostOf(e.url)}),h('div',{class:'when',text:ago(e.visitedAt)})])]);box.appendChild(c)})}

/* ---------- page historique ---------- */
function renderHistory(){var box=$('hlist');if(!box)return;box.replaceChildren();var q=$('hq').value.trim().toLowerCase();
 var list=history.filter(function(e){return !q||e.url.toLowerCase().indexOf(q)>=0||(e.title||'').toLowerCase().indexOf(q)>=0});
 $('hcount').textContent=list.length+' site'+(list.length>1?'s':'');
 if(!list.length){box.appendChild(h('div',{class:'empty',text:q?'Aucun résultat pour cette recherche.':"L'historique est vide."}));return}
 var lastDay='';
 list.forEach(function(e){var d=parseDate(e.visitedAt),day=d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  if(day!==lastDay){lastDay=day;box.appendChild(h('div',{class:'day',text:day}))}
  var fav=isFav(e.url);
  box.appendChild(h('div',{class:'row',onclick:function(){go(e.url)},onauxclick:function(ev){if(ev.button===1)newTab(e.url)}},[siteIcon(e.url,e.title),
   h('div',{class:'t'},[h('b',{text:e.title||hostOf(e.url)}),h('small',{text:e.url})]),h('time',{text:d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}),
   h('button',{class:'ibtn',title:fav?'Déjà en favoris':'Ajouter aux favoris',onclick:function(ev){ev.stopPropagation();addFav(e.title,e.url)}},[icon('star')]),
   h('button',{class:'ibtn',title:'Nouvel onglet',onclick:function(ev){ev.stopPropagation();newTab(e.url)}},[icon('tab')]),
   h('button',{class:'ibtn',title:"Copier l'URL",onclick:function(ev){ev.stopPropagation();copy(e.url)}},[icon('copy')]),
   h('button',{class:'ibtn del',title:'Supprimer',onclick:function(ev){ev.stopPropagation();delHistory(e.url)}},[icon('trash')])]))})}
function route(){var on=location.hash==='#history';document.body.classList.toggle('history',on);if(on){loadHistory();$('hq').focus()}else loadHistory()}

/* ---------- tiroir de personnalisation ---------- */
function openDrawer(focusAdd){renderDrawer();$('drawer').classList.add('open');if(focusAdd)setTimeout(function(){$('addName').focus()},260)}
function renderDrawer(){var p=state.prefs,d=$('dcontent');d.replaceChildren();
 function sec(t,kids){d.appendChild(h('h3',{text:t}));d.appendChild(kids)}
 sec('Thème',h('div',{class:'opts'},Object.keys(THEMES).map(function(k){return h('button',{class:'opt'+(p.theme===k?' sel':''),onclick:function(){p.theme=k;p.neon=THEMES[k].neon;save();applyPrefs();renderDrawer()},text:THEMES[k].label})})));
 sec('Couleur néon',h('div',{class:'opts'},NEONS.map(function(c){return h('button',{class:'sw'+(p.neon===c?' sel':''),style:'background:'+c,title:c,onclick:function(){p.neon=c;save();applyPrefs();renderDrawer()}})}).concat([h('input',{type:'color',value:p.neon,title:'Couleur libre',oninput:function(e){p.neon=e.target.value;save();applyPrefs()}})])));
 sec('Mode',h('div',{class:'opts'},[['dark','Sombre'],['light','Clair']].map(function(m){return h('button',{class:'opt'+(p.mode===m[0]?' sel':''),onclick:function(){p.mode=m[0];save();applyPrefs();renderDrawer()},text:m[1]})})));
 var sel=h('select',{onchange:function(e){p.engine=e.target.value;save();toast('Moteur : '+ENGINES[p.engine][0])}},Object.keys(ENGINES).map(function(k){return h('option',{value:k,selected:p.engine===k?'':false,text:ENGINES[k][0]})}));sel.value=p.engine;sec('Moteur de recherche',sel);
 var file=h('input',{type:'file',accept:'image/*',style:'display:none',onchange:function(e){var f=e.target.files[0];if(f)pickBg(f)}});
 sec("Image d'arrière-plan",h('div',{class:'opts'},[file,h('button',{class:'opt',onclick:function(){file.click()}},[icon('image'),' Choisir une image']),h('button',{class:'opt',onclick:function(){p.bg=null;save();applyPrefs();toast('Fond par défaut')},text:'Réinitialiser'})]));
 d.appendChild(h('h3',{text:'Raccourcis (glisser sur la page ou flèches ici)'}));
 state.favorites.forEach(function(f,i){d.appendChild(h('div',{class:'frow'},[siteIcon(f.url,f.name,'ico'),h('span',{text:f.name,title:f.url}),
  h('button',{class:'ibtn',title:'Monter',disabled:i===0?'':false,onclick:function(){moveFav(f.id,state.favorites[i-1].id)}},[icon('up')]),
  h('button',{class:'ibtn',title:'Descendre',disabled:i===state.favorites.length-1?'':false,onclick:function(){var a=state.favorites;a.splice(i+1,0,a.splice(i,1)[0]);save();renderFavs();renderDrawer()}},[icon('down')]),
  h('button',{class:'ibtn del',title:'Retirer',onclick:function(){removeFav(f.id)}},[icon('trash')])]));
  d.lastChild.querySelector('.ico').style.cssText+=';width:30px;height:30px;font-size:15px'});
 var n=h('input',{type:'text',id:'addName',placeholder:'Nom'}),u=h('input',{type:'text',id:'addUrl',placeholder:'adresse (ex. wikipedia.org)'});
 function submit(){var url=normalize(u.value);if(!url){toast('Adresse invalide');return}addFav(n.value.trim(),url)}
 u.addEventListener('keydown',function(e){if(e.key==='Enter')submit()});
 d.appendChild(h("div",{class:"addrow"},[n,u,h('button',{class:'opt sel',onclick:submit,text:'Ajouter'})]))}
function pickBg(f){var r=new FileReader();r.onload=function(){var im=new Image();im.onload=function(){var s=Math.min(1,1600/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);
 state.prefs.bg=c.toDataURL('image/jpeg',.72);save();applyPrefs();toast('Fond mis à jour')};im.onerror=function(){toast('Image illisible')};im.src=r.result};r.readAsDataURL(f)}

/* ---------- recherche ---------- */
$('search').addEventListener('submit',function(e){e.preventDefault();var v=$('q').value,u=normalize(v);if(u)go(u);else if(v.trim())go(ENGINES[state.prefs.engine][1]+encodeURIComponent(v.trim()))});

/* ---------- fond animé (particules reliées) ---------- */
function particles(){var c=$('cv'),x=c.getContext('2d'),W,H,P=[];
 function size(){W=c.width=innerWidth;H=c.height=innerHeight;P=[];var n=Math.min(90,Math.floor(W*H/18000));for(var i=0;i<n;i++)P.push({x:Math.random()*W,y:Math.random()*H,vx:(Math.random()-.5)*.35,vy:(Math.random()-.5)*.35})}
 size();addEventListener('resize',size);
 (function tick(){if(!document.hidden){x.clearRect(0,0,W,H);var col=getComputedStyle(document.documentElement).getPropertyValue('--neon').trim()||'#22d3ee';x.fillStyle=col;x.strokeStyle=col;
  for(var i=0;i<P.length;i++){var a=P[i];a.x+=a.vx;a.y+=a.vy;if(a.x<0||a.x>W)a.vx*=-1;if(a.y<0||a.y>H)a.vy*=-1;x.globalAlpha=.8;x.beginPath();x.arc(a.x,a.y,1.6,0,6.3);x.fill();
   for(var j=i+1;j<P.length;j++){var b=P[j],dx=a.x-b.x,dy=a.y-b.y,d=dx*dx+dy*dy;if(d<14000){x.globalAlpha=.25*(1-d/14000);x.beginPath();x.moveTo(a.x,a.y);x.lineTo(b.x,b.y);x.stroke()}}}}
  requestAnimationFrame(tick)})()}

/* ---------- câblage des boutons ---------- */
$('searchIcon').appendChild(icon('search'));$('goBtn').appendChild(icon('arrow'));
$('persoBtn').prepend(icon('palette'));$('gearBtn').appendChild(icon('gear'));$('bgBtn').prepend(icon('image'));$('clockIcon').appendChild(icon('clock'));
$('seeAll').appendChild(icon('arrow'));$('hBack').prepend(icon('back'));$('hClear').prepend(icon('trash'));$('dClose').appendChild(icon('x'));$('editBtn').prepend(icon('pen'));
$('persoBtn').onclick=function(e){e.stopPropagation();openDrawer()};$('gearBtn').onclick=function(e){e.stopPropagation();openDrawer()};$('bgBtn').onclick=function(e){e.stopPropagation();openDrawer()};
$('dClose').onclick=function(){$('drawer').classList.remove('open')};
$('modeBtn').onclick=function(){state.prefs.mode=state.prefs.mode==='dark'?'light':'dark';save();applyPrefs();renderDrawer()};
$('editBtn').onclick=function(){var on=document.body.classList.toggle('edit');$('editBtn').classList.toggle('on',on)};
$('seeAll').onclick=function(){location.hash='#history'};$('hBack').onclick=function(){location.hash=''};
$('hq').addEventListener('input',renderHistory);
$('hClear').onclick=function(){if(!history.length)return;if(confirm("Effacer tout l'historique de navigation ?"))api('history/clear','POST').then(function(){history=[];renderRecent();renderHistory();toast('Historique effacé')})};
addEventListener('hashchange',route);
load();applyPrefs();renderFavs();renderRecent();route();particles();
})();
`

export function buildHomeDashboardHtml(): string {
  const circuit = `<svg class="circuit" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path d="M0 120H180L240 60H520"/><path d="M0 300H120L200 380H340"/><path d="M1200 90H980L900 170H760"/>
    <path d="M1200 280H1050L980 350H900"/><path d="M80 520H260L330 450"/><path d="M640 0V70L700 130H820"/>
    <circle cx="520" cy="60" r="4"/><circle cx="340" cy="380" r="4"/><circle cx="760" cy="170" r="4"/><circle cx="900" cy="350" r="4"/><circle cx="330" cy="450" r="4"/><circle cx="820" cy="130" r="4"/>
  </svg>`
  return `<!DOCTYPE html>
<html lang="fr" data-mode="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nouvel onglet</title><style>${CSS}</style></head>
<body>
<div class="bg"><div class="photo" id="photo"></div><div class="violet"></div>${circuit}<div class="floor"></div><canvas id="cv"></canvas></div>
<main>
  <div id="view-home">
    <div class="tools">
      <button class="pill" id="persoBtn"><span>Personnaliser</span></button>
      <div class="group"><button class="pill" id="modeBtn"></button><button class="pill" id="editBtn"><span>Réorganiser</span></button><button class="pill" id="gearBtn" title="Paramètres"></button></div>
    </div>
    <div class="hero"><h1>Bonjour !</h1><p>Explorez le web, à votre façon.</p></div>
    <form class="search" id="search"><span id="searchIcon" style="display:flex"></span>
      <input id="q" type="text" placeholder="Rechercher sur le web..." autocomplete="off" autofocus><button type="submit" id="goBtn" title="Rechercher"></button></form>
    <div class="favs" id="favs"></div>
    <section class="panel">
      <div class="head"><h2><span id="clockIcon" style="display:flex"></span>Sites récemment visités</h2><button class="link" id="seeAll">Voir tout </button></div>
      <div class="cards" id="recent"></div>
    </section>
  </div>
  <div id="view-history">
    <div class="tools"><button class="pill" id="hBack"><span>Accueil</span></button><button class="pill" id="hClear"><span>Effacer tout l'historique</span></button></div>
    <section class="panel"><div class="head"><h2>Historique de navigation</h2><span id="hcount" style="color:var(--muted)"></span></div>
      <div class="hbar"><input id="hq" type="text" placeholder="Rechercher dans l'historique…"></div><div id="hlist"></div></section>
  </div>
</main>
<div class="fabs"><button class="pill" id="bgBtn"><span>Changer le fond d'écran</span></button></div>
<aside class="drawer" id="drawer"><div class="head"><b style="font-size:18px">Personnalisation</b><button class="ibtn" id="dClose" title="Fermer"></button></div><div id="dcontent"></div></aside>
<script>${JS}</script>
</body></html>`
}
