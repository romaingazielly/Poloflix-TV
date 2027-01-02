'use strict';
// Compléments d'une fiche : notes IMDb, Rotten Tomatoes et Metacritic, bande-annonce, correction de la fiche.
// Les notes viennent de Wikidata, qui reçoit l'identifiant TMDB ou IMDb du titre, sinon son titre. Cinemeta complète
// celle d'IMDb, que Wikidata n'a presque jamais pour un film récent. Il ne reçoit que l'identifiant IMDb.
// La bande-annonce et la correction demandent la clé TMDB. Sur une fiche et à la une, la bande-annonce
// se charge seule et remplace l'image : un fichier d'AlloCiné gardé sur la Freebox (bandes01.js), sinon YouTube ou
// Vimeo après quelques secondes. Ces sites ne reçoivent que l'identifiant du film ou de la vidéo.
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
async function pressScores(f){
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
// Le numéro TMDB d'un film. À la première ouverture d'un titre de la Freebox, il arrive avec la recherche de sa saga.
async function movieId(f){
 if(f.remote)return f.tmdb;
 const key=sagaKey(f);
 return (fixOf(f)||{}).tmdb||(sagaFilms.get(key)||{}).m||key&&tmdbKey()&&(await lookupSaga(f)).m||0
}
// La note IMDb par Cinemeta. Inutile quand la fiche l'a déjà, impossible sans l'identifiant IMDb du titre.
async function publicScore(f){
 if(ownScore(f)!==undefined)return {};
 let imdb='';
 if(f.remote){await loadRelease(f);if(f.imdb===undefined)throw Error('fiche incomplète');imdb=f.imdb}
 else if(f.serial){await Promise.resolve(loadPreviews(f.serial)).catch(()=>{});imdb=sheetOf(f).imdb}
 else{
  const id=await movieId(f);
  if(id&&tmdbKey())imdb=(await askTMDB('movie/'+Number(id)+'/external_ids')).imdb_id
 }
 const value=(await cinemeta(f.serial?'series':'movie',imdb)).rating;
 return value>0&&value<=10?{imdb:String(value).replace('.',',')}:{}
}
// Une source muette n'efface pas l'autre : ses notes sont redemandées plus tard.
async function askScores(f){
 let failed=0;
 const mute=()=>{failed++;return {}},[press,open]=await Promise.all([pressScores(f).catch(mute),publicScore(f).catch(mute)]);
 if(failed===2)throw Error('notes indisponibles');
 return Object.assign({v:2},press,open,failed?{partial:true}:{})
}
// Une sortie récente change de note : une semaine. Une réponse incomplète attend dix minutes, et celles
// des versions sans Cinemeta (sans « v ») sont relues.
function scoresFresh(f,key){
 const old=scores.facts[key];
 if(!old||old.v!==2)return false;
 return old.partial?Date.now()-old.stamp<600000:scores.fresh(key,hasScore,f.remote?7:45,f.remote?1:7)
}
const hasScore=x=>!!x&&(x.imdb!==undefined||x.rt!==undefined||x.mc!==undefined);
// La fiche garde la place des notes attendues : ses boutons ne bougent pas à leur arrivée.
const scoresAwaited=f=>{const key=extraKey(f);return !!key&&internet.online&&!scoresFresh(f,key)};
// Résout à vrai quand les notes viennent d'arriver : la fiche se redessine.
function loadScores(f){
 const key=extraKey(f);
 if(!key||!internet.online||scoresFresh(f,key))return Promise.resolve(false);
 if(!scores.loads.has(key))scores.loads.set(key,askScores(f).then(found=>{scores.keep(key,found);return true},()=>false).then(done=>{scores.loads.delete(key);return done}));
 return scores.loads.get(key)
}
// La note IMDb de la fiche passe avant celle trouvée en ligne. Celle de TMDB ou de TVmaze n'en tient pas lieu.
const ownScore=f=>!f.remote&&Number(f.rating)>0&&(f.ratingBy||'IMDb')==='IMDb'?String(f.rating).replace('.',','):undefined;
function scoreList(f){
 const s=scores.facts[extraKey(f)]||{},own=ownScore(f),imdb=own===undefined?s.imdb:own;
 return [{key:'imdb',by:'IMDb',value:imdb,of:' / 10'},{key:s.rt<60?'rotten':'rt',by:'Rotten Tomatoes',value:s.rt,of:' %'},{key:'mc',by:'Metacritic',value:s.mc,of:' / 100'}].filter(x=>x.value!==undefined)
}
// Les logos des trois sites, dessinés dans la page : rien à télécharger. Rotten Tomatoes a deux logos, la tomate
// à partir de 60 % et la tache verte en dessous.
const scoreLogo=(box,width,drawing)=>'<svg viewBox="0 0 '+box+'" style="width:'+width+'rem" aria-hidden="true">'+drawing+'</svg>';
const scoreLogos={
 imdb:scoreLogo('575 290',3.1,'<path fill="#f6c700" d="M575 24.91C573.44 12.15 563.97 1.98 551.91 0C499.05 0 76.18 0 23.32 0C10.11 2.17 0 14.16 0 28.61C0 51.84 0 237.64 0 260.86C0 276.86 12.37 289.83 27.64 289.83C79.63 289.83 495.6 289.83 547.59 289.83C561.65 289.83 573.26 278.82 575 264.57C575 216.64 575 48.87 575 24.91Z"/><path d="M69.35 58.24L114.98 58.24L114.98 233.89L69.35 233.89L69.35 58.24ZM201.2 139.15C197.28 112.38 195.1 97.5 194.67 94.53C192.76 80.2 190.94 67.73 189.2 57.09C185.25 57.09 165.54 57.09 130.04 57.09L130.04 232.74L170.01 232.74L170.15 116.76L186.97 232.74L215.44 232.74L231.39 114.18L231.54 232.74L271.38 232.74L271.38 57.09L211.77 57.09L201.2 139.15ZM346.71 93.63C347.21 95.87 347.47 100.95 347.47 108.89C347.47 115.7 347.47 170.18 347.47 176.99C347.47 188.68 346.71 195.84 345.2 198.48C343.68 201.12 339.64 202.43 333.09 202.43C333.09 190.9 333.09 98.66 333.09 87.13C338.06 87.13 341.45 87.66 343.25 88.7C345.05 89.75 346.21 91.39 346.71 93.63ZM367.32 230.95C372.75 229.76 377.31 227.66 381.01 224.67C384.7 221.67 387.29 217.52 388.77 212.21C390.26 206.91 391.14 196.38 391.14 180.63C391.14 174.47 391.14 125.12 391.14 118.95C391.14 102.33 390.49 91.19 389.48 85.53C388.46 79.86 385.93 74.71 381.88 70.09C377.82 65.47 371.9 62.15 364.12 60.13C356.33 58.11 343.63 57.09 321.54 57.09C319.27 57.09 307.93 57.09 287.5 57.09L287.5 232.74L342.78 232.74C355.52 232.34 363.7 231.75 367.32 230.95ZM464.76 204.7C463.92 206.93 460.24 208.06 457.46 208.06C454.74 208.06 452.93 206.98 452.01 204.81C451.09 202.65 450.64 197.72 450.64 190C450.64 185.36 450.64 148.22 450.64 143.58C450.64 135.58 451.04 130.59 451.85 128.6C452.65 126.63 454.41 125.63 457.13 125.63C459.91 125.63 463.64 126.76 464.6 129.03C465.55 131.3 466.03 136.15 466.03 143.58C466.03 146.58 466.03 161.58 466.03 188.59C465.74 197.84 465.32 203.21 464.76 204.7ZM406.68 231.21L447.76 231.21C449.47 224.5 450.41 220.77 450.6 220.02C454.32 224.52 458.41 227.9 462.9 230.14C467.37 232.39 474.06 233.51 479.24 233.51C486.45 233.51 492.67 231.62 497.92 227.83C503.16 224.05 506.5 219.57 507.92 214.42C509.34 209.26 510.05 201.42 510.05 190.88C510.05 185.95 510.05 146.53 510.05 141.6C510.05 131 509.81 124.08 509.34 120.83C508.87 117.58 507.47 114.27 505.14 110.88C502.81 107.49 499.42 104.86 494.98 102.98C490.54 101.1 485.3 100.16 479.26 100.16C474.01 100.16 467.29 101.21 462.81 103.28C458.34 105.35 454.28 108.49 450.64 112.7C450.64 108.89 450.64 89.85 450.64 55.56L406.68 55.56L406.68 231.21Z"/>'),
 rt:scoreLogo('139 142',1.56,'<path fill="#f93208" d="m20.154 40.829c-28.149 27.622-13.657 61.011-5.734 71.931 35.254 41.954 92.792 25.339 111.89-5.9071 4.7608-8.2027 22.554-53.467-23.976-78.009z"/><path fill="#f93208" d="m39.613 39.265 4.7778-8.8607 28.406-5.0384 11.119 9.2082z"/><path fill="#02902e" d="m39.436 8.5696 8.9682-5.2826 6.7569 15.479c3.7925-6.3226 13.79-16.316 24.939-4.6684-4.7281 1.2636-7.5161 3.8553-7.7397 8.4768 15.145-4.1697 31.343 3.2127 33.539 9.0911-10.951-4.314-27.695 10.377-41.771 2.334 0.009 15.045-12.617 16.636-19.902 17.076 2.077-4.996 5.591-9.994 1.474-14.987-7.618 8.171-13.874 10.668-33.17 4.668 4.876-1.679 14.843-11.39 24.448-11.425-6.775-2.467-12.29-2.087-17.814-1.475 2.917-3.961 12.149-15.197 28.625-8.476z"/>'),
 rotten:scoreLogo('145 140',1.62,'<path fill="#0fc755" d="M47.4 35.342c-13.607-7.935-12.32-25.203 2.097-31.88 26.124-6.531 29.117 13.78 22.652 30.412-6.542 24.11 18.095 23.662 19.925 10.067 3.605-18.412 19.394-26.695 31.67-16.359 12.598 12.135 7.074 36.581-17.827 34.187-16.03-1.545-19.552 19.585.839 21.183 32.228 1.915 42.49 22.167 31.04 35.865-15.993 15.15-37.691-4.439-45.512-19.505-6.8-9.307-17.321.11-13.423 6.502 12.983 19.465 2.923 31.229-10.906 30.62-13.37-.85-20.96-9.06-13.214-29.15 3.897-12.481-8.595-15.386-16.57-5.45-11.707 19.61-28.865 13.68-33.976 4.19-3.243-7.621-2.921-25.846 24.119-23.696 16.688 4.137 11.776-12.561-.63-13.633-9.245-.443-30.501-7.304-22.86-24.54 7.34-11.056 24.958-11.768 33.348 6.293 3.037 4.232 8.361 11.042 18.037 5.033 3.51-5.197 1.21-13.9-8.809-20.135z"/>'),
 mc:scoreLogo('88 88',1.6,'<circle fill="#001b36" stroke="#fc0" stroke-width="4.6" cx="44" cy="44" r="41.6"/><path transform="translate(-10 -961) matrix(1.2756629 -1.3487733 1.3685717 1.2634987 -267.04706 1066.0743)" fill="#fff" d="m126.73438,92.087002 5.05859,0 0,2.832031 c 1.80989-2.200501 3.96483-3.30076 6.46484-3.300781 1.32811,2.1e-5 2.48045,.273458 3.45703,.820312 .97655,.546895 1.77733,1.373717 2.40235,2.480469 .91144-1.106752 1.89451-1.933574 2.94922-2.480469 1.05466-0.546854 2.18096-0.820291 3.3789-0.820312 1.52341,2.1e-5 2.81247,.309265 3.86719,.927734 1.05466,.618509 1.84242,1.526711 2.36328,2.724609 .37757,.885434 .56637,2.317724 .56641,4.296875 l 0,13.26172-5.48828,0 0-11.85547 c-3e-5-2.057277-0.18883-3.385401-0.56641-3.984375-0.50784-0.781233-1.28909-1.171858-2.34375-1.171875-0.76825,1.7e-5-1.49091,.234392-2.16797,.703125-0.6771,.468766-1.16538,1.155614-1.46484,2.060547-0.2995,.904961-0.44924,2.333998-0.44922,4.287108 l 0,9.96094-5.48828,0 0-11.36719 c-2e-5-2.018214-0.0977-3.320296-0.29297-3.906248-0.19533-0.585922-0.49806-1.02212-0.9082-1.308594-0.41017-0.286442-0.96681-0.429671-1.66993-0.429688-0.84636,1.7e-5-1.60808,.227882-2.28515,.683594-0.6771,.455745-1.16212,1.113297-1.45508,1.972656-0.29298,.859389-0.43946,2.28517-0.43945,4.27734 l 0,10.07813-5.48828,0z"/>')
};
const scoreBadges=f=>scoreList(f).map(x=>'<span class="scoreBy" role="img" aria-label="'+x.by+' : '+esc(x.value+x.of)+'">'+scoreLogos[x.key]+esc(x.value+(x.of===' %'?x.of:''))+'</span>').join('');
// Sur la page d'une série : au-dessus de son résumé.
function scoreLine(f){
 loadScores(f).then(changed=>{if(changed&&show===f.serial&&$('.epIntro')&&scoreList(f).length)showIntro()});
 return '<div class="scoreLine">'+scoreBadges(f)+'</div>'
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
// Sur la fiche d'un film : la vidéo du fond, en plein écran. Le bouton attend qu'une bande-annonce soit trouvée.
const filmTrailerButton=f=>trailerOf(f)||internet.online&&(fileEntry(f)||{}).t?trailerButton():'';
const withTools=(row,extra)=>!extra?row:row?row.replace(/<\/div>$/,extra+'</div>'):'<div class="watchTools" data-row>'+extra+'</div>';
// Tout en bas de la fiche, sous « À propos » : un dépannage, rarement utile.
const fixRow=f=>{const button=fixButton(f);return button?'<div class="fixRow" data-row>'+button+'</div>':''};
// Sur la page d'une série : avec « Depuis le début », s'il y a lieu.
function seriesTools(f,items){
 loadTrailer(f).then(found=>{if(found&&show===f.serial&&$('.epIntro')&&!$('.epIntro [data-a^="trailer"]'))showIntro()});
 return withTools(continueSeries(items)?watchTools(f,true):'',trailerOf(f)?trailerButton('trailer-'+f.id):'')
}
// Garder la fiche, le défilement et la sélection, même si les commandes
// en ligne disparaissent pendant que l'utilisateur les parcourt.
function refreshWatchTools(){
 const replace=(panel,html,anchor,kind='.watchTools')=>{
  const row=panel.querySelector(kind),focused=row&&row.contains(document.activeElement)&&document.activeElement.dataset.a;
  const main=panel.querySelector(anchor);
  if(row)row.outerHTML=html;
  else if(html)main.insertAdjacentHTML('afterend',html);
  if(focused)focusOn(panel.querySelector('[data-a="'+focused+'"]')||panel.querySelector('.actions button,.epActions button'))
 };
 if(mode==='detail'){
  replace($('.filmPanel'),filmTools(active),'.actions');
  replace($('.filmPanel'),fixRow(active),'.extra','.fixRow');
  const frame=backFrame();
  if(!internet.online||frame&&!backSource(active,frame))stopBackTrailer();
  else if(!frame)planBackTrailer(active);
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
 if(t.site==='fichier')return t.url;
 const web=/^https?:/.test(location.protocol),subs=trailerCaptions(t,f);
 return t.site==='Vimeo'?'https://player.vimeo.com/video/'+t.key+'?autoplay=1&dnt=1&title=0&byline=0&portrait=0'+(subs?'&texttrack='+subs:'')+(back?'&controls=0&muted=1':''):
  'https://www.youtube-nocookie.com/embed/'+t.key+'?autoplay=1&rel=0&iv_load_policy=3&playsinline=1&enablejsapi=1&hl=fr'+(subs?'&cc_lang_pref='+subs+'&cc_load_policy=1':'')+(back?'&controls=0&disablekb=1&fs=0&mute=1':'')+(web?'&origin='+encodeURIComponent(location.origin):'')
}
const trailerSites=/^https:\/\/(www\.youtube-nocookie\.com|www\.youtube\.com|player\.vimeo\.com)$/;
const trailerOrder=(site,play)=>site==='Vimeo'?{method:play?'play':'pause'}:{event:'command',func:play?'playVideo':'pauseVideo',args:[]};
const tellFrame=(frame,message)=>{try{if(frame&&frame.contentWindow)frame.contentWindow.postMessage(JSON.stringify(message),'*')}catch(e){}};

// ——— Bande-annonce en fichier ———
// Le service bandes01.js prend la vidéo chez AlloCiné une seule fois, puis la relit sur le disque de la Freebox.
// Une balise vidéo la joue : rien à garder ouvert pour éviter un nouveau téléchargement, contrairement à YouTube.
// Wikidata fait le lien entre le numéro TMDB du film et celui d'AlloCiné.
const allocineFacts=keptFacts('allocine'),trailerFiles=new Map();
const isFile=frame=>!!frame&&frame.dataset.site==='fichier';
let filesDown=0;
async function allocineId(f){
 const key=extraKey(f);
 if(!allocineFacts.fresh(key,x=>!!x.id,90,3)){
  const id=Number(await movieId(f));
  // Film pas encore reconnu par TMDB : rien à retenir, il le sera peut-être plus tard.
  if(!id)return '';
  const row=(await sparql('?a WHERE{?t wdt:P4947 "'+id+'"; wdt:P1265 ?a}'))[0];
  allocineFacts.keep(key,{id:row&&/^\d{1,12}$/.test(row.a||'')?row.a:''})
 }
 return allocineFacts.facts[key].id
}
// Mêmes préférences que pour YouTube : la VF, ou la version originale, sous-titrée si le profil veut des sous-titres français.
const fileVersions=f=>(trailerVoice(f)||'fr')==='fr'?['vf','vost','vo']:trailerSubs()==='fr'?['vost','vo','vf']:['vo','vost','vf'];
const fileEntry=f=>f.serial?null:trailerFiles.get(trailerKey(f));
// Le fichier est-il encore à chercher ? Une absence vaut dix minutes, une panne du service cinq pour tous les films.
function fileAwaited(f){
 if(!window.poloTrailers||f.serial||!internet.online||Date.now()<filesDown||!trailerKey(f))return false;
 const e=fileEntry(f);
 return !e||!e.done||!e.t&&Date.now()-e.stamp>600000
}
function missingFile(key){trailerFiles.set(key,{t:null,done:true,stamp:Date.now(),load:Promise.resolve()})}
// Se termine quand le fichier est prêt à lire, ou quand il faut se contenter de YouTube.
function loadFile(f){
 if(!fileAwaited(f))return Promise.resolve();
 const key=trailerKey(f),old=trailerFiles.get(key);
 if(old&&!old.done)return old.load;
 const entry={t:null,done:false,stamp:Date.now()};
 const ask=allocineId(f).then(id=>id?window.poloTrailers.film(id,fileVersions(f)):null).then(found=>{
  if(!found)return;
  // Réponse trop tardive : YouTube joue déjà.
  if(entry.done)window.poloTrailers.stop(found.nom);
  else entry.t={site:'fichier',key:found.nom,url:window.poloTrailers.url(found.nom)}
 }).catch(e=>{
  if(!e||e.message!=='service')return;
  if(!e.reason)filesDown=Date.now()+300000;
  // Un autre film a pris la place dans le service : celui-ci n'est pas absent, il sera redemandé.
  else if(e.reason==='remplacee'&&trailerFiles.get(key)===entry)trailerFiles.delete(key)
 });
 entry.load=Promise.race([ask,new Promise(ok=>setTimeout(ok,12000))]).then(()=>{entry.done=true;entry.stamp=Date.now()});
 trailerFiles.set(key,entry);
 return entry.load
}
// Ce que le fond doit jouer maintenant. Rien tant que le fichier est attendu.
function backSource(f,frame){
 // Un lecteur YouTube déjà ouvert garde sa vidéo : le fichier n'est pas recherché pendant qu'il joue.
 if(frame&&!isFile(frame))return trailerOf(f);
 if(fileAwaited(f))return null;
 const e=fileEntry(f);
 return internet.online&&e&&e.t||trailerOf(f)
}
// Un fichier prêt mais jamais joué est redemandé au prochain passage : le service ne garde que le film à l'écran.
function forgetFiles(){
 const used=[heroFrame(),backFrame()].filter(isFile).map(x=>x.dataset.file);
 for(const [key,e] of trailerFiles)if(e.t&&!used.includes(key))trailerFiles.delete(key)
}
function filePlayer(t,f){
 const video=document.createElement('video'),key=trailerKey(f);
 const live=run=>()=>{if(video.dataset.file)run()};
 const fail=()=>{
  // Illisible ou trop lent : YouTube prend la place, sans redemander ce fichier tout de suite.
  dropBackPlayer(video);missingFile(key);
  if(mode==='detail'&&active===f)planBackTrailer(f)
 };
 video.dataset.file=key;video.muted=true;video.autoplay=true;video.preload='auto';video.setAttribute('playsinline','');
 for(const [name,state] of [['playing','play'],['pause','pause'],['waiting','buffer'],['ended','end']])video.addEventListener(name,live(()=>playerState(video,state)));
 video.addEventListener('error',live(fail));
 video.addEventListener('loadedmetadata',live(()=>{if(video.videoWidth)video.refit();else fail()}));
 video.ask=setInterval(()=>{
  if(video.dataset.state||!video.dataset.file){clearInterval(video.ask);return}
  if(++video.tries>24)fail()
 },500);
 video.tries=0;
 return video
}

// ——— Bande-annonce en fond : fiche d'un titre et titre à la une ———
// Le lecteur se charge presque aussitôt, caché et sans le son : YouTube garde ses commandes à l'écran
// pendant les quatre premières secondes de chaque lecture, et un retour au début les ramènerait.
// La vidéo remplace ensuite l'image par un fondu, le son arrivant avec elle. Elle se met en pause
// quand son emplacement quitte l'écran. En pause ou à la fin, l'image revient.
// Un fichier n'a ni commandes ni publicité : il se montre dès qu'il joue.
const backTrailerDelay=500,backTrailerReveal=4200,fileReveal=300;
const trailerVolume=(frame,v)=>isFile(frame)?frame.volume=v/100:tellFrame(frame,frame.dataset.site==='Vimeo'?{method:'setVolume',value:v/100}:{event:'command',func:'setVolume',args:[v]});
// Avant tout appui sur une touche, le navigateur arrêterait une vidéo qui prend le son : elle reste muette.
const silentPage=()=>!!navigator.userActivation&&!navigator.userActivation.hasBeenActive;
const trailerMute=(frame,on)=>isFile(frame)?frame.muted=on||silentPage():tellFrame(frame,frame.dataset.site==='Vimeo'?{method:'setMuted',value:on}:{event:'command',func:on?'mute':'unMute',args:[]});
// Le son est coupé avant une pause : la reprise se fait cachée et en silence, comme le premier départ.
// En plein écran, la pause garde l'image à l'écran : le son n'y est pas coupé.
function orderBackPlayer(frame,play){
 if(!play&&!fullView)trailerMute(frame,true);
 if(isFile(frame)){
  if(!play)frame.pause();
  else{const started=frame.play();if(started)started.catch(()=>{})}
  return
 }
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
 frame.fade=setInterval(()=>{trailerVolume(frame,++step*20);if(step>=5)clearInterval(frame.fade)},140);
 showFullBar()
}
// Un lecteur sans commandes dans « holder », sur une place de « place » pixels de large à droite.
// spot.shown() : l'emplacement est-il à l'écran ? spot.reveal(oui) : montrer la vidéo ou l'image. spot.ended() : fin.
function sizeBackPlayer(frame,place,room){
 // La vidéo couvre la place sans se déformer, assez agrandie pour que les bandes noires
 // d'un film en 2,39:1 sortent du cadre, en haut comme en bas.
 // Un fichier déjà au format large n'a pas de bandes : il remplit la place sans être agrandi davantage.
 const ratio=isFile(frame)&&frame.videoWidth?frame.videoWidth/frame.videoHeight:16/9;
 const height=Math.ceil(Math.max(place/ratio,room*(ratio>1.9?1:1.36))),width=Math.ceil(height*ratio);
 frame.refit=()=>sizeBackPlayer(frame,place,room);
 frame.style.cssText='width:'+width+'px;height:'+height+'px;margin-top:'+(-height/2)+'px;right:'+Math.round((place-width)/2)+'px'
}
function backPlayer(holder,t,f,place,room,spot){
 if(t.site==='fichier'){
  const video=filePlayer(t,f);
  video.dataset.site=t.site;video.title='Bande-annonce';video.tabIndex=-1;video.spot=spot;
  sizeBackPlayer(video,place,room);holder.append(video);video.src=t.url;
  return video
 }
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
 if(isFile(frame)){
  // Une vidéo retirée de la page continuerait à jouer : vider sa source rend aussi le décodeur de la TV.
  const key=frame.dataset.file,e=trailerFiles.get(key);
  delete frame.dataset.file;
  if(e&&e.t){window.poloTrailers.stop(e.t.key);trailerFiles.delete(key)}
  frame.pause();frame.removeAttribute('src');frame.load()
 }
 if(frame.layer)frame.layer.remove();else frame.remove();
 showFullBar()
}
// Pause quand l'emplacement quitte l'écran, reprise à son retour.
function placeBackPlayer(frame,shown){
 if((frame.dataset.away==='1')===shown){frame.dataset.away=shown?'':'1';orderBackPlayer(frame,shown)}
 if(!shown)hideBackPlayer(frame)
}
const backFrame=()=>$('.filmBg iframe,#detailTrailer iframe,#detailTrailer video'),heroFrame=()=>$('#heroTrailer iframe,#heroTrailer video');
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
 if(data.event==='onError'||data.event==='error')playerState(frame,'error');
 else if(state===0||data.event==='ended'||data.event==='finish')playerState(frame,'end');
 else if(state===3||data.event==='bufferstart')playerState(frame,'buffer');
 else if(state===1||data.event==='play'||data.event==='playing'||data.event==='bufferend'&&frame.dataset.state==='buffer')playerState(frame,'play');
 else if(state===2||data.event==='pause')playerState(frame,'pause')
});
// Les changements d'état, annoncés par YouTube, Vimeo ou la balise vidéo.
function playerState(frame,state){
 if(state==='error'){frame.spot.ended();return}
 if(state==='end'){frame.spot.ended(true);return}
 if(state==='buffer'){
  if(frame.dataset.state==='buffer')return;
  frame.dataset.state='buffer';clearTimeout(frame.show);
  // Ne pas alterner image et vidéo sur chaque petite interruption de débit.
  frame.stall=setTimeout(()=>{
   if(frame.isConnected&&frame.dataset.state==='buffer'&&!fullView){trailerMute(frame,true);hideBackPlayer(frame)}
  },1500);
  return
 }
 if(state==='play'){
  clearTimeout(frame.stall);
  const already=frame.dataset.state==='play';
  frame.dataset.state='play';
  // Démarrée pendant que son emplacement est hors de l'écran : en pause jusqu'à son retour.
  if(!frame.spot.shown()){frame.dataset.away='1';orderBackPlayer(frame,false)}
  else if(!already&&!frame.visible){
   clearTimeout(frame.show);
   frame.show=setTimeout(()=>{if(frame.isConnected&&frame.dataset.state==='play'&&frame.spot.shown())revealBackPlayer(frame)},fullView?0:isFile(frame)?fileReveal:backTrailerReveal)
  }
 }else if(state==='pause'){frame.dataset.state='pause';if(!fullView)hideBackPlayer(frame)}
 showFullBar()
}

// Déplacer une iframe dans le DOM relance la page YouTube/Vimeo, même sans réécrire
// son adresse. Seul le calque change de place. Un second lecteur, en pause, permet
// de revenir sur la sortie précédente sans immobiliser un décodeur par affiche.
const parkedPlayers=[];
function releaseId(f){
 const source=offerFilm(f);
 return source.remote&&releases.has(source.tmdb)?source.tmdb:0
}
function matchesPlayer(frame,f,t){
 if(isFile(frame))return !!t&&frame.src===t.url;
 return !!(frame&&frame.release&&t&&frame.release===releaseId(f)&&frame.src===trailerSrc(t,f,true))
}
function retirePlayer(frame,finished=false){
 if(!frame)return;
 // Un fichier n'est jamais gardé ouvert : il revient du disque en un instant.
 if(isFile(frame)||!frame.release||!internet.online||!tmdbKey()||!releases.has(frame.release)||!finished&&!['play','pause'].includes(frame.dataset.state)){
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
const headShown=()=>{const panel=$('.filmPanel');return !!fullView||!!panel&&panel.scrollTop<panel.clientHeight*.25};
function stopBackTrailer(done,finished){
 clearTimeout(backTrailerWait);backTrailerWait=0;
 if(fullView){closeFullTrailer();if(done&&!finished)notify('Bande-annonce indisponible pour le moment')}
 const frame=backFrame();
 if(!frame)return;
 const bg=$('.filmBg');
 if(finished)retirePlayer(frame,true);else dropBackPlayer(frame);
 if(done&&bg)bg.dataset.done='1';
 if(done&&frame.release&&heroNow&&frame.release===releaseId(heroNow))heroTrailer.done=heroNow.id
}
function playDetailTrailer(f,t,frame){
 const head=$('.filmHead');
 addFilmTool(filmTrailerButton(f));
 let bg=$('.filmBg');
 if(!bg){head.insertAdjacentHTML('afterbegin','<div class="filmBg"></div>');bg=$('.filmBg')}
 if(bg.dataset.done)return;
 const spot={shown:headShown,reveal:on=>bg.classList.toggle('playing',on),ended:finished=>stopBackTrailer(true,finished)};
 if(releaseId(f)||t.site==='fichier')layerPlayer(f,t,spot,true,frame);
 else backPlayer(bg,t,f,head.clientWidth*.81,head.clientHeight,spot)
}
function planBackTrailer(f,delay=backTrailerDelay){
 clearTimeout(backTrailerWait);
 const here=()=>mode==='detail'&&active===f&&headShown()&&!backFrame();
 backTrailerWait=setTimeout(async()=>{
  backTrailerWait=0;
  if(here())await loadFile(f);
  const t=backSource(f),head=$('.filmHead');
  // Ni fichier ni vidéo en ligne : ne pas rester sur un écran noir.
  if(!t&&fullView&&!backFrame()&&!backTrailerWait){stopBackTrailer(true);return}
  if(!t||mode!=='detail'||active!==f||!head||!headShown()||backFrame())return;
  playDetailTrailer(f,t)
 },delay)
}
// Appelée à l'ouverture d'une fiche.
function backTrailer(f){
 const panel=$('.filmPanel');
 const frame=heroFrame()||backFrame(),t=backSource(f,frame);
 if(matchesPlayer(frame,f,t))playDetailTrailer(f,t,frame);
 else{retirePlayer(frame);forgetFiles();planBackTrailer(f)}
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
 closeFullTrailer();
 clearTimeout(backTrailerWait);backTrailerWait=0;
 // Un film commence : la vidéo à la une rend le décodeur de la TV, qui n'en a souvent qu'un.
 if(mode==='video'&&isFile(heroFrame()))stopHeroTrailer();
 const frame=backFrame();
 if(!frame)return;
 const f=heroTitle(),t=f&&backSource(f,frame);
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
  retirePlayer(heroFrame());forgetFiles();
  if(f&&window.poloTrailers&&now>=filesDown)window.poloTrailers.prepare().catch(()=>{});
  if(id&&id!==heroTrailer.done)heroTrailer.done=0;
  heroTrailer.id=id;heroTrailer.since=now;
  if(f)loadTrailer(f);
  return
 }
 if(!f)return;
 const frame=heroFrame(),t=backSource(f,frame);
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
 if(fileAwaited(f)){if(heroTrailer.done!==id&&now-heroTrailer.since>=backTrailerDelay)loadFile(f);return}
 if(!t||!hero||heroTrailer.done===id||now-heroTrailer.since<backTrailerDelay)return;
 playHeroTrailer(f,t)
}
setInterval(followHero,400);

// ——— Bande-annonce en plein écran, depuis la fiche ———
// Le lecteur du fond s'agrandit sur place (cinema.css) : ni déplacé ni rechargé, il continue là où il en est.
// La fiche reste ouverte dessous, et Retour y ramène sans interrompre la vidéo. S'il n'y a pas de lecteur
// (vidéo finie, arrêtée ou pas encore partie), il démarre ici.
let fullView=null,fullBarWait=0;
function openFullTrailer(f){
 if(fullView||mode!=='detail'||!internet.online)return;
 fullView=document.createElement('div');fullView.id='trailerView';
 fullView.setAttribute('role','dialog');fullView.setAttribute('aria-modal','true');fullView.setAttribute('aria-label','Bande-annonce de '+f.title);
 fullView.innerHTML='<div class="trailerBar" data-row>'+btn('close',icon('prev')+'Retour')+btn('trailerplay','Pause','btn primary')+'<span role="status"></span></div>';
 fullView.addEventListener('pointermove',showFullBar);
 document.body.append(fullView);
 fullView.querySelector('.primary').focus({preventScroll:true});
 document.documentElement.classList.add('trailerFull');
 const frame=backFrame(),bg=$('.filmBg');
 if(bg)delete bg.dataset.done;
 if(!frame)planBackTrailer(f,0);
 else if(frame.dataset.state==='pause'){frame.dataset.away='';orderBackPlayer(frame,true)}
 // Encore cachée derrière l'image : la montrer tout de suite, sans revenir au début.
 else if(frame.dataset.state==='play'&&!frame.visible){clearTimeout(frame.show);revealBackPlayer(frame)}
 showFullBar()
}
function closeFullTrailer(){
 if(!fullView)return;
 clearTimeout(fullBarWait);fullView.remove();fullView=null;
 document.documentElement.classList.remove('trailerFull');
 const frame=backFrame();
 // Quittée en pause : sur la fiche, l'image revient.
 if(frame&&frame.dataset.state==='pause'){trailerMute(frame,true);hideBackPlayer(frame)}
 if(mode==='detail')focusOn($('.filmPanel [data-a="trailer"]')||$('.filmPanel .actions button'))
}
function toggleFullTrailer(play){
 const frame=backFrame(),state=frame&&frame.dataset.state;
 if(state)orderBackPlayer(frame,play===undefined?state==='pause':play)
}
// Les commandes s'effacent après trois secondes de lecture. Une touche ou la souris les ramène.
function showFullBar(){
 if(!fullView)return;
 const frame=backFrame(),button=fullView.querySelector('.primary'),paused=!!frame&&frame.dataset.state==='pause',ready=!!frame&&!!frame.visible;
 button.textContent=paused?'Lecture':'Pause';
 fullView.querySelector('[role="status"]').textContent=ready?'':'Chargement…';
 fullView.classList.remove('quiet');
 clearTimeout(fullBarWait);
 if(ready&&!paused)fullBarWait=setTimeout(()=>{fullView.classList.add('quiet');button.focus({preventScroll:true})},3000)
}
function fullTrailerKeys(e){
 const k=e.keyCode;
 // Retour suit son chemin habituel (back). OK actionne le bouton choisi.
 if([10009,27,8].includes(k))return;
 e.stopImmediatePropagation();
 if(k!==13)e.preventDefault();
 if(k===413){closeFullTrailer();return}
 if([415,19,10252].includes(k))toggleFullTrailer(k===10252?undefined:k===415);
 if(k===37||k===39)fullView.querySelector(k===37?'[data-a="close"]':'.primary').focus({preventScroll:true});
 document.body.classList.add('keys');
 showFullBar()
}
backs.detail=()=>{if(!fullView)return false;closeFullTrailer();return true};

// ——— Bande-annonce d'une série, depuis sa page ———
let trailerSite='';
function openTrailer(f){
 const t=f&&trailerOf(f);
 if(!t||!internet.online)return;
 const name=f.serial?seriesName(f):f.title,src=trailerSrc(t,f);
 trailerSite=t.site;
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
 if(fullView){fullTrailerKeys(e);return}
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
// Le bouton d'une série porte le numéro de son titre, celui d'une fiche ouvre la vidéo du fond.
actions.trailer=i=>{if(i)openTrailer(by(i));else openFullTrailer(active)};
actions.trailerplay=()=>{if(fullView)toggleFullTrailer();else toggleTrailer()};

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
  if(active===f&&mode==='fix'){details(f);notify('Fiche corrigée · '+f.title)}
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
actions.fixreset=()=>{const f=active;keepFix(f,null);details(f);notify('Fiche d’origine rétablie')};
backs.fix=()=>{details(active,'[data-a="fix"]');return true};
backs.fixarts=()=>{fixPanel('','[data-a="fixarts"]');return true};
