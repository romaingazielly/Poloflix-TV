'use strict';
// Compléments d'une fiche : notes IMDb, Rotten Tomatoes et Metacritic, bande-annonce, correction de la fiche.
// Les notes viennent de Wikidata, qui reçoit l'identifiant TMDB ou IMDb du titre, sinon son titre.
// La bande-annonce et la correction demandent la clé TMDB. Sur une fiche et à la une, la bande-annonce
// se charge seule et remplace l'image après quelques secondes : YouTube ou Vimeo ne reçoit que l'identifiant de la vidéo.
const extraKey=f=>f.remote?'t:'+f.tmdb:f.serial?'s:'+f.serial:sagaKey(f);
function keptFacts(name){
 const box={facts:{},loads:new Map()};
 if(window.PoloRecord)window.PoloRecord(name).then(saved=>{if(saved&&typeof saved==='object')box.facts=Object.assign(saved,box.facts)},()=>{});
 box.keep=(key,value)=>{
  box.facts[key]=Object.assign({stamp:Date.now()},value);
  if(window.PoloRecord)window.PoloRecord(name,box.facts).catch(()=>{})
 };
 // Une réponse est gardée « days » jours, « empty » jours quand elle est vide.
 box.fresh=(key,filled,days,empty)=>{const old=box.facts[key],age=old?Date.now()-old.stamp:-1;return !!old&&age>=0&&age<(filled(old)?days:empty)*dayMs};
 return box
}

// ——— Notes de la presse et du public ———
const scores=keptFacts('notes'),scoreBy={Q37312:'imdb',Q105584:'rt',Q150248:'mc'};
const scorePart='?t p:P444 ?s. ?s ps:P444 ?score; pq:P447 ?by. OPTIONAL{?s pq:P459 ?how} FILTER(?by IN(wd:Q37312,wd:Q105584,wd:Q150248))';
function readScores(rows){
 const out={},tomato='Q108403393';
 // Le Tomatomètre passe avant la note moyenne de Rotten Tomatoes, donnée sur dix.
 for(const r of rows.slice().sort((a,b)=>(b.how===tomato)-(a.how===tomato))){
  const who=scoreBy[r.by],text=String(r.score||'').trim();
  if(!who||out[who]!==undefined)continue;
  const ten=text.match(/^(\d{1,2}(?:[.,]\d)?)\s*\/\s*10$/),cent=text.match(/^(\d{1,3})\s*%$/),hundred=text.match(/^(\d{1,3})\s*\/\s*100$/);
  if(who==='imdb'&&ten)out.imdb=ten[1].replace('.',',');
  if(who==='rt'&&cent&&(!r.how||r.how===tomato)&&Number(cent[1])<=100)out.rt=Number(cent[1]);
  if(who==='mc'&&hundred&&Number(hundred[1])<=100)out.mc=Number(hundred[1])
 }
 return out
}
async function askScores(f){
 let known='';
 if(f.remote)known=f.tmdb?'?t wdt:P4947 "'+Number(f.tmdb)+'".':'';
 else if(f.serial){
  await Promise.resolve(loadPreviews(f.serial)).catch(()=>{});
  const imdb=sheetOf(f).imdb||'';
  if(!/^tt\d+$/.test(imdb))throw Error('série non reconnue');
  known='?t wdt:P345 "'+imdb+'".'
 }else{
  const id=(fixOf(f)||{}).tmdb||(sagaFilms.get(sagaKey(f))||{}).m;
  if(id)known='?t wdt:P4947 "'+Number(id)+'".'
 }
 if(known)return readScores(await sparql('?by ?score ?how WHERE{'+known+' '+scorePart+'}'));
 // Sans identifiant : le film qui porte exactement ce titre, sorti la même année à un an près.
 const names=[f.original,f.title].map(bareTitle).filter(Boolean),wanted=new Set(names.map(norm)),year=Number(f.year);
 if(!names.length||!year)throw Error('titre incomplet');
 const search='inlabel:"'+names[0].replace(/["\\:|]/g,' ')+'" haswbstatement:'+filmKinds.map(k=>'P31='+k).join('|');
 const rows=await sparql('?t ?l ?d ?by ?score ?how WHERE{hint:Query hint:optimizer "None". SERVICE wikibase:mwapi{bd:serviceParam wikibase:endpoint "www.wikidata.org";wikibase:api "Search";mwapi:srsearch '+
  JSON.stringify(search)+';mwapi:srlimit "8". ?t wikibase:apiOutputItem mwapi:title} ?t wdt:P577 ?d. ?t rdfs:label ?l FILTER(LANG(?l) IN("fr","en")) '+scorePart+'}');
 const match=rows.filter(r=>wanted.has(norm(r.l||''))&&Math.abs(yearOf(r.d)-year)<=1),ids=new Set(match.map(r=>r.t));
 return ids.size===1?readScores(match):{}
}
const hasScore=x=>!!x&&(x.imdb!==undefined||x.rt!==undefined||x.mc!==undefined);
// Résout à vrai quand les notes viennent d'arriver : la fiche se redessine.
function loadScores(f){
 const key=extraKey(f);
 if(!key||!internet.online||scores.fresh(key,hasScore,45,7))return Promise.resolve(false);
 if(!scores.loads.has(key))scores.loads.set(key,askScores(f).then(found=>{scores.keep(key,found);return true},()=>false).then(done=>{scores.loads.delete(key);return done}));
 return scores.loads.get(key)
}
function scoreList(f){
 const s=scores.facts[extraKey(f)]||{},own=!f.remote&&!f.serial&&Number(f.rating)>0&&(f.ratingBy||'IMDb')==='IMDb';
 return [s.imdb!==undefined&&!own?['IMDb',s.imdb+' / 10']:null,s.rt!==undefined?['Rotten Tomatoes',s.rt+' %']:null,s.mc!==undefined?['Metacritic',s.mc+' / 100']:null].filter(Boolean)
}
const scoreBadges=f=>scoreList(f).map(([by,v])=>'<span class="scoreBy"><small>'+by+'</small> '+esc(v.replace(/ \/ 100?$/,''))+'</span>').join('');
const scoreRows=f=>scoreList(f).map(([by,v])=>[by==='IMDb'?'Note IMDb':by,v]);
// Sur la page d'une série : une ligne sous sa note.
function scoreLine(f){
 loadScores(f).then(changed=>{if(changed&&show===f.serial&&$('.epIntro')&&scoreList(f).length)showIntro()});
 const list=scoreList(f);
 return list.length?'<p class="scoreLine">'+list.map(([by,v])=>'<span>'+by+'</span> '+esc(v)).join(' · ')+'</p>':''
}

// ——— Bande-annonce ———
const trailers=keptFacts('bandes');
// L'identifiant TMDB d'un titre : déjà connu, ou retrouvé par son titre et son année.
async function tmdbTarget(f){
 if(f.remote)return f.tmdb?{kind:'movie',id:Number(f.tmdb)}:null;
 if(f.serial){
  await Promise.resolve(loadPreviews(f.serial)).catch(()=>{});
  const sheet=sheetOf(f);
  if(sheet.tmdb)return {kind:'tv',id:Number(sheet.tmdb)};
  if(!/^tt\d+$/.test(sheet.imdb||''))return null;
  const hit=((await askTMDB('find/'+sheet.imdb+'?external_source=imdb_id')).tv_results||[])[0];
  return hit?{kind:'tv',id:Number(hit.id)}:null
 }
 const fixed=(fixOf(f)||{}).tmdb;
 if(fixed)return {kind:'movie',id:Number(fixed)};
 const release=twins.get(f.id);
 if(release)return {kind:'movie',id:release.tmdb};
 const key=sagaKey(f);
 if(!key)return null;
 let entry=sagaFilms.get(key);
 if(sagaStale(entry))entry=await lookupSaga(f);
 return entry&&entry.m?{kind:'movie',id:entry.m}:null
}
// La bande-annonce suit les langues du profil. « Audio par défaut » donne sa langue : le français
// en « Automatique », la langue d'origine du titre en « Version originale ». Vide : langue pas encore connue.
const langCode=name=>Object.keys(trackLanguages).find(k=>k.length===2&&trackLanguages[k]===name)||'';
function trailerVoice(f){
 const value=user&&user.languages?user.languages[0]:'';
 if(value!=='Version originale')return langCode(value)||'fr';
 const spoken=f.language||sheetOf(f).language||'';
 // La langue d'une nouveauté arrive avec son équipe : mieux vaut l'attendre que se tromper de version.
 return langCode(firstLanguage(spoken))||(f.remote&&!spoken?'':'fr')
}
// « Sous-titres par défaut » donne ceux de la vidéo, inutiles si elle parle déjà cette langue.
// Sans eux, une vidéo trouvée dans une autre langue que celle voulue est sous-titrée dans la langue voulue.
const trailerSubs=()=>langCode(user&&user.languages?user.languages[1]:'');
function trailerCaptions(t,f){
 const subs=trailerSubs(),spoken=t.lang||'',voice=trailerVoice(f)||'fr';
 // Une VOSTFR porte déjà ses sous-titres dans l'image.
 return t.vost?'':subs?(subs===spoken?'':subs):spoken===voice?'':voice
}
async function askTrailer(f){
 const target=await tmdbTarget(f),voice=trailerVoice(f)||'fr',subs=trailerSubs(),original=langCode(firstLanguage(f.language||sheetOf(f).language||''));
 if(!target)return {};
 const list=((await askTMDB(target.kind+'/'+target.id+'/videos?include_video_language='+[...new Set([voice,'fr','en'])].join(',')+',null')).results||[]).filter(v=>v&&['Trailer','Teaser'].includes(v.type)&&
  (v.site==='YouTube'&&/^[\w-]{11}$/.test(v.key||'')||v.site==='Vimeo'&&/^\d{6,12}$/.test(v.key||'')));
 // TMDB range sous « français » les versions doublées comme les versions originales sous-titrées (VOSTFR).
 const vost=v=>v.iso_639_1==='fr'&&/VOST/i.test(v.name||'');
 // En français : la VF, à défaut la VOSTFR. Dans une autre langue : cette langue. Quand c'est celle du film,
 // la VOSTFR passe devant si le profil veut des sous-titres français, et reste un repli sinon.
 const fit=v=>voice==='fr'?(v.iso_639_1!=='fr'?0:vost(v)?1:3):vost(v)&&voice===original?(subs==='fr'?3:1):v.iso_639_1===voice?2:0;
 // La langue d'abord, puis une vraie bande-annonce avant un teaser, le français avant l'anglais, officielle de préférence. Vimeo n'affiche pas de publicité.
 const rank=v=>fit(v)*64+(v.type==='Trailer'?32:0)+(v.iso_639_1==='fr'?16:0)+(v.iso_639_1==='en'?8:0)+(v.official?2:0)+(v.site==='Vimeo'?1:0),best=list.sort((a,b)=>rank(b)-rank(a))[0];
 return best?Object.assign({v:2,site:best.site,key:best.key,name:String(best.name||'').slice(0,90),lang:String(best.iso_639_1||'')},vost(best)&&{vost:true}):{}
}
// Une réponse par choix de langues : deux profils peuvent ne pas voir la même bande-annonce.
const trailerKey=f=>{const key=extraKey(f),voice=trailerVoice(f);return !key||!voice?'':voice==='fr'?key:key+'#'+voice+(trailerSubs()==='fr'?'+fr':'')};
// Le cache ne contient que l'identifiant de la vidéo sur YouTube ou Vimeo. Une réponse gardée avant
// la prise en compte des langues du profil (sans « v ») est redemandée.
const trailerKept=t=>!!t&&(!t.key||t.v===2);
const trailerOf=f=>{const t=trailers.facts[trailerKey(f)];return internet.online&&t&&t.key&&trailerKept(t)&&tmdbKey()?t:null};
// Résout à vrai quand une bande-annonce vient d'être trouvée.
function loadTrailer(f,waited){
 // La langue d'une nouveauté arrive avec son équipe : elle départage la version originale, la VF et la VOSTFR.
 if(!waited&&f.remote&&!f.language&&trailerVoice(f)!=='fr'&&internet.online&&tmdbKey())return Promise.resolve(loadTeam(f)).then(()=>loadTrailer(f,true).then(found=>found||!!trailerOf(f)),()=>false);
 const key=trailerKey(f);
 if(!key||!internet.online||!tmdbKey()||trailerKept(trailers.facts[key])&&trailers.fresh(key,x=>!!x.key,30,3))return Promise.resolve(false);
 if(!trailers.loads.has(key))trailers.loads.set(key,askTrailer(f).then(found=>{trailers.keep(key,found);return !!found.key},()=>false).then(done=>{trailers.loads.delete(key);return done}));
 return trailers.loads.get(key)
}
const trailerButton=(action='trailer')=>btn(action,icon('play')+'Bande-annonce','watchAction');
const fixButton=f=>!f.serial&&!f.remote&&f.file&&internet.online?btn('fix',icon('tune')+'Corriger la fiche','watchAction'):'';
const withTools=(row,extra)=>!extra?row:row?row.replace(/<\/div>$/,extra+'</div>'):'<div class="watchTools" data-row>'+extra+'</div>';
// Sous les commandes de la fiche, après « Depuis le début » et la saga. La bande-annonce passe en fond.
const fullTools=f=>withTools(filmTools(f),fixButton(f));
// Sur la page d'une série : avec « Depuis le début », s'il y a lieu.
function seriesTools(f,items){
 loadTrailer(f).then(found=>{if(found&&show===f.serial&&$('.epIntro')&&!$('.epIntro [data-a^="trailer"]'))showIntro()});
 return withTools(continueSeries(items)?watchTools(f,true):'',trailerOf(f)?trailerButton('trailer-'+f.id):'')
}
// Garder la fiche, le défilement et la sélection, même si les commandes
// en ligne disparaissent pendant que l'utilisateur les parcourt.
function refreshWatchTools(){
 const replace=(panel,html,anchor)=>{
  const row=panel.querySelector('.watchTools'),focused=row&&row.contains(document.activeElement)&&document.activeElement.dataset.a;
  const main=panel.querySelector(anchor);
  if(row)row.outerHTML=html;
  else if(html)main.insertAdjacentHTML('afterend',html);
  if(focused)focusOn(panel.querySelector('[data-a="'+focused+'"]')||main.querySelector('button'))
 };
 if(mode==='detail'){
  replace($('.filmPanel'),fullTools(active),'.actions');
  if(!trailerOf(active))stopBackTrailer();
  else if(!backFrame())planBackTrailer(active);
  if(internet.online)loadFilmExtras()
 }
 if(show&&$('.epIntro')){
  const items=shownEpisodes();
  replace($('.epIntro'),seriesTools(upNext(items),items),'.epActions');
  showAbsent()
 }
}
// Suggestions limitées, sous-titres selon le profil. En fond : sans commandes, et sans le son au départ.
function trailerSrc(t,f,back){
 const web=/^https?:/.test(location.protocol),subs=trailerCaptions(t,f);
 return t.site==='Vimeo'?'https://player.vimeo.com/video/'+t.key+'?autoplay=1&dnt=1&title=0&byline=0&portrait=0'+(subs?'&texttrack='+subs:'')+(back?'&controls=0&muted=1':''):
  'https://www.youtube-nocookie.com/embed/'+t.key+'?autoplay=1&rel=0&iv_load_policy=3&playsinline=1&enablejsapi=1&hl=fr'+(subs?'&cc_lang_pref='+subs+'&cc_load_policy=1':'')+(back?'&controls=0&disablekb=1&fs=0&mute=1':'')+(web?'&origin='+encodeURIComponent(location.origin):'')
}
const trailerSites=/^https:\/\/(www\.youtube-nocookie\.com|www\.youtube\.com|player\.vimeo\.com)$/;
const trailerOrder=(site,play)=>site==='Vimeo'?{method:play?'play':'pause'}:{event:'command',func:play?'playVideo':'pauseVideo',args:[]};
const tellFrame=(frame,message)=>{try{if(frame&&frame.contentWindow)frame.contentWindow.postMessage(JSON.stringify(message),'*')}catch(e){}};

// ——— Bande-annonce en fond : fiche d'un titre et titre à la une ———
// Le lecteur se charge presque aussitôt, caché et sans le son : YouTube garde ses commandes à l'écran
// pendant les quatre premières secondes de chaque lecture, et un retour au début les ramènerait.
// La vidéo remplace ensuite l'image par un fondu, le son arrivant avec elle. Elle se met en pause
// quand son emplacement quitte l'écran. En pause ou à la fin, l'image revient.
const backTrailerDelay=500,backTrailerReveal=4200;
const trailerVolume=(frame,v)=>tellFrame(frame,frame.dataset.site==='Vimeo'?{method:'setVolume',value:v/100}:{event:'command',func:'setVolume',args:[v]});
const trailerMute=(frame,on)=>tellFrame(frame,frame.dataset.site==='Vimeo'?{method:'setMuted',value:on}:{event:'command',func:on?'mute':'unMute',args:[]});
// Le son est coupé avant une pause : la reprise se fait cachée et en silence, comme le premier départ.
function orderBackPlayer(frame,play){
 if(!play)trailerMute(frame,true);
 if(play&&frame.finished){
  frame.finished=false;
  tellFrame(frame,frame.dataset.site==='Vimeo'?{method:'setCurrentTime',value:0}:{event:'command',func:'seekTo',args:[0,true]})
 }
 tellFrame(frame,trailerOrder(frame.dataset.site,play))
}
// L'image et le son arrivent ensemble, en fondu.
function revealBackPlayer(frame){
 let step=0;
 frame.visible=true;
 if(frame.layer)frame.layer.classList.add('visible');
 trailerVolume(frame,0);trailerMute(frame,false);frame.spot.reveal(true);
 clearInterval(frame.fade);
 frame.fade=setInterval(()=>{trailerVolume(frame,++step*20);if(step>=5)clearInterval(frame.fade)},140)
}
// Un lecteur sans commandes dans « holder », sur une place de « place » pixels de large à droite.
// spot.shown() : l'emplacement est-il à l'écran ? spot.reveal(oui) : montrer la vidéo ou l'image. spot.ended() : fin.
function sizeBackPlayer(frame,place,room){
 // La vidéo couvre la place sans se déformer, assez agrandie pour que les bandes noires
 // d'un film en 2,39:1 sortent du cadre, en haut comme en bas.
 const height=Math.ceil(Math.max(place*9/16,room*1.36)),width=Math.ceil(height*16/9);
 frame.style.cssText='width:'+width+'px;height:'+height+'px;margin-top:'+(-height/2)+'px;right:'+Math.round((place-width)/2)+'px'
}
function backPlayer(holder,t,f,place,room,spot){
 const frame=document.createElement('iframe');
 frame.src=trailerSrc(t,f,true);frame.title='Bande-annonce';frame.tabIndex=-1;
 frame.allow='autoplay; encrypted-media';frame.referrerPolicy='strict-origin-when-cross-origin';
 frame.dataset.site=t.site;frame.spot=spot;
 sizeBackPlayer(frame,place,room);
 holder.append(frame);
 // Le lecteur annonce ensuite ses changements d'état. La demande est répétée jusqu'à sa première réponse.
 let tries=0;
 frame.ask=setInterval(()=>{
  if(!frame.isConnected||frame.dataset.state){clearInterval(frame.ask);return}
  if(++tries>40){frame.spot.ended();return}
  if(t.site==='Vimeo')for(const value of ['playing','play','pause','bufferstart','bufferend','error','ended'])tellFrame(frame,{method:'addEventListener',value});
  else{tellFrame(frame,{event:'listening',id:1,channel:'widget'});tellFrame(frame,{event:'command',func:'addEventListener',args:['onError'],id:1,channel:'widget'})}
 },500);
 return frame
}
function hideBackPlayer(frame){
 clearTimeout(frame.show);clearInterval(frame.fade);clearTimeout(frame.stall);
 if(frame.layer)frame.layer.classList.remove('visible');
 frame.visible=false;frame.spot.reveal(false)
}
function dropBackPlayer(frame){
 clearInterval(frame.ask);hideBackPlayer(frame);
 if(frame.layer)frame.layer.remove();else frame.remove()
}
// Pause quand l'emplacement quitte l'écran, reprise à son retour.
function placeBackPlayer(frame,shown){
 if((frame.dataset.away==='1')===shown){frame.dataset.away=shown?'':'1';orderBackPlayer(frame,shown)}
 if(!shown)hideBackPlayer(frame)
}
const backFrame=()=>$('.filmBg iframe,#detailTrailer iframe'),heroFrame=()=>$('#heroTrailer iframe');
// Certains lecteurs prennent la sélection en démarrant ou en affichant une erreur,
// même avec tabindex=-1. Rendre la télécommande à la même carte sans faire défiler.
let trailerFocus=null;
document.addEventListener('focusin',e=>{
 if(e.target.matches('button,input,[data-a]'))trailerFocus=e.target
});
window.addEventListener('blur',()=>{
 const restore=()=>{
  const focused=document.activeElement;
  if(focused&&focused.matches('.trailerLayer iframe,.filmBg iframe')&&trailerFocus&&trailerFocus.isConnected){
   trailerFocus.focus({preventScroll:true})
  }
 };
 restore();
 requestAnimationFrame(restore)
});
window.addEventListener('message',e=>{
 const frame=[backFrame(),heroFrame()].find(x=>x&&e.source===x.contentWindow);
 if(!frame||!trailerSites.test(e.origin))return;
 let data=e.data;
 if(typeof data==='string')try{data=JSON.parse(data)}catch(err){return}
 if(!data)return;
 const state=data.event==='onStateChange'?data.info:data.info&&data.info.playerState;
 if(data.event==='onError'||data.event==='error'){frame.spot.ended();return}
 if(state===0||data.event==='ended'||data.event==='finish'){frame.spot.ended(true);return}
 if(state===3||data.event==='bufferstart'){
  if(frame.dataset.state==='buffer')return;
  frame.dataset.state='buffer';clearTimeout(frame.show);
  // Ne pas alterner image et vidéo sur chaque petite interruption de débit.
  frame.stall=setTimeout(()=>{
   if(frame.isConnected&&frame.dataset.state==='buffer'){trailerMute(frame,true);hideBackPlayer(frame)}
  },1500);
  return
 }
 if(state===1||data.event==='play'||data.event==='playing'||data.event==='bufferend'&&frame.dataset.state==='buffer'){
  clearTimeout(frame.stall);
  const already=frame.dataset.state==='play';
  frame.dataset.state='play';
  // Démarrée pendant que son emplacement est hors de l'écran : en pause jusqu'à son retour.
  if(!frame.spot.shown()){frame.dataset.away='1';orderBackPlayer(frame,false)}
  else if(!already&&!frame.visible){
   clearTimeout(frame.show);
   frame.show=setTimeout(()=>{if(frame.isConnected&&frame.dataset.state==='play'&&frame.spot.shown())revealBackPlayer(frame)},backTrailerReveal)
  }
 }else if(state===2||data.event==='pause'){frame.dataset.state='pause';hideBackPlayer(frame)}
});

// Déplacer une iframe dans le DOM relance la page YouTube/Vimeo, même sans réécrire
// son adresse. Seul le calque change de place. Un second lecteur, en pause, permet
// de revenir sur la sortie précédente sans immobiliser un décodeur par affiche.
const parkedPlayers=[];
function releaseId(f){
 const source=offerFilm(f);
 return source.remote&&releases.has(source.tmdb)?source.tmdb:0
}
function matchesPlayer(frame,f,t){
 return !!(frame&&frame.release&&t&&frame.release===releaseId(f)&&frame.src===trailerSrc(t,f,true))
}
function retirePlayer(frame,finished=false){
 if(!frame)return;
 if(!frame.release||!internet.online||!tmdbKey()||!releases.has(frame.release)||!finished&&!['play','pause'].includes(frame.dataset.state)){
  dropBackPlayer(frame);return
 }
 frame.finished=finished;
 hideBackPlayer(frame);orderBackPlayer(frame,false);
 frame.layer.hidden=true;frame.layer.id='';
 frame.spot={reveal:()=>{}};
 frame.dataset.state='pause';frame.dataset.away='1';
 parkedPlayers.push(frame)
}
function positionTrailer(frame,box,detail){
 const left=Math.round(box.width*(detail ? .19 : .17)),width=Math.round(box.width)-left;
 const style=frame.layer.style;
 style.top=Math.round(box.top)+'px';
 style.left=Math.round(box.left+left)+'px';
 if(style.width===width+'px'&&style.height===Math.round(box.height)+'px')return;
 style.width=width+'px';style.height=Math.round(box.height)+'px';
 sizeBackPlayer(frame,width,box.height)
}
function layerPlayer(f,t,spot,detail,frame){
 const box=$(detail?'.filmHead':'.hero').getBoundingClientRect();
 const index=parkedPlayers.findIndex(p=>matchesPlayer(p,f,t));
 if(!frame&&index>=0)frame=parkedPlayers.splice(index,1)[0];
 while(parkedPlayers.length>1)dropBackPlayer(parkedPlayers.shift());
 if(!frame){
  const layer=document.createElement('div');
  layer.className='trailerLayer';layer.setAttribute('inert','');layer.setAttribute('aria-hidden','true');
  document.body.insertBefore(layer,main);
  frame=backPlayer(layer,t,f,box.width,box.height,spot);
  frame.layer=layer;frame.release=releaseId(f)
 }else{
  frame.spot.reveal(false);
  frame.spot=spot;
  frame.layer.hidden=false
 }
 frame.layer.id=detail?'detailTrailer':'heroTrailer';
 positionTrailer(frame,box,detail);
 placeBackPlayer(frame,spot.shown());
 spot.reveal(!!frame.visible)
}
function alignTrailer(){
 const frame=heroFrame()||backFrame();
 if(!frame||!frame.layer)return;
 const detail=frame.layer.id==='detailTrailer',target=$(detail?'.filmHead':'.hero');
 if(target)positionTrailer(frame,target.getBoundingClientRect(),detail)
}
window.addEventListener('scroll',alignTrailer,{passive:true});
window.addEventListener('resize',alignTrailer);

// Sur une fiche : à la place de l'image du haut, tant que le haut de la fiche est à l'écran.
let backTrailerWait=0;
const headShown=()=>{const panel=$('.filmPanel');return !!panel&&panel.scrollTop<panel.clientHeight*.25};
function stopBackTrailer(done,finished){
 clearTimeout(backTrailerWait);backTrailerWait=0;
 const frame=backFrame();
 if(!frame)return;
 const bg=$('.filmBg');
 if(finished)retirePlayer(frame,true);else dropBackPlayer(frame);
 if(done&&bg)bg.dataset.done='1';
 if(done&&frame.release&&heroNow&&frame.release===releaseId(heroNow))heroTrailer.done=heroNow.id
}
function playDetailTrailer(f,t,frame){
 const head=$('.filmHead');
 let bg=$('.filmBg');
 if(!bg){head.insertAdjacentHTML('afterbegin','<div class="filmBg"></div>');bg=$('.filmBg')}
 if(bg.dataset.done)return;
 const spot={shown:headShown,reveal:on=>bg.classList.toggle('playing',on),ended:finished=>stopBackTrailer(true,finished)};
 if(releaseId(f))layerPlayer(f,t,spot,true,frame);
 else backPlayer(bg,t,f,head.clientWidth*.81,head.clientHeight,spot)
}
function planBackTrailer(f){
 clearTimeout(backTrailerWait);
 backTrailerWait=setTimeout(()=>{
  backTrailerWait=0;
  const t=trailerOf(f),head=$('.filmHead');
  if(!t||mode!=='detail'||active!==f||!head||!headShown()||backFrame())return;
  playDetailTrailer(f,t)
 },backTrailerDelay)
}
// Appelée à l'ouverture d'une fiche.
function backTrailer(f){
 const panel=$('.filmPanel');
 const frame=heroFrame()||backFrame(),t=trailerOf(f);
 if(matchesPlayer(frame,f,t))playDetailTrailer(f,t,frame);
 else{retirePlayer(frame);planBackTrailer(f)}
 panel.addEventListener('scroll',()=>{
  const frame=backFrame(),shown=headShown();
  if(frame){alignTrailer();placeBackPlayer(frame,shown)}
  else if(shown&&!backTrailerWait)planBackTrailer(f);
  else if(!shown){clearTimeout(backTrailerWait);backTrailerWait=0}
 })
}

// À la une de l'accueil : derrière l'image du titre, dans un calque gardé hors de la page.
// L'accueil peut ainsi se redessiner sans couper la vidéo. id : le titre à la une, since : depuis quand
// il est à l'écran, done : le titre dont la bande-annonce est finie, shown : la vidéo a remplacé l'image.
const heroTrailer={id:0,since:0,done:0,shown:false};
const heroShown=()=>!mode&&page==='home'&&scrollY<innerHeight*.25;
const heroTrailerOn=f=>heroTrailer.shown&&!!f&&f.id===heroTrailer.id;
function heroTitle(){return !mode&&page==='home'&&user&&$('.hero')&&heroNow||null}
function stopHeroTrailer(){const frame=heroFrame();if(frame)dropBackPlayer(frame)}
function showHeroTrailer(on){
 heroTrailer.shown=on;
 const cover=$('.hero .cover');
 if(cover)cover.classList.toggle('playing',on&&!mode&&page==='home')
}
function playHeroTrailer(f,t,frame){
 layerPlayer(f,t,{shown:heroShown,reveal:showHeroTrailer,ended:finished=>{
  heroTrailer.done=f.id;
  if(finished)retirePlayer(heroFrame(),true);else stopHeroTrailer()
 }},false,frame)
}
// Quitter la fiche : remettre le lecteur à la une uniquement si le film et la version correspondent.
function leaveDetailTrailer(){
 clearTimeout(backTrailerWait);backTrailerWait=0;
 const frame=backFrame();
 if(!frame)return;
 const f=heroTitle(),t=f&&trailerOf(f);
 if(matchesPlayer(frame,f,t)){
  heroTrailer.id=f.id;heroTrailer.done=0;
  playHeroTrailer(f,t,frame)
 }else retirePlayer(frame)
}
// Suit le titre à la une, même si les offres ou le catalogue ont été actualisés.
function followHero(){
 for(let i=parkedPlayers.length-1;i>=0;i--)
  if(mode==='video'||!internet.online||!tmdbKey()||!releases.has(parkedPlayers[i].release))dropBackPlayer(parkedPlayers.splice(i,1)[0]);
 const f=heroTitle(),id=f?f.id:0,now=Date.now();
 if(id!==heroTrailer.id){
  retirePlayer(heroFrame());
  if(id&&id!==heroTrailer.done)heroTrailer.done=0;
  heroTrailer.id=id;heroTrailer.since=now;
  if(f)loadTrailer(f);
  return
 }
 if(!f)return;
 const frame=heroFrame(),t=trailerOf(f);
 if(frame){
  if(!t||frame.src!==trailerSrc(t,f,true)){stopHeroTrailer();return}
  placeBackPlayer(frame,heroShown());
  // L'accueil vient d'être redessiné : l'image ne doit pas revenir sur la vidéo.
  const cover=$('.hero .cover');
  if(cover&&cover.classList.contains('playing')!==heroTrailer.shown)cover.classList.toggle('playing',heroTrailer.shown);
  return
 }
 if(!heroShown()){heroTrailer.since=now;return}
 const hero=$('.hero');
 if(!t||!hero||heroTrailer.done===id||now-heroTrailer.since<backTrailerDelay)return;
 playHeroTrailer(f,t)
}
setInterval(followHero,400);
let trailerFrom='',trailerSite='';
function openTrailer(f){
 const t=f&&trailerOf(f);
 if(!t||!internet.online)return;
 const name=f.serial?seriesName(f):f.title,src=trailerSrc(t,f);
 trailerFrom=mode;trailerSite=t.site;
 openView('trailer','<div class="trailerBox" role="dialog" aria-modal="true" aria-label="Bande-annonce de '+esc(name)+'"><iframe src="'+esc(src)+'" title="Bande-annonce de '+esc(name)+'" allow="autoplay; encrypted-media; fullscreen" referrerpolicy="strict-origin-when-cross-origin" tabindex="-1"></iframe>'+
  '<div class="trailerBar" data-row>'+btn('close',icon('prev')+'Retour')+btn('trailerplay','Pause','btn primary')+'<span>'+esc(t.name||'Bande-annonce')+' · '+esc(t.site)+'</span></div></div>','[data-a="trailerplay"]');
 const frame=$('.trailerBox iframe');
 // Pour savoir quand la vidéo se termine.
 frame.onload=()=>tellTrailer(t.site==='Vimeo'?{method:'addEventListener',value:'ended'}:{event:'listening',id:1,channel:'widget'})
}
const tellTrailer=message=>tellFrame($('.trailerBox iframe'),message);
function toggleTrailer(play){
 const b=$('[data-a="trailerplay"]');
 if(!b)return;
 if(play===undefined)play=b.dataset.paused==='1';
 tellTrailer(trailerOrder(trailerSite,play));
 b.dataset.paused=play?'0':'1';b.textContent=play?'Pause':'Lecture'
}
window.addEventListener('message',e=>{
 if(mode!=='trailer'||!trailerSites.test(e.origin))return;
 let data=e.data;
 if(typeof data==='string')try{data=JSON.parse(data)}catch(err){return}
 if(!data)return;
 const state=data.info&&data.info.playerState;
 // Fin de la bande-annonce : retour à la fiche, sans laisser les suggestions à l'écran.
 if(state===0||data.event==='ended'||data.event==='finish')back()
});
// Touches Lecture, Pause et Stop de la télécommande.
document.addEventListener('keydown',e=>{
 if(mode==='trailer'&&[415,19,10252,413].includes(e.keyCode)){
  e.preventDefault();e.stopImmediatePropagation();
  if(e.keyCode===413)back();else toggleTrailer(e.keyCode===10252?undefined:e.keyCode===415)
 }
 // Sur la fiche et à la une, les mêmes touches commandent la bande-annonce du fond. Stop rend l'image.
 // Sur une affiche de l'accueil, la touche Lecture garde son rôle : lancer le titre. Pause et Stop y commandent la une.
 const onCard=e.target.classList.contains('poster')&&[415,10252].includes(e.keyCode);
 const frame=[415,19,10252,413].includes(e.keyCode)&&(mode==='detail'?backFrame():!mode&&!onCard&&heroFrame());
 if(frame&&frame.dataset.state&&frame.dataset.state!=='wait'){
  e.preventDefault();e.stopImmediatePropagation();
  if(e.keyCode===413)frame.spot.ended();
  else orderBackPlayer(frame,e.keyCode===10252?frame.dataset.state==='pause':e.keyCode===415)
 }
 if(mode==='fix'&&e.keyCode===13&&e.target.id==='fixQuery'){e.preventDefault();e.stopImmediatePropagation();fixSearch()}
},true);
actions.trailer=i=>openTrailer(i&&by(i)||active);
actions.trailerplay=()=>toggleTrailer();
backs.trailer=()=>{
 if(trailerFrom!=='detail')return false;
 details(active,'[data-a="trailer"]');return true
};

// ——— Corriger la fiche d'un film ———
let fixQuery='',fixHits=[],fixArts=[],fixBusy=false;
function fixPanel(message='',focus=''){
 if(!internet.online)return;
 const f=active,hits=fixHits.map((x,i)=>btn('fixpick-'+i,'<span class="managePic">'+(x.art?'<img alt="" src="'+esc(x.art)+'">':icon('play'))+'</span><span class="manageTitle"><strong>'+esc(x.title)+'</strong><small>'+
  esc([x.year,x.original&&x.original!==x.title?x.original:''].filter(Boolean).join(' · '))+'</small></span><b>Choisir</b>','managedItem')).join('');
 const content=tmdbKey()?'<div class="searchField" data-row>'+icon('search')+'<input class="field" id="fixQuery" type="search" autocomplete="off" aria-label="Titre du film, avec son année si besoin" placeholder="Titre du film, avec son année si besoin" value="'+esc(fixQuery)+'"></div>'+
  '<div class="actions" data-row>'+btn('fixsearch','Rechercher','btn primary')+btn('fixarts','Changer l’affiche')+(fixOf(f)?btn('fixreset','Revenir à la fiche d’origine'):'')+'</div>'+
  '<p class="muted" id="fixState" role="status">'+esc(message)+'</p><div class="fixHits">'+hits+'</div>':
  '<p>Pour choisir le bon film ou une autre affiche, Poloflix interroge TMDB avec ta clé gratuite.</p><div class="actions" data-row>'+btn('tmdb','Saisir une clé TMDB','btn primary')+'</div>';
 modal('fix','<h1>Corriger la fiche</h1><p class="muted fixFile">Fichier : '+esc(f.file)+'</p>'+content,'fixBox',focus||(tmdbKey()?'[data-a="fixsearch"]':'[data-a="tmdb"]'))
}
const fixNote=text=>{const el=$('#fixState');if(el)el.textContent=text};
async function fixSearch(){
 const field=$('#fixQuery'),f=active;
 if(field)fixQuery=field.value.trim();
 if(!fixQuery||fixBusy||!internet.online)return;
 fixBusy=true;fixNote('Recherche…');
 try{
  const dated=fixQuery.match(/^(.+?)[\s(]+((?:19|20)\d\d)\)?$/),find=async(title,year)=>(await askTMDB('search/movie?query='+encodeURIComponent(title)+(year?'&year='+year:''))).results||[];
  let list=dated?await find(dated[1].trim(),Number(dated[2])):[];
  // « Blade Runner 2049 » : l'année peut appartenir au titre.
  if(!list.length)list=await find(fixQuery,0);
  fixHits=list.slice(0,8).map(x=>({id:Number(x.id),title:String(x.title||x.original_title||''),original:String(x.original_title||''),year:yearOf(x.release_date),art:tmdbImage('w185',x.poster_path)}));
  if(mode==='fix'&&active===f)fixPanel(fixHits.length?'Choisis le film qui correspond au fichier.':'Aucun film trouvé. Essaie le titre original ou ajoute l’année.',fixHits.length?'[data-a="fixpick-0"]':'#fixQuery')
 }catch(e){if(mode==='fix')fixNote('TMDB ne répond pas. Réessaie dans un instant.')}
 finally{fixBusy=false}
}
// La correction est enregistrée, puis appliquée comme une fiche reçue : rayons, recherche et recommandations suivent.
function keepFix(f,fix){
 if(fix)webSheets['fix:'+f.file]=Object.assign({stamp:Date.now(),fix:true},fix);else dropFix(f);
 window.PoloRecord('fiches',webSheets).catch(()=>{});share();
 updateMedia([f])
}
async function fixPick(i){
 const hit=fixHits[i],f=active;
 if(!hit||fixBusy||!internet.online)return;
 fixBusy=true;fixNote('Récupération de la fiche…');
 try{
  const sheet=await tmdbSheet(await askTMDB('movie/'+hit.id+'?append_to_response=credits'));
  if(!internet.online)return;
  keepFix(f,{tmdb:hit.id,sheet});
  if(active===f&&mode==='fix'){details(f,'[data-a="fix"]');notify('Fiche corrigée · '+f.title)}
 }catch(e){if(mode==='fix')fixNote('TMDB ne répond pas. Réessaie dans un instant.')}
 finally{fixBusy=false}
}
async function fixPosters(){
 const f=active;
 if(fixBusy||!internet.online)return;
 fixBusy=true;fixNote('Recherche des affiches…');
 try{
  const target=await tmdbTarget(f);
  if(!target){fixNote('Film non reconnu par TMDB. Choisis-le d’abord avec la recherche.');return}
  const posters=((await askTMDB('movie/'+target.id+'/images?include_image_language=fr,en,null')).posters||[]).filter(p=>p&&tmdbImage('w185',p.file_path));
  // Les affiches françaises d'abord, puis celles sans texte et les autres, dans l'ordre de TMDB.
  const order=p=>p.iso_639_1==='fr'?0:p.iso_639_1?2:1;
  fixArts=posters.map((p,i)=>({p,i})).sort((a,b)=>order(a.p)-order(b.p)||a.i-b.i).slice(0,12).map(x=>({path:x.p.file_path,tmdb:target.id}));
  if(mode!=='fix'||active!==f)return;
  if(!fixArts.length){fixNote('Aucune autre affiche chez TMDB.');return}
  modal('fixarts','<h1>Choisir l’affiche</h1><div class="fixPosters" data-row>'+fixArts.map((x,i)=>btn('fixart-'+i,'<img alt="" src="'+esc(tmdbImage('w185',x.path))+'">','fixPoster','Affiche '+(i+1))).join('')+'</div>','fixBox fixWide','[data-a="fixart-0"]')
 }catch(e){if(mode==='fix')fixNote('TMDB ne répond pas. Réessaie dans un instant.')}
 finally{fixBusy=false}
}
actions.fix=()=>{
 if(!internet.online)return;
 const named=fileTitles(active.file)[0];
 // Quand la fiche est fausse, le nom du fichier dit le vrai titre.
 fixQuery=named?named.title+(named.year?' '+named.year:''):active.title;fixHits=[];
 fixPanel();
 if(tmdbKey())fixSearch()
};
actions.fixsearch=()=>fixSearch();
actions.fixpick=i=>fixPick(i);
actions.fixarts=()=>fixPosters();
actions.fixart=i=>{
 const f=active,art=fixArts[i];
 if(!art)return;
 keepFix(f,Object.assign({tmdb:art.tmdb},fixOf(f),{art:tmdbImage('w500',art.path)}));
 details(f,'[data-a="fix"]');notify('Affiche remplacée')
};
actions.fixreset=()=>{const f=active;keepFix(f,null);details(f,'[data-a="fix"]');notify('Fiche d’origine rétablie')};
backs.fix=()=>{details(active,'[data-a="fix"]');return true};
backs.fixarts=()=>{fixPanel('','[data-a="fixarts"]');return true};
