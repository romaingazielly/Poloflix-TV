'use strict';
// Rayon « Nouveautés » : les sorties récentes les plus populaires selon TMDB, avec une clé.
// Ces films ne sont pas sur la Freebox : leur fiche s'ouvre, la lecture reste grisée.
// La demande ne dit rien du catalogue ni des profils. La liste reste un jour dans la TV.
const releaseGenres={28:'Action',12:'Aventure',16:'Animation',35:'Comédie',80:'Crime',99:'Documentaire',18:'Drame',10751:'Familial',14:'Fantastique',36:'Histoire',
 27:'Horreur',10402:'Musique',9648:'Mystère',10749:'Romance',878:'Science-fiction',10770:'Téléfilm',53:'Thriller',10752:'Guerre',37:'Western'};
const absentLabel='Pas sur la Freebox';
const releases=new Map(),releaseLoads=new Map();
let releaseList=[],releaseStamp=0,releaseTry=0,releaseLoad=null;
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
 releaseList=saved.films.filter(f=>f&&f.remote===true&&Number.isSafeInteger(f.tmdb)&&f.tmdb>0&&f.id===-f.tmdb&&typeof f.title==='string'&&Array.isArray(f.genres));
 releases.clear();
 for(const f of releaseList)releases.set(f.tmdb,f)
}
keepReleases(window.POLO_RELEASES);
// Sorties en France des 45 derniers jours, en salle ou en vidéo. Une ressortie d'un film ancien est écartée.
async function askReleases(){
 const now=Date.now();
 const answer=await askTMDB('discover/movie?sort_by=popularity.desc&include_adult=false&include_video=false&region=FR&with_release_type=2%7C3%7C4'+
  '&release_date.gte='+isoDay(now-45*dayMs)+'&release_date.lte='+isoDay(now)+'&primary_release_date.gte='+isoDay(now-365*dayMs));
 return (answer.results||[]).filter(x=>x&&Number.isSafeInteger(x.id)&&x.id>0&&(x.title||x.original_title)&&tmdbImage('w342',x.poster_path)).slice(0,20).map(releaseFilm)
}
// Relue une fois par jour. Après un échec, pas de nouvel essai avant dix minutes.
function loadReleases(){
 const now=Date.now(),age=now-releaseStamp;
 if(!internet.online||releaseLoad||!tmdbKey()||age>=0&&age<dayMs||now-releaseTry<6e5)return;
 releaseTry=now;
 releaseLoad=askReleases().then(list=>{
  if(!internet.online)return;
  const before=releaseList.map(f=>f.tmdb).join();
  // Une fiche déjà ouverte garde sa durée et son pays.
  releaseList=list.map(f=>Object.assign(f,releases.has(f.tmdb)&&{min:releases.get(f.tmdb).min,country:releases.get(f.tmdb).country,language:releases.get(f.tmdb).language}));
  releases.clear();
  for(const f of releaseList)releases.set(f.tmdb,f);
  releaseStamp=Date.now();
  window.PoloRecord('nouveautes',{stamp:releaseStamp,films:releaseList}).catch(()=>{});
  if(before!==releaseList.map(f=>f.tmdb).join())refreshHome()
 }).catch(()=>{}).then(()=>{releaseLoad=null})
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
// Un film déjà sur la Freebox garde sa jaquette et sa lecture. Masqué pour le profil, il n'apparaît pas.
function releasesRail(){
 if(!internet.online)return '';
 loadReleases();
 if(!tmdbKey()||!releaseList.length||Date.now()-releaseStamp>14*dayMs)return '';
 const owned=new Map(),hidden=new Set(user.hide),items=[];
 for(const f of films)if(!f.serial)for(const title of [f.title,f.original]){
  const key=norm(bareTitle(title));
  if(!key)continue;
  if(!owned.has(key))owned.set(key,[]);
  owned.get(key).push(f)
 }
 for(const x of releaseList){
  const mine=ownedRelease(x,owned);
  if(!mine)items.push(x);
  else if(!hidden.has(mine.id)&&showFilm(mine))items.push(mine)
 }
 return rail('Nouveautés',items,f=>f.remote?releaseCard(f):poster(f),'Sorties récentes les plus populaires · TMDB')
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
