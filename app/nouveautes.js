'use strict';
// Rayon « Nouveautés » : sorties TMDB communes à tous, classement propre au profil actif.
// Ces films ne sont pas sur la Freebox : leur fiche s'ouvre, la lecture reste grisée.
// La demande ne dit rien du catalogue ni des profils. La liste reste un jour dans la TV.
const releaseGenres={28:'Action',12:'Aventure',16:'Animation',35:'Comédie',80:'Crime',99:'Documentaire',18:'Drame',10751:'Familial',14:'Fantastique',36:'Histoire',
 27:'Horreur',10402:'Musique',9648:'Mystère',10749:'Romance',878:'Science-fiction',10770:'Téléfilm',53:'Thriller',10752:'Guerre',37:'Western'};
const absentLabel='Pas sur la Freebox';
const releases=new Map(),releaseLoads=new Map();
let releaseList=[],releaseStamp=0,releaseTry=0,releaseLoad=null,releaseError=0;
const isoDay=ms=>new Date(ms).toISOString().slice(0,10);
// Même forme qu'une vidéo du catalogue, avec un identifiant négatif : aucune lecture, liste ou reprise ne peut s'y rattacher.
function releaseFilm(x){
 const id=Number(x.id),date=/^\d{4}-\d\d-\d\d$/.test(x.release_date||'')?x.release_date:'';
 return {id:-id,tmdb:id,remote:true,title:String(x.title||x.original_title||''),original:String(x.original_title||''),serial:'',sn:0,en:0,file:'',
  year:Number(date.slice(0,4))||'',released:date,story:String(x.overview||'').trim(),rating:Math.round((Number(x.vote_average)||0)*10)/10,
  genres:cleanGenres((x.genre_ids||[]).map(g=>releaseGenres[g]).filter(Boolean)),art:tmdbImage('w342',x.poster_path),backdrop:tmdbImage('w1280',x.backdrop_path),
  people:[],min:0,country:'',language:''}
}
function keepReleases(saved){
 if(!saved||!Array.isArray(saved.films))return;
 releaseStamp=Number(saved.stamp)||0;
 releaseList=saved.films.filter(f=>f&&f.remote===true&&Number.isSafeInteger(f.tmdb)&&f.tmdb>0&&f.id===-f.tmdb&&typeof f.title==='string'&&Array.isArray(f.genres)&&f.genres.every(g=>typeof g==='string'));
 // Les anciennes listes ne conservaient pas la langue originale.
 if(releaseList.some(f=>typeof f.originalLanguage!=='string'))releaseStamp=Math.min(releaseStamp,Date.now()-dayMs);
 releases.clear();
 for(const f of releaseList)releases.set(f.tmdb,f)
}
keepReleases(window.POLO_RELEASES);
// Sorties en France des 45 derniers jours, en salle ou en vidéo. Une ressortie d'un film ancien est écartée.
async function askReleases(){
 const now=Date.now();
 const query='discover/movie?sort_by=popularity.desc&include_adult=false&include_video=false&region=FR&with_release_type=2%7C3%7C4'+
  '&release_date.gte='+isoDay(now-45*dayMs)+'&release_date.lte='+isoDay(now)+'&primary_release_date.gte='+isoDay(now-365*dayMs);
 // Au plus trois pages pour que le profil puisse faire entrer un film hors du top 20.
 // Une page secondaire indisponible ne doit pas faire disparaître les premiers résultats.
 const first=await askTMDB(query);
 const others=await Promise.all([2,3].filter(n=>n<=first.total_pages).map(n=>askTMDB(query+'&page='+n).catch(()=>null)));
 const list=[],ids=new Set();
 for(const page of [first,...others])for(const x of (page&&Array.isArray(page.results)?page.results:[]).slice(0,20)){
  if(!x||!Number.isSafeInteger(x.id)||x.id<=0||ids.has(x.id)||x.adult||x.genre_ids&&!Array.isArray(x.genre_ids)||!(x.title||x.original_title)||!tmdbImage('w342',x.poster_path))continue;
  ids.add(x.id);
  const f=releaseFilm(x);
  f.originalLanguage=String(x.original_language||'');
  f.genres=cleanGenres([...f.genres,...originGenres({language:x.original_language,country:x.origin_country})]);
  list.push(f)
 }
 if(!list.length)throw Error('Aucune sortie disponible');
 return list
}
// Relue une fois par jour. Après un échec, pas de nouvel essai avant dix minutes.
function loadReleases(){
 const now=Date.now(),age=now-releaseStamp;
 if(!internet.online||releaseLoad||!tmdbKey()||releaseList.length&&age>=0&&age<dayMs||now-releaseTry<6e5)return;
 releaseTry=now;releaseError=0;
 releaseLoad=askReleases().then(list=>{
  if(!internet.online)return;
  // Une fiche déjà ouverte garde sa durée et son pays.
  releaseList=list.map(f=>Object.assign(f,releases.has(f.tmdb)&&{min:releases.get(f.tmdb).min,country:releases.get(f.tmdb).country,language:releases.get(f.tmdb).language}));
  releases.clear();
  for(const f of releaseList)releases.set(f.tmdb,f);
  releaseStamp=Date.now();
  window.PoloRecord('nouveautes',{stamp:releaseStamp,films:releaseList}).catch(()=>{})
 }).catch(e=>{releaseError=e.status||-1}).then(()=>{
  releaseLoad=null;
  if(internet.online)refreshHome()
 })
}
// Redessine l'accueil, ou attend la fermeture de la fiche ouverte.
function refreshHome(){
 if(!user||page!=='home')return;
 if(mode)stale=true;else refreshPage()
}
// Le même film dans le catalogue : même titre, à un an près quand l'année est connue.
function ownedRelease(x,owned){
 for(const title of [x.title,x.original]){
  const hit=(owned.get(norm(bareTitle(title)))||[]).find(f=>!f.year||!x.year||Math.abs(f.year-x.year)<=1);
  if(hit)return hit
 }
 return null
}
function releaseCard(f){
 const facts=[f.year,absentLabel].filter(Boolean).join(' · ');
 return btn('new-'+f.tmdb,'<img loading="lazy" src="'+esc(f.art)+'" alt="">'+
  '<span class="caption posterInfo" style="--hue:'+f.tmdb%360+'"><small>'+esc(facts)+'</small><b>'+esc(f.title)+'</b></span>','poster releasePoster',f.title+' · '+absentLabel)
}
// Les choix du profil sont appliqués à la liste commune, jamais envoyés à TMDB.
function cinemaGenre(name){
 const key=norm(name),family=sameGenres.find(group=>group.includes(key));
 return family?family[0]:key
}
function releaseRanking(items){
 const {excluded,languages,minimum,discovery}=user.cinema;
 const preferred=new Set(user.genres.map(cinemaGenre)),avoid=new Set(excluded.map(cinemaGenre));
 const weights=tasteWeights(recommendations().signals,f=>f.genres.map(g=>[cinemaGenre(g),1/Math.sqrt(f.genres.length)]));
 const people=new Set(user.people.map(personKey)),rows=[],today=Date.now();
 for(const [i,{f,source}] of items.entries()){
  // La carte locale garde sa lecture, mais sa fiche peut être moins complète que celle de la sortie.
  const genres=f===source?f.genres:source.genres.concat(f.genres);
  const keys=[...new Set(genres.map(cinemaGenre))];
  const rating=Number(source.rating||f.rating)||0;
  if(keys.some(k=>avoid.has(k))||rating<minimum)continue;
  const matches=keys.filter(k=>preferred.has(k)).length;
  if(discovery==='only'&&preferred.size&&!matches)continue;
  const language=languages.length>0&&languages.includes(firstLanguage(source.originalLanguage||source.language||f.language));
  const person=people.size>0&&(f.remote?teamOf(f).people.some(p=>people.has(personKey(p.name))):user.people.some(name=>peopleOf(f).has(personKey(name))));
  const taste=keys.reduce((sum,k)=>sum+(weights.get(k)||0),0)/Math.sqrt(keys.length||1);
  const age=(today-Date.parse(source.released||''))/dayMs;
  const fresh=age>=0&&age<45?1-age/45:0;
  rows.push({f,matches,language,person,taste,fresh,i})
 }
 const top=rows.reduce((max,x)=>Math.max(max,Math.abs(x.taste)),0);
 const personal=!!(top||preferred.size||avoid.size||languages.length||minimum||rows.some(x=>x.person));
 if(!personal)return {films:rows.slice(0,20).map(x=>x.f),personal};
 // L'historique, la variété et la popularité ne départagent que les films d'un même groupe.
 for(const x of rows)x.n=4*x.matches+6*Number(x.language)+5*Number(x.person)+3*x.taste/(top||1)+x.fresh-x.i/items.length;
 rows.sort((a,b)=>b.n-a.n);
 const chosen=rows.filter(x=>x.matches),other=rows.filter(x=>!x.matches);
 // « Plus de découvertes » réserve jusqu'à cinq places en fin de rayon.
 const reserved=discovery==='more'?Math.min(5,other.length):0;
 const films=varied(chosen,20-reserved);
 return {films:films.concat(varied(other,20-films.length)),personal}
}
function releaseStatus(text,action){
 return '<section class="releaseStatus"><div class="line"><h2>Nouveautés cinéma</h2><span class="railNote" role="status">'+esc(text)+'</span>'+action+'</div></section>'
}
function noReleases(action=''){
 return releaseStatus('Aucun film ne correspond à tes critères',btn('cinemaprefs','Modifier mes critères','btn releaseAction')+action)
}
function releaseSetup(){
 return releaseStatus('Clé TMDB gratuite requise',btn('releasetmdb','Activer les sorties cinéma','btn releaseAction'))
}
// Une clé absente ou refusée et une panne de TMDB ont des solutions différentes.
function localReleases(){
 const year=new Date().getFullYear(),enabled=!!tmdbKey(),setup=!enabled||releaseError===401;
 const text=!enabled?'Clé TMDB gratuite requise':setup?'Clé TMDB refusée':releaseLoad?'Chargement des sorties…':'TMDB indisponible';
 const action=setup?btn('releasetmdb',enabled?'Modifier la clé TMDB':'Activer les sorties cinéma','btn releaseAction'):
  releaseLoad?'':btn('retryreleases','Réessayer','btn releaseAction');
 const local=visible().filter(f=>!f.serial&&f.year>=year-1&&f.year<=year)
  .sort((a,b)=>b.year-a.year).map(f=>({f,source:f}));
 if(!local.length&&!enabled)return null;
 if(!local.length)return releaseStatus(text,action);
 const ranked=releaseRanking(local);
 if(!ranked.films.length)return releaseLoad?releaseStatus(text,action):noReleases(action);
 return rail('Nouveautés',ranked.films,poster,'Sur la Freebox · '+(year-1)+'–'+year+(ranked.personal?' · Pour '+user.name:'')+
  (enabled?' · '+text:''),action)
}
// Pour une même sortie, garder les genres TMDB même si la fiche locale est incomplète.
function releasesRail(){
 if(!internet.online)return '';
 loadReleases();
 if(!tmdbKey()||!releaseList.length||Date.now()-releaseStamp>14*dayMs)return localReleases();
 const owned=new Map(),hidden=new Set(user.hide),items=[],used=new Set();
 for(const f of films)if(!f.serial)for(const title of [f.title,f.original]){
  const key=norm(bareTitle(title));
  if(!key)continue;
  if(!owned.has(key))owned.set(key,[]);
  owned.get(key).push(f)
 }
 for(const x of releaseList){
  const mine=ownedRelease(x,owned),f=mine||x;
  if(used.has(f.id)||mine&&(hidden.has(f.id)||!showFilm(f)))continue;
  used.add(f.id);
  items.push({f,source:x})
 }
 const ranked=releaseRanking(items);
 const refused=releaseError===401,action=refused?btn('releasetmdb','Modifier la clé TMDB','btn releaseAction'):'';
 if(items.length&&!ranked.films.length)return noReleases(action);
 const note=ranked.personal?'Sorties cinéma pour '+user.name:'Sorties populaires en France';
 return rail('Nouveautés',ranked.films,f=>f.remote?releaseCard(f):poster(f),
  note+(refused?' · Clé refusée':''),action)
}
function languageName(code){
 try{return new Intl.DisplayNames(['fr'],{type:'language'}).of(code)||''}catch(e){return ''}
}
// Durée, pays et équipe : une seule demande, à l'ouverture de la fiche. Un même film peut venir d'une saga et des nouveautés.
function loadRelease(f){
 if(!releaseLoads.has(f))releaseLoads.set(f,fillRelease(f).catch(()=>{releaseLoads.delete(f)}));
 return releaseLoads.get(f)
}
async function fillRelease(f){
 if(!tmdbKey())throw Error('clé absente');
 const x=await askTMDB('movie/'+Number(f.tmdb)+'?append_to_response=credits'),{cast=[],crew=[]}=x.credits||{};
 const person=(p,category,role)=>({name:String(p.name||''),names:[p.name,p.original_name].filter(Boolean),category,role:role||makerRoles[category],tmdb:Number(p.id),photo:tmdbImage('w185',p.profile_path)});
 f.min=Number(x.runtime)||0;
 f.country=(x.production_countries||[]).map(c=>countryName(c.iso_3166_1)).filter(Boolean).join(', ');
 f.language=x.original_language?languageName(x.original_language):'';
 if(!f.story)f.story=String(x.overview||'').trim();
 teams.set(titleKey(f),{stamp:Date.now(),tmdb:true,unclear:[],people:crew.filter(p=>p.job==='Director').map(p=>person(p,'director'))
  .concat(crew.filter(p=>['Screenplay','Writer','Story'].includes(p.job)).map(p=>person(p,'writer')),cast.slice(0,20).map(p=>person(p,'cast',p.character)))
  .filter(p=>p.name)});
 showTeam(f)
}
function openRelease(id){
 const f=releases.get(id);
 if(internet.online&&f)details(f)
}
const absentNotice=()=>notify('Ce film n’est pas sur la Freebox');
