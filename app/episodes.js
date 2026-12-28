'use strict';
// Aperçu des épisodes : image, titre, date, note et résumé fournis par TMDB ou TVmaze.
// Seul le nom de la série est envoyé. Les fiches sont gardées dans la TV.
const previews=new Map(),previewLoads=new Set();
const previewHost='https://api.tvmaze.com/',previewImages='https://static.tvmaze.com/';
const dayMs=864e5;
const previewOf=f=>f.serial&&(previews.get(f.serial)||{})[f.sn+'-'+f.en]||null;
// Le nom du fichier, souvent en français, passe avant celui de la fiche.
const episodeName=f=>episodeTitle(f)||(previewOf(f)||{}).name||'';

const tmdbSlot='poloflix.tmdb';
function tmdbKey(){try{return localStorage.getItem(tmdbSlot)||''}catch(e){return ''}}

async function askJSON(url){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{
  const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
  if(!r.ok)throw Object.assign(Error('réponse '+r.status),{status:r.status});
  return await r.json()
 }finally{clearTimeout(timer)}
}
const askTMDB=(path,key=tmdbKey())=>askJSON('https://api.themoviedb.org/3/'+path+(path.includes('?')?'&':'?')+'language=fr-FR&api_key='+encodeURIComponent(key));
const bareTitle=s=>String(s||'').replace(/\s*[([](?:19|20)\d\d[)\]]\s*$/,'').trim();
function previewEntry(name,story,date,rating,image){
 return {name:/^[eé]pisode \d+$/i.test(name||'')?'':String(name||''),story:String(story||'').trim(),
  date:/^\d{4}-\d\d-\d\d$/.test(date||'')?date:'',rating:rating>0?Math.round(rating*10)/10:0,image}
}
const tvmaze={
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
const tmdb={
 search:async name=>(await askTMDB('search/tv?query='+encodeURIComponent(name))).results.map(x=>({id:x.id,names:[x.name,x.original_name],date:x.first_air_date})),
 episodes:async(id,seasons)=>{
  const entries={};
  await Promise.all(seasons.map(async n=>{
   let season;
   // Une saison inconnue de TMDB ne doit pas faire perdre les autres.
   try{season=await askTMDB('tv/'+Number(id)+'/season/'+Number(n))}catch(e){if(e.status===404)return;throw e}
   for(const e of season.episodes||[])entries[n+'-'+e.episode_number]=previewEntry(e.name,e.overview,e.air_date,e.vote_average,
    /^\/[\w-]+\.(?:jpg|png)$/.test(e.still_path||'')?'https://image.tmdb.org/t/p/w300'+e.still_path:'')
  }));
  return entries
 }
};
// Mieux vaut aucun aperçu que celui d'une autre série : le titre ou l'année doit
// correspondre, et la moitié au moins des épisodes de la Freebox doit exister.
async function findPreviews(source,items){
 const names=Array.from(new Set([seriesName(items[0]),items[0].original].map(bareTitle).filter(Boolean)));
 const wanted=new Set(names.map(norm).filter(Boolean));
 const years=items.map(f=>f.year).filter(Boolean),year=years.length?Math.min(...years):0;
 const regular=items.filter(f=>f.sn>0),tried=new Set(),seasons=Array.from(new Set(regular.map(f=>f.sn)));
 if(!regular.length)return {};
 for(const name of names){
  const found=(await source.search(name)).map((x,i)=>{
   const first=Number(String(x.date||'').slice(0,4)),exact=x.names.some(n=>wanted.has(norm(n||'')));
   const near=year>0&&first>0&&Math.abs(first-year)<=1;
   return {id:x.id,ok:exact||(near&&i===0),n:(exact?2:0)+(near?2:0)-i*.01}
  }).filter(x=>x.ok&&!tried.has(x.id)).sort((a,b)=>b.n-a.n).slice(0,2);
  for(const {id} of found){
   tried.add(id);
   const entries=await source.episodes(id,seasons);
   if(regular.filter(f=>entries[f.sn+'-'+f.en]).length*2>=regular.length)return entries
  }
 }
 return {}
}
// TMDB en français si une clé est enregistrée. TVmaze, en anglais, complète ou remplace.
async function gatherPreviews(items){
 let entries={},french=false;
 if(tmdbKey())try{entries=await findPreviews(tmdb,items);french=true}catch(e){}
 const found=Object.keys(entries).length>0;
 if(found&&!items.some(f=>{const e=entries[f.sn+'-'+f.en];return e&&(!e.story||!e.image)}))return {entries,french};
 let other={};
 try{other=await findPreviews(tvmaze,items)}catch(e){if(!found)throw e}
 if(!found)return {entries:other,french};
 for(const [id,e] of Object.entries(entries)){
  const o=other[id];
  // Même numéro mais autre date de diffusion : ce n'est sans doute pas le même épisode.
  if(!o||e.date&&o.date&&Math.abs(new Date(e.date)-new Date(o.date))>2*dayMs)continue;
  for(const k of ['name','story','image','date','rating'])if(!e[k])e[k]=o[k]
 }
 return {entries,french}
}
// Une fiche complète est relue chaque mois. S'il manque un épisode, chaque jour.
function previewExpired(saved,items){
 if(!saved||tmdbKey()&&!saved.french)return true;
 const age=Date.now()-saved.stamp;
 const complete=items.every(f=>{const e=saved.entries[f.sn+'-'+f.en];return !f.sn||e&&e.image&&e.story});
 return age<0||age>(complete?30:1)*dayMs
}
async function loadPreviews(serial){
 if(!serial||previewLoads.has(serial))return;
 previewLoads.add(serial);
 const key='episodes:'+serial,items=films.filter(f=>f.serial===serial);
 let saved=null;
 try{saved=await window.PoloRecord(key)||null}catch(e){}
 if(saved){previews.set(serial,saved.entries);showPreviews(serial)}
 if(!previewExpired(saved,items))return;
 try{
  const {entries,french}=await gatherPreviews(items);
  // Une recherche sans résultat n'efface pas une fiche déjà trouvée.
  if(!Object.keys(entries).length&&saved)Object.assign(entries,saved.entries);
  previews.set(serial,entries);showPreviews(serial);
  await window.PoloRecord(key,{stamp:Date.now(),entries,french})
 }catch(e){previewLoads.delete(serial)}
}
// Remplit l'écran affiché sans recréer les boutons : la sélection ne bouge pas.
function showPreviews(serial){
 if(show===serial)for(const b of $$('.epPlay')){
  const f=by(Number(b.dataset.a.split('-')[1]));
  if(!f||!previewOf(f))continue;
  b.innerHTML=episodeContent(f);b.setAttribute('aria-label',episodeLabel(f))
 }
 if(mode==='detail'&&active.serial===serial&&previewOf(active)){
  $('.filmType').textContent=episodeHeading(active);
  $('.plot').textContent=shortStory(active)
 }
}
const episodeHeading=f=>'Série · Saison '+Number(f.sn)+' · Épisode '+Number(f.en)+(episodeName(f)?' · '+episodeName(f):'');
const previewDate=e=>e&&e.date?new Date(e.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}):'';
function episodePicture(f){
 const e=previewOf(f),own=f.backdrop||f.art;
 return e&&e.image?'<img class="still" loading="lazy" src="'+esc(e.image)+'" alt="">':own?'<img '+pictureAttr(own)+' alt="">':''
}

// Clé TMDB personnelle : elle reste dans la TV et n'est envoyée qu'à TMDB.
function tmdbPanel(message=''){
 const saved=tmdbKey();
 modal('tmdb','<h1>Résumés en français</h1><p>Crée un compte gratuit sur themoviedb.org depuis un téléphone ou un ordinateur. Dans les paramètres du compte, ouvre « API » et copie la « clé d’API » de 32 caractères.</p>'+
  '<input class="field" id="tmdb" type="text" maxlength="64" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Clé TMDB" placeholder="Clé TMDB">'+
  '<p class="muted" id="tmdbState" role="status">'+esc(message||(saved?'Une clé est enregistrée, elle finit par '+saved.slice(-4)+'.':'Sans clé, les résumés restent en anglais.'))+'</p>'+
  '<div class="actions" data-row>'+btn('tmdbsave','Enregistrer','btn primary')+(saved?btn('tmdbforget','Retirer la clé'):'')+'</div>','tmdbBox','#tmdb')
}
let checkingKey=false;
async function saveTmdbKey(){
 const field=$('#tmdb'),state=$('#tmdbState'),key=field.value.trim().toLowerCase();
 if(checkingKey)return;
 if(!/^[0-9a-f]{32}$/.test(key)){state.textContent='La clé compte 32 caractères : des chiffres et les lettres de a à f. Ici : '+key.length+'.';focusOn(field);return}
 checkingKey=true;state.textContent='Vérification de la clé…';
 try{
  await askTMDB('configuration',key);
  localStorage.setItem(tmdbSlot,key);
  previewLoads.clear();if(show)loadPreviews(show);
  if(state.isConnected)back();
  notify('Résumés en français activés')
 }catch(e){
  if(state.isConnected)state.textContent=e.status===401?'TMDB refuse cette clé. Vérifie les caractères.':'TMDB ne répond pas. Vérifie Internet et réessaie.'
 }finally{checkingKey=false}
}
function forgetTmdbKey(){
 try{localStorage.removeItem(tmdbSlot)}catch(e){}
 tmdbPanel('Clé retirée. Les résumés déjà chargés restent en français.')
}
