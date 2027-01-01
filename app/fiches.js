'use strict';
// Jaquette, résumé, genres et équipe des vidéos arrivées sans fiche. Sources : TMDB avec une clé,
// sinon Wikidata, Cinemeta et Wikipédia. Seuls le titre et l'année lus dans le nom du fichier sont
// envoyés. Les fiches restent dans la TV, à part du catalogue pour survivre à un nouvel import.
const sheetless=f=>!f.art&&!f.people.length&&!f.cast&&!f.director&&(!f.story||f.story===f.file);
const needsSheet=f=>!!f.online||sheetless(f);
const cinemetaHost='https://v3-cinemeta.strem.io/meta/';
const webImage=url=>/^https:\/\/[\w.-]+\/[^\s"'<>]+$/.test(url||'')?url:'';
const spokenName=code=>{try{const name=new Intl.DisplayNames(['fr'],{type:'language'}).of(code==='cn'?'yue':code);return name&&name!==code?name:''}catch(e){return ''}};

// Noms de genres de TVmaze, Cinemeta et TMDB ramenés à ceux du catalogue.
const frenchGenres={actionadventure:['Action','Aventure'],warpolitics:['Guerre'],adventure:['Aventure'],comedy:['Comédie'],drama:['Drame'],
 horror:['Horreur'],mystery:['Mystère'],fantasy:['Fantastique'],family:['Familial'],history:['Histoire'],war:['Guerre'],biography:['Biographie'],
 music:['Musique'],musical:['Musique'],documentary:['Documentaire'],animation:['Animation'],anime:['Animation'],children:['Familial'],kids:['Familial'],
 supernatural:['Fantastique'],espionage:['Thriller'],sport:['Sport'],sports:['Sport'],medical:['Drame'],legal:['Drame']};
const sheetGenres=list=>cleanGenres(list.flatMap(g=>frenchGenres[norm(g)]||[g]).map(localGenre));

// Titre et année lus dans le nom du fichier, du plus probable au moins probable.
const releaseTags=/[ ([]+(?:1080[pi]|720p|2160p|480p|576p|4k|uhd|multi|vostfr|vost|truefrench|vff|vfq|vfi|vf2|web-?dl|web-?rip|blu-?ray|bd-?rip|br-?rip|dvd-?rip|dvd|hd-?tv|hd-?light|hd-?rip|remux|x26[45]|h ?26[45]|hevc|xvid|divx|10bits?|hdr(?:10)?|dts|ac3|aac)(?=$|[ \])\-+]).*$/i;
const editionTags=/[ ([\-]+(?:french|vf|vo|version longue|extended(?: cut)?|unrated|remastered|proper|repack|director s cut|integrale?)[ )\]]*$/i;
function fileTitles(name){
 const base=String(name||'').replace(/\.[a-z0-9]{2,4}$/i,'').replace(/[._]+/g,' ').replace(/^\s*[[(][^\])]*[\])]\s*/,'').replace(/\s+/g,' ').trim();
 // Noms donnés par un téléphone ou une caméra.
 if(!base||/^(?:vid(?:eo)?|img|mvi|mov|dsc[nf]?|gopr|g[hx]\d+|pxl|dji|screen ?recording|whatsapp)[ \-]*\d/i.test(base)||/^[\d \-]{6,}$/.test(base))return [];
 const tidy=s=>{let t=s.replace(releaseTags,''),u;while((u=t.replace(editionTags,''))!==t&&u.trim())t=u;return t.replace(/[\s([\-–]+$/,'').trim()};
 const out=[],add=(title,year)=>{if(norm(title)&&!out.some(x=>x.year===year&&norm(x.title)===norm(title)))out.push({title,year})};
 const limit=new Date().getFullYear()+1,mark=/(^|[ ([])((?:19|20)\d\d)(?=$|[ )\]])/g;
 let found=null,m;
 while(m=mark.exec(base))if(m.index>0&&Number(m[2])<=limit)found=m;
 if(found)add(tidy(base.slice(0,found.index)),Number(found[2]));
 // « Wonder Woman 1984 » : l'année peut appartenir au titre.
 add(tidy(base),0);
 return out
}
const movieKey=t=>'f:'+norm(t.title)+':'+t.year;
const sheetKey=f=>{if(f.serial)return 's:'+f.serial;const t=fileTitles(f.file)[0];return t?movieKey(t):''};

// Mieux vaut aucune fiche que celle d'un autre film. « list » : {id, titles, year, votes, minutes}.
// Avec une année, elle doit correspondre. Sans année, le titre doit être exact et la durée du fichier
// départage les homonymes ; à défaut, seul un film nettement plus connu que les autres est retenu.
async function chooseMovie(list,{title,year},seconds,minutesOf){
 const exact=x=>x.titles.some(t=>norm(bareTitle(t))===norm(title));
 if(year){
  const near=x=>x.year&&Math.abs(x.year-year)<=1;
  const same=list.filter(x=>exact(x)&&near(x)).sort((a,b)=>Math.abs(a.year-year)-Math.abs(b.year-year)||b.votes-a.votes)[0];
  return same||(list[0]&&list[0].year===year?list[0]:null)
 }
 const pool=list.filter(exact).sort((a,b)=>b.votes-a.votes).slice(0,4);
 if(!pool.length)return null;
 if(seconds>0){
  const close=[];
  for(const x of pool){
   const minutes=x.minutes===undefined?await minutesOf(x):x.minutes,gap=minutes?Math.abs(minutes-seconds/60):null;
   close.push({x,gap,ok:gap!==null&&gap<=Math.max(6,minutes*.08)})
  }
  const best=close.filter(c=>c.ok);
  if(best.length)return best[0].x;
  // Une version longue s'écarte de la durée annoncée, un film sans rapport bien plus.
  if(pool.length===1&&(close[0].gap===null||close[0].gap<=seconds/60*.3))return pool[0];
  return null
 }
 return pool.length===1||pool[0].votes>=5*Math.max(1,pool[1].votes)?pool[0]:null
}
const yearOf=date=>Number(String(date||'').slice(0,4))||0;

async function tmdbMovie(wanted,seconds){
 const details=new Map(),path='search/movie?query='+encodeURIComponent(wanted.title);
 const detail=id=>{if(!details.has(id))details.set(id,askTMDB('movie/'+Number(id)+'?append_to_response=credits'));return details.get(id)};
 const search=async query=>(await askTMDB(query)).results.map(x=>({id:x.id,titles:[x.title,x.original_title].filter(Boolean),year:yearOf(x.release_date),votes:x.vote_count||0}));
 const pick=async query=>chooseMovie(await search(query),wanted,seconds,async x=>(await detail(x.id)).runtime||0);
 const hit=wanted.year&&await pick(path+'&year='+wanted.year)||await pick(path);
 return hit?tmdbSheet(await detail(hit.id)):null
}
// La fiche d'un film d'après la réponse de TMDB à « movie/<id>?append_to_response=credits ».
async function tmdbSheet(x){
 const {cast=[],crew=[]}=x.credits||{};
 const person=(p,category,role)=>({name:String(p.name||''),role:role||makerRoles[category],category,photo:tmdbImage('w185',p.profile_path),tmdb:Number(p.id)});
 const countries=x.origin_country&&x.origin_country.length?x.origin_country:(x.production_countries||[]).map(c=>c.iso_3166_1);
 const sheet={title:x.title||'',original:x.original_title||'',year:yearOf(x.release_date),min:x.runtime||0,story:String(x.overview||'').trim(),
  art:tmdbImage('w500',x.poster_path),backdrop:tmdbImage('w1280',x.backdrop_path),genres:(x.genres||[]).map(g=>g.name),
  country:countries.map(countryName).filter(Boolean).join(', '),language:spokenName(x.original_language),rating:Math.round((x.vote_average||0)*10)/10,ratingBy:'TMDB',
  people:crew.filter(p=>p.job==='Director').map(p=>person(p,'director'))
   .concat(crew.filter(p=>['Screenplay','Writer','Story'].includes(p.job)).slice(0,4).map(p=>person(p,'writer')),cast.slice(0,15).map(p=>person(p,'cast',p.character)))};
 if(!sheet.story)try{sheet.story=(await wikiStory(x.imdb_id||'')||{}).story||''}catch(e){sheet.partial=true}
 return sheet
}

// Affiche, image de fond, note IMDb et distribution, à partir de l'identifiant IMDb.
async function cinemeta(kind,imdb){
 if(!/^tt\d+$/.test(imdb||''))return {};
 const x=(await askJSON(cinemetaHost+kind+'/'+imdb+'.json')).meta||{},names=v=>Array.isArray(v)?v.filter(n=>typeof n==='string'&&n):[];
 return {art:webImage(x.poster).replace('/poster/small/','/poster/medium/'),backdrop:webImage(x.background),genres:names(x.genres||x.genre),cast:names(x.cast),director:names(x.director),writer:names(x.writer),
  rating:Number(x.imdbRating)||0}
}
const filmKinds=['Q11424','Q29168811','Q202866','Q506240','Q93204','Q24862','Q229390','Q20650540'];
async function wikidataMovie(wanted,seconds){
 const search='inlabel:"'+wanted.title.replace(/["\\:|]/g,' ')+'" haswbstatement:'+filmKinds.map(k=>'P31='+k).join('|'),found=new Map();
 for(const row of await sparql('?t ?rank ?l ?lang ?d ?min ?imdb ?links WHERE{hint:Query hint:optimizer "None". SERVICE wikibase:mwapi{bd:serviceParam wikibase:endpoint "www.wikidata.org";wikibase:api "Search";mwapi:srsearch '+
  JSON.stringify(search)+';mwapi:srlimit "20";wikibase:limit "20". ?t wikibase:apiOutputItem mwapi:title. ?rank wikibase:apiOrdinal true} ?t wikibase:sitelinks ?links. '+
  '{?t rdfs:label ?l. BIND(LANG(?l) AS ?lang) FILTER(?lang IN ("fr","en","mul"))} UNION {?t wdt:P1476 ?l. BIND("titre" AS ?lang)} UNION {?t skos:altLabel ?l. BIND("autre" AS ?lang) FILTER(LANG(?l) IN ("fr","en"))} '+
  'OPTIONAL{?t wdt:P577 ?d} OPTIONAL{?t wdt:P2047 ?min} OPTIONAL{?t wdt:P345 ?imdb}}')){
  const x=found.get(row.t)||{id:row.t,titles:[],year:0,minutes:0,votes:Number(row.links)||0,rank:Number(row.rank)||0,imdb:row.imdb||'',names:{}},year=yearOf(row.d);
  if(!x.titles.includes(row.l))x.titles.push(row.l);
  if(!x.names[row.lang])x.names[row.lang]=row.l;
  // Première sortie : les dates suivantes sont celles des autres pays.
  if(year&&(!x.year||year<x.year))x.year=year;
  if(Number(row.min))x.minutes=Number(row.min);
  found.set(row.t,x)
 }
 const hit=await chooseMovie(Array.from(found.values()).sort((a,b)=>a.rank-b.rank),wanted,seconds);
 if(!hit)return null;
 let partial=false;
 const optional=(work,other)=>work.catch(()=>{partial=true;return other});
 const facts=await sparql('?c ?o WHERE{{wd:'+hit.id+' wdt:P495/rdfs:label ?c FILTER(LANG(?c)="fr")} UNION {wd:'+hit.id+' wdt:P364/rdfs:label ?o FILTER(LANG(?o)="fr")}}');
 const more=await optional(cinemeta('movie',hit.imdb),{}),wiki=await optional(wikiStory(hit.imdb),null)||{};
 let people=(more.director||[]).map(name=>({name,role:makerRoles.director,category:'director',photo:''}))
  .concat((more.writer||[]).slice(0,4).map(name=>({name,role:makerRoles.writer,category:'writer',photo:''})),(more.cast||[]).map(name=>castMember(name,'','')));
 if(!people.length)people=(await optional(workTeam('VALUES ?t {wd:'+hit.id+'}'),[])).filter(p=>p.category!=='creator').slice(0,20).map(p=>({name:p.name,role:p.role,category:p.category,photo:''}));
 const list=k=>Array.from(new Set(facts.map(r=>r[k]).filter(Boolean))),names=hit.names,country=list('c'),spoken=list('o');
 // Wikidata ne dit pas laquelle de plusieurs langues domine. Le lecteur s'en sert pour la version originale.
 const language=spoken.length<2?spoken[0]||'':spoken.includes('anglais')&&country.some(c=>/États-Unis|Royaume-Uni/.test(c))?'anglais':'';
 return {title:names.fr||names.mul||names.en||names.titre||wanted.title,original:names.titre||'',year:hit.year,min:Math.round(hit.minutes),story:wiki.story||'',wiki:wiki.wiki||'',
  art:more.art||'',backdrop:more.backdrop||'',genres:more.genres||[],country:country.join(', '),language,rating:more.rating||0,ratingBy:'IMDb',people,partial}
}
async function movieSheet(f){
 const seconds=Number(f.measured||f.mediaSeconds)||0,wanted=fileTitles(f.file);
 // Sans année, une vidéo courte est sans doute personnelle : son nom ne quitte pas la TV.
 if(!wanted.length||!wanted[0].year&&seconds>0&&seconds<2400)return null;
 const sources=tmdbKey()?[tmdbMovie,wikidataMovie]:[wikidataMovie];
 let failed=null;
 for(const source of sources)try{
  for(const w of wanted){
   const sheet=await source(w,seconds);
   // TMDB muet : la fiche de secours est relue le lendemain.
   if(sheet)return failed?Object.assign(sheet,{partial:true}):sheet
  }
 }catch(e){if(source===sources[0])failed=e}
 if(failed)throw failed;
 return null
}
async function serialSheet(f){
 await loadPreviews(f.serial);
 // Sans mémoire de chargement, TVmaze et TMDB n'ont pas répondu.
 if(!previewLoads.has(f.serial))throw Error('réseau');
 const x=sheets.get(f.serial);
 // Épisodes reconnus mais fiche de la série non reçue.
 if(!x&&Object.keys(previews.get(f.serial)||{}).length)throw Error('réseau');
 return x&&(x.art||x.genres)?{title:'',original:'',year:x.year||0,min:0,story:x.story||'',art:x.art||'',backdrop:x.backdrop||'',genres:x.genres||[],country:x.country||'',
  language:x.language||'',rating:x.rating||0,ratingBy:x.ratingBy||'',people:x.people||[],partial:!x.art||x.partial}:null
}

let webSheets={};
// Fiche ou affiche choisie à la main depuis « Corriger la fiche » : elle prime sur le catalogue et sur
// la recherche automatique. Elle est gardée avec les fiches, sous le nom du fichier.
const fixOf=f=>!f.serial&&!f.remote&&f.file&&webSheets['fix:'+f.file]||null;
const fixedFields=['title','original','min','story','wikiUrl','online','art','backdrop','country','language','rating','ratingBy','year','people','cast','director','writers','genres'];
function applyFix(f){
 const fix=fixOf(f);
 if(!fix)return false;
 // Les valeurs du catalogue sont gardées pour revenir à la fiche d'origine. Un nouvel import les remplace.
 if(!f.unfixed||f.art!==f.fixedArt){f.unfixed={};for(const k of fixedFields)f.unfixed[k]=f[k]}
 Object.assign(f,f.unfixed);
 if(fix.sheet)applySheet(f,fix.sheet);
 if(fix.art)f.art=fix.art;
 f.online=f.unfixed.online;f.fixedArt=f.art;
 return true
}
function dropFix(f){
 delete webSheets['fix:'+f.file];
 if(f.unfixed){Object.assign(f,f.unfixed);delete f.unfixed;delete f.fixedArt}
}
function applySheet(f,sheet){
 const names=kind=>sheet.people.filter(p=>p.category===kind).map(p=>p.name).join(', ');
 // Le nom d'une série vient du fichier : il relie ses épisodes entre eux.
 if(!f.serial){if(sheet.title)f.title=sheet.title;f.original=sheet.original;f.min=sheet.min;f.story=sheet.story;f.wikiUrl=sheet.wiki||''}
 f.online=true;
 for(const k of ['art','backdrop','country','language','rating','ratingBy'])f[k]=sheet[k];
 f.year=sheet.year||f.year;f.people=sheet.people;f.cast=names('cast');f.director=names('director');f.writers=names('writer');
 f.genres=cleanGenres([...sheetGenres(sheet.genres),...originGenres(f)])
}
// Un nouvel épisode reprend la fiche des épisodes déjà renseignés de sa série.
function copySheet(f,from){
 for(const k of ['art','backdrop','country','language','rating','ratingBy','year','people','cast','director','writers','original','story'])if(from[k])f[k]=from[k];
 f.online=true;f.genres=from.genres.slice()
}
// Applique les fiches déjà trouvées. Renvoie les vidéos modifiées.
function applySheets(items=films){
 const known=new Map(),done=[];
 for(const f of films)if(f.serial&&!needsSheet(f)&&(!known.has(f.serial)||!known.get(f.serial).art&&f.art))known.set(f.serial,f);
 for(const f of items){
  if(applyFix(f)){done.push(f);continue}
  if(!needsSheet(f))continue;
  const from=known.get(f.serial),saved=!from&&webSheets[sheetKey(f)];
  if(from)copySheet(f,from);
  else if(saved&&saved.sheet)applySheet(f,saved.sheet);
  else continue;
  done.push(f)
 }
 return done
}
// Une fiche trouvée est gardée. Incomplète, elle est relue le lendemain ; introuvable, une semaine après.
function sheetExpired(saved){
 if(!saved||!!tmdbKey()&&!saved.tmdb)return true;
 const age=Date.now()-saved.stamp;
 return age<0||(saved.sheet?!!saved.sheet.partial&&age>dayMs:age>7*dayMs)
}
let completing=null;
function completeSheets(){
 if(!internet.online)return Promise.resolve();
 if(!completing)completing=fillSheets().catch(()=>{}).then(()=>{completing=null;activity(false)});
 return completing
}
async function fillSheets(){
 const wait=ms=>new Promise(ok=>setTimeout(ok,ms)),jobs=new Map(),done=[];
 for(const f of films)if(f.serial&&!needsSheet(f))jobs.set('s:'+f.serial,null);
 for(const f of films){const key=needsSheet(f)&&sheetKey(f);if(key&&!jobs.has(key))jobs.set(key,sheetExpired(webSheets[key])?f:null)}
 const queue=Array.from(jobs).filter(x=>x[1]);
 let failures=0,found=[];
 const flush=async()=>{
  if(!found.length)return;
  const keys=new Set(found);found=[];
  await window.PoloRecord('fiches',webSheets).catch(()=>{});
  const changed=applySheets(films.filter(f=>needsSheet(f)&&keys.has(sheetKey(f))));
  if(changed.length)updateMedia(changed);
  done.push(...uniqueShows(changed))
 };
 if(queue.length)activity(true);
 for(const [key,f] of queue){
  // La lecture garde tout le réseau et le processeur de la TV.
  while(internet.online&&mode==='video')await wait(5000);
  if(!internet.online)break;
  const hasKey=!!tmdbKey(),old=webSheets[key];
  try{
   const sheet=f.serial?await serialSheet(f):await movieSheet(f);
   if(!internet.online)break;
   webSheets[key]={stamp:Date.now(),tmdb:hasKey,sheet:sheet||old&&old.sheet||null};
   found.push(key);failures=0
  }catch(e){if(!internet.online||++failures>2)break}
  if(found.length>11)await flush();
  // Les services de Wikimedia limitent les demandes rapprochées.
  await wait(hasKey?250:1200)
 }
 await flush();
 if(done.length){
  const names=done.map(f=>f.serial?seriesName(f):f.title);
  announce((names.length>1?names.length+' fiches complétées':'Fiche complétée')+' · '+names.slice(0,2).join(', ')+(names.length>2?'…':''))
 }
}
// Dans les réglages : ce qui reste sans fiche et comment y remédier.
function sheetsNote(){
 const missing=uniqueShows(films.filter(f=>sheetless(f)));
 return missing.length?'<p class="muted sheetsNote">Sans fiche : '+esc(missing.slice(0,4).map(f=>f.serial?seriesName(f):f.title).join(', '))+(missing.length>4?' et '+(missing.length-4)+' autre'+(missing.length>5?'s':''):'')+
  '. Pour aider la recherche, ajoute l’année au nom du fichier, par exemple « Titre (2010) ».</p>':''
}
// Fiches trouvées lors d'un lancement précédent : posées avant le premier affichage.
if(window.POLO_FICHES&&typeof window.POLO_FICHES==='object'){
 webSheets=window.POLO_FICHES;
 if(applySheets().length){learnGenres(films);netflixIndex=null;netflixCache.clear();applyNetflix()}
}
