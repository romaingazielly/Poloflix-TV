'use strict';
// Aperçu des épisodes : image, titre, date, note et résumé fournis par TMDB ou TVmaze.
// Seul le nom de la série est envoyé. Les fiches sont gardées dans la TV.
// Ce qui manque à la fiche de la série (résumé, acteurs, pays…) vient des mêmes sources.
const previews=new Map(),sheets=new Map(),previewLoads=new Map();
const previewHost='https://api.tvmaze.com/',previewImages='https://static.tvmaze.com/';
const dayMs=864e5;
const sheetOf=f=>f&&f.serial&&sheets.get(f.serial)||{};
const previewOf=f=>f.serial&&(previews.get(f.serial)||{})[f.sn+'-'+f.en]||null;
// Le nom du fichier, souvent en français, passe avant celui de la fiche.
const episodeName=f=>episodeTitle(f)||(previewOf(f)||{}).name||'';

const tmdbSlot='poloflix.tmdb';
function tmdbKey(){try{return localStorage.getItem(tmdbSlot)||''}catch(e){return ''}}

const askTMDB=(path,key=tmdbKey())=>askJSON('https://api.themoviedb.org/3/'+path+(path.includes('?')?'&':'?')+'language=fr-FR&api_key='+encodeURIComponent(key));
const bareTitle=s=>String(s||'').replace(/\s*[([](?:19|20)\d\d[)\]]\s*$/,'').trim();
function previewEntry(name,story,date,rating,image){
 return {name:/^[eé]pisode \d+$/i.test(name||'')?'':String(name||''),story:String(story||'').trim(),
  date:/^\d{4}-\d\d-\d\d$/.test(date||'')?date:'',rating:rating>0?Math.round(rating*10)/10:0,image}
}
function countryName(code){
 try{return new Intl.DisplayNames(['fr'],{type:'region'}).of(code)||''}catch(e){return ''}
}
const castMember=(name,role,photo,tmdb)=>({name:String(name||''),role:String(role||'')||'Distribution',category:'cast',photo,tmdb});
const tvmaze={
 sheet:async id=>{
  const x=await askJSON(previewHost+'shows/'+Number(id)+'?embed=cast'),place=x.network||x.webChannel||{};
  const photo=p=>p&&p.image&&String(p.image.medium||'').startsWith(previewImages)?p.image.medium:'';
  return {imdb:x.externals&&x.externals.imdb||'',ended:x.status==='Ended',story:'',country:place.country?countryName(place.country.code):'',
   year:Number(String(x.premiered||'').slice(0,4))||'',rating:x.rating&&x.rating.average||0,ratingBy:'TVmaze',backdrop:'',
   art:x.image&&String(x.image.original||'').startsWith(previewImages)?x.image.original:'',genres:x.genres||[],language:'',
   people:(x._embedded&&x._embedded.cast||[]).slice(0,12).map(c=>castMember(c.person.name,c.character&&c.character.name,photo(c.person)))}
 },
 search:async name=>(await askJSON(previewHost+'search/shows?q='+encodeURIComponent(name))).map(({show:x})=>({id:x.id,names:[x.name],date:x.premiered})),
 episodes:async id=>{
  const entries={};
  for(const e of await askJSON(previewHost+'shows/'+Number(id)+'/episodes')){
   if(!e.number)continue;
   const image=e.image&&e.image.medium;
   const text=e.summary?new DOMParser().parseFromString(e.summary,'text/html').body.textContent:'';
   entries[e.season+'-'+e.number]=previewEntry(e.name,text,e.airdate,e.rating&&e.rating.average,typeof image==='string'&&image.startsWith(previewImages)?image:'')
  }
  return entries
 }
};
const tmdbImage=(size,path)=>/^\/[\w-]+\.(?:jpg|png)$/.test(path||'')?'https://image.tmdb.org/t/p/'+size+path:'';
const tmdb={
 sheet:async id=>{
  const x=await askTMDB('tv/'+Number(id)+'?append_to_response=aggregate_credits,external_ids');
  return {imdb:x.external_ids&&x.external_ids.imdb_id||'',tmdb:Number(x.id)||0,ended:/^(Ended|Canceled)$/.test(x.status||''),story:String(x.overview||'').trim(),country:(x.origin_country||[]).map(countryName).filter(Boolean).join(', '),
   year:Number(String(x.first_air_date||'').slice(0,4))||'',rating:Math.round((x.vote_average||0)*10)/10,ratingBy:'TMDB',backdrop:tmdbImage('w1280',x.backdrop_path),
   art:tmdbImage('w500',x.poster_path),genres:(x.genres||[]).map(g=>g.name),language:spokenName(x.original_language),
   people:(x.created_by||[]).map(p=>({name:p.name,role:'Création',category:'creator',photo:tmdbImage('w185',p.profile_path),tmdb:p.id}))
    .concat((x.aggregate_credits&&x.aggregate_credits.cast||[]).slice(0,12).map(p=>castMember(p.name,p.roles&&p.roles[0]&&p.roles[0].character,tmdbImage('w185',p.profile_path),p.id)))}
 },
 search:async name=>(await askTMDB('search/tv?query='+encodeURIComponent(name))).results.map(x=>({id:x.id,names:[x.name,x.original_name],date:x.first_air_date})),
 episodes:async(id,seasons)=>{
  const entries={};
  // La saison qui suit la dernière de la Freebox : ses épisodes annoncés ou déjà sortis.
  await Promise.all(seasons.concat(Math.max(...seasons)+1).map(async n=>{
   let season;
   // Une saison inconnue de TMDB ne doit pas faire perdre les autres.
   try{season=await askTMDB('tv/'+Number(id)+'/season/'+Number(n))}catch(e){if(e.status===404)return;throw e}
   for(const e of season.episodes||[])entries[n+'-'+e.episode_number]=previewEntry(e.name,e.overview,e.air_date,e.vote_average,
    tmdbImage('w300',e.still_path))
  }));
  return entries
 }
};
// Résumé en français sans clé : l'identifiant IMDb mène à la page Wikipédia exacte.
async function wikiStory(imdb){
 if(!/^tt\d+$/.test(imdb))return null;
 const data='https://www.wikidata.org/w/api.php?format=json&origin=*&action=';
 const hit=(await askJSON(data+'query&list=search&srsearch='+encodeURIComponent('haswbstatement:P345='+imdb))).query.search[0];
 if(!hit)return null;
 const link=(await askJSON(data+'wbgetentities&props=sitelinks&sitefilter=frwiki&ids='+encodeURIComponent(hit.title))).entities[hit.title].sitelinks.frwiki;
 if(!link)return null;
 const pages=(await askJSON('https://fr.wikipedia.org/w/api.php?format=json&origin=*&action=query&prop=extracts&explaintext=1&redirects=1&titles='+encodeURIComponent(link.title))).query.pages;
 return {story:wikiSynopsis(Object.values(pages)[0].extract||''),wiki:'https://fr.wikipedia.org/wiki/'+encodeURIComponent(link.title.replace(/ /g,'_'))}
}
// La section « Synopsis » si elle est remplie, sinon le premier paragraphe.
function wikiSynopsis(text){
 const parts=text.split(/^==\s*([^=\n]+?)\s*==$/m);
 const clean=s=>s.replace(/^=+.*=+$/gm,'').replace(/\s+/g,' ').trim();
 for(let i=1;i<parts.length;i+=2)if(/^(synopsis|résumé|intrigue|histoire|argument|trame|scénario)/i.test(parts[i])){
  const body=clean(parts[i+1]);if(body.length>60)return body.slice(0,900)
 }
 return clean(parts[0].split('\n')[0]).slice(0,900)
}
// Mieux vaut aucun aperçu que celui d'une autre série : le titre ou l'année doit
// correspondre, et la moitié au moins des épisodes de la Freebox doit exister.
async function findPreviews(source,items){
 const names=Array.from(new Set([seriesName(items[0]),items[0].original].map(bareTitle).filter(Boolean)));
 const wanted=new Set(names.map(norm).filter(Boolean));
 const years=items.map(f=>f.year).filter(Boolean),year=years.length?Math.min(...years):0;
 const regular=items.filter(f=>f.sn>0),tried=new Set(),seasons=Array.from(new Set(regular.map(f=>f.sn)));
 if(!regular.length)return {entries:{},id:0};
 for(const name of names){
  const found=(await source.search(name)).map((x,i)=>{
   const first=Number(String(x.date||'').slice(0,4)),exact=x.names.some(n=>wanted.has(norm(n||'')));
   const near=year>0&&first>0&&Math.abs(first-year)<=1;
   return {id:x.id,ok:exact||(near&&i===0),n:(exact?2:0)+(near?2:0)-i*.01}
  }).filter(x=>x.ok&&!tried.has(x.id)).sort((a,b)=>b.n-a.n).slice(0,2);
  for(const {id} of found){
   tried.add(id);
   const entries=await source.episodes(id,seasons);
   if(regular.filter(f=>entries[f.sn+'-'+f.en]).length*2>=regular.length)return {entries,id}
  }
 }
 return {entries:{},id:0}
}
// TMDB en français si une clé est enregistrée. TVmaze, en anglais, complète ou remplace.
async function gatherPreviews(items){
 let main={entries:{},id:0},french=false;
 if(tmdbKey())try{main=await findPreviews(tmdb,items);french=true}catch(e){}
 const entries=main.entries;
 if(main.id&&!items.some(f=>{const e=entries[f.sn+'-'+f.en];return e&&(!e.story||!e.image)}))return {entries,french,source:tmdb,id:main.id};
 let other={entries:{},id:0};
 try{other=await findPreviews(tvmaze,items)}catch(e){if(!main.id)throw e}
 if(!main.id)return {entries:other.entries,french,source:tvmaze,id:other.id};
 for(const [id,e] of Object.entries(entries)){
  const o=other.entries[id];
  // Même numéro mais autre date de diffusion : ce n'est sans doute pas le même épisode.
  if(!o||e.date&&o.date&&Math.abs(new Date(e.date)-new Date(o.date))>2*dayMs)continue;
  for(const k of ['name','story','image','date','rating'])if(!e[k])e[k]=o[k]
 }
 return {entries,french,source:tmdb,id:main.id}
}
// Le résumé de la série n'est jamais affiché en anglais.
async function gatherSheet(source,id,items){
 if(!id)return {};
 const sheet=await source.sheet(id);
 if(!sheet.art||!sheet.backdrop)try{
  const more=await cinemeta('series',sheet.imdb);
  for(const k of ['art','backdrop'])if(!sheet[k])sheet[k]=more[k]||'';
  if(!sheet.genres.length)sheet.genres=more.genres||[]
 }catch(e){}
 if(!sheet.story&&!items.some(f=>f.story&&f.story!==f.file)){
  // Sans réponse de Wikipédia, le reste de la fiche sert quand même. Nouvel essai le lendemain.
  try{Object.assign(sheet,await wikiStory(sheet.imdb))}catch(e){sheet.partial=true}
 }
 return sheet
}
// Une fiche complète est relue chaque mois. S'il manque un épisode, chaque jour.
function previewExpired(saved,items){
 if(!saved||!('sheet' in saved)||saved.sheet&&saved.sheet.people&&!('art' in saved.sheet)||tmdbKey()&&!saved.french)return true;
 const age=Date.now()-saved.stamp;
 const complete=saved.sheet&&!saved.sheet.partial&&items.every(f=>{const e=saved.entries[f.sn+'-'+f.en];return !f.sn||e&&e.image&&e.story});
 return age<0||age>(complete?30:1)*dayMs
}
function loadPreviews(serial,fresh=false){
 if(serial&&(fresh||!previewLoads.has(serial)))previewLoads.set(serial,fillPreviews(serial,fresh));
 return previewLoads.get(serial)
}
async function fillPreviews(serial,fresh){
 const key='episodes:'+serial,items=films.filter(f=>f.serial===serial);
 let saved=null;
 try{saved=await window.PoloRecord(key)||null}catch(e){}
 if(saved){previews.set(serial,saved.entries);sheets.set(serial,saved.sheet||{});showPreviews(serial)}
 if(!internet.online||!fresh&&!previewExpired(saved,items))return;
 try{
  const {entries,french,source,id}=await gatherPreviews(items);
  if(!internet.online)return;
  // Une recherche sans résultat n'efface pas une fiche déjà trouvée.
  if(!Object.keys(entries).length&&saved)Object.assign(entries,saved.entries);
  previews.set(serial,entries);showPreviews(serial);
  let sheet=null;
  try{sheet=await gatherSheet(source,id,items)}catch(e){}
  if(!internet.online)return;
  if(sheet){sheets.set(serial,sheet);showPreviews(serial)}
  await window.PoloRecord(key,{stamp:Date.now(),entries,french,sheet:sheet||saved&&saved.sheet||null})
 }catch(e){previewLoads.delete(serial)}
}
function showIntro(){
 keepPerson(()=>{
  const fresh=document.createElement('div'),focused=document.activeElement.closest('.epIntro')&&document.activeElement.dataset.a,row=$('.epIntro .team'),left=row?row.scrollLeft:0;
  // Les résumés arrivent parfois pendant le choix d'un avis : la bulle reste ouverte.
  const choosing=!!$('.epIntro .opinionPop');
  fresh.innerHTML=seriesIntro(shownEpisodes());
  if(!$('.epCover')&&fresh.querySelector('.epCover'))$('.episodePage').prepend(fresh.querySelector('.epCover'));
  $('.epIntro').replaceWith(fresh.querySelector('.epIntro'));
  if(left&&$('.epIntro .team'))$('.epIntro .team').scrollLeft=left;
  if(choosing)openOpinion($('.epIntro .opinionBtn'),shownEpisodes().map(x=>x.id),focused);
  else if(focused)focusOn($('.epIntro [data-a="'+focused+'"]')||$('.epResume'));
  const note=$('.epFrench'),lost=document.activeElement===note;
  note.hidden=!needsFrenchKey();if(lost&&note.hidden)focusEpisode()
 })
}
// Remplit l'écran affiché sans recréer les boutons : la sélection ne bouge pas.
function showPreviews(serial){
 if(show===serial&&$('.epIntro'))showIntro();
 if(show===serial)showAbsent();
 if(show===serial)for(const b of $$('.epPlay')){
  const f=by(Number(b.dataset.a.split('-')[1]));
  if(!f||!previewOf(f))continue;
  b.innerHTML=episodeContent(f);b.setAttribute('aria-label',episodeLabel(f))
 }
 if(mode==='detail'&&active.serial===serial&&previewOf(active)){
  $('.filmType').textContent=episodeHeading(active);
  showStory(active)
 }
}
const episodeHeading=f=>'Série · Saison '+Number(f.sn)+' · Épisode '+Number(f.en)+(episodeName(f)?' · '+episodeName(f):'');
const previewDate=e=>e&&e.date?new Date(e.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}):'';
function episodePicture(f){
 const e=previewOf(f),own=f.backdrop||f.art;
 return e&&e.image?'<img class="still" loading="lazy" '+pictureAttr(e.image,own)+' alt="">':own?'<img '+pictureAttr(own)+' alt="">':''
}

// Des résumés anglais sont affichés et seule une clé TMDB peut les traduire.
const needsFrenchKey=()=>internet.online&&!tmdbKey()&&shownEpisodes().some(f=>(previewOf(f)||{}).story);
// Clé TMDB personnelle : elle reste dans la TV et n'est envoyée qu'à TMDB.
function tmdbPanel(message=''){
 if(!internet.online)return;
 const saved=tmdbKey();
 modal('tmdb','<h1>Clé TMDB</h1><p class="muted">Résumés d’épisodes, photos et biographies en français, sagas et rayon « Nouveautés » sur l’accueil. Une seule clé pour tous les profils.</p><p>Crée un compte gratuit sur themoviedb.org depuis un téléphone ou un ordinateur. Dans les paramètres du compte, ouvre « API » et copie la « clé d’API » de 32 caractères.</p>'+
  '<input class="field" id="tmdb" type="text" maxlength="64" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Clé TMDB" placeholder="Clé TMDB">'+
  '<p class="muted" id="tmdbState" role="status">'+esc(message||(saved?'Une clé est enregistrée, elle finit par '+saved.slice(-4)+'.':'Sans clé, les résumés restent en anglais.'))+'</p>'+
  '<div class="actions" data-row>'+btn('tmdbsave','Enregistrer','btn primary')+(saved?btn('tmdbforget','Retirer la clé'):'')+'</div>','tmdbBox','#tmdb')
}
let checkingKey=false;
async function saveTmdbKey(){
 if(!internet.online)return;
 const field=$('#tmdb'),state=$('#tmdbState'),key=field.value.trim().toLowerCase();
 if(checkingKey)return;
 if(!/^[0-9a-f]{32}$/.test(key)){state.textContent='La clé compte 32 caractères : des chiffres et les lettres de a à f. Ici : '+key.length+'.';focusOn(field);return}
 checkingKey=true;state.textContent='Vérification de la clé…';
 try{
  await askTMDB('configuration',key);
  localStorage.setItem(tmdbSlot,key);share();
  previewLoads.clear();teamLoads.clear();completeSheets();if(show)loadTeam(seriesSheet(shownEpisodes()));
  releaseTry=0;loadReleases();loadSagas();refreshHome();
  if(state.isConnected)back();
  notify('TMDB activé')
 }catch(e){
  if(state.isConnected)state.textContent=e.status===401?'TMDB refuse cette clé. Vérifie les caractères.':'TMDB ne répond pas. Vérifie Internet et réessaie.'
 }finally{checkingKey=false}
}
function forgetTmdbKey(){
 try{localStorage.removeItem(tmdbSlot)}catch(e){}
 share();
 refreshHome();
 tmdbPanel('Clé retirée. Les résumés déjà chargés restent en français.')
}
