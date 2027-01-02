'use strict';
// Sagas : les films d'une même collection TMDB (Harry Potter, Star Wars…), avec une clé.
// La TV demande à TMDB, une fois par film, à quelle saga il appartient : son titre et rien d'autre.
// Les réponses restent dans la TV. Les films de la saga absents de la Freebox sont affichés, lecture grisée.
const sagaFilms=new Map(),sagas=new Map(),sagaLookups=new Map(),sagaLoads=new Map();
let sagaScan=null,sagaWait=0,sagaDone={count:-1,at:0},sagaVersion=0;
// Vue ouverte, fiche d'où elle a été ouverte, et saga à laquelle une fiche doit revenir.
let sagaShown=0,sagaBack=null,filmSaga=0;
const sagaPause=ms=>new Promise(ok=>setTimeout(ok,ms));
// Deux fichiers du même film partagent la réponse. Sans année, le titre seul ne suffit pas.
function sagaKey(f){
 const name=!f.serial&&!f.remote&&Number(f.year)?norm(bareTitle(f.title)):'';
 return name?name+'|'+Number(f.year):''
}
const sagaName=raw=>String(raw||'').replace(/\s*[-–—:(]?\s*\b(?:la\s+)?(?:saga|collection)\)?\s*$/i,'').replace(/^(?:saga|collection)\s+/i,'').trim()||String(raw||'');
function keepSagas(saved){
 if(!saved||typeof saved!=='object')return;
 for(const [key,e] of Object.entries(saved.films||{}))if(e&&Number.isFinite(e.stamp))sagaFilms.set(key,{stamp:e.stamp,m:Number(e.m)||0,c:Number(e.c)||0});
 for(const s of Object.values(saved.sagas||{})){
  if(!s||!Number.isSafeInteger(s.id)||typeof s.name!=='string'||!Array.isArray(s.parts))continue;
  s.parts=s.parts.filter(p=>p&&p.remote===true&&Number.isSafeInteger(p.tmdb)&&p.id===-p.tmdb&&typeof p.title==='string'&&Array.isArray(p.genres));
  // Seules les plateformes proposées sont gardées. Les adresses des films chez elles sont relues.
  for(const p of s.parts){p.offers=cleanOffers(p.offers);delete p.links}
  sagas.set(s.id,s)
 }
}
keepSagas(window.POLO_SAGAS);
function saveSagas(){
 const record={films:{},sagas:{}};
 for(const [key,e] of sagaFilms)record.films[key]=e;
 for(const [id,s] of sagas)record.sagas[id]=s;
 return window.PoloRecord('sagas',record).catch(()=>{})
}
// Une saga connue ne change pas. Un film seul est revu tous les deux mois : une suite a pu sortir.
function sagaStale(e){
 if(!e)return true;
 if(e.c)return false;
 const age=Date.now()-e.stamp;
 return age<0||age>(e.m?60:30)*dayMs
}
// Même règle que pour l'équipe d'un film : le bon titre, à un an près.
async function askSaga(f){
 const names=Array.from(new Set([f.title,f.original].map(bareTitle).filter(Boolean))),wanted=new Set(names.map(norm).filter(Boolean)),year=Number(f.year);
 for(const name of names){
  const hit=((await askTMDB('search/movie?query='+encodeURIComponent(name))).results||[])
   .filter(x=>[x.title,x.original_title].some(t=>wanted.has(norm(t||'')))&&Math.abs(Number(String(x.release_date||'').slice(0,4))-year)<=1)[0];
  if(!hit)continue;
  const saga=(await askTMDB('movie/'+Number(hit.id))).belongs_to_collection;
  return {stamp:Date.now(),m:Number(hit.id),c:saga&&Number(saga.id)||0}
 }
 return {stamp:Date.now(),m:0,c:0}
}
function lookupSaga(f){
 const key=sagaKey(f);
 if(!sagaLookups.has(key))sagaLookups.set(key,askSaga(f).then(entry=>{sagaFilms.set(key,entry);sagaVersion++;sagaLookups.delete(key);return entry},
  e=>{sagaLookups.delete(key);throw e}));
 return sagaLookups.get(key)
}
// Les films de la saga dans l'ordre de sortie, ceux sans date à la fin.
async function askCollection(id){
 const x=await askTMDB('collection/'+Number(id));
 const parts=(x.parts||[]).filter(p=>p&&Number.isSafeInteger(p.id)&&p.id>0&&(p.title||p.original_title)).map(p=>Object.assign(releaseFilm(p),{saga:Number(id)}))
  .sort((a,b)=>(a.released||'9999').localeCompare(b.released||'9999'));
 return {stamp:Date.now(),id:Number(id),name:sagaName(x.name),story:String(x.overview||'').trim(),art:tmdbImage('w342',x.poster_path),backdrop:tmdbImage('w1280',x.backdrop_path),parts}
}
// Relue chaque semaine : TMDB a pu la compléter. Dès le lendemain si un film du catalogue rangé dans cette saga
// manque à sa liste. Vrai si la saga vient d'être lue.
function ensureCollection(id){
 const saved=sagas.get(id),age=saved?Date.now()-saved.stamp:-1;
 const short=saved&&Array.from(sagaFilms.values()).some(e=>e.c===id&&!saved.parts.some(p=>p.tmdb===e.m));
 if(age>=0&&age<(short?1:7)*dayMs)return Promise.resolve(false);
 if(!sagaLoads.has(id))sagaLoads.set(id,askCollection(id).then(saga=>{sagas.set(id,saga);sagaVersion++;sagaLoads.delete(id);return true},
  e=>{sagaLoads.delete(id);throw e}));
 return sagaLoads.get(id)
}
// En arrière-plan, deux films à la fois. Après trois échecs de suite, nouvel essai dix minutes plus tard.
function loadSagas(){
 const now=Date.now();
 if(!internet.online||sagaScan||!tmdbKey()||now<sagaWait||sagaDone.count===films.length&&now-sagaDone.at<dayMs)return;
 sagaScan=scanSagas().catch(()=>{sagaWait=Date.now()+6e5}).then(()=>{sagaScan=null})
}
async function scanSagas(){
 const queue=[],keys=new Set(),count=films.length;
 for(const f of films){
  const key=sagaKey(f);
  if(!key||keys.has(key))continue;
  keys.add(key);
  if(sagaStale(sagaFilms.get(key)))queue.push(f)
 }
 let failures=0,done=0,changed=false;
 const worker=async()=>{
  while(internet.online&&queue.length&&failures<3){
   // Une lecture en cours garde le réseau pour elle.
   if(mode==='video'){await sagaPause(5000);continue}
   const f=queue.shift();
   try{
    const entry=await lookupSaga(f);
    failures=0;
    if(entry.c){changed=true;await ensureCollection(entry.c)}
    if(++done%25===0)saveSagas()
   }catch(e){if(!internet.online)return;failures=e.status===401?3:failures+1;await sagaPause(1000)}
  }
 };
 await Promise.all([worker(),worker()]);
 const used=new Set();
 for(const key of keys){const e=sagaFilms.get(key);if(e&&e.c)used.add(e.c)}
 for(const id of used){
  if(!internet.online||failures>=3)break;
  try{if(await ensureCollection(id))changed=true}catch(e){failures=e.status===401?3:failures+1}
 }
 if(!internet.online)return;
 // Ce qui ne correspond plus à aucun film du catalogue est oublié.
 for(const key of Array.from(sagaFilms.keys()))if(!keys.has(key)){sagaFilms.delete(key);done++}
 for(const id of Array.from(sagas.keys()))if(!used.has(id)){sagas.delete(id);changed=true}
 if(done||changed){sagaVersion++;saveSagas()}
 if(failures<3)sagaDone={count,at:Date.now()};else sagaWait=Date.now()+6e5;
 if(changed)refreshHome()
}
// La saga d'un film, à partir de deux films connus de TMDB.
function sagaOf(f){
 const id=f.remote?f.saga:(sagaFilms.get(sagaKey(f))||{}).c,saga=id&&sagas.get(id);
 return saga&&saga.parts.length>1?saga:null
}
// Films du catalogue par identifiant TMDB. « aside » : ceux que le profil a masqués, ou vus avec « Masquer les films vus ».
let sagaIndex=null,sagaIndexFor=null,sagaIndexAt=-1;
function sagaLocals(){
 const base=visible();
 if(sagaIndexFor!==base||sagaIndexAt!==sagaVersion){
  const shownNow=new Set(base),mine=new Map(),aside=new Map();
  for(const f of films){
   const e=sagaFilms.get(sagaKey(f));
   if(!e||!e.m)continue;
   const into=shownNow.has(f)?mine:aside;
   if(!into.has(e.m))into.set(e.m,f)
  }
  sagaIndex={mine,aside};sagaIndexFor=base;sagaIndexAt=sagaVersion
 }
 return sagaIndex
}
// Une ligne par film de la saga : f est le film de la Freebox, ou null s'il n'y est pas. Une saga se lit en entier :
// un film masqué ailleurs dans le catalogue y garde sa place (off), sans être proposé à la lecture.
function sagaParts(saga){
 const {mine,aside}=sagaLocals(),rows=[];
 for(const part of saga.parts){
  const f=mine.get(part.tmdb)||aside.get(part.tmdb)||null;
  if(f||internet.online)rows.push({part,f,off:!!f&&!mine.has(part.tmdb)})
 }
 return rows
}
// Le film à lancer : celui en cours, sinon le premier jamais vu, sinon le premier.
function sagaNext(rows){
 const own=rows.filter(x=>x.f&&!x.off).map(x=>x.f);
 return own.find(f=>user.resume[f.id])||own.find(f=>!user.seen[f.id])||own[0]||null
}
const sagaCount=(own,total)=>own<total?own+' films sur '+total:countLabel(own,'film');
function sagaCard({saga,parts,own}){
 const backup=(own.find(f=>f.art)||{}).art,pic=saga.art||backup,count=sagaCount(own.length,parts.length);
 return btn('saga-'+saga.id,(pic?'<img loading="lazy" '+pictureAttr(pic,backup)+' alt="">':'')+
  '<span class="caption posterInfo" style="--hue:'+saga.id%360+'"><small>Saga · '+esc(count)+'</small><b>'+esc(saga.name)+'</b></span>'+
  '<span class="sagaBadge">'+icon('stack')+own.length+'</span>','poster sagaPoster','Saga '+saga.name+' · '+count)
}
// Sagas dont au moins deux films sont sur la Freebox. Celles en cours d'abord, puis les plus complètes.
function sagasRail(){
 loadSagas();
 const rows=[];
 for(const saga of sagas.values()){
  if(saga.parts.length<2)continue;
  const parts=sagaParts(saga),own=parts.filter(x=>x.f).map(x=>x.f);
  if(parts.filter(x=>x.f&&!x.off).length<2)continue;
  const stamp=f=>Math.max(Number(user.seen[f.id])||0,Number((user.resume[f.id]||{}).stamp)||0);
  const started=own.some(f=>user.seen[f.id]||user.resume[f.id]),open=own.some(f=>!user.seen[f.id]);
  rows.push({saga,parts,own,order:started&&open?Math.max(1,...own.map(stamp)):0})
 }
 rows.sort((a,b)=>b.order-a.order||b.own.length-a.own.length||a.saga.name.localeCompare(b.saga.name,'fr'));
 return rail('Sagas',rows.slice(0,24),sagaCard)
}
function sagaButton(f){
 const saga=sagaOf(f);
 return saga?btn('filmsaga',icon('stack')+'Saga '+esc(saga.name),'watchAction'):''
}
// Sous les commandes de la fiche, avec « Depuis le début » : la flèche bas y mène quel que soit le nombre de boutons.
const filmTools=f=>withTools(watchTools(f),filmTrailerButton(f)+sagaButton(f));
// La bande-annonce et la saga peuvent être trouvées après l'ouverture de la fiche.
function addFilmTool(button){
 const row=$('.filmPanel .watchTools'),name=(button.match(/data-a="(\w+)/)||[])[1];
 if(!name||$('.filmPanel [data-a="'+name+'"]'))return;
 if(row)row.insertAdjacentHTML('beforeend',button);
 else $('.filmPanel .actions').insertAdjacentHTML('afterend',withTools('',button))
}
// Sur une fiche, la saga du film est demandée sans attendre son tour.
async function sagaFor(f){
 const key=sagaKey(f);
 if(!internet.online||!key||!tmdbKey())return sagaOf(f);
 try{
  let entry=sagaFilms.get(key),fresh=false;
  if(sagaStale(entry)){entry=await lookupSaga(f);fresh=true}
  if(entry.c&&await ensureCollection(entry.c))fresh=true;
  if(fresh)saveSagas()
 }catch(e){}
 return sagaOf(f)
}
const sagaCardKey=f=>f.remote?'sagapart-'+f.tmdb:'sagafilm-'+f.id;
function sagaView(id,sel){
 const saga=sagas.get(id);
 if(!saga)return;
 sagaShown=id;
 const rows=sagaParts(saga),own=rows.filter(x=>x.f).length,next=sagaNext(rows),today=isoDay(Date.now());
 const verb=next?(user.resume[next.id]?'Reprendre':user.seen[next.id]?'Revoir':'Lecture')+' · '+next.title:'';
 const card=({part,f,off})=>{
  const shown=f||part,r=f&&user.resume[f.id];
  const state=f?(r?remaining(r)||'En cours':user.seen[f.id]?'Vu':off?'Masqué':''):!part.released||part.released>today?'À venir':absentLabel;
  const facts=[shown.year,state].filter(Boolean).join(' · ');
  return btn(sagaCardKey(shown),(shown.art?'<img alt="" loading="lazy" '+posterAttr(shown)+'>':'')+'<span class="workBlank"></span><strong>'+esc(shown.title)+'</strong><span>'+esc(facts)+'</span>',
   'work'+(f?'':' absent'),shown.title+(facts?' · '+facts:''))
 };
 // Une page entière, comme la fiche d'un film : le bouton Retour ramène à l'accueil ou à la fiche d'origine.
 const pic=saga.backdrop||saga.art;
 const content=btn('close',icon('prev')+'Retour','filmBack')+
  '<div class="filmHead">'+(pic?'<div class="filmBg'+(saga.backdrop?'':' soft')+'"><img alt="" '+pictureAttr(pic)+'></div>':'')+
  '<div class="filmWords"><div class="filmType">Saga · '+countLabel(rows.length,'film')+(own<rows.length?' · '+own+' sur la Freebox':'')+'</div><h1 id="sagaTitle">'+esc(saga.name)+'</h1>'+
  (saga.story?'<p class="plot">'+esc(shorten(saga.story,300))+'</p>':'')+
  (next?'<div class="actions" data-row>'+btn('start-'+next.id,icon('play')+esc(verb),'btn primary')+'</div>':'')+'</div></div>'+
  '<div class="filmBody"><h2>Dans l’ordre de sortie</h2><div class="works" data-row>'+rows.map(card).join('')+'</div></div>';
 // La carte d'un film absent disparaît lorsque la TV passe hors ligne.
 if(!internet.online&&sel&&sel.includes('sagapart-'))sel='';
 openView('saga','<article class="sagaPanel" aria-labelledby="sagaTitle">'+content+'</article>',sel||(next?'[data-a="start-'+next.id+'"]':'.work'))
}
// Depuis l'accueil.
function openSaga(id){sagaBack=null;filmSaga=0;sagaView(id)}
function playSaga(id){
 const saga=sagas.get(id),next=saga&&sagaNext(sagaParts(saga));
 if(next)play(next)
}
// Depuis une fiche. Une fiche ouverte depuis la saga y retourne simplement.
function openFilmSaga(){
 const saga=sagaOf(active);
 if(!saga)return;
 if(filmSaga===saga.id){returnToSaga();return}
 sagaBack=active;filmSaga=0;sagaView(saga.id,'[data-a="'+sagaCardKey(active)+'"]')
}
function openSagaFilm(f){
 if(!f||f.remote&&!internet.online)return;
 filmSaga=sagaShown;details(f)
}
const sagaPart=id=>((sagas.get(sagaShown)||{}).parts||[]).find(p=>p.tmdb===id);
function returnToSaga(){
 const id=filmSaga;
 filmSaga=0;sagaView(id,'[data-a="'+sagaCardKey(active)+'"]')
}
// Retour depuis la vue saga ou depuis une fiche qui en vient. Faux s'il n'y a rien à faire ici.
function sagaBackKey(){
 if(mode==='detail'&&filmSaga){returnToSaga();return true}
 if(mode==='saga'&&sagaBack){
  const f=sagaBack;
  sagaBack=null;details(f,'[data-a="filmsaga"]');return true
 }
 return false
}
