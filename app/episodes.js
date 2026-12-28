'use strict';
// Aperçu des épisodes : image, titre, date, note et résumé fournis par TVmaze.
// Seul le nom de la série est envoyé. Les fiches sont gardées dans la TV.
const previews=new Map(),previewLoads=new Set();
const previewHost='https://api.tvmaze.com/',previewImages='https://static.tvmaze.com/';
const dayMs=864e5;
const previewOf=f=>f.serial&&(previews.get(f.serial)||{})[f.sn+'-'+f.en]||null;
// Le nom du fichier, souvent en français, passe avant celui de TVmaze.
const episodeName=f=>episodeTitle(f)||(previewOf(f)||{}).name||'';

async function askTVmaze(path){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{
  const r=await fetch(previewHost+path,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
  if(!r.ok)throw Error('tvmaze '+r.status);
  return await r.json()
 }finally{clearTimeout(timer)}
}
const bareTitle=s=>String(s||'').replace(/\s*[([](?:19|20)\d\d[)\]]\s*$/,'').trim();
function previewEntry(e){
 const image=e.image&&e.image.medium,rating=e.rating&&e.rating.average;
 const text=e.summary?new DOMParser().parseFromString(e.summary,'text/html').body.textContent.trim():'';
 return {
  name:/^episode \d+$/i.test(e.name||'')?'':String(e.name||''),story:text,
  date:/^\d{4}-\d\d-\d\d$/.test(e.airdate||'')?e.airdate:'',
  rating:rating>0?rating:0,
  image:typeof image==='string'&&image.startsWith(previewImages)?image:''
 }
}
// Mieux vaut aucun aperçu que celui d'une autre série : le titre ou l'année doit
// correspondre, et la moitié au moins des épisodes de la Freebox doit exister.
async function findPreviews(items){
 const names=Array.from(new Set([seriesName(items[0]),items[0].original].map(bareTitle).filter(Boolean)));
 const wanted=new Set(names.map(norm).filter(Boolean));
 const years=items.map(f=>f.year).filter(Boolean),year=years.length?Math.min(...years):0;
 const regular=items.filter(f=>f.sn>0),tried=new Set();
 if(!regular.length)return {};
 for(const name of names){
  const found=(await askTVmaze('search/shows?q='+encodeURIComponent(name))).map((x,i)=>{
   const first=Number(String(x.show.premiered||'').slice(0,4)),exact=wanted.has(norm(x.show.name||''));
   const near=year>0&&first>0&&Math.abs(first-year)<=1;
   return {id:x.show.id,ok:exact||(near&&i===0),n:(exact?2:0)+(near?2:0)-i*.01}
  }).filter(x=>x.ok&&!tried.has(x.id)).sort((a,b)=>b.n-a.n).slice(0,2);
  for(const {id} of found){
   tried.add(id);
   const entries={};
   for(const e of await askTVmaze('shows/'+Number(id)+'/episodes'))if(e.number)entries[e.season+'-'+e.number]=previewEntry(e);
   if(regular.filter(f=>entries[f.sn+'-'+f.en]).length*2>=regular.length)return entries
  }
 }
 return {}
}
// Une fiche complète est relue chaque mois. S'il manque un épisode, chaque jour.
function previewExpired(saved,items){
 if(!saved)return true;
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
  const entries=await findPreviews(items);
  // Une recherche sans résultat n'efface pas une fiche déjà trouvée.
  if(!Object.keys(entries).length&&saved)Object.assign(entries,saved.entries);
  previews.set(serial,entries);showPreviews(serial);
  await window.PoloRecord(key,{stamp:Date.now(),entries})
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
