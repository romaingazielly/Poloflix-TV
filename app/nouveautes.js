'use strict';
// Rayon « Nouveautés » : sorties TMDB communes à tous, classement propre au profil actif.
// Ces films ne sont pas sur la Freebox : leur fiche s'ouvre, la lecture reste grisée.
// Quand Netflix ou Canal+ les propose en France dans son abonnement, son logo s'affiche et OK ouvre son appli sur la TV.
// La demande ne dit rien du catalogue ni des profils. La liste reste un jour dans la TV.
const releaseGenres={28:'Action',12:'Aventure',16:'Animation',35:'Comédie',80:'Crime',99:'Documentaire',18:'Drame',10751:'Familial',14:'Fantastique',36:'Histoire',
 27:'Horreur',10402:'Musique',9648:'Mystère',10749:'Romance',878:'Science-fiction',10770:'Téléfilm',53:'Thriller',10752:'Guerre',37:'Western'};
const absentLabel='Pas sur la Freebox';
const releases=new Map(),releaseLoads=new Map();
let releaseList=[],releaseStamp=0,releaseTry=0,releaseLoad=null,releaseError=0,offersBusy=false,offersTry=0;
// Les films du rayon tel qu'il vient d'être dessiné, dans son ordre : la une de l'accueil montre l'un d'eux.
let releaseShown=[];
const releaseRailName='Nouveautés';
const isoDay=ms=>new Date(ms).toISOString().slice(0,10);
// Où regarder un film : Netflix et Canal+ en France selon TMDB, qui tient ces données de JustWatch.
// Seul l'abonnement compte : ni location ni achat, donc pas de Canal VOD.
// Prime Video et les autres plateformes ne sont pas proposés. L'offre avec publicité mène à la même appli de la TV.
// ids : numéros TMDB. app : nom de l'appli parmi celles installées sur la TV. apps : ses identifiants Samsung connus,
// qui changent selon l'année du téléviseur. page : l'adresse du film chez la plateforme, telle que JustWatch la donne,
// dont la partie retenue est l'identifiant du film. web : sa page, ouverte sur un ordinateur. tv : la demande
// d'ouverture à cette page dans l'appli de la TV. Selon le modèle de TV, l'appli peut n'ouvrir que son accueil,
// et celle de Canal+ ne sait ouvrir que son accueil.
const platforms=[
 {key:'netflix',name:'Netflix',ids:[8,1796,175],app:/netflix/i,apps:['org.tizen.netflix-app','3201907018807','RN1MCdNq8t.Netflix','11101200001'],
  page:/^https?:\/\/www\.netflix\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(\d{5,12})(?:[/?#]|$)/,web:id=>'https://www.netflix.com/title/'+id,
  tv:id=>'m=https://www.netflix.com/title/'+id+'&source_type=4'},
 {key:'canal',name:'Canal+',ids:[381],app:/canal/i,apps:['guMmq95nKK.CanalPlusLauncher','3201606009910'],
  page:/^https:\/\/www\.canalplus\.com\/((?:[\w-]+\/){1,4}h\/\d+_\d+)\/?(?:[?#]|$)/,web:id=>'https://www.canalplus.com/'+id}
];
const linkLoads=new Map();
let tvApps=null,opening=false;
const platformOf=key=>platforms.find(p=>p.key===key);
// Une liste gardée par une version précédente peut contenir une location ou un achat (« kind »), chez Canal VOD
// ou Prime Video : ces offres sont écartées sans attendre la relecture.
const cleanOffers=list=>(Array.isArray(list)?list:[]).filter(o=>o&&platformOf(o.key)&&!o.kind).slice(0,platforms.length)
 .map(o=>({key:o.key,name:platformOf(o.key).name,logo:/^https:\/\/image\.tmdb\.org\//.test(o.logo||'')?o.logo:''}));
// Une seule offre par plateforme.
function offersOf(answer){
 const fr=((answer||{}).results||{}).FR||{},found=new Map();
 for(const type of ['flatrate','free','ads'])for(const p of fr[type]||[]){
  const known=platforms.find(x=>x.ids.includes(Number(p.provider_id)));
  if(known&&!found.has(known.key))found.set(known.key,{key:known.key,name:known.name,logo:tmdbImage('w92',p.logo_path)})
 }
 return [...found.values()]
}
// Un film de la Freebox qui figure aussi dans les sorties : ses plateformes sont celles de la sortie.
const twins=new Map();
const offerFilm=f=>f.remote?f:twins.get(f.id)||f;
// Conserver la jaquette et le fond du catalogue quand ils existent.
const releaseArt=f=>f.art||offerFilm(f).art||'';
const releaseBackdrop=f=>f.backdrop||offerFilm(f).backdrop||'';
const filmOffers=f=>{const list=offerFilm(f).offers;return Array.isArray(list)?list:[]};
const offerNames=f=>filmOffers(f).map(o=>o.name).join(', ');
// Même forme qu'une vidéo du catalogue, avec un identifiant négatif : aucune lecture, liste ou reprise ne peut s'y rattacher.
function releaseFilm(x){
 const id=Number(x.id),date=/^\d{4}-\d\d-\d\d$/.test(x.release_date||'')?x.release_date:'';
 return {id:-id,tmdb:id,remote:true,title:String(x.title||x.original_title||''),original:String(x.original_title||''),serial:'',sn:0,en:0,file:'',
  year:Number(date.slice(0,4))||'',released:date,story:String(x.overview||'').trim(),rating:Math.round((Number(x.vote_average)||0)*10)/10,
  genres:cleanGenres((x.genre_ids||[]).map(g=>releaseGenres[g]).filter(Boolean)),art:tmdbImage('w342',x.poster_path),backdrop:tmdbImage('w1280',x.backdrop_path),
  people:[],min:0,country:'',language:'',offers:[]}
}
function keepReleases(saved){
 if(!saved||!Array.isArray(saved.films))return;
 releaseStamp=Number(saved.stamp)||0;
 releaseList=saved.films.filter(f=>f&&f.remote===true&&Number.isSafeInteger(f.tmdb)&&f.tmdb>0&&f.id===-f.tmdb&&typeof f.title==='string'&&Array.isArray(f.genres)&&f.genres.every(g=>typeof g==='string'));
 // Une liste gardée par une version sans plateformes est relue sans attendre le lendemain.
 if(releaseList.some(f=>!Array.isArray(f.offers)))releaseStamp=Math.min(releaseStamp,Date.now()-dayMs);
 // Les adresses des films chez les plateformes sont relues à chaque démarrage.
 for(const f of releaseList){f.offers=cleanOffers(f.offers);delete f.links}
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
  f.offers=null;list.push(f)
 }
 if(!list.length)throw Error('Aucune sortie disponible');
 // Le cache est commun aux profils, y compris les pages 2 et 3. Ne rien purger si une
 // page manque. Les images se chargent en parallèle des disponibilités des plateformes.
 const complete=Number.isInteger(first.total_pages)&&first.total_pages>0&&[first,...others].every(p=>p&&Array.isArray(p.results)&&p.results.length>0);
 if(internet.online&&tmdbKey())window.PoloReleasePictures(list,complete);
 // Les offres de la première page sont disponibles dès le premier affichage.
 await releaseOffers(list.slice(0,20));
 return list
}
// checked : TMDB a répondu pour ce film. Sans réponse, ses plateformes restent à demander : ce n'est pas « aucune plateforme ».
function releaseOffers(list){
 return Promise.all(list.map(f=>askTMDB('movie/'+f.tmdb+'/watch/providers').then(x=>{f.offers=offersOf(x);f.checked=true},e=>{if(e.status===404)f.checked=true})))
}
// Lire les offres manquantes en arrière-plan, dans le même ordre quel que soit le profil. Chaque étape est gardée :
// une lecture interrompue reprend au prochain accueil. Après un échec, pas de nouvel essai avant dix minutes.
async function moreReleaseOffers(){
 const list=releaseList,missing=list.filter(f=>!f.checked);
 if(offersBusy||!missing.length||Date.now()-offersTry<6e5)return;
 const previous=new Map(missing.map(f=>[f,JSON.stringify(f.offers||[])]));
 offersBusy=true;
 try{
  for(let i=0;i<missing.length;i+=5){
   if(list!==releaseList||!internet.online||!tmdbKey())return;
   const part=missing.slice(i,i+5);
   await releaseOffers(part);
   if(list!==releaseList)return;
   if(part.some(f=>f.checked))window.PoloRecord('nouveautes',{stamp:releaseStamp,films:list}).catch(()=>{});
   if(part.some(f=>!f.checked))offersTry=Date.now();
   if(!part.some(f=>f.checked))break
  }
 }finally{offersBusy=false}
 // Un contrôle des plateformes sans changement ne doit pas reconstruire le rayon
 // et réinitialiser ses images en pleine lecture de la bande-annonce.
 if(missing.some(f=>previous.get(f)!==JSON.stringify(f.offers||[])))refreshHome()
}
// Relue une fois par jour. Après un échec, pas de nouvel essai avant dix minutes.
function loadReleases(){
 const now=Date.now(),age=now-releaseStamp;
 if(!internet.online||releaseLoad||!tmdbKey())return;
 if(releaseList.length&&age>=0&&age<dayMs){window.PoloReleasePictures(releaseList);moreReleaseOffers();return}
 if(now-releaseTry<6e5)return;
 releaseTry=now;releaseError=0;
 releaseLoad=askReleases().then(list=>{
  if(!internet.online)return;
  // Une fiche déjà ouverte garde sa durée et son pays.
  for(const f of list){
   const old=releases.get(f.tmdb)||{};
   Object.assign(f,{offers:f.offers||old.offers||[]},releases.has(f.tmdb)&&{min:old.min,country:old.country,language:old.language,links:old.links})
  }
  releaseList=list;
  releases.clear();
  for(const f of releaseList)releases.set(f.tmdb,f);
  releaseStamp=Date.now();
  window.PoloRecord('nouveautes',{stamp:releaseStamp,films:releaseList}).catch(()=>{});
  offersTry=0;moreReleaseOffers()
 }).catch(e=>{
  releaseError=e.status||-1;
  if(tmdbKey()&&age<14*dayMs)window.PoloReleasePictures(releaseList)
 }).then(()=>{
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
// Les logos des plateformes, en haut à gauche de la jaquette.
function offerBadges(f){
 const logos=filmOffers(f).filter(o=>o.logo);
 return logos.length?'<span class="offerBadges">'+logos.map(o=>'<img src="'+esc(o.logo)+'" alt="">').join('')+'</span>':''
}
// Une sortie déjà sur la Freebox garde sa jaquette, avec les logos de ses plateformes.
function ownedCard(f){
 const names=offerNames(f);
 return filmCard(f.art?f:{...f,art:releaseArt(f)},offerBadges(f),f.title+(names?' · Sur '+names:''))
}
function releaseCard(f){
 const names=offerNames(f),where=names?'Sur '+names:absentLabel,facts=[f.year,where].filter(Boolean).join(' · ');
 return btn('new-'+f.tmdb,'<img '+posterAttr(f)+' alt="">'+
  '<span class="caption posterInfo" style="--hue:'+f.tmdb%360+'"><small>'+esc(facts)+'</small><b>'+esc(f.title)+'</b></span>'+
  offerBadges(f),'poster releasePoster',f.title+' · '+where)
}
// Les choix du profil sont appliqués à la liste commune, jamais envoyés à TMDB.
function cinemaGenre(name){
 const key=norm(name),family=sameGenres.find(group=>group.includes(key));
 return family?family[0]:key
}
function releaseRanking(items){
 const {excluded,languages,minimum,discovery}=user.cinema;
 const preferred=new Set(user.genres.map(cinemaGenre)),avoid=new Set(excluded.map(cinemaGenre));
 const liking=recommendations().taste.genre;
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
  const taste=keys.reduce((sum,k)=>sum+liking(k),0)/(keys.length||1);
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
 const local=visible().filter(f=>!f.serial&&f.year>=year-1&&f.year<=year&&!user.dislike.includes(f.id))
  .sort((a,b)=>b.year-a.year).map(f=>({f,source:f}));
 if(!local.length&&!enabled)return null;
 if(!local.length)return releaseStatus(text,action);
 const ranked=releaseRanking(local);
 if(!ranked.films.length)return releaseLoad?releaseStatus(text,action):noReleases(action);
 releaseShown=ranked.films;
 return rail(releaseRailName,ranked.films,poster,'Sur la Freebox · '+(year-1)+'–'+year+(ranked.personal?' · Pour '+user.name:'')+
  (enabled?' · '+text:''),action)
}
// Pour une même sortie, garder les genres TMDB même si la fiche locale est incomplète.
function releasesRail(){
 twins.clear();releaseShown=[];
 if(!internet.online)return '';
 loadReleases();
 if(!tmdbKey()||!releaseList.length||Date.now()-releaseStamp>14*dayMs)return localReleases();
 const owned=new Map(),hidden=new Set([...user.hide,...user.dislike]),items=[],used=new Set();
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
  if(mine)twins.set(mine.id,x);
  items.push({f,source:x})
 }
 const ranked=releaseRanking(items);
 const refused=releaseError===401,action=refused?btn('releasetmdb','Modifier la clé TMDB','btn releaseAction'):'';
 if(items.length&&!ranked.films.length)return noReleases(action);
 const note=ranked.personal?'Sorties cinéma pour '+user.name:'Sorties populaires en France';
 releaseShown=ranked.films;
 return rail(releaseRailName,ranked.films,f=>f.remote?releaseCard(f):ownedCard(f),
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
 const x=await askTMDB('movie/'+Number(f.tmdb)+'?append_to_response=credits,watch/providers'),{cast=[],crew=[]}=x.credits||{};
 const person=(p,category,role)=>({name:String(p.name||''),names:[p.name,p.original_name].filter(Boolean),category,role:role||makerRoles[category],tmdb:Number(p.id),photo:tmdbImage('w185',p.profile_path)});
 f.min=Number(x.runtime)||0;f.imdb=x.imdb_id||'';
 f.country=(x.production_countries||[]).map(c=>countryName(c.iso_3166_1)).filter(Boolean).join(', ');
 f.language=x.original_language?languageName(x.original_language):'';
 if(!f.story)f.story=String(x.overview||'').trim();
 if(x['watch/providers']){f.offers=offersOf(x['watch/providers']);f.checked=true}
 loadLinks(f);
 teams.set(titleKey(f),{stamp:Date.now(),tmdb:true,unclear:[],tagline:String(x.tagline||'').trim(),people:crew.filter(p=>p.job==='Director').map(p=>person(p,'director'))
  .concat(crew.filter(p=>['Screenplay','Writer','Story'].includes(p.job)).map(p=>person(p,'writer')),cast.slice(0,20).map(p=>person(p,'cast',p.character)))
  .filter(p=>p.name)});
 showTeam(f)
}
function openRelease(id){
 const f=releases.get(id);
 if(internet.online&&f)details(f)
}
const absentNotice=()=>notify('Ce film n’est pas sur la Freebox');
const offerLabel=o=>'Voir sur '+o.name;
// action : « offer » sur une fiche, « heroffer » à la une de l'accueil.
const offerButtons=(f,action='offer')=>filmOffers(f).map((o,i)=>btn(action+'-'+i,(o.logo?'<img src="'+esc(o.logo)+'" alt="">':'')+'Voir sur '+esc(o.name),'btn offer',offerLabel(o))).join('');
// Commandes de la fiche d'un film absent : ses plateformes, sinon la lecture grisée.
// Pour un film de la Freebox qui est aussi une sortie, les mêmes boutons suivent celui de lecture (cinema.js).
function absentControls(f){
 const note='<span class="absentNote" id="absentNote">'+absentLabel+'</span>';
 return filmOffers(f).length?offerButtons(f)+note:'<button class="btn primary absent" data-a="play" aria-disabled="true" aria-describedby="absentNote">'+icon('play')+'Lecture</button>'+note
}
// Les plateformes d'un film de saga arrivent après l'ouverture de sa fiche : la sélection passe du bouton grisé à la première.
function showOffers(f){
 const row=$('.filmPanel .actions'),inside=row.contains(document.activeElement);
 if($$('.filmPanel .offer').map(b=>b.getAttribute('aria-label')).join()===filmOffers(f).map(offerLabel).join())return;
 row.innerHTML=absentControls(f);
 if(inside)focusOn(row.querySelector('button'))
}
// Touche Lecture sur une carte : la première plateforme, sans passer par la fiche.
function playRelease(id){
 if(!internet.online)return;
 const f=releases.get(id),offer=f&&f.offers[0];
 if(offer)openOffer(f,offer);else absentNotice()
}
// L'identifiant du film chez chaque plateforme vient de JustWatch, qui ne reçoit que le titre de la sortie :
// ni clé, ni profil, ni catalogue. Le film est reconnu à son numéro TMDB. Rien n'est demandé pour un film sans plateforme.
const watchQuery='query($c:Country!,$l:Language!,$f:TitleFilter){popularTitles(country:$c,first:5,filter:$f){edges{node{'+
 'content(country:$c,language:$l){externalIds{tmdbId}}offers(country:$c,platform:WEB){monetizationType standardWebURL}}}}}';
const watchKinds=['FLATRATE','FREE','ADS'];
async function watchLinks(f){
 const links={};
 for(const title of [...new Set([f.title,f.original].filter(Boolean))]){
  const answer=await askJSON('https://apis.justwatch.com/graphql',{query:watchQuery,variables:{c:'FR',l:'fr',f:{searchQuery:title,objectTypes:['MOVIE']}}});
  const edges=(((answer||{}).data||{}).popularTitles||{}).edges,nodes=(Array.isArray(edges)?edges:[]).map(e=>e&&e.node).filter(Boolean);
  const hit=nodes.find(n=>Number(((n.content||{}).externalIds||{}).tmdbId)===f.tmdb);
  if(!hit)continue;
  // La page de l'abonnement, pas celle d'une boutique de location ou d'achat.
  const pages=(Array.isArray(hit.offers)?hit.offers:[]).filter(o=>o&&watchKinds.includes(o.monetizationType));
  for(const shown of filmOffers(f)){
   const p=platformOf(shown.key),page=pages.map(o=>p.page.exec(String(o.standardWebURL||''))).find(Boolean);
   if(page)links[p.key]=page[1]
  }
  break
 }
 return links
}
function loadLinks(f){
 // Le service qui ouvre les applis démarre en même temps : OK n'attend pas.
 if(window.poloApps&&filmOffers(f).length)window.poloApps.prepare().catch(()=>{});
 if(f.links||!filmOffers(f).length)return Promise.resolve();
 if(!linkLoads.has(f.tmdb))linkLoads.set(f.tmdb,watchLinks(f).then(links=>{f.links=links}).catch(()=>{}).then(()=>{linkLoads.delete(f.tmdb)}));
 return linkLoads.get(f.tmdb)
}
// Les applis installées sur la TV, lues une fois. Une TV qui ne répond pas ne doit pas bloquer l'ouverture.
async function installedApps(){
 if(!tvApps){
  const list=await new Promise(ok=>{setTimeout(()=>ok([]),2000);try{tizen.application.getAppsInfo(list=>ok(Array.from(list||[])),()=>ok([]))}catch(e){ok([])}});
  if(!list.length)return list;
  tvApps=list
 }
 return tvApps
}
// Le temps laissé à une appli pour prendre l'écran.
const launchWait=4000;
// Avec « payload », l'appli reçoit la page à ouvrir, comme depuis une vignette de l'accueil Samsung.
const tvLaunch=(id,payload)=>new Promise((ok,fail)=>{
 try{
  if(!payload)tizen.application.launch(id,ok,fail);
  else tizen.application.launchAppControl(new tizen.ApplicationControl('http://samsung.com/appcontrol/operation/eden_resume',null,null,null,
   [new tizen.ApplicationControlData('PAYLOAD',[JSON.stringify({values:payload})])]),id,ok,fail)
 }catch(e){fail(e)}
});
// Ouvre l'appli de la plateforme sur la TV : à la page du film si son identifiant est connu, sinon à son accueil.
// Poloflix Local lance l'appli lui-même. Dans TizenBrew, la page n'a pas accès à la TV : le service applis01.js
// la lance à sa place, et le site de la plateforme ne s'ouvre jamais dans Poloflix.
// Sur un ordinateur seulement, la page du film s'ouvre dans un nouvel onglet.
async function openOffer(f,o){
 const platform=o&&platformOf(o.key);
 if(!platform||!internet.online||opening)return;
 opening=true;
 try{await launchOffer(f,o,platform)}finally{opening=false}
}
async function launchOffer(f,o,platform){
 const direct=!!(window.tizen&&tizen.application),onTV=direct||!!window.poloApps,links=Promise.race([loadLinks(f),new Promise(ok=>setTimeout(ok,2500))]);
 if(onTV)notify('Ouverture de '+o.name+'…');
 let unreachable=false;
 const installed=direct?installedApps().then(list=>list.filter(a=>a&&a.id&&platform.app.test(a.name||'')).map(a=>a.id)):
  onTV?window.poloApps.ask('/applis/'+platform.key).then(x=>x.ids,e=>{unreachable=!e.reason;return []}):[];
 const [found]=await Promise.all([installed,links]);
 if(!internet.online)return;
 const code=(f.links||{})[platform.key];
 if(!onTV){
  if(code){notify('Ouverture de '+o.name+'…');window.open(platform.web(code),'_blank','noopener,noreferrer')}
  else notify(o.name+' s’ouvre depuis la TV');
  return
 }
 if(unreachable){notify('Le service qui ouvre '+o.name+' ne répond pas. Réessaie dans un instant.',6000);return}
 // La TV peut annoncer une ouverture qui n'a pas lieu, ou ne rien répondre. Seul compte le départ de Poloflix
 // de l'écran : sans lui, l'essai suivant prend le relais. Au retour sur Poloflix, rien n'est relancé.
 let gone=false,leave;
 const left=new Promise(ok=>{leave=ok}),watch=e=>{if(e.type==='blur'||document.hidden){gone=true;leave()}};
 document.addEventListener('visibilitychange',watch);window.addEventListener('blur',watch);
 let refused=false,silent=false;
 const launch=(id,how)=>!direct?window.poloApps.ask('/'+how+'/'+platform.key+'/'+id+(how==='fiche'?'/'+code:'')):tvLaunch(id,how==='fiche'&&platform.tv(code));
 const attempt=async(id,how)=>{
  try{
   // Un refus passe aussitôt à la suite. Une réponse positive ou absente attend le départ.
   await Promise.race([left,launch(id,how).then(()=>left),new Promise(ok=>setTimeout(ok,launchWait))]);
   if(!gone)silent=true
  }catch(e){refused=refused||/Security/i.test(e&&e.name||'')||!!e&&e.reason==='refus'}
  return gone||!internet.online
 };
 try{
  for(const id of new Set(found.concat(platform.apps))){
   if(!internet.online)return;
   if(code&&platform.tv&&await attempt(id,'fiche'))return;
   if(await attempt(id,'accueil'))return
  }
  // Dernier recours : l'interface réseau de la TV, qui ne connaît que les numéros du magasin Samsung.
  if(!direct)for(const id of platform.apps.filter(id=>/^\d+$/.test(id)))if(await attempt(id,'reseau'))return
 }finally{document.removeEventListener('visibilitychange',watch);window.removeEventListener('blur',watch)}
 notify(refused?(window.PoloLocal?'La TV':'TizenBrew')+' ne permet pas d’ouvrir '+o.name:
  silent?'La TV n’a pas ouvert '+o.name+'. Ouvre-la depuis l’accueil de la TV.':o.name+' n’est pas installée sur cette TV',6000)
}
