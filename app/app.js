'use strict';
const api=path=>path;
const films=[],photos={};
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s)), topbar=$('#top'), main=$('#main'), overlay=$('#overlay'), input=$('#file');
const paths={
 search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
 plus:'<path d="M12 4v16M4 12h16"/>',check:'<path d="m4 12 5 5L20 6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.25"/>',
 play:'<path fill="currentColor" stroke="none" d="M5 4Q5 1 8 3L21 11Q23 12 21 13L8 21Q5 23 5 20Z"/>',
 down:'<path d="m6 9 6 6 6-6"/>',next:'<path d="m9 6 6 6-6 6"/>',prev:'<path d="m15 6-6 6 6 6"/>',close:'<path d="m5 5 14 14m0-14L5 19"/>',
 heart:'<path d="M12 21 3.8 13C-2 6 7 0 12 6c5-6 14 0 8.2 7Z"/>',hide:'<path d="m3 3 18 18M10 5C16 3 21 10 22 12c-.3.7-1.6 2.5-3 3.8M6 6Q3 8 2 12c2 4 7 9 14 6M10 10a3 3 0 0 0 4 4"/>',
 folder:'<path d="M2 6q0-2 2-2h6l2 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z"/>',
 tune:'<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+paths[k]+'</svg>';
const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const btn=(a,t,c='btn',label='')=>'<button class="'+c+'" data-a="'+a+'" '+(label?'aria-label="'+esc(label)+'"':'')+'>'+t+'</button>';
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const profile=(name,genres=[])=>({name,genres,list:[],like:[],hide:[],resume:{}});
let state={who:0,users:[profile('Maison')]};
try{state=JSON.parse(localStorage.getItem('poloflix.tv4'))||state}catch(e){}
let user=state.users[state.who], page='home',genre='',query='',slide=0,active=null,last=null,mode='',draft=[],pending=null,timer;
const knownGenres=films.flatMap(f=>f.genres);
const localMedia=window.POLOFLIX_MEDIA;
films.length=0;
const available={},lookup=new Map();
for(const f of localMedia){films.push(f);available[f.id]=f.url;lookup.set(f.id,f)}
const by=id=>lookup.get(id),genres=Array.from(new Set(knownGenres.concat(films.flatMap(f=>f.genres)))).sort();
let show='';
const groupBySeries=arr=>Array.from(new Set(arr.map(f=>f.serial).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'fr'));
const save=()=>{try{localStorage.setItem('poloflix.tv4',JSON.stringify(state))}catch(e){notify('Mémoire locale indisponible')}};
function notify(t){const el=$('#toast');el.textContent=t;el.className='show';clearTimeout(timer);timer=setTimeout(()=>el.className='',2700)}
function toggle(a,v){let i=a.indexOf(v);i<0?a.push(v):a.splice(i,1)}
function score(f){
 let n=f.genres.reduce((a,g)=>a+(user.genres.includes(g)?5:0),0);
 for(let id of new Set([...user.like,...user.list,...Object.keys(user.resume).map(Number)])){
 const o=by(id);if(!o||id===f.id)continue;if(f.serial&&o.serial===f.serial)n+=8;if(f.folder&&f.folder!=='/'&&f.folder===o.folder)n+=1;
 n+=(user.like.includes(id)?3:1)*(f.genres.filter(g=>o.genres.includes(g)).length+(o.director&&o.director===f.director?1:0))}
 return n+(available[f.id]?2:0)
}
const visible=()=>films.filter(f=>!user.hide.includes(f.id));
const ranked=()=>visible().slice().sort((a,b)=>score(b)-score(a));
const features=()=>visible().filter(f=>f.backdrop||!f.local||f.art).sort((a,b)=>(Number(!!b.backdrop||[0,1,2,10].includes(b.id))-Number(!!a.backdrop||[0,1,2,10].includes(a.id)))||score(b)-score(a)).slice(0,5);
const avatar=(u,i)=>'<span class="avatar" style="'+(i%3===1?'background:linear-gradient(145deg,#8274ff,#6146bf)':i%3===2?'background:linear-gradient(145deg,#12a8ba,#0f6987)':'')+'">'+esc(u.name[0].toUpperCase())+'</span>';
function header(){
 topbar.innerHTML=btn('home',''+(window.POLO_LOGO?'<img src="'+esc(window.POLO_LOGO)+'" alt="">':'')+'<span><b>POLO</b>FLIX</span>','brand','Poloflix, accueil')+[['home','Accueil'],['films','Films'],['series','Séries'],['list','Ma liste']].map(([a,t])=>btn(a,t,'nav '+(a===page?'active':''))).join('')+btn('search',icon('search'),'search','Rechercher')+btn('profiles',avatar(user,state.who)+'<span>'+esc(user.name)+'</span>'+icon('down'),'profile','Changer de profil ou de préférences');
 shade()
}
function shade(){topbar.classList.toggle('solid',page!=='home'||scrollY>45)}
window.addEventListener('scroll',shade);
const meta=f=>'<div class="meta">'+[f.year,f.min?Math.floor(f.min/60)+' h '+String(f.min%60).padStart(2,'0'):'',...f.genres].filter(Boolean).map(esc).join('<i></i>')+'</div>';
function listbtn(f){return btn('list-'+f.id,icon(user.list.includes(f.id)?'check':'plus')+'Ma liste','btn',user.list.includes(f.id)?'Retirer de ma liste':'Ajouter à ma liste')}
function poster(f){
 const r=user.resume[f.id];
 return btn('open-'+f.id,(f.local&&!f.art?'<span class="caption" style="--hue:'+f.id%360+'">'+icon('play')+'<small>'+esc(f.serial?'Saison '+f.sn+' · Épisode '+f.en:f.year||'Film')+'</small><b>'+esc(f.title)+'</b>'+'</span><div style="height:calc(var(--w)*1.47)"></div>':artwork(f))+(user.list.includes(f.id)?'<span class="tick">'+icon('check')+'</span>':'')+(r?'<div class="bar"><div style="width:'+100*r.t/r.d+'%"></div></div>':''),'poster',f.title)
}
function rail(title,arr){
 if(!arr.length)return '';
 return '<section><div class="line"><h2>'+esc(title)+'</h2>'+(arr.length>3?'<div class="pager">'+btn('prev',icon('prev'),'','Précédents')+btn('next',icon('next'),'','Suivants')+'</div>':'')+'</div><div class="rail" data-row>'+arr.map(poster).join('')+'</div></section>'
}
function hero(){
 const a=features();if(!a.length)return '';slide%=a.length;const f=a[slide];
 return '<div class="hero"><div class="cover"><img src="'+esc(f.backdrop||f.art)+'" alt=""></div><div class="copy">'+('<h1>'+esc(f.title)+'</h1>')+meta(f)+'<p>'+esc(!f.story||f.story===f.file?'':f.story.length>180?f.story.slice(0,177)+'…':f.story)+'</p><div class="actions" data-row>'+(available[f.id]?btn('start-'+f.id,icon('play')+'Lecture','btn primary')+btn('open-'+f.id,icon('info')+'Voir la fiche'):btn('open-'+f.id,icon('info')+'Voir la fiche','btn primary'))+listbtn(f)+'</div></div><div class="dots" data-row>'+a.map((m,i)=>btn('slide-'+i,'','dot '+(i===slide?'current':''),m.title)).join('')+'</div></div>'
}
function localBtn(){return window.POLO_BUNDLE?'':btn('copie',icon('folder')+'Synchroniser la TV')}
function home(){
 const movies=ranked(),resumed=movies.filter(f=>user.resume[f.id]).sort((a,b)=>user.resume[b.id].stamp-user.resume[a.id].stamp);
 const arr=visible(),shows=groupBySeries(arr);
 const favs=user.list.slice().reverse().map(by).filter(Boolean);
 const pick=movies.filter(f=>!user.resume[f.id]&&!user.like.includes(f.id));
 const filmsOnly=arr.filter(f=>!f.serial);
 const shelf=shows.map(name=>arr.find(f=>f.serial===name));
 return (hero()||'<div class="intro"><small>FREEBOX &nbsp; / &nbsp; MÉDIATHÈQUE</small><h1>Pour '+esc(user.name)+'</h1><p>'+filmsOnly.length+' film(s) · '+shows.length+' série(s) · '+(arr.length-filmsOnly.length)+' épisode(s)</p><div class="actions" data-row>'+localBtn()+btn('prefs',icon('tune')+'Mes préférences')+'</div></div>')+
 rail('Reprendre la lecture',resumed)+rail('Ma liste',favs)+
 (arr.length>6?rail('Sélection pour '+user.name,pick.slice(0,12)):'')+
 rail('Films sur la Freebox',filmsOnly.slice(0,36))+rail('Premiers épisodes',shelf.slice(0,36))+
 '<div class="entry local" data-row>'+btn('films','Tous les films')+btn('series','Toutes les séries')+localBtn()+'</div>'
}
function pageHtml(){
 const arr=visible(),shows=groupBySeries(arr);
 let h={films:'Films',series:show||'Séries',list:'Ma liste',search:'Rechercher'}[page];
 const filters=['',...genres.filter(g=>arr.some(f=>!f.serial&&f.genres.includes(g)))];
 const controls=page==='series'&&show?btn('series','Toutes les séries'):localBtn();
 return '<div class="page"><div class="entry" data-row><h1>'+esc(h)+'</h1>'+controls+'</div>'+(page==='search'?'<div data-row><input class="field" id="query" type="search" aria-label="Rechercher" placeholder="Titre, fichier, dossier, acteur…" value="'+esc(query)+'"></div>':'')+(page==='films'&&filters.length>1?'<div class="chips" data-row>'+filters.map(g=>btn('genre-'+(genres.indexOf(g)+1),esc(g||'Tous'),'chip '+(g===genre?'on':''))).join('')+'</div>':'')+'<div id="results">'+results()+'</div></div>'
}
function results(){
 if(page==='series'&&!show){
  const arr=visible(),shows=groupBySeries(arr);
  return shows.length?'<div class="grid" data-grid>'+shows.map((g,i)=>btn('show-'+i,seriesArt(arr.find(f=>f.serial===g))+'<span class="caption" style="--hue:'+((i*73+207)%360)+'">'+icon('play')+'<small>'+arr.filter(f=>f.serial===g).length+' épisode(s)</small><b>'+esc(g)+'</b></span>','poster serie',g)).join('')+'</div>':'<p class="empty">Aucun épisode reconnu. Recherche le nom du fichier avec la loupe.</p>'
 }
 const arr=page==='list'?user.list.slice().reverse().map(by).filter(Boolean):visible().filter(f=>page==='series'?f.serial===show:page==='search'?norm([f.title,f.file,f.folder,f.cast,f.director,...f.genres,f.year].join(' ')).includes(norm(query)):!f.serial&&(!genre||f.genres.includes(genre)));
 return arr.length?'<div class="grid" data-grid>'+arr.map(poster).join('')+'</div>':'<p class="empty">'+(page==='list'?'Ta liste est vide. Ajoute une vidéo depuis sa fiche.':'Aucune vidéo trouvée.')+'</p>'
}
function render(reset=false){
 const y=scrollY,offsets=$$('.rail').map(r=>r.scrollLeft);header();main.innerHTML=page==='home'?home():pageHtml();
 $$('.rail').forEach((r,i)=>{
  const p=r.parentNode.querySelector('.pager');if(!p)return;
  if(!reset)r.scrollLeft=offsets[i]||0;
  function refresh(){p.hidden=r.scrollWidth<=r.clientWidth+1;p.firstChild.disabled=r.scrollLeft<2;p.lastChild.disabled=r.scrollLeft+r.clientWidth>=r.scrollWidth-2}
  r.onscroll=refresh;refresh()
 });
 window.scrollTo(0,reset?0:y);shade();if(typeof watchPosters==='function')watchPosters()
}
function focusOn(el){if(!el)return;el.focus({preventScroll:true});if(el.closest('header'))return;
 const rec=el.getBoundingClientRect();
 if(rec.top<topbar.offsetHeight+6||rec.bottom>innerHeight-8||rec.right>innerWidth-5||rec.left<5)el.scrollIntoView({block:'center',inline:'center'})
}
function modal(kind,html,cl='',selector='[data-a]:not(.close)'){
 if(!mode)last=document.activeElement;
 mode=kind;overlay.hidden=false;document.body.classList.add('lock');overlay.innerHTML='<div role="dialog" aria-modal="true" class="box '+cl+'"><div data-row>'+btn('close',icon('close'),'close','Fermer')+'</div>'+html+'</div>';
 focusOn(overlay.querySelector(selector)||$('.close'))
}
function closeBox(){
 if(mode==='video'&&window.lecteur)window.lecteur.stop();
 overlay.hidden=true;overlay.innerHTML='';document.body.classList.remove('lock');mode='';
 if(last&&last.isConnected)focusOn(last);else if(last&&last.dataset.a)focusOn($('[data-a="'+last.dataset.a+'"]')||$('.nav.active'));
 last=null
}
function profiles(){
 modal('profiles','<h1>Qui regarde ?</h1><div class="users">'+state.users.map((u,i)=>'<div data-row>'+btn('user-'+i,avatar(u,i)+esc(u.name)+(i===state.who?icon('check'):''),'user')+'</div>').join('')+'</div><div class="actions" data-row>'+btn('new',icon('plus')+'Créer un profil')+btn('prefs',icon('tune')+'Mes préférences')+'</div>')
}
function prefs(isNew=false){
 draft=isNew?[]:user.genres.slice();
 modal(isNew?'new':'prefs','<h1>'+(isNew?'Créer un profil':'Mes préférences')+'</h1><div data-row><input class="field" id="name" aria-label="Prénom" placeholder="Prénom" maxlength="24" value="'+(isNew?'':esc(user.name))+'"></div><p class="muted">Quels genres veux-tu voir plus souvent ?</p><div class="chips" data-row>'+genres.map((g,i)=>btn('pref-'+i,esc(g),'chip '+(draft.includes(g)?'on':''))).join('')+'</div><div class="actions" data-row>'+btn('save','Enregistrer','btn primary')+(!isNew&&user.hide.length?btn('unhide','Réafficher les films masqués ('+user.hide.length+')'):'')+'</div>','','#name')
}
function remember(v,done=false){
 if(!active||!v||!Number.isFinite(v.duration)||!v.duration)return;
 if(done||v.ended||v.currentTime>=v.duration-.5||v.currentTime<.5)delete user.resume[active.id];
 else user.resume[active.id]={t:v.currentTime,d:v.duration,stamp:Date.now()};save()
}
function play(f){if(available[f.id]){active=f;window.lecteur.open(f)}}
function navigate(a){
 page=a;show='';slide=0;query='';genre='';render(true);focusOn(page==='search'?$('#query'):page==='home'?$('.hero button')||$('.poster'):$('.chip')||$('.poster')||$('.page button'))
}
function back(){
 if(mode==='person'){returnToFilm();return}
 if(mode){let was=mode;closeBox();if(was==='video'){render();focusOn($('[data-a="open-'+active.id+'"]')||$('.nav.active'))}return}
 if(page==='series'&&show){navigate('series');return}
 if(page!=='home'||scrollY>0){navigate('home');return}
 if(window.tizen){modal('exit','<h1>Quitter Poloflix ?</h1><div data-row class="actions">'+btn('close','Annuler')+btn('exit','Quitter')+'</div>')}
}
document.addEventListener('click',e=>{
 if(e.target===overlay){back();return}
 const b=e.target.closest('button');if(!b||!b.dataset.a)return;
 const [a,k]=b.dataset.a.split('-'),i=Number(k);
 if(a==='list'&&k){toggle(user.list,i);save();const added=user.list.includes(i);render();if(mode==='detail')details(by(i),'[data-a="list-'+i+'"]');else focusOn($('[data-a="list-'+i+'"]'));notify(added?'Ajouté à ma liste':'Retiré de ma liste');return}
 if(['home','films','series','list','search'].includes(a)){navigate(a);return}
 switch(a){
 case 'person':personView(i);break;

 case 'returnfilm':returnToFilm();break;
 case 'fromperson':details(by(i));break;
 case 'copie':window.PoloSync();break;
 case 'show':show=groupBySeries(visible())[i];render(true);focusOn($('.poster'));break;
 case 'exit':window.tizen.application.getCurrentApplication().exit();break;
 case 'prev':case 'next':{let r=b.closest('section').querySelector('.rail');r.scrollBy({left:(a==='next'?1:-1)*r.clientWidth*.8,behavior:'smooth'});break}
 case 'slide':slide=i;$('.hero').outerHTML=hero();focusOn($('.dot.current'));break;
 case 'start':play(by(i));break;
 case 'open':details(by(i));break;
 case 'close':back();break;
 case 'profiles':profiles();break;
 case 'new':case 'prefs':prefs(a==='new');break;
 case 'pref':toggle(draft,genres[i]);b.classList.toggle('on');break;
 case 'unhide':user.hide=[];save();b.remove();render();notify('Films réaffichés');focusOn($('[data-a="save"]'));break;
 case 'save':{const name=$('#name').value.trim();if(!name){notify('Choisis un prénom');focusOn($('#name'));break}
 if(mode==='new'){state.who=state.users.length;user=profile(name);state.users.push(user)}
 user.name=name;user.genres=draft;save();closeBox();navigate('home');break}
 case 'user':state.who=i;user=state.users[i];save();closeBox();navigate('home');break;
 case 'like':toggle(user.like,active.id);save();render();details(active,'[data-a="like"]');notify('Recommandations mises à jour');break;
 case 'hide':user.hide.push(active.id);user.list=user.list.filter(x=>x!==active.id);user.like=user.like.filter(x=>x!==active.id);save();closeBox();render();focusOn($('.nav.active'));notify('Film masqué pour '+user.name);break;
 case 'play':play(active);break;
 case 'library':page='films';genre='Mes vidéos';render(true);focusOn($('.poster')||$('.chip'));break;
 case 'import':pending=null;input.multiple=true;input.click();break;
 case 'genre':genre=['',...genres][i];render();focusOn($('[data-a="genre-'+i+'"]'));break;
 }
});
document.addEventListener('input',e=>{if(e.target.id==='query'){query=e.target.value;$('#results').innerHTML=results()}});
document.addEventListener('pointerdown',()=>document.body.classList.remove('keys'));
document.addEventListener('keydown',e=>{
 const k=e.keyCode,el=document.activeElement,field=el.tagName==='INPUT';
 if(k===10009||k===27||(!field&&k===8)){e.preventDefault();back();return}
 if(mode==='video')return;

 if(k===13&&field){e.preventDefault();focusOn(mode?$('#overlay .chip'):$('.grid button'));return}
 if((k<37||k>40)&&k!==9&&k!==13)return;
 document.body.classList.add('keys');
 if(field&&(k===37||k===39))return;
 const root=mode?overlay:document;
 const all=Array.from(root.querySelectorAll('button:not(:disabled),input')).filter(x=>x.offsetWidth&&(!x.closest('.pager')||k===9));
 if(k===9&&mode){e.preventDefault();focusOn(all[(all.indexOf(el)+(e.shiftKey?all.length-1:1))%all.length]);return}
 if(!all.includes(el)){e.preventDefault();focusOn(mode?all[0]:$('.hero button')||all[0]);return}
 if(k===13||k===9)return;
 e.preventDefault();
 const horiz=k===37||k===39,dir=(k===37||k===38)?-1:1;
 if(horiz&&el.closest('.rail,.works,.team')){focusOn(dir===1?el.nextElementSibling:el.previousElementSibling);return}
 const rect=el.getBoundingClientRect(),center=r=>[r.left+r.width/2,r.top+r.height/2],[x,y]=center(rect);
 let best=Infinity,choice;
 for(const t of all){
 if(t===el)continue;
 const r=t.getBoundingClientRect(),[u,v]=center(r),dx=u-x,dy=v-y;
 if(horiz){if(dx*dir<3||Math.abs(dy)>Math.max(rect.height,r.height)*.55)continue}
 else{if(dy*dir<Math.min(rect.height,r.height)*.62||u<0||u>innerWidth)continue}
 if(mode&&!horiz&&k===38&&el.closest('.team')&&t.classList.contains('close'))continue;
 if(!mode&&!horiz&&el.closest('header')&&scrollY>60&&k===40&&v<topbar.offsetHeight)continue;
 if(!mode&&!horiz&&k===38&&scrollY>0&&t.closest('header')&&el.closest('.rail'))continue;
 const weight=horiz?Math.abs(dx)+4*Math.abs(dy):Math.abs(dy)+.34*Math.abs(dx);
 if(weight<best){best=weight;choice=t}
 }
 if(!choice&&!mode&&k===38)choice=$('.nav.active');if(choice){if(choice.closest('header'))window.scrollTo(0,0);focusOn(choice)}
});

document.body.classList.add('tv');
