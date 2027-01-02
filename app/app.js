'use strict';
const api=path=>path;
function pictureAttr(value,fallback){
 return 'data-art="'+esc(value)+'"'+(fallback&&fallback!==value?' data-fallback="'+esc(fallback)+'"':'')
}
// Une affiche choisie à la main peut ne pas avoir encore été téléchargée.
// En cas de correction du titre, ne pas reprendre l'affiche du mauvais film.
function posterAttr(f,value=f.art){
 const original=f.unfixed&&((fixOf(f)||{}).sheet||f.unfixed).art;
 return pictureAttr(value,value===f.art?original:f.art)
}
const films=[],photos={};
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s)), topbar=$('#top'), main=$('#main'), overlay=$('#overlay'), input=$('#file');
const paths={
 search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
 plus:'<path d="M12 4v16M4 12h16"/>',check:'<path d="m4 12 5 5L20 6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.25"/>',
 play:'<path fill="currentColor" stroke="none" d="M5 4Q5 1 8 3L21 11Q23 12 21 13L8 21Q5 23 5 20Z"/>',
 restart:'<path d="M3 4v6h6M3.3 10a9 9 0 1 1 1.4 7"/>',
 minus:'<path d="M4 12h16"/>',
 star:'<path fill="currentColor" stroke="none" d="m12 1 3.3 7 7.7 1-5.6 5.4 1.4 7.6-6.8-3.7L5.2 22l1.4-7.6L1 9l7.7-1Z"/>',
 down:'<path d="m6 9 6 6 6-6"/>',next:'<path d="m9 6 6 6-6 6"/>',prev:'<path d="m15 6-6 6 6 6"/>',close:'<path d="m5 5 14 14m0-14L5 19"/>',
 heart:'<path d="M12 21 3.8 13C-2 6 7 0 12 6c5-6 14 0 8.2 7Z"/>',hide:'<path d="m3 3 18 18M10 5C16 3 21 10 22 12c-.3.7-1.6 2.5-3 3.8M6 6Q3 8 2 12c2 4 7 9 14 6M10 10a3 3 0 0 0 4 4"/>',
 thumb:'<path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>',
 thumbs:'<path d="M9.3 12.3V9.5a2.1 2.1 0 0 0-2.1-2.1l-2.8 6.3v7.7h7.9a1.4 1.4 0 0 0 1.4-1.19l.97-6.3a1.4 1.4 0 0 0-1.4-1.61zM4.4 21.4H2.3a1.4 1.4 0 0 1-1.4-1.4v-4.9a1.4 1.4 0 0 1 1.4-1.4h2.1M16.3 16.6h4a1.4 1.4 0 0 0 1.4-1.19l.97-6.3a1.4 1.4 0 0 0-1.4-1.61h-3.97V4.7a2.1 2.1 0 0 0-2.1-2.1l-2.8 6.3v1.5"/>',
 thumbdown:'<path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/>',
 folder:'<path d="M2 6q0-2 2-2h6l2 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z"/>',
 stack:'<path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
 tune:'<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+paths[k]+'</svg>';
const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const btn=(a,t,c='btn',label='')=>'<button class="'+c+'" data-a="'+a+'" '+(label?'aria-label="'+esc(label)+'"':'')+'>'+t+'</button>';
const plain=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
// Les mêmes noms et genres reviennent des milliers de fois.
const plainNames=new Map();
function norm(s){
 let v=plainNames.get(s);
 if(v===undefined){v=plain(s);plainNames.set(s,v)}
 return v
}
const trackLanguages={fr:'Français',fra:'Français',fre:'Français',en:'Anglais',eng:'Anglais',es:'Espagnol',spa:'Espagnol',ja:'Japonais',jpn:'Japonais',de:'Allemand',ger:'Allemand',deu:'Allemand',it:'Italien',ita:'Italien',ko:'Coréen',kor:'Coréen',zh:'Chinois',chi:'Chinois',zho:'Chinois',ar:'Arabe',ara:'Arabe',ru:'Russe',rus:'Russe',pt:'Portugais',por:'Portugais',nl:'Néerlandais',nld:'Néerlandais',dut:'Néerlandais',hi:'Hindi',hin:'Hindi',tr:'Turc',tur:'Turc',pl:'Polonais',pol:'Polonais'};
function cleanGenres(values){
 const out=new Map();
 for(const value of values){
  const name=String(value||'').trim(),key=norm(name);
  if(!key)continue;
  if(['scififantasy','sciencefictionetfantastique','sciencefictionfantastique'].includes(key)){
   out.set('sciencefiction','Science-fiction');out.set('fantastique','Fantastique')
  }else if(['sciencefiction','scifi','sf'].includes(key))out.set('sciencefiction','Science-fiction');
  else if(['coreen','coreenne','korean'].includes(key))out.set('coreen','Coréen');
  else if(['francais','francaise','french'].includes(key))out.set('francais','Français');
  else if(['western','westerns'].includes(key))out.set('western','Western');
  else if(!out.has(key))out.set(key,name)
 }
 return Array.from(out.values())
}
const originCodes=x=>String(x||'').split(/[,;/|]|\s+et\s+/i).map(norm).filter(Boolean);
function korean(f){
 const tokens=originCodes;
 return tokens(f.country).some(k=>['kr','kor','kp','prk','korea','southkorea','northkorea','republicofkorea','coree','coreedusud','coreedunord','republiquedecoree'].includes(k))
  ||tokens(f.language).some(k=>['ko','kor','korean','coreen','kokr'].includes(k))
}
// Origine et non langue audio. Une coproduction américaine où la France figure ne suffit pas.
function french(f){
 const countries=originCodes(f.country),languages=originCodes(f.language);
 const isFrance=k=>['fr','fra','france'].includes(k);
 const spoken=languages.length>0&&['fr','fra','fre','frfr','french','francais'].includes(languages[0]);
 if(!countries.length)return spoken;
 if(!countries.some(isFrance))return false;
 return spoken||countries.every(isFrance)||(!languages.length&&isFrance(countries[0]))
}
const originGenres=f=>[korean(f)&&'Coréen',french(f)&&'Français'].filter(Boolean);
const langChoices=['Français','Anglais',...Array.from(new Set(Object.values(trackLanguages))).filter(v=>!['Français','Anglais'].includes(v)).sort((a,b)=>a.localeCompare(b,'fr'))];
const languageOptions=[['Automatique','Version originale',...langChoices],['Désactivés',...langChoices]];
const defaultLanguages=values=>languageOptions.map((options,c)=>values&&options.includes(values[c])?values[c]:options[0]);
// Même libellé pour une langue d’origine et pour une piste audio, réglages indépendants.
function trackLanguage(input){
 const value=String(input||'').trim().toLowerCase();
 const code=value.split(/[-_]/)[0];
 const aliases={english:'Anglais',french:'Français',korean:'Coréen',japanese:'Japonais',german:'Allemand',spanish:'Espagnol',italian:'Italien',chinese:'Chinois',mandarin:'Chinois',portuguese:'Portugais'};
 return trackLanguages[code]||aliases[value]||langChoices.find(name=>norm(name)===norm(value))||''
}
const firstLanguage=value=>trackLanguage(String(value||'').split(/[,;/|]|\s+et\s+/i)[0]);
const cinemaRatings=[0,5,6,6.5,7,7.5,8];
function cinemaDefaults(saved){
 const c=saved||{},names=list=>Array.isArray(list)?list.filter(x=>typeof x==='string'&&x.length<=80):[];
 const languages=names(c.languages);
 return {discovery:['only','more'].includes(c.discovery)?c.discovery:'first',
  excluded:cleanGenres(names(c.excluded)),languages:langChoices.filter(name=>languages.includes(name)),
  minimum:cinemaRatings.includes(c.minimum)?c.minimum:0}
}
const profile=(name,genres=[])=>({name,genres,list:[],like:[],love:[],dislike:[],people:[],hide:[],dismissed:[],resume:{},seen:{},elsewhere:{},pistes:{}});
const profileKey='poloflix.08.tv';
// Au-delà de 95 % de la durée, seul le générique reste en général.
const nearEnd=(t,d)=>d>0&&t>=d*.95;
function readState(key){
 try{
  const v=JSON.parse(localStorage.getItem(key));
  if(v&&Array.isArray(v.users)&&v.users.length)return v
 }catch(e){}
 return null
}
function roster(list){
 if(!Array.isArray(list)||list.length!==4||!list.every(n=>typeof n==='string'&&n.trim()&&n.length<=32))return null;
 const names=list.map(n=>n.trim());
 return new Set(names.map(norm)).size===4?names:null
}
function loadProfiles(){
 const saved=readState(profileKey);
 const old=saved||readState('poloflix.tv4');
 const prior=old&&old.users.filter(x=>x&&typeof x.name==='string'&&x.name.trim())||[];
 const names=roster(window.POLO_PROFILES)||roster(prior.map(x=>x.name));
 // Un ancien catalogue peut encore être utilisé avant la prochaine synchronisation.
 const users=(names||(prior.length?prior.map(x=>x.name):['Maison'])).map(name=>{
  const prev=prior.find(x=>norm(x.name)===norm(name));
  const result=profile(name);
  if(prev){
   for(const k of ['genres','list','like','love','dislike','hide','people'])if(Array.isArray(prev[k]))result[k]=prev[k].filter(x=>k==='genres'||k==='people'?typeof x==='string':Number.isSafeInteger(x));
   if(Array.isArray(prev.dismissed))result.dismissed=prev.dismissed.filter(k=>Number.isSafeInteger(k)||typeof k==='string'&&k.startsWith('s:'));
   for(const k of ['resume','seen','elsewhere','pistes'])if(prev[k]&&typeof prev[k]==='object')result[k]=prev[k]
  }
  // Les anciennes versions gardaient en reprise les titres quittés au générique.
  for(const [id,r] of Object.entries(result.resume))if(r&&nearEnd(r.t,r.d)){
   if(!result.seen[id])result.seen[id]=r.stamp||true;
   delete result.resume[id]
  }
  result.languages=defaultLanguages(prev&&prev.languages);
  result.cinema=cinemaDefaults(prev&&prev.cinema);
  result.genres=cleanGenres(result.genres);
  result.hideSeen=!!(prev&&prev.hideSeen===true);
  result.autoNext=!prev||prev.autoNext!==false;
  result.replaySubs=!prev||prev.replaySubs!==false;
  result.subs={size:[0,1,2,3].includes(prev&&prev.subs&&prev.subs.size)?prev.subs.size:1,back:[0,1,2].includes(prev&&prev.subs&&prev.subs.back)?prev.subs.back:0};
  result.sort={films:String(prev&&prev.sort&&prev.sort.films||''),series:String(prev&&prev.sort&&prev.sort.series||'')};
  return result
 });
 const lastUser=old&&Number.isInteger(old.who)&&old.users[old.who];
 const who=lastUser&&typeof lastUser.name==='string'?users.findIndex(x=>norm(x.name)===norm(lastUser.name)):-1;
 return {who,users,needsSync:!names}
}
let state=loadProfiles();
let user=state.users[state.who]||null, page='home',genre='',query='',slide=0,active=null,last=null,mode='',draft=[],pending=null,timer;
const available={},lookup=new Map(),genres=[];
const by=id=>lookup.get(id);
// Commandes et retours des écrans ajoutés par les autres fichiers : action ou mode → fonction.
const actions={},backs={};
function indexCatalogue(){
 for(const f of films)delete available[f.id];
 films.length=genres.length=0;lookup.clear();
 for(const f of window.POLOFLIX_MEDIA){
  f.genres=cleanGenres([...f.genres,...originGenres(f)]);
  films.push(f);available[f.id]=f.url;lookup.set(f.id,f)
 }
 learnGenres(films)
}
indexCatalogue();
// Un genre apparu avec une nouvelle fiche devient un filtre de « Films ».
function learnGenres(items){
 const known=new Set(genres),size=known.size;
 for(const f of items)for(const g of f.genres)known.add(g);
 if(known.size===size)return;
 // La liste est rangée : le filtre actif est retenu par son nom, pas par sa place.
 genres.splice(0,genres.length,...cleanGenres(Array.from(known)).sort((a,b)=>a.localeCompare(b,'fr')))
}
// Vidéos ajoutées ou modifiées par la recherche au lancement, sans recharger l'application.
let stale=false;
function updateMedia(changed,lost=[]){
 for(const f of changed){
  f.genres=cleanGenres([...f.genres,...originGenres(f)]);
  const old=by(f.id);
  previewLoads.delete(f.serial);
  if(old){if(!f.measured)f.measured=old.measured;Object.assign(old,f);for(const cache of [searchText,filmTokens,filmPeople])cache.delete(old)}
  else{films.push(f);lookup.set(f.id,f)}
  available[f.id]=f.url
 }
 for(const id of lost){
  const i=films.findIndex(f=>f.id===id);
  if(i>=0&&active!==films[i]){films.splice(i,1);lookup.delete(id);delete available[id]}
 }
 // Une nouvelle adresse UPnP peut remplacer les champs d'une fiche en mémoire.
 // Restaurer la fiche sur l'objet utilisé par les cartes et le lecteur.
 const updated=changed.map(f=>by(f.id));
 applySheets(updated);learnGenres(updated);
 shown=advice=tokenWeights=netflixIndex=null;vectors.clear();netflixCache.clear();
 applyNetflix();
 if(mode||page==='search')stale=true;else refreshPage()
}
// TizenBrew peut télécharger à nouveau tous les scripts sur location.reload().
// Après un import hors ligne, réinitialiser seulement les données en mémoire.
function replaceCatalogue(){
 if(mode)closeBox();
 state=loadProfiles();user=state.users[state.who]||null;
 active=last=shown=advice=tokenWeights=netflixIndex=null;stale=false;
 for(const cache of [vectors,searchText,searchNames,filmTokens,filmPeople,previewLoads,teamLoads,introLoads,previews,sheets,teams,netflixCache])cache.clear();
 sagaDone={count:-1,at:0};
 indexCatalogue();readNetflix();applySheets();learnGenres(films);applyNetflix();
 topbar.innerHTML=main.innerHTML='';
 navigate('home')
}
function refreshPage(){
 stale=false;
 if(!user)return;
 const el=document.activeElement,key=el&&el.dataset&&el.dataset.a,rail=el&&el.closest('.rail'),title=rail&&rail.parentNode.querySelector('h2').textContent;
 // La une peut changer de titre à l'arrivée des nouveautés : la sélection y reste.
 const onHero=!!key&&!!el.closest('.hero');
 render();
 if(!key)return;
 const same=$$('[data-a="'+key+'"]');
 focusOn(same.find(x=>title&&x.closest('.rail')&&x.closest('.rail').parentNode.querySelector('h2').textContent===title)||same[0]||onHero&&heroSpot()||$('.nav.active'))
}
let show='',libraryTab=0,searchType=0;
// Un titre par série dans les rayons, une ligne par fichier dans la saison.
let season=null, showSource=null, seriesTarget=0;
function uniqueShows(items){
 const seen=new Set();
 return items.filter(f=>{
  if(!f.serial)return true;
  if(seen.has(f.serial))return false;
  seen.add(f.serial);return true
 })
}
const countLabel=(n,s)=>n+' '+s+(n>1?'s':'');
const seasonLabel=n=>Number(n)===0?'Hors-série':'Saison '+Number(n);
const episodeOrder=(a,b)=>a.sn-b.sn||a.en-b.en||String(a.file||'').localeCompare(b.file||'','fr',{numeric:true});
// Épisode suivant visible, sans relire un doublon ni passer des hors-série à la saison 1.
function nextEpisode(f){
 if(!f||!f.serial)return null;
 return seriesItems(f.serial).find(x=>available[x.id]&&(x.sn===f.sn?x.en>f.en:f.sn>0&&x.sn>f.sn))||null
}
// L'épisode à proposer pour une série : celui en cours, sinon celui qui suit le dernier vu.
function continueSeries(items){
 let ongoing=null,ended=null,endStamp=0;
 for(const f of items){
  const r=user.resume[f.id],stamp=user.elsewhere[f.id]?0:Number(user.seen[f.id])||0;
  if(r&&(!ongoing||r.stamp>user.resume[ongoing.id].stamp))ongoing=f;
  if(stamp&&stamp>=endStamp){ended=f;endStamp=stamp}
 }
 if(ended&&(!ongoing||endStamp>user.resume[ongoing.id].stamp)){
  const next=nextEpisode(ended);
  if(next&&!user.seen[next.id])return {f:next,stamp:endStamp}
 }
 return ongoing&&{f:ongoing,stamp:user.resume[ongoing.id].stamp}
}
function continueWatching(){
 const rows=[],dismissed=new Set(user.dismissed);
 for(const f of uniqueShows(visible())){
  if(dismissed.has(titleKey(f)))continue;
  const row=f.serial?continueSeries(seriesItems(f.serial)):user.resume[f.id]&&{f,stamp:user.resume[f.id].stamp};
  if(row)rows.push(row)
 }
 return rows.sort((a,b)=>b.stamp-a.stamp).map(x=>x.f)
}
const seriesName=f=>f.title.replace(/\s*·\s*S\d+\s*E\d+$/i,'').trim()||f.serial;
function seriesCard(f,note=''){
 const items=seriesItems(f.serial),name=seriesName(f);
 const picture=items.find(x=>x.art)||f;
 const status=note||(user.resume[f.id]?'Reprendre · S'+f.sn+' E'+f.en:countLabel(new Set(items.map(x=>x.sn)).size,'saison')+' · '+countLabel(items.length,'épisode'));
 const tick=items.some(x=>user.list.includes(x.id))?'<span class="tick">'+icon('check')+'</span>':'';
 return btn('show-'+f.id,seriesArt(picture)+'<span class="caption" style="--hue:'+((f.id%360+207)%360)+'">'+
  '<small>'+esc(status)+'</small><b>'+esc(name)+'</b></span>'+tick,'poster serie',name+' · '+status)
}
function openSeries(f,button){
 if(!f)return;
 // Une série ouverte depuis une autre garde l’écran de départ.
 if(!show)showSource={page,query,genre,slide,top:scrollY,place:positionOf(mode&&last||button),offsets:railOffsets()};
 if(mode)closeBox();
 show=f.serial;page='series';
 const items=seriesItems(show);
 const target=(showSource.page==='search'||showSource.page==='list')?f:(upNext(items)||f);
 seriesTarget=target.id;
 season=target.sn;browsing=false;render(true);loadTeam(target);
 focusOn($('.epResume')||$('.goBack'))
}
function leaveSeries(){
 const prev=showSource;
 showSource=null;season=null;show='';
 if(!prev){navigate('series');return}
 page=prev.page;query=prev.query;genre=prev.genre;slide=prev.slide;
 render(true);
 for(const r of $$('.rail'))r.scrollLeft=prev.offsets.get(r.getAttribute('aria-label'))||0;
 const target=returnTarget(prev.place);
 window.scrollTo(0,prev.top);
 focusOn(target)
}
function episodeTitle(f){
 const base=String(f.file||'').replace(/\.[a-z0-9]{2,5}$/i,'').replace(/[._]+/g,' ');
 const tag=base.match(/(?:^|\b)(?:s(?:aison)?\s*\d{1,2}\s*[- ]?[eé](?:p(?:isode)?|pisode)?\s*|\d{1,2}x)\d{1,3}\b/i)
   ||base.match(/^(?:[eé](?:p(?:isode)?)?\s*)?\d{1,3}\b/i);
 if(!tag)return '';
 const name=base.slice(tag.index+tag[0].length).split(/\b(?:1080[pi]|720p|2160p|480p|4k|multi\w*|vost\w*|vf[fqi]?|vo|truefrench|french|web(?:[ -]?dl|rip)?|bluray|blu-ray|hd\w*|remux|dts\w*|dvdrip|bdrip|x26[45]|h ?26[45]|aac\w*|ac3|hevc|amzn|nf|ddp?\d*)\b/i)[0]
   .replace(/^[\s–—\-:()[\]]+|[\s–—\-:()[\]]+$/g,'').trim();
 return name.length<=96&&/[a-zÀ-ÿ]/i.test(name)&&!/^([eé]pisode|ep?)\s*\d+$/i.test(name)&&norm(name)!==norm(show)?name:''
}
const twoDigits=n=>String(Math.floor(n)).padStart(2,'0');
const resumeTime=r=>r.t<3600?Math.floor(r.t/60)+':'+twoDigits(r.t%60):Math.floor(r.t/3600)+':'+twoDigits(r.t/60%60)+':'+twoDigits(r.t%60);
function remaining(r){
 if(!r||!(r.d>r.t))return '';
 const minutes=Math.ceil((r.d-r.t)/60);
 return 'Encore '+(minutes<60?minutes+' min':Math.floor(minutes/60)+'h'+(minutes%60?twoDigits(minutes%60):''))
}
function progressBar(r){
 if(!r||!(r.d>0&&r.t>0))return '';
 return '<span class="bar" aria-hidden="true"><span style="width:'+Math.min(100,100*r.t/r.d)+'%"></span></span>'
}
// Deux fichiers pour un même épisode : leur nom permet de les distinguer.
function rowName(f){
 const twin=!episodeTitle(f)&&visible().some(x=>x!==f&&x.serial===f.serial&&x.sn===f.sn&&x.en===f.en);
 return twin?f.file:episodeName(f)
}
function episodeLabel(f){
 const r=user.resume[f.id];
 return (r?'Reprendre':'Lire')+' · Épisode '+Number(f.en)+' '+rowName(f)+(r?' à '+resumeTime(r):user.seen[f.id]?' · Vu':'')
}
function episodeContent(f){
 const r=user.resume[f.id],e=previewOf(f),name=rowName(f),length=timeLabel(f);
 const progress=r&&r.d>0?Math.max(0,Math.min(100,100*r.t/r.d)):0;
 const facts=[name?'Épisode '+Number(f.en):'',previewDate(e),e&&e.rating?'★ '+String(e.rating).replace('.',','):''].filter(Boolean).map(esc).join(' · ');
 const status=r?'<span class="epProgress">Reprendre à '+resumeTime(r)+'</span>':
  user.seen[f.id]?'<span class="epDone">'+icon('check')+'Vu</span>':'';
 return '<span class="epThumb">'+episodePicture(f)+'<span class="epCircle">'+icon('play')+'</span>'+
   '<span class="epDuration"'+(length?'':' hidden')+'>'+length+'</span>'+(r?'<i class="epBar"><b style="width:'+progress+'%"></b></i>':'')+'</span>'+
  '<span class="epName"><strong>'+esc(name||'Épisode '+Number(f.en))+'</strong><span class="epFacts">'+(facts?'<span>'+facts+'</span>':'')+status+'</span>'+
   (e&&e.story?'<span class="epStory">'+esc(e.story)+'</span>':'')+'</span>'
}
function episodeRow(f){
 return '<li>'+btn('episode-'+f.id,episodeContent(f),'epPlay',episodeLabel(f))+
   btn('open-'+f.id,icon('info'),'epInfo','Fiche · Épisode '+Number(f.en))+'</li>'
}
// L'épisode du bouton principal : en cours, sinon suivant, sinon premier non vu.
function upNext(items){
 const next=continueSeries(items),regular=items.filter(f=>f.sn>0);
 return next&&next.f||regular.find(f=>!user.seen[f.id])||regular[0]||items[0]
}
// La fiche la plus complète de la série : tous les épisodes ne sont pas toujours renseignés.
const seriesSheet=items=>items.find(x=>x.story&&x.story!==x.file&&credits(x).length)||items.find(x=>credits(x).length)||items.find(x=>x.story&&x.story!==x.file)||items[0];
function seasonSpan(items){
 const n=Array.from(new Set(items.map(x=>x.sn).filter(Boolean)));
 return !n.length?'Hors-série':n.length===1?'Saison '+n[0]:n[n.length-1]-n[0]===n.length-1?'Saisons '+n[0]+' à '+n[n.length-1]:countLabel(n.length,'saison')
}
function seriesIntro(items){
 const f=upNext(items),sheet=seriesSheet(items),team=credits(sheet),online=sheetOf(sheet),name=seriesName(items[0]);
 // Sans note IMDb, celle de TVmaze reste affichée. Celle de TMDB ne l'est pas.
 const rating=!scoreList(sheet).some(x=>x.key==='imdb')&&online.ratingBy==='TVmaze'?Number(online.rating):0;
 const wide=(items.find(x=>x.backdrop)||online).backdrop,story=synopsisOf(sheet);
 const verb=user.resume[f.id]?'Reprendre':user.seen[f.id]?'Revoir':items.some(x=>user.seen[x.id])?'Continuer':'Voir';
 const has=field=>items.some(x=>user[field].includes(x.id));
 const makers=team.filter(p=>p.category==='creator'||p.category==='director').map(p=>p.name);
 const cast=team.map(personButton).join('');
 const facts=[['De',Array.from(new Set(makers)).slice(0,4).join(', ')],['Pays',sheet.country||online.country],['Année',sheet.year||online.year]].filter(x=>x[1]);
 return (wide?'<div class="epCover"><img '+pictureAttr(wide)+' alt=""></div>':'')+
  '<div class="epIntro"><div class="epSheet"><div><h1'+(name.length>35?' class="longTitle"':'')+'>'+esc(name)+'</h1>'+
  '<div class="filmMeta">'+['Série',...sheet.genres.slice(0,2),seasonSpan(items)].map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>'+
  '<div class="epActions">'+btn('start-'+f.id,icon('play')+verb+' épisode '+Number(f.en)+' · '+(f.sn?'saison '+Number(f.sn):'hors-série'),'btn epResume')+
  btn('serieslist',icon(has('list')?'check':'plus'),'btn round',has('list')?'Retirer de ma liste':'Ajouter à ma liste')+
  opinionButtons(items.map(x=>x.id),'series')+'</div>'+
  seriesTools(f,items)+'</div>'+
  '<div class="epAbout">'+scoreLine(sheet)+'<p class="epPlot">'+esc(story||'Résumé indisponible en français.')+'</p>'+
  facts.map(([k,v])=>'<p><span>'+k+' :</span> '+esc(v)+'</p>').join('')+
  (rating>0?'<p class="score">★ '+esc(String(rating).replace('.',','))+' / 10</p>':'')+'</div></div>'+
  (cast?'<h2>'+(team[0].category==='cast'?'Avec':'Création et distribution')+'</h2><div class="team">'+cast+'</div>':'')+
  btn('showepisodes',countLabel(items.length,'épisode')+icon('down'),'epMore','Voir les épisodes')+'</div>'
}
// La série entière entre ou sort, quel que soit l'épisode ajouté au départ.
function toggleSeries(field,button,serial=show){
 const ids=new Set(films.filter(f=>f.serial===serial).map(f=>f.id)),on=user[field].some(id=>ids.has(id));
 user[field]=user[field].filter(id=>!ids.has(id));
 if(!on)user[field].push(seriesSheet(seriesItems(serial)).id);
 save();render();focusOn($('[data-a="'+button+'"]'));
 notify(field==='like'?'Recommandations mises à jour':on?'Retiré de ma liste':'Ajouté à ma liste')
}
function rateSeries(value,button,serial=show){
 rate(films.filter(f=>f.serial===serial).map(f=>f.id),seriesSheet(seriesItems(serial)).id,value);
 save();render();focusOn($('[data-a="'+button+'"]'));notify(opinionNote())
}
function episodeBrowser(items){
 const groups=new Map();
 for(const x of items){if(!groups.has(x.sn))groups.set(x.sn,[]);groups.get(x.sn).push(x)}
 // Épisodes sortis ou annoncés qui ne sont pas sur la Freebox : grisés, à leur place dans la saison.
 const absent=absentEpisodes(items[0].serial);
 for(const x of absent)if(!groups.has(x.sn))groups.set(x.sn,[]);
 if(!groups.has(season))season=items[0].sn;
 const own=groups.get(season),rows=own.concat(absent.filter(x=>x.sn===season)).sort((a,b)=>a.en-b.en);
 const choices=Array.from(groups.keys()).sort((a,b)=>a-b).map(n=>'<button class="seasonChoice'+(groups.get(n).length?'':' absentSeason')+'" data-a="season-'+Number(n)+'" aria-pressed="'+(n===season)+'">'+
  seasonLabel(n)+(n===season?icon('check'):'')+'<span>'+(groups.get(n).length||'Absente')+'</span></button>').join('');
 return '<div class="epBrowser" data-absent="'+absentMark(absent)+'"><div class="epSeasons"><h2>Saisons</h2><div class="seasonScroll" role="group" aria-label="Saisons">'+choices+
  '</div></div><div class="epList"><h2>'+seasonLabel(season)+'<button class="epFrench" data-a="tmdb"'+(needsFrenchKey()?'':' hidden')+'>Résumés en anglais · Passer en français</button><span>'+countLabel(own.length,'épisode')+absentNote(rows)+'</span></h2>'+
  '<ol class="epScroll" aria-label="Épisodes">'+rows.map(x=>x.absent?absentRow(x):episodeRow(x)).join('')+'</ol></div></div>'
}
const shownEpisodes=()=>seriesItems(show);
function seriesPage(){
 const items=shownEpisodes(),seasons=new Set(items.map(x=>x.sn)).size;
 return '<div class="episodePage'+(browsing||!items.length?' browsing':'')+'"><div class="epHeading">'+btn('returnshows',icon('prev')+'Retour','goBack')+
  '<h1>'+esc(items.length?seriesName(items[0]):show)+'</h1><span>'+countLabel(seasons,'saison')+' · '+countLabel(items.length,'épisode')+'</span></div>'+
  (items.length?seriesIntro(items)+episodeBrowser(items):'<p class="empty">Aucun épisode visible pour ce profil.</p>')+'</div>'
}
// Deux vues : la présentation de la série, puis les épisodes. focusOn passe de
// l'une à l'autre, car un bouton caché ne peut pas recevoir la sélection.
let browsing=false;
function browseEpisodes(on){
 const page=$('.episodePage');
 browsing=on;if(page)page.classList.toggle('browsing',on)
}
function focusEpisode(){focusOn($('[data-a="episode-'+seriesTarget+'"]')||$('.epPlay'))}
function selectSeason(n,enter){
 if(n!==season){season=n;$('.epBrowser').outerHTML=episodeBrowser(shownEpisodes())}
 const selected=$('.seasonChoice[aria-pressed="true"]');
 focusOn(selected);
 if(enter)focusOn($('.epPlay'))
}
function focusBelowActions(){
 const target=$('.epIntro .watchTools button')||$('.epIntro .personTile');
 if(target)focusOn(target);else focusEpisode()
}
function episodeKeys(el,key){
 if(!el.closest('.episodePage')||key<37||key>40)return false;
 const up=key===38,down=key===40,left=key===37;
 const selected=$('.seasonChoice[aria-pressed="true"]');
 if(el.classList.contains('goBack')){
  if(up)focusOn($('.nav.active'));
  else if(down||key===39)focusOn($('.epResume')||selected);
 }else if(el.classList.contains('epResume')){
  if(up)focusOn($('.goBack'));
  else if(down)focusBelowActions();
  else if(key===39)focusOn(el.nextElementSibling)
 }else if(el.closest('.epIntro')){
  const tile=el.classList.contains('personTile'),more=el.classList.contains('epMore');
  if(up){
   if(more||tile)focusOn(more&&$('.epIntro .personTile')||$('.epIntro .watchTools button')||$('.epResume'));
   else focusOn(el.closest('.watchTools')?$('.epResume'):$('.goBack'))
  }else if(down){
   if(el.closest('.epActions'))focusBelowActions();
   else if(el.closest('.watchTools')&&$('.epIntro .personTile'))focusOn($('.epIntro .personTile'));
   else focusEpisode()
  }
  else if(!more)focusOn(left?el.previousElementSibling:el.nextElementSibling)
 }else if(el.classList.contains('epFrench')){
  if(up)focusOn($('.epResume'));
  else if(down)focusOn($('.epPlay'));
  else if(left)focusOn(selected)
 }else if(el.classList.contains('seasonChoice')){
  if(window.innerWidth<=800){
   const next=left?el.previousElementSibling:el.nextElementSibling;
   if(up)focusOn($('.epResume'));
   else if(down)focusOn($('.epPlay'));
   else if(next)selectSeason(Number(next.dataset.a.split('-')[1]),false)
  }else if(key===39)selectSeason(Number(el.dataset.a.split('-')[1]),true);
  else if(left)focusOn($('.goBack'));
  else{
   const next=up?el.previousElementSibling:el.nextElementSibling;
   if(next)selectSeason(Number(next.dataset.a.split('-')[1]),false);
   else if(up)focusOn($('.epResume'))
  }
 }else{
  const row=el.closest('li'),info=el.classList.contains('epInfo');
  if(left)focusOn(info?row.firstElementChild:selected);
  else if(key===39)focusOn(row.lastElementChild);
  else{
   const next=down?row.nextElementSibling:row.previousElementSibling;
   if(next)focusOn(info?next.lastElementChild:next.firstElementChild);
   else if(up)focusOn($('.epFrench:not([hidden])')||$('.epResume'))
  }
 }
 return true
}

const sortedSeries=items=>uniqueShows(items).sort((a,b)=>a.serial.localeCompare(b.serial,'fr'));
// Appelé à chaque donnée à garder aussi sur la Freebox (partage.js).
const share=()=>{if(window.PoloPartage)window.PoloPartage.changed()};
const save=()=>{shown=null;try{localStorage.setItem(profileKey,JSON.stringify(state))}catch(e){notify('Mémoire locale indisponible')}share()};
function notify(t,ms=2700){const el=$('#toast');el.textContent=t;el.className='show';clearTimeout(timer);timer=setTimeout(()=>el.className='',ms)}
// Travail en arrière-plan : le personnage du logo de l'en-tête se gratte la tête.
// L'image est chargée avant, pour que le logo ne disparaisse jamais.
let working=false,scratching=null;
function activity(on){
 working=on;
 if(!on){topbar.classList.remove('working');return}
 if(!scratching){scratching=new Image();scratching.src='logo-gratte.webp'}
 scratching.decode().then(()=>{if(working)topbar.classList.add('working')},()=>{scratching=null})
}
// Une annonce importante reste à l'écran, et attend la fin de la vidéo en cours.
let news='';
function announce(t){if(mode==='video')news=t;else{news='';notify(t,9000)}}
function toggle(a,v){let i=a.indexOf(v);i<0?a.push(v):a.splice(i,1)}
// Avis du profil sur un titre. « J’adore » reste aussi rangé dans « J’aime », pour la liste et les rayons.
const opinions=[['like','thumb','J’aime'],['love','thumbs','J’adore'],['dislike','thumbdown','Pas pour moi']];
const opinionOf=ids=>ids.some(id=>user.love.includes(id))?'love':ids.some(id=>user.like.includes(id))?'like':ids.some(id=>user.dislike.includes(id))?'dislike':'';
// Un seul avis par titre : choisir le même le retire, en choisir un autre le remplace.
let lastOpinion='';
function rate(ids,keep,value){
 const was=opinionOf(ids);
 for(const k of ['like','love','dislike'])user[k]=user[k].filter(id=>!ids.includes(id));
 lastOpinion=was===value?'':value;
 if(!lastOpinion)return;
 if(value==='dislike')user.dislike.push(keep);
 else{user.like.push(keep);if(value==='love')user.love.push(keep)}
}
const opinionNote=()=>lastOpinion==='dislike'?'Pas pour moi · Ce titre ne sera plus conseillé':lastOpinion?opinions.find(x=>x[0]===lastOpinion)[2]+' · Recommandations mises à jour':'Avis retiré';
function opinionButtons(ids,prefix=''){
 const now=opinionOf(ids);
 return opinions.map(([k,picture,name])=>btn(prefix+k,icon(picture),'btn round'+(now===k?' on':''),now===k?'Retirer l’avis « '+name+' »':name)).join('')
}
const showFilm=f=>!!f&&(!user.hideSeen||f.serial||!user.seen[f.id]||!!user.resume[f.id]);
// Gardé jusqu’au prochain enregistrement du profil. Ne pas modifier ce tableau.
let shown=null,shownFor=null,seriesIndex=null;
function visible(){
 if(!shown||shownFor!==user){
  const hidden=new Set(user.hide);
  shown=films.filter(f=>!hidden.has(f.id)&&showFilm(f));shownFor=user;seriesIndex=null
 }
 return shown
}
// Même ordre pour la présentation, la reprise et la lecture automatique.
// Reconstruit seulement quand le catalogue visible du profil change.
function seriesItems(name){
 const items=visible();
 if(!seriesIndex){
  seriesIndex=new Map();
  for(const f of items)if(f.serial){
   if(!seriesIndex.has(f.serial))seriesIndex.set(f.serial,[]);
   seriesIndex.get(f.serial).push(f)
  }
  for(const episodes of seriesIndex.values())episodes.sort(episodeOrder)
 }
 return seriesIndex.get(name)||[]
}
function myList(ids=user.list){
 const hidden=new Set(user.hide);
 return uniqueShows(ids.slice().reverse().map(by).filter(f=>showFilm(f)&&!hidden.has(f.id)))
}
const filmTokens=new Map();
function tokens(f){
 let list=filmTokens.get(f);
 if(!list)filmTokens.set(f,list=Array.from(new Set([
  ...f.genres.map(g=>'g:'+norm(g)),
  ...String(f.director||'').split(/,| et /).map(d=>'d:'+norm(d)),
  ...String(f.cast||'').split(',').slice(0,5).map(n=>'a:'+norm(n))
 ].filter(x=>x.length>2))));
 return list
}
// Recommandations. Un titre vaut un film ou une série entière.
const titleKey=f=>f.serial?'s:'+f.serial:f.id;
// Un point commun rare (réalisateur, genre peu présent) compte plus qu'un genre
// partagé par la moitié du catalogue. Présent sur un seul titre, il ne relie rien.
let tokenWeights=null;
function tokenWeight(k){
 if(!tokenWeights){
  const items=uniqueShows(films).concat(Array.from(netflixSheets.values())),count=new Map();
  for(const f of items)for(const t of tokens(f))count.set(t,(count.get(t)||0)+1);
  tokenWeights=new Map(Array.from(count,([t,n])=>[t,n<2?0:Math.log(1+items.length/n)*(t[0]==='a'?.35:t[0]==='d'?.6:1)]))
 }
 return tokenWeights.get(k)||0
}
const vectors=new Map();
// Points communs pondérés, ramenés à une longueur de 1 : une fiche complète n'est pas avantagée.
function vector(f){
 let v=vectors.get(f);
 if(!v){
  v=tokens(f).map(k=>[k,tokenWeight(k)]).filter(x=>x[1]>0);
  const length=Math.sqrt(v.reduce((sum,x)=>sum+x[1]*x[1],0));
  v=new Map(v.map(([k,n])=>[k,n/length]));vectors.set(f,v)
 }
 return v
}
const dot=(v,weights)=>{let sum=0;for(const [k,n] of v)sum+=n*(weights.get(k)||0);return sum};
// Départage les titres proches. Change chaque jour, reste stable dans la journée.
function dailyShare(f,day){
 let h=2166136261;
 for(const c of user.name+day+':'+f.id)h=Math.imul(h^c.charCodeAt(0),16777619);
 h=Math.imul(h^h>>>15,2246822507);
 return ((h^h>>>13)>>>0)/4294967296
}
// Ce que le profil a aimé, vu, commencé ou mis dans sa liste : un signal par titre,
// pour qu'une saison entière ne domine pas tous les films.
function tasteSignals(){
 const signals=new Map(),hidden=new Set(user.hide),now=Date.now();
 // Un visionnage compte moitié moins après six mois, jamais moins de 40 %. Un historique Netflix
 // remonte à dix ans : ses vieux titres descendent jusqu'à 15 %, pour suivre les goûts du moment.
 const fade=(stamp,floor=.4)=>stamp?Math.max(floor,Math.pow(.5,Math.max(0,now-stamp)/15552e6)):1;
 function add(id,value,stamp,reason,floor){
  const f=by(Number(id));if(!f||hidden.has(f.id))return;
  value*=fade(stamp,floor);
  const key=titleKey(f),old=signals.get(key);
  if(!old||old.value<value)signals.set(key,{f,value,reason,stamp:Math.max(stamp,old?old.stamp:0)});
  else old.stamp=Math.max(old.stamp,stamp)
 }
 for(const id of user.list)add(id,1,0,'list');
 for(const [id,r] of Object.entries(user.resume)){
  if(r&&r.d>0&&r.t>=Math.min(120,r.d*.1))add(id,Math.min(2,.5+2*r.t/r.d),Number(r.stamp)||0,'seen')
 }
 for(const [id,stamp] of Object.entries(user.seen))if(!user.elsewhere[id])add(id,2,stamp>1?Number(stamp):0,'seen');
 // Un « J’adore » pèse plus qu’un « J’aime ».
 const loved=new Set(user.love);
 for(const id of user.like)add(id,loved.has(id)?8:5,0,'like');
 // Vu sur Netflix : moins fiable qu'une lecture sur la TV, le fichier ne dit pas si le titre a été fini.
 const netflix=netflixHistory();
 for(const x of netflix.seen.values())add(x.f.id,x.value,x.stamp,'netflix',.15);
 for(const x of netflix.outside)signals.set(x.f.id,{f:x.f,value:x.value*fade(x.stamp,.15),stamp:x.stamp,reason:'netflix'});
 // Masquer un film, c'est dire qu'on l'a déjà vu : il pèse comme un titre vu ailleurs, sans
 // donner son nom à un rayon. Un épisode masqué ne dit rien de sa série.
 for(const id of user.hide){
  const f=by(id);
  if(f&&!f.serial&&!signals.has(titleKey(f)))signals.set(titleKey(f),{f,value:1,stamp:0,reason:'hide'})
 }
 // Pouce vers le bas : les titres proches reculent, moins fort qu’un « J’aime » ne les fait monter.
 for(const id of user.dislike){
  const f=by(id),old=f&&signals.get(titleKey(f));
  if(f&&!(old&&old.reason==='like'))signals.set(titleKey(f),{f,value:-3,stamp:0,reason:'dislike'})
 }
 return signals
}
// Acteurs et réalisateurs aimés, retenus par leur nom : il n'y a pas d'autre identifiant commun aux fiches.
const personKey=name=>norm(name)||name;
const likesPerson=name=>user.people.some(x=>personKey(x)===personKey(name));
function togglePerson(name){
 if(likesPerson(name))user.people=user.people.filter(x=>personKey(x)!==personKey(name));
 else user.people.push(name)
}
const filmPeople=new Map();
// Toute la distribution, et pas seulement les premiers rôles. Vrai pour qui a réalisé ou créé le titre.
function peopleOf(f){
 let map=filmPeople.get(f);
 if(!map){
  map=new Map();
  for(const p of credits(f))map.set(personKey(p.name),map.get(personKey(p.name))||p.category==='director'||p.category==='creator');
  filmPeople.set(f,map)
 }
 return map
}
// Part habituelle de chaque genre, mesurée sur un millier de titres populaires de Netflix en France.
const usualShare={drame:.46,comedie:.37,action:.33,animation:.28,aventure:.26,fantastique:.26,sciencefiction:.25,crime:.17,familial:.13,coreen:.13,
 mystere:.13,thriller:.12,romance:.07,horreur:.07,guerre:.02,musique:.02,documentaire:.01,histoire:.01,telerealite:.01,francais:.01,western:.01};
// Le goût du profil, commun aux recommandations du catalogue et aux sorties cinéma. Un genre compte
// par son écart à sa part habituelle : beaucoup de drames ne dit rien, il y en a partout ; cinq fois
// plus de films de guerre que la moyenne dit quelque chose. Un genre boudé fait reculer un titre.
// Sur dix ans d'un historique réel, ce calcul retrouve mieux les titres regardés ensuite que la
// somme des points communs : 76 % de paires bien classées contre 68 %.
function tasteProfile(signals){
 const genres=new Map(),names=new Map();
 // Un historique Netflix compte des centaines de titres : ensemble, ils pèsent au plus dix « J’aime ».
 let streamed=0,total=0;
 for(const x of signals.values())if(x.reason==='netflix')streamed+=Math.abs(x.value);
 const scale=streamed>50?50/streamed:1;
 for(const {f,value,reason} of signals.values()){
  const v=reason==='netflix'?value*scale:value;
  total+=Math.abs(v);
  for(const k of new Set(f.genres.map(cinemaGenre)))genres.set(k,(genres.get(k)||0)+v);
  for(const k of tokens(f))if(k[0]!=='g')names.set(k,(names.get(k)||0)+v)
 }
 // Dix points ajoutés à la part habituelle : deux titres ne suffisent pas à bouder tous les autres genres.
 const share=(k,usual)=>Math.max(0,(genres.get(k)||0)+10*usual)/(total+10);
 function genre(k){
  if(!total)return 0;
  const usual=usualShare[k];
  // Genre sans part connue : il ne peut que faire monter un titre.
  return usual===undefined?Math.max(0,Math.log((share(k,.03)+.02)/.05)):Math.log((share(k,usual)+.02)/(usual+.02))
 }
 // Réalisation et premiers rôles : un plus quand le profil les a assez regardés ou aimés.
 const person=k=>{const n=names.get(k)||0;return n<1.5?0:Math.min(1,n/4)*(k[0]==='d'?1:.6)};
 return {genre,score(f){
  const keys=[...new Set(f.genres.map(cinemaGenre))];
  return (keys.length?keys.reduce((sum,k)=>sum+genre(k),0)/keys.length:0)+Math.min(1.5,tokens(f).reduce((sum,k)=>sum+(k[0]==='g'?0:person(k)),0))
 }}
}
let advice=null,adviceFor=null,adviceDay='';
// Titres triés du plus au moins conseillé. Gardé jusqu'au prochain enregistrement du profil.
function recommendations(){
 const base=visible(),day=new Date().toDateString();
 if(advice&&adviceFor===base&&adviceDay===day)return advice;
 const signals=tasteSignals(),taste=tasteProfile(signals),choice=new Set(user.genres.map(norm));
 const people=user.people.map(personKey);
 const known=new Set([...user.like,...user.list,...Object.keys(user.seen),...Object.keys(user.resume)]
  .map(id=>by(Number(id))).filter(Boolean).map(titleKey));
 for(const key of netflixHistory().seen.keys())known.add(key);
 // Un titre refusé n’est plus conseillé, mais reste dans le catalogue.
 const refused=new Set(Array.from(signals.values()).filter(x=>x.reason==='dislike').map(x=>titleKey(x.f)));
 const rows=uniqueShows(base).filter(f=>!refused.has(titleKey(f))).map(f=>({f,taste:taste.score(f)}));
 const top=rows.reduce((max,x)=>Math.max(max,Math.abs(x.taste)),0)||1;
 for(const row of rows){
  const f=row.f,preferred=f.genres.filter(g=>choice.has(norm(g))).length,rating=Number(f.rating);
  row.known=known.has(titleKey(f));
  const liked=people.length?people.filter(k=>peopleOf(f).has(k)):[];
  const affinity=Math.min(6,liked.reduce((sum,k)=>sum+(peopleOf(f).get(k)?4:3),0));
  row.n=6*row.taste/top+affinity+(preferred?3+Math.min(3,preferred):0)+
   (rating>0?Math.max(-1.5,Math.min(1.5,(rating-6.5)*.6)):0)+.8*dailyShare(f,day)
 }
 rows.sort((a,b)=>b.n-a.n);
 adviceFor=base;adviceDay=day;
 return advice={rows,signals,taste,personal:choice.size>0||signals.size>0||people.length>0}
}
// Choix varié : un titre recule si ses genres dominent déjà la sélection.
function varied(rows,size){
 const pool=rows.slice(0,Math.max(60,size*5)),out=[],count=new Map();
 while(out.length<size&&pool.length){
  let best=0,score=-Infinity;
  pool.forEach((x,i)=>{
   const g=x.f.genres,used=g.reduce((sum,name)=>sum+(count.get(name)||0),0);
   const n=x.n-(out.length&&g.length?2.5*used/g.length/out.length:0);
   if(n>score){score=n;best=i}
  });
  const f=pool.splice(best,1)[0].f;
  for(const name of f.genres)count.set(name,(count.get(name)||0)+1);
  out.push(f)
 }
 return out
}
// Titres à la une, fixes jusqu'au prochain changement d'écran : la sélection de la
// télécommande ne doit pas perdre le film quand on l'ajoute à sa liste.
let featured=null;
function features(){
 if(!featured){
  const rows=recommendations().rows.filter(({f})=>f.backdrop||f.art||f.serial&&seriesItems(f.serial).some(e=>e.backdrop||e.art));
  featured=varied(rows.filter(x=>!x.known),5);
  if(featured.length<5)featured=featured.concat(rows.filter(x=>x.known).map(x=>x.f)
   .sort((a,b)=>Number(!!user.seen[a.id])-Number(!!user.seen[b.id])).slice(0,5-featured.length))
 }
 const shownNow=new Set(visible());
 return featured.filter(f=>shownNow.has(f))
}
// « Parce que tu… » : la dernière personne aimée, le dernier titre regardé et le dernier aimé
// qui ont assez de titres proches.
function becauseRows(rows,signals,used){
 const all=Array.from(signals.values()),out=[];
 const watched=all.filter(x=>['seen','netflix'].includes(x.reason)||x.reason==='like'&&x.stamp).sort((a,b)=>b.stamp-a.stamp);
 // Les titres adorés passent avant les autres titres aimés, du plus récent au plus ancien.
 const recent=user.like.slice().reverse(),adored=new Set(user.love);
 const liked=[...recent.filter(id=>adored.has(id)),...recent.filter(id=>!adored.has(id))].map(id=>by(id)).filter(Boolean).map(f=>signals.get(titleKey(f))).filter(Boolean);
 // D'abord la dernière personne aimée qui a au moins trois titres à découvrir.
 for(const name of user.people.slice().reverse()){
  const items=rows.filter(x=>!x.known&&!used.has(x.f)&&peopleOf(x.f).has(personKey(name))).slice(0,10).map(x=>x.f);
  if(items.length<3)continue;
  items.forEach(f=>used.add(f));out.push({title:'Parce que tu aimes '+name,items});
  break
 }
 const done=new Set();
 for(const list of [watched,liked]){
  for(const seed of list.slice(0,8)){
   const key=titleKey(seed.f);if(done.has(key))continue;
   done.add(key);
   const mine=vector(seed.f),near=[];
   for(const {f,known,n} of rows){
    if(known||used.has(f))continue;
    const common=Array.from(vector(f).keys()).filter(k=>mine.has(k));
    // Un seul genre commun ne suffit pas à justifier le titre du rayon.
    if(common.length<2&&!common.some(k=>k[0]!=='g'))continue;
    const close=dot(vector(f),mine);
    if(close>=.2)near.push({f,n:close+n*.01})
   }
   if(near.length<4)continue;
   const items=near.sort((a,b)=>b.n-a.n).slice(0,10).map(x=>x.f);
   items.forEach(f=>used.add(f));
   const rated=field=>user[field].some(id=>{const f=by(id);return f&&titleKey(f)===key});
   out.push({title:'Parce que tu '+(rated('love')?'adores ':rated('like')?'aimes ':'as regardé ')+(seed.f.serial?seriesName(seed.f):seed.f.title),items});
   break
  }
 }
 return out
}
function adviceRails(){
 // Les titres à la une ne sont pas répétés dans les rayons, sauf quand la une montre les nouveautés.
 const {rows,signals,personal}=recommendations(),used=new Set(releaseShown.length?[]:features());
 // Les rayons les plus précis se servent d'abord : la sélection, plus large, a toujours de quoi suivre.
 const because=becauseRows(rows,signals,used);
 const fresh=rows.filter(x=>!x.known),rest=fresh.filter(x=>!used.has(x.f));
 // Dans une petite collection, mieux vaut répéter des titres que laisser un rayon presque vide.
 const pick=varied(rest.length<6?fresh:rest,12);
 return rail(personal?'Sélection pour '+user.name:'À découvrir',pick)+because.map(x=>rail(x.title,x.items)).join('')
}
const avatar=(u,i)=>'<span class="avatar av'+(i%4)+'" aria-hidden="true">'+esc(u.name[0].toUpperCase())+'</span>';
function header(){
 topbar.innerHTML='<div class="brand"><img src="logo.webp" alt=""></div>'+[['home','Accueil'],['films','Films'],['series','Séries'],['list','Ma liste']].map(([a,t])=>btn(a,t,'nav '+(a===page?'active':''))).join('')+
  '<span class="offlineNote" role="status">Hors ligne</span>'+btn('search',icon('search'),'search','Rechercher')+btn('profiles',avatar(user,state.who)+'<span>'+esc(user.name)+'</span>'+icon('down'),'profile','Changer de profil ou de préférences');
 const current=page==='search'?$('.search'):$('.nav.active');
 current.classList.add('active');current.setAttribute('aria-current','page');
 shade()
}
// Le menu reste transparent tant que la une est à l'écran, y compris quand son rayon fait descendre la page de quelques lignes.
function shade(){topbar.classList.toggle('solid',page!=='home'||scrollY>Math.max(45,innerHeight*.08))}
window.addEventListener('scroll',shade);
// Une durée lue sur le fichier prime sur la fiche et sur les valeurs UPnP.
function durationSeconds(f){
 const resume=user&&user.resume[f.id];
 const seconds=f.measured||(resume&&resume.d)||f.mediaSeconds;
 if(Number.isFinite(seconds)&&seconds>0)return seconds;
 // Sans mesure, on évite la moyenne de la série et les durées courtes
 // ambiguës des anciennes fiches. Les vrais courts métrages restent lisibles.
 return !f.serial&&f.min>=60?f.min*60:0
}
function runtime(f){
 const seconds=durationSeconds(f);
 return seconds?Math.max(1,Math.round(seconds/60)):0
}
function timeLabel(f){
 const n=runtime(f);
 return !n?'':n<60?n+' min':Math.floor(n/60)+'h'+String(n%60).padStart(2,'0')
}
function meta(f){
 const length=f.serial?seasonSpan(seriesItems(f.serial)):timeLabel(f);
 const parts=[f.year,length,...f.genres.slice(0,2)].filter(Boolean).map(esc);
 const score=Number(f.rating);
 if(score>0&&score<=10)parts.unshift('<span class="score">'+icon('star')+String(score).replace('.',',')+' / 10</span>');
 return '<div class="meta" data-runtime="'+f.id+'">'+parts.join('<i></i>')+'</div>'
}
function measuredTime(f,seconds){
 if(!Number.isFinite(seconds)||seconds<=0||Math.round(seconds)===f.measured)return;
 f.measured=Math.max(1,Math.round(seconds));
 window.PoloDuration(f.timeKey,f.measured);
 const banner=$('[data-runtime="'+f.id+'"]');
 if(banner)banner.outerHTML=meta(f);
 const ep=$('[data-a="episode-'+f.id+'"] .epDuration');
 if(ep){ep.textContent=timeLabel(f);ep.hidden=false}
}
let stopProbe=()=>{};
function probeTime(f,refresh){
 if(f.measured||!f.url)return;
 const v=document.createElement('video');
 const timer=setTimeout(clear,8000);
 function clear(){
  clearTimeout(timer);
  v.onloadedmetadata=v.ondurationchange=v.onerror=null;
  v.removeAttribute('src');v.load();
  stopProbe=()=>{}
 }
 stopProbe=clear;
 v.preload='metadata';v.muted=true;
 v.onloadedmetadata=v.ondurationchange=()=>{
  if(!Number.isFinite(v.duration)||v.duration<=0)return;
  measuredTime(f,v.duration);clear();
  if(mode==='detail'&&active===f)refresh()
 };
 v.onerror=clear;v.src=api(f.url)
}
function listbtn(f){return btn('list-'+f.id,icon(user.list.includes(f.id)?'check':'plus')+'Ma liste','btn',user.list.includes(f.id)?'Retirer de ma liste':'Ajouter à ma liste')}
// Le retrait d'un rayon est indépendant de la position de lecture et du masquage.
function watchTools(f,series=false){
 const r=user.resume[f.id],removed=user.dismissed.includes(titleKey(f));
 const restart=r?btn('restart-'+f.id,icon('restart')+'Depuis le début','watchAction'):'';
 const toggleRow=series||!f.serial&&r?btn('dismiss-'+f.id,icon(removed?'plus':'minus')+(removed?'Remettre dans les reprises':'Retirer des reprises'),'watchAction'):'';
 return restart||toggleRow?'<div class="watchTools" data-row>'+restart+toggleRow+'</div>':''
}
function toggleResume(f,action){
 const key=titleKey(f);
 toggle(user.dismissed,key);save();render();
 const selector='[data-a="'+action+'"]';
 if(mode==='detail')details(f,selector);
 else focusOn($(selector));
 notify(user.dismissed.includes(key)?'Retiré des reprises · Progression conservée':'Remis dans les reprises')
}
function resumeCard(f){
 const r=user.resume[f.id],title=f.serial?seriesName(f):f.title;
 const step=f.serial?(f.sn?'S'+f.sn:'Hors-série')+' E'+f.en:'';
 const status=[step,r?remaining(r)||'Reprendre à '+resumeTime(r):'Épisode suivant'].filter(Boolean).join(' · ');
 const siblings=f.serial?seriesItems(f.serial):[];
 const pic=f.backdrop||(siblings.find(x=>x.backdrop)||{}).backdrop||f.art||(siblings.find(x=>x.art)||{}).art;
 const image=pic?'<img loading="lazy" '+posterAttr(f,pic)+' alt="">':'';
 const fallback=r?resumeTime(r)+(r.d>r.t?' <small>/ '+resumeTime({t:r.d})+'</small>':''):esc(episodeName(f)||'Épisode '+f.en);
 const thumb='<span class="watchImage" style="--hue:'+f.id%360+'">'+image+'<span class="watchFallback">'+fallback+'</span><span class="watchPlay">'+icon('play')+'</span>'+progressBar(r)+'</span>';
 return btn((f.serial?'show-':'open-')+f.id,thumb+'<span class="watchText"><strong>'+esc(title)+'</strong><span>'+esc(status)+'</span></span>',
  'poster resumeCard',title+' · '+status)
}
function posterInfo(f){
 const facts=[f.year,timeLabel(f)].filter(Boolean).join(' · ')||'Film';
 return '<span class="caption posterInfo" style="--hue:'+f.id%360+'">'+(!f.art?icon('play'):'')+'<small>'+esc(facts)+'</small><b>'+esc(f.title)+'</b></span>'
}
// Construire le texte uniquement pour les jaquettes sélectionnées ou introuvables.
function revealPoster(target){
 const card=target.closest('.filmPoster');
 if(card&&!card.querySelector('.posterInfo')){
  const f=by(Number(card.dataset.a.slice(5)));
  card.querySelector('img').insertAdjacentHTML('afterend',posterInfo(f))
 }
}
document.addEventListener('mouseover',e=>{
 revealPoster(e.target);
 const card=e.target.closest('.rail .poster');
 if(card)followCard(card)
});
function poster(f){return f.serial?seriesCard(f):filmCard(f)}
function filmCard(f,badges='',label=f.title){
 const tick=user.list.includes(f.id)?'<span class="tick">'+icon('check')+'</span>':'';
 return btn('open-'+f.id,(f.art?artwork(f):posterInfo(f))+badges+tick+progressBar(user.resume[f.id]),'poster filmPoster',label)
}
function rail(title,arr,card=poster,note='',action=''){
 arr=uniqueShows(arr);
 if(!arr.length)return '';
 const resume=card===resumeCard;
 const hint=resume?'<span class="watchHint"><kbd>OK</kbd> Fiche <kbd>'+icon('play')+'</kbd> Lecture directe</span>':note?'<span class="railNote">'+esc(note)+'</span>':'';
 return '<section'+(resume?' class="watchRow"':'')+'><div class="line"><h2>'+esc(title)+'</h2>'+hint+action+(arr.length>3?'<div class="pager">'+btn('prev',icon('prev'),'','Précédents')+btn('next',icon('next'),'','Suivants')+'</div>':'')+'</div><div class="rail" data-row aria-label="'+esc(title)+'">'+arr.map(card).join('')+'</div></section>'
}
// La une montre un film du rayon « Nouveautés » placé juste dessous : le premier, puis celui que la
// télécommande y sélectionne. Sans ce rayon (hors ligne, aucune sortie), elle garde les titres conseillés
// du catalogue et leurs points. heroPick : le film choisi dans le rayon, heroNow : le titre affiché.
let heroPick=0,heroNow=null,heroWait=0;
function hero(){
 const news=releaseShown,a=news.length?news:features();
 heroNow=null;
 if(!a.length)return '';
 if(!news.length)slide%=a.length;
 const f=heroNow=news.length?news.find(x=>x.id===heroPick)||news[0]:a[slide];
 const items=f.serial?seriesItems(f.serial):[f],sheet=f.serial?seriesSheet(items):f;
 const wide=news.length?releaseBackdrop(f):(items.find(x=>x.backdrop)||{}).backdrop;
 const picture=wide||(news.length?releaseArt(f):(items.find(x=>x.art)||{}).art);
 let actions;
 if(f.remote){
  // Une sortie absente de la Freebox : ses plateformes, sinon la mention seule.
  actions=offerButtons(f,'heroffer')||'<span class="absentNote">'+absentLabel+'</span>'
 }else{
  const target=f.serial?upNext(items):f,resume=user.resume[target.id];
  const label=(resume?'Reprendre':user.seen[target.id]?'Revoir':'Lecture')+(f.serial?' · S'+target.sn+' E'+target.en:'');
  const start=available[target.id]?btn('start-'+target.id,icon('play')+label,'btn primary'):'';
  // Un film du rayon ouvre sa fiche depuis sa carte, juste dessous. Un titre conseillé n'a que ce bouton.
  const open=news.length?'':btn((f.serial?'show-':'open-')+f.id,icon('info')+(f.serial?'Voir la série':'Voir la fiche'),start?'btn':'btn primary');
  const listed=items.some(x=>user.list.includes(x.id));
  actions=start+open+(f.serial?btn('serieslist-'+f.id,icon(listed?'check':'plus')+'Ma liste','btn',listed?'Retirer de ma liste':'Ajouter à ma liste'):listbtn(f))
 }
 const story=synopsisOf(sheet);
 const dots=!news.length&&a.length>1?'<div class="dots" data-row>'+a.map((m,i)=>btn('slide-'+i,'','dot '+(i===slide?'current':''),m.serial?seriesName(m):m.title)).join('')+'</div>':'';
 return '<div class="hero"><div class="cover'+(wide?'':' portrait')+(typeof heroTrailerOn==='function'&&heroTrailerOn(f)?' playing':'')+'">'+(picture?'<img '+posterAttr(sheet,picture)+' alt="">':'')+'</div><div class="copy"><h1>'+esc(f.serial?seriesName(f):f.title)+'</h1>'+meta(sheet)+
  (story?'<p>'+esc(story.length>240?story.slice(0,237)+'…':story)+'</p>':'')+
  '<div class="actions" data-row>'+actions+'</div></div>'+dots+'</div>'
}
// La carte d'un film dans le rayon de la une, et le film d'une carte.
const heroRail=()=>$('.hero')&&releaseShown.length?$('.rail[aria-label="'+releaseRailName+'"]'):null;
function heroCard(f){
 const row=heroRail();
 return row&&f?row.querySelector('[data-a="'+(f.remote?'new-'+f.tmdb:'open-'+f.id)+'"]'):null
}
// Où poser la sélection à la une : sa première commande, sinon la carte du film affiché.
const heroSpot=()=>$('.hero button')||heroCard(heroNow);
// Une carte du rayon reçoit la sélection (ou la souris) : ses données remplacent celles de la une après un
// court instant, pour ne rien charger pendant un défilement rapide. La bande-annonce suit (complements.js).
function followCard(card){
 const row=heroRail();
 if(!row||!row.contains(card)||mode||page!=='home')return;
 const [a,k]=card.dataset.a.split('-'),f=a==='new'?releases.get(Number(k)):by(Number(k));
 clearTimeout(heroWait);
 if(!f||f===heroNow||!releaseShown.includes(f))return;
 heroWait=setTimeout(()=>{
  const chosen=document.activeElement===card||card.matches(':hover');
  if(mode||page!=='home'||!chosen||!$('.hero')||!releaseShown.includes(f))return;
  // À la souris, la sélection peut être restée sur une commande de la une.
  const inside=!!document.activeElement.closest('.hero');
  heroPick=f.id;$('.hero').outerHTML=hero();
  if(inside)focusOn(heroSpot());
  if(typeof followHero==='function')followHero()
 },180)
}
function localBtn(){return window.POLO_BUNDLE?'':btn('copie',icon('folder')+'Ma Freebox')}
function recentRail(items){
 const now=Date.now(),since=now-30*dayMs;
 const added=items.filter(f=>f.addedOnTV>=since&&f.addedOnTV<=now).sort((a,b)=>b.addedOnTV-a.addedOnTV);
 const counts=new Map();
 for(const f of added)if(f.serial)counts.set(f.serial,(counts.get(f.serial)||0)+1);
 return rail('Ajouts récents',uniqueShows(added).slice(0,24),f=>{
  if(!f.serial)return poster(f);
  const n=counts.get(f.serial);
  return seriesCard(f,n>1?n+' épisodes ajoutés':'Nouvel épisode · S'+f.sn+' E'+f.en)
 })
}
function home(){
 const resumed=continueWatching();
 const arr=visible(),shows=sortedSeries(arr.filter(f=>f.serial));
 // Seule l’invitation à activer les sorties, sans aucun film à montrer, passe après la liste.
 const favs=rail('Ma liste',myList()),recent=releasesRail();
 const filmsOnly=arr.filter(f=>!f.serial);
 return (hero()||'<div class="intro"><h1>Pour '+esc(user.name)+'</h1><p>'+countLabel(filmsOnly.length,'film')+' · '+countLabel(shows.length,'série')+' · '+countLabel(arr.length-filmsOnly.length,'épisode')+'</p><div class="actions" data-row>'+localBtn()+btn('prefs',icon('tune')+'Mes préférences')+'</div></div>')+
 (recent||'')+rail('Reprendre la lecture',resumed,resumeCard)+favs+(recent===null?releaseSetup():'')+upcomingRail()+recentRail(arr)+
 adviceRails()+sagasRail()+
 rail('Films sur la Freebox',filmsOnly.slice(0,36))+rail('Séries sur la Freebox',shows.slice(0,36))
}
function filterButton(action,label,on,count){
 return '<button class="chip'+(on?' on':'')+'" data-a="'+action+'" aria-pressed="'+on+'">'+esc(label)+
  (count===undefined?'':' <span>'+count+'</span>')+'</button>'
}
function genreFilters(items){
 const options=new Set();
 for(const f of items)for(const g of f.genres)options.add(g);
 if(!options.has(genre))genre='';
 if(!options.size)return '';
 const filters=['',...genres.filter(g=>options.has(g))];
 return '<div class="chips genreFilters" id="genres" data-row role="group" aria-label="Genres"'+(page==='search'?' hidden':'')+'>'+
  filters.map(g=>filterButton('genre-'+(genres.indexOf(g)+1),g||'Tous les genres',genre===g)).join('')+'</div>'
}
function personalLibrary(){
 const watched=visible().filter(f=>user.seen[f.id]).sort((a,b)=>user.seen[b.id]-user.seen[a.id]);
 const tabs=[
  ['Enregistrés',myList(),user.list.some(id=>by(id))?'Les titres de ta liste sont masqués pour ce profil.':'Ta liste est vide. Ajoute une vidéo depuis sa fiche.'],
  ['À reprendre',continueWatching(),'Aucune lecture à reprendre pour ce profil.'],
  ['J’aime',myList(user.like),'Aucun titre aimé à afficher. Choisis le pouce sur une fiche pour retrouver le titre ici.'],
  ['Déjà vus',uniqueShows(watched),user.hideSeen?'Tes préférences masquent les films vus.':'Aucun titre terminé pour ce profil.']
 ];
 const [,items,empty]=tabs[libraryTab];
 return '<div class="chips libraryTabs" data-row role="group" aria-label="Ma liste">'+
  tabs.map(([name,values],i)=>filterButton('shelf-'+i,name,libraryTab===i,values.length)).join('')+'</div>'+
  (items.length?grid(items,libraryTab===1?resumeCard:poster):'<p class="empty" role="status">'+empty+'</p>')
}
function searchControls(items){
 const options=['Tout','Films','Séries'];
 if(items.some(shortMovie)||searchType===3)options.push('Films de 90 min ou moins');
 const filters=genreFilters(items);
 const byGenre=filters?'<button class="chip genrePicker'+(genre?' on':'')+'" data-a="genres" aria-expanded="false" aria-controls="genres">'+esc(genre||'Tous les genres')+icon('down')+'</button>':'';
 return '<div class="searchField" data-row>'+icon('search')+'<input class="field" id="query" type="search" autocomplete="off" aria-label="Rechercher" placeholder="Titre, acteur, genre, année, fichier…" value="'+esc(query)+'"></div>'+
  '<div class="chips searchFilters" data-row role="group" aria-label="Filtrer la recherche">'+
  options.map((name,i)=>filterButton('type-'+i,name,searchType===i)).join('')+byGenre+'</div>'+filters+
  '<div id="results">'+searchResults()+'</div>'
}
function pageHtml(){
 if(page==='series'&&show)return seriesPage();
 const title={films:'Films',series:'Séries',list:'Ma liste',search:'Rechercher'}[page];
 const controls=(page==='list'?bilanButton()+hiddenButton():'')+localBtn();
 let html='',tools='';
 if(page==='list')html=personalLibrary();
 else if(page==='search')html=searchControls(visible());
 else{
  const series=page==='series',all=visible().filter(f=>!!f.serial===series);
  tools=libraryControls(all);html=genreFilters(all);
  const filtered=genre?all.filter(f=>f.genres.includes(genre)):all;
  // Tri et filtres du profil : année, note, durée, ajouts, non vus, décennie.
  const items=arrange(series?sortedSeries(filtered):filtered);
  html+=items.length?grid(items):'<p class="empty">'+(filtered.length?'Aucun titre ne correspond à ces filtres.':series?'Aucun épisode reconnu. Recherche le nom du fichier avec la loupe.':'Aucun film visible pour ce profil.')+'</p>'
 }
 return '<div class="page"><div class="entry" data-row><h1>'+title+'</h1>'+tools+controls+'</div>'+html+'</div>'
}
// Une grille s’affiche par morceaux : les jaquettes suivantes sont ajoutées
// quand la sélection ou le défilement approche de la fin.
const gridStep=36;
let gridItems=[],gridCount=gridStep,gridCard=poster;
function grid(items,card=poster){
 gridItems=items;gridCard=card;
 return '<div class="grid'+(card===resumeCard?' watchGrid':'')+'" data-grid>'+items.slice(0,gridCount).map(card).join('')+'</div>'
}
function growGrid(){
 const el=$('.grid'),next=gridItems.slice(gridCount,gridCount+gridStep);
 if(!el||!next.length)return false;
 gridCount+=gridStep;
 el.insertAdjacentHTML('beforeend',next.map(gridCard).join(''));
 return true
}
document.addEventListener('focusin',e=>{
 revealPoster(e.target);
 const card=e.target.closest('.rail .poster');
 if(card)followCard(card);
 const el=e.target.closest('.grid .poster');
 if(!el)return;
 const left=n=>{let x=el;while(x&&n--)x=x.nextElementSibling;return !!x};
 // Toujours une ligne complète sous la sélection, le reste après l’affichage.
 if(!left(12))growGrid();
 else if(!left(24))setTimeout(()=>{if(el.isConnected&&!left(24))growGrid()},0)
});
window.addEventListener('scroll',()=>{
 const el=$('.grid');
 if(el&&gridCount<gridItems.length&&el.getBoundingClientRect().bottom<innerHeight*2)growGrid()
});
// Recherche locale. Ne pas employer norm() : il efface les écritures non latines.
const searchText=new Map(),searchNames=new Map();
const searchKey=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[\s._,;:+(){}\[\]“”"'’«»&?!…/\\–—-]+/g,'');
// Les épisodes d’une série partagent souvent la même distribution et les mêmes genres.
function searchName(value){
 if(!value)return '';
 let name=searchNames.get(value);
 if(name===undefined){name=searchKey(value);searchNames.set(value,name)}
 return name
}
function searchFields(f){
 let entry=searchText.get(f);
 if(!entry){
  const titles=[searchName(f.title),searchName(f.original),searchName(f.serial)].filter(Boolean);
  let sheet=titles.join(' ')+' '+searchName(f.cast)+' '+searchName(f.director);
  for(const p of f.people)if(!f.cast||!f.cast.includes(p.name))sheet+=' '+searchName(p.name);
  for(const g of f.genres)sheet+=' '+searchName(g);
  sheet+=' '+searchName(f.country)+' '+searchName(f.language)+' '+(f.year||'');
  entry={titles,sheet,all:sheet+' '+searchKey(f.file)+' '+searchName(f.folder)};
  searchText.set(f,entry)
 }
 return entry
}
// Pendant que l’utilisateur choisit sa première lettre, préparer les fiches par
// petits lots. La frappe reste prioritaire et la recherche fonctionne sans ce délai.
function prepareSearch(field){
 if(searchText.size===films.length)return;
 const items=visible();
 let i=0;
 function schedule(){
  if(window.requestIdleCallback)window.requestIdleCallback(batch);
  else setTimeout(batch,16)
 }
 function batch(){
  if(!field.isConnected||query||mode)return;
  const end=performance.now()+4;
  while(i<items.length&&performance.now()<end)searchFields(items[i++]);
  if(i<items.length)schedule()
 }
 schedule()
}
function searchRank(f,words,phrase){
 const {titles,sheet,all}=searchFields(f);
 if(titles.includes(phrase))return 0;
 if(titles.some(title=>title.startsWith(phrase)))return 1;
 if(titles.some(title=>title.includes(phrase)))return 2;
 if(!words.every(word=>all.includes(word)))return -1;
 for(const title of titles)if(words.every(word=>title.includes(word))){
  // Tous les mots d'un titre court avant ceux d'un titre plus long, même inversés.
  if(title.length===phrase.length&&words.reduce((rest,w)=>rest.replace(w,''),title)==='')return 0;
  return 3
 }
 return words.every(word=>sheet.includes(word))?4:5
}
function shortMovie(f){
 if(f.serial)return false;
 const seconds=durationSeconds(f);
 return seconds>0&&seconds<=90*60
}
function searchResults(){
 const words=query.split(/\s+/).map(searchKey).filter(Boolean),phrase=words.join('');
 const groups=phrase?[[],[],[],[],[],[]]:[[]];
 for(const f of visible()){
  if(genre&&!f.genres.includes(genre))continue;
  if(searchType===1&&f.serial||searchType===2&&!f.serial||searchType===3&&!shortMovie(f))continue;
  const rank=phrase?searchRank(f,words,phrase):0;
  if(rank>=0)groups[rank].push(f)
 }
 // Classer avant de regrouper : une recherche par fichier peut viser un épisode précis.
 const items=uniqueShows(phrase?[].concat(...groups):groups[0]);
 return '<p class="resultCount" role="status">'+countLabel(items.length,'résultat')+'</p>'+
  (items.length?grid(items):'<p class="empty">Aucun titre ne correspond. Essaie un autre mot ou change les filtres.</p>'+
   btn('resetsearch','Réinitialiser la recherche'))
}
// Un titre peut se trouver dans plusieurs rayons. Après une modification, revenir
// au même endroit, ou au voisin si la carte vient de quitter ce rayon.
const railOffsets=()=>new Map($$('.rail').map(r=>[r.getAttribute('aria-label'),r.scrollLeft]));
function positionOf(el){
 if(!el||!el.dataset.a)return {};
 const row=el.closest('.rail,.grid');
 return {action:el.dataset.a,rail:row&&row.getAttribute('aria-label'),grid:!!el.closest('.grid'),
  index:row?Array.prototype.indexOf.call(row.children,el):-1}
}
function returnTarget(place){
 const selector='[data-a="'+place.action+'"]';
 const row=place.grid?$('.grid'):$$('.rail').find(r=>r.getAttribute('aria-label')===place.rail);
 if(row){
  if(place.grid)while(row.children.length<=place.index&&growGrid());
  const found=row.querySelector(selector);
  if(found)return found;
  if(place.action.startsWith('show-')){
   const f=by(Number(place.action.slice(5)));
   const series=f&&Array.from(row.querySelectorAll('[data-a^="show-"]')).find(el=>by(Number(el.dataset.a.slice(5))).serial===f.serial);
   if(series)return series
  }
  return row.children[Math.min(place.index,row.children.length-1)]
 }
 if(place.grid)return $('.libraryTabs .on,.searchFilters .on,.genreFilters .on')||$('#top .active');
 if(place.rail)return $('.rail .poster')||$('.hero button')||$('#top .active');
 return $(selector)||$('.hero button')||$('#top .active')
}
function render(reset=false){
 if(!user){if(!mode)profiles();return}
 if(reset){gridCount=gridStep;featured=null}
 document.body.classList.toggle('choosingEpisode',page==='series'&&!!show);
 const offsetsEp=reset?[]:$$('.seasonScroll,.epScroll').map(el=>el.scrollTop);
 const y=scrollY,offsets=reset?null:railOffsets();header();main.innerHTML=page==='home'?home():pageHtml();
 // Toutes les mesures avant les écritures : une seule mise en page.
 const updates=[];
 $$('.rail').forEach(r=>{
  const left=offsets&&offsets.get(r.getAttribute('aria-label'));
  if(left)r.scrollLeft=left;
  const p=r.parentNode.querySelector('.pager');if(!p)return;
  function measure(){
   const width=r.clientWidth,total=r.scrollWidth,left=r.scrollLeft;
   return ()=>{p.hidden=total<=width+1;p.firstChild.disabled=left<2;p.lastChild.disabled=left+width>=total-2}
  }
  r.onscroll=()=>measure()();updates.push(measure)
 });
 updates.map(measure=>measure()).forEach(write=>write());
 $$('.seasonScroll,.epScroll').forEach((el,i)=>el.scrollTop=offsetsEp[i]||0);
 window.scrollTo(0,reset?0:y);shade()
}
function focusOn(el){if(!el)return;if(el.closest('.epBrowser'))browseEpisodes(true);else if(el.closest('.epIntro'))browseEpisodes(false);el.focus({preventScroll:true});if(el.closest('header'))return;
 if(el.closest('.filmPanel,.sagaPanel')){focusFilmControl(el);return}
 const rec=el.getBoundingClientRect();
 const area=el.closest('.epScroll,.seasonScroll,.epIntro .team,.languageList,.tastePanel .chips,.cinemaOptions,.manageRows');
 if(area){
  const box=area.getBoundingClientRect(),margin=10;
  if(rec.top<box.top+margin)area.scrollTop+=rec.top-box.top-margin;
  else if(rec.bottom>box.bottom-margin)area.scrollTop+=rec.bottom-box.bottom+margin;
  if(rec.left<box.left+margin)area.scrollLeft+=rec.left-box.left-margin;
  else if(rec.right>box.right-margin)area.scrollLeft+=rec.right-box.right+margin;
  return
 }
 // Le rayon de la une reste sous elle : la page ne descend que de ce qu'il faut pour le montrer en entier.
 const row=heroRail();
 if(row&&row.contains(el)){
  window.scrollTo(0,Math.max(0,Math.ceil(scrollY+row.parentNode.getBoundingClientRect().bottom-innerHeight+8)));
  // Ne faire défiler que le rayon. scrollIntoView peut aussi déplacer la page sur la TV.
  if(rec.right>innerWidth-5||rec.left<5)row.scrollLeft+=(rec.left+rec.right-innerWidth)/2;
  return
 }
 const outside=rec.top<topbar.offsetHeight+6||rec.bottom>innerHeight-8;
 if(outside||rec.right>innerWidth-5||rec.left<5)el.scrollIntoView({block:outside?'center':'nearest',inline:'center'})
}
function openView(kind,markup,selector){
 stopProbe();
 if(!mode)last=document.activeElement;
 mode=kind;overlay.hidden=false;
 if(kind!=='detail'&&typeof leaveDetailTrailer==='function')leaveDetailTrailer();
 document.body.classList.add('lock');
 document.body.classList.toggle('readingFilm',kind==='detail'||kind==='saga');
 overlay.innerHTML=markup;
 focusOn(overlay.querySelector(selector)||overlay.querySelector('button'))
}
function modal(kind,html,cl='',selector='[data-a]:not(.close)'){
 openView(kind,'<div role="dialog" aria-modal="true" class="box '+cl+'"><div data-row>'+btn('close',icon('close'),'close','Fermer')+'</div>'+html+'</div>',selector)
}
function closeBox(){
 stopProbe();stopCountdown();
 if(mode==='video'&&window.lecteur)window.lecteur.stop();
 const fromFilm=mode==='detail';
 overlay.hidden=true;overlay.innerHTML='';document.body.classList.remove('lock','readingFilm');mode='';
 if(fromFilm)leaveDetailTrailer();
 sagaShown=0;sagaBack=null;filmSaga=0;
 if(stale&&user&&page!=='search')refreshPage();
 if(news)announce(news);
 if(last&&last.isConnected){
  if(fromFilm)last.focus({preventScroll:true});else focusOn(last)
 }else if(last&&last.dataset&&last.dataset.a)focusOn(returnTarget(positionOf(last)));
 last=null
}
let pickerIndex=0;
const settingsLabel=()=>icon(internet.online?'settings':'info')+(internet.online?'Réglages PoloFlix':'À propos');
function profiles(){
 const who=user?state.who:0;pickerIndex=who;
 const choices=state.users.map((u,i)=>btn('user-'+i,avatar(u,i)+'<strong>'+esc(u.name)+'</strong>'+
   (i===state.who?'<small>'+icon('check')+' Profil actuel</small>':''),'chooseUser',u.name)).join('');
 const note=state.needsSync?'<p class="muted">Importe les profils depuis le disque de la Freebox.</p>':'';
 // Une seule ligne : préférences du profil, réglages communs, Freebox.
 const manage=user?btn('prefs',icon('tune')+'Préférences de '+esc(user.name),'btn settingsUser')+btn('settings',settingsLabel()):'';
 const content='<img class="pickerBrand" src="logo.webp" alt=""><h1>Qui regarde ?</h1><div class="chooseUsers" data-row>'+choices+'</div>'+
  note+'<div class="pickerActions">'+manage+localBtn()+'</div><small class="pickerVersion">Poloflix '+esc(window.POLO_VERSION||'0.9')+'<span class="offlineNote"> · Hors ligne</span></small>';
 modal('profiles',content,'profilePicker'+(!user?' firstPick':''),choices?'[data-a="user-'+who+'"]':'[data-a="copie"]')
}
let draftHideSeen=false,draftAutoNext=true,draftReplaySubs=true,draftOptions=[],draftLanguages=[],languageColumn=0;
function prefs(cinema=false){
 draftHideSeen=user.hideSeen;draftAutoNext=user.autoNext;draftReplaySubs=user.replaySubs!==false;draft=user.genres.slice();draftLanguages=user.languages.slice();
 draftOptions=cleanGenres([...genres,...draft,...user.cinema.excluded,...Object.values(releaseGenres).map(localGenre),'Coréen','Français']).sort((a,b)=>a.localeCompare(b,'fr'));
 if(cinema)openCinemaPrefs(false);else preferencePanel(0)
}
function preferencePanel(focus){
 const buttons=['Audio par défaut','Sous-titres par défaut'].map((title,i)=>
  btn('language-'+i,'<span><small>'+title+'</small><strong>'+esc(draftLanguages[i])+'</strong></span>'+icon('down'),'languageBtn')).join('');
 const option=(action,label,on)=>'<button class="prefCheck" role="checkbox" aria-checked="'+on+'" data-a="'+action+'"><span>'+icon('check')+'</span>'+label+'</button>';
 modal('prefs','<div class="settingsTitle">'+avatar(user,state.who)+'<h1>'+esc(user.name)+'</h1>'+
  btn('cinemaprefs',icon('tune')+'Nouveautés cinéma','btn cinemaSetup')+'</div>'+
  '<div class="languageRow" data-row>'+buttons+'</div>'+
  '<p class="muted">Piste absente : la TV garde son audio. Son dans une autre langue : elle le sous-titre dans la tienne.</p>'+
  '<div class="prefChecks" data-row>'+option('hideSeen','Masquer les films vus',draftHideSeen)+
  option('autoNext','Lecture automatique de l’épisode suivant',draftAutoNext)+
  option('replaySubs','Sous-titres quelques secondes après un retour en arrière',draftReplaySubs)+'</div>'+
  '<h2>Mes genres préférés</h2>'+
  '<div class="chips" data-row>'+draftOptions.map((g,i)=>btn('pref-'+i,icon('check')+esc(g),'chip '+(draft.includes(g)?'on':''))).join('')+'</div>'+
  originNote()+netflixNote()+
  '<div class="actions" data-row>'+btn('save','Enregistrer','btn primary')+hiddenButton()+'</div>','tastePanel','[data-a="language-'+focus+'"]')
}
// « Français » et « Coréen » dépendent des fiches : dire combien de titres ne peuvent pas être classés.
function originNote(){
 const items=uniqueShows(films),missing=items.filter(f=>!originCodes(f.country).length&&!originCodes(f.language).length).length;
 return missing?'<p class="muted originNote">Pays et langue d’origine absents pour '+missing+' titre'+(missing>1?'s':'')+' sur '+items.length+' : impossible de les classer en Français ou Coréen.</p>':''
}
let hiddenFromPrefs=false,tmdbFrom='';
function manualTitles(){return Array.from(new Set(user.hide)).reverse().map(by).filter(Boolean)}
function hiddenButton(){return btn('hidden',icon('hide')+'Films masqués ('+manualTitles().length+')')}
function listView(kind,title,sub,rows,empty,extra,index){
 const head='<div class="manageHead">'+btn('close',icon('prev')+'Retour')+'<div><h1>'+title+'</h1><p>'+sub+'</p></div>'+extra+'</div>';
 const body=rows.length?'<div class="manageRows">'+rows.join('')+'</div>':'<p class="empty">'+empty+'</p>';
 openView(kind,'<section class="managePanel" role="dialog" aria-modal="true" aria-label="'+title+'">'+head+body+'</section>','.manageHead [data-a="close"]');
 if(rows.length)focusOn($$('.manageRows > *')[Math.min(index,rows.length-1)])
}
function hiddenFilms(index=0){
 const items=manualTitles();
 const rows=items.map(f=>{
  const pic=!f.serial&&f.art?'<img alt="" '+posterAttr(f)+'>':icon(f.serial?'play':'hide');
  const label=f.serial?f.serial:f.title;
  const meta=[f.serial?'Saison '+f.sn+' · Épisode '+f.en:f.year,!showFilm(f)?'Déjà vu · Filtré par tes préférences':''].filter(Boolean).join(' · ');
  return btn('restore-'+f.id,'<span class="managePic">'+pic+'</span><span class="manageTitle"><strong>'+esc(label)+'</strong><small>'+esc(meta)+'</small></span><b>Réafficher</b>','managedItem')
 });
 listView('hidden','Films masqués',esc(user.name)+' · Titres masqués depuis leur fiche',rows,'Aucun titre masqué pour ce profil.',rows.length>1?btn('unhide','Tout réafficher'):'',index)
}
function restoreTitles(id,button){
 const index=$$('.manageRows button').indexOf(button);
 const items=id===null?manualTitles():[by(id)].filter(Boolean);
 const restored=new Set(items.map(f=>f.id));
 user.hide=user.hide.filter(x=>!restored.has(x));
 save();render();hiddenFilms(Math.max(0,index));
 notify(items.some(f=>!showFilm(f))?'Le filtre « Masquer les films vus » reste actif.':id===null?'Titres réaffichés':'Titre réaffiché')
}
// Ces réglages appartiennent à la TV et non à un profil.
function settings(selector='[data-a="tmdb"]'){
 const on=!!tmdbKey();
 const content=internet.online?'<h1>Réglages PoloFlix</h1><p class="muted">Pour tous les profils de cette TV.</p>'+
  '<div class="settingRows">'+btn('tmdb','<span><small>Photos, biographies, résumés en français, sagas et nouveautés</small><strong>'+(on?'TMDB activé':'À activer avec une clé TMDB gratuite')+'</strong></span>'+icon(on?'check':'next'),'languageBtn')+'</div>'+sheetsNote():
  '<h1>À propos de Poloflix</h1><p class="muted">Hors ligne, tu peux regarder les vidéos de ta Freebox tant que la TV reste connectée à son réseau local.</p>';
 modal('settings',content+
  '<p class="credits">Poloflix '+esc(window.POLO_VERSION||'')+'. Fiches et images : Cinemeta, TMDB, TVmaze (tvmaze.com). Plateformes : JustWatch. Personnes : Wikidata, Wikimedia Commons. Extraits : Wikipédia en français. Textes de TVmaze et Wikipédia sous licence CC BY-SA. Ce produit utilise l’API TMDB mais n’est ni approuvé ni certifié par TMDB.</p>','settingsPanel',selector)
}
function chooseLanguage(c){
 languageColumn=c;
 const buttons=languageOptions[c].map((name,i)=>btn('option-'+i,esc(name)+(name===draftLanguages[c]?icon('check'):''),'languageOpt'+(name===draftLanguages[c]?' selected':''))).join('');
 modal('language','<h1>'+(c?'Sous-titres par défaut':'Audio par défaut')+'</h1><div class="languageList">'+buttons+'</div>','languagePanel','.languageOpt.selected')
}
function savePreferences(){
 user.hideSeen=draftHideSeen;user.autoNext=draftAutoNext;user.replaySubs=draftReplaySubs;user.genres=draft.slice();
 // Les exceptions par vidéo restent valables jusqu’au changement du réglage correspondant.
 for(const pair of Object.values(user.pistes)){
  if(!Array.isArray(pair))continue;
  for(let c=0;c<2;c++)if(user.languages[c]!==draftLanguages[c])pair[c]=null
 }
 user.languages=draftLanguages.slice();
 save();closeBox();navigate('home')
}
function startHome(){
 loadReleases();
 render(true);
 if(user)focusOn(heroSpot()||$('.poster')||$('.nav.active'))
}
// Une coupure ne doit pas refermer une fiche locale, le clavier de recherche
// ou le lecteur. Si la sélection disparaît, la télécommande reste utilisable.
function connectionChanged(){
 if(!internet.online){
  releaseTry=sagaWait=0;
  followedFor=null;
  if(mode==='trailer'&&trailerFrom!=='detail')closeBox();
  if(mode==='fix'||mode==='fixarts'||mode==='tmdb'&&tmdbFrom==='fix'||mode==='trailer'&&!active.remote)details(active);
  if(mode==='tmdb')back();
  if((mode==='detail'||mode==='person'||mode==='trailer')&&active.remote){
   if(filmSaga)returnToSaga();else closeBox()
  }
 }else{
  loadReleases();
  previewLoads.clear();teamLoads.clear();introLoads.clear();
  if(mode==='detail')loadTeam(active);
  if(show&&mode!=='video'&&shownEpisodes().length)loadTeam(seriesSheet(shownEpisodes()))
 }
 refreshWatchTools();
 if(mode==='saga'){
  const action=document.activeElement.dataset.a;
  sagaView(sagaShown,'[data-a="'+action+'"]')
 }
 if(mode==='person'){
  const person=currentPerson;
  loadPerson(active,person).then(sheet=>showPerson(person,sheet))
 }
 if(mode==='settings')settings();
 const label=$('.pickerActions [data-a="settings"]');
 if(label)label.innerHTML=settingsLabel();
 const note=$('.epFrench');
 if(note){
  const focused=note===document.activeElement;
  note.hidden=!needsFrenchKey();
  if(focused&&note.hidden)focusEpisode()
 }
 if(!internet.online&&mode){
  for(const rail of $$('.releaseStatus,.rail[aria-label="Nouveautés"],.rail[aria-label="Prochainement"]'))rail.closest('section').remove()
 }
 refreshHome()
}
function remember(v,done=false){
 if(!active||!v||!Number.isFinite(v.duration)||v.duration<=0)return;
 const finished=done||v.ended||nearEnd(v.currentTime,v.duration);
 // Une ouverture interrompue (notamment « Depuis le début ») garde l'ancienne position.
 if(!finished&&(!Number.isFinite(v.currentTime)||v.currentTime<.5))return;
 const index=user.dismissed.indexOf(titleKey(active));
 if(index>=0)user.dismissed.splice(index,1);
 if(finished){if(!user.seen)user.seen={};user.seen[active.id]=Date.now();delete user.elsewhere[active.id]}
 if(finished)delete user.resume[active.id];
 else user.resume[active.id]={t:v.currentTime,d:v.duration,stamp:Date.now()};
 save()
}
function play(f,fromStart=false){if(available[f.id]){active=f;seriesTarget=f.id;loadPreviews(f.serial);window.lecteur.open(f,fromStart)}}
// Fin d'épisode : la suite démarre après un compte à rebours. Après trois
// enchaînements sans toucher la télécommande, la TV attend une confirmation.
let countdown=null,chained=0;
function stopCountdown(){clearInterval(countdown);countdown=null}
function playNext(f,auto=false){
 stopCountdown();chained=auto?chained+1:0;
 if(show===f.serial)season=f.sn;
 play(f)
}
function offerNext(f){
 let left=10;
 const wait=!user.autoNext||chained>=3,name=episodeName(f),preview=previewOf(f);
 const message=!user.autoNext?'Appuie sur OK pour lancer la suite.':wait?'Toujours là ? Appuie sur OK pour continuer.':'Lecture dans '+left+' s';
 active=f;if(show===f.serial)season=f.sn;
 modal('next',(preview&&preview.image?'<span class="nextStill">'+episodePicture(f)+'</span>':'')+'<div class="filmType">Épisode suivant</div><h1>'+esc(seriesName(f))+'</h1><p>Saison '+Number(f.sn)+' · Épisode '+Number(f.en)+(name?' · '+esc(name):'')+'</p>'+
  '<p class="muted" id="countdown">'+message+'</p>'+
  '<div class="actions" data-row>'+btn('next-episode',icon('play')+'Lire maintenant','btn primary')+btn('close','Arrêter')+'</div>','nextBox','[data-a="next-episode"]');
 if(!wait)countdown=setInterval(()=>{
  if(--left>0)$('#countdown').textContent='Lecture dans '+left+' s';
  else playNext(f,true)
 },1000)
}
document.addEventListener('keydown',()=>{chained=0},true);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&countdown){stopCountdown();$('#countdown').textContent='Appuie sur OK pour continuer.'}
});
function navigate(a){
 showSource=null;season=null;page=a;show='';slide=0;heroPick=0;query='';genre='';searchType=0;libraryTab=0;
 render(true);
 if(page==='search'){const field=$('#query');focusOn(field);prepareSearch(field)}
 else if(page==='home')focusOn(heroSpot()||$('.poster')||$('.nav.active'));
 else focusOn(page==='series'&&$('.poster')||$('.chip')||$('.poster')||$('.page button'))
}
function openGenres(expanded){
 const options=$('#genres'),picker=$('.genrePicker');
 options.hidden=!expanded;picker.setAttribute('aria-expanded',String(expanded));
 focusOn(expanded?options.querySelector('.on'):picker)
}
function back(){
 if(mode==='profiles'&&!user)return;
 if(mode==='cinemaPrefs'){cancelCinemaPrefs();return}
 if(mode==='language'){preferencePanel(languageColumn);return}
 if(mode==='tmdb'&&tmdbFrom){settings();return}
 if(mode==='settings'){profiles();focusOn($('#overlay [data-a="settings"]'));return}
 if(mode==='hidden'&&hiddenFromPrefs){
  const origin=mode;preferencePanel(0);focusOn($('.tastePanel [data-a="'+origin+'"]'));return
 }
 if(mode==='person'){returnToFilm();return}
 if(backs[mode]&&backs[mode]())return;
 if(mode==='video'||mode==='next'){
  const place=positionOf(last);
  closeBox();render();
  focusOn(show?$('[data-a="episode-'+active.id+'"]')||$('.epPlay')||$('.goBack'):returnTarget(place));return
 }
 if(sagaBackKey())return;
 if(mode){closeBox();return}
 if(page==='series'&&show){leaveSeries();return}
 if(page==='search'&&$('#genres:not([hidden])')){openGenres(false);return}
 if(page!=='home'||scrollY>0){navigate('home');return}
 if(window.tizen){modal('exit','<h1>Quitter Poloflix ?</h1><div data-row class="actions">'+btn('close','Annuler')+btn('exit','Quitter')+'</div>')}
}
document.addEventListener('click',e=>{
 if(e.target===overlay){back();return}
 const b=e.target.closest('button');if(!b||!b.dataset.a)return;
 const [a,k]=b.dataset.a.split('-'),i=Number(k);
 if(!user&&!['user','copie','exit'].includes(a))return;
 if(e.target.closest('.watchPlay')){play(by(i));return}
 if(a==='list'&&k){toggle(user.list,i);save();const added=user.list.includes(i);render();if(mode==='detail')details(by(i),'[data-a="list-'+i+'"]');else focusOn($('[data-a="list-'+i+'"]'));notify(added?'Ajouté à ma liste':'Retiré de ma liste');return}
 if(['home','films','series','list','search'].includes(a)){navigate(a);return}
 if(b.dataset.a==='next-episode'){playNext(active);return}
 if(actions[a]){actions[a](i,b,k);return}
 switch(a){
 case 'person':if(mode!=='person')personFrom=mode;if(!mode)active=seriesSheet(shownEpisodes());personView(i);break;

 case 'likeperson':{togglePerson(currentPerson.name);save();render();personView(personIndex(),'[data-a="likeperson"]');notify('Recommandations mises à jour');break}
 case 'returnfilm':returnToFilm();break;
 case 'fromperson':details(by(i));break;
 case 'copie':window.PoloSync();break;
 case 'show':openSeries(by(i),b);break;
 case 'returnshows':leaveSeries();break;
 case 'serieslist':toggleSeries('list',b.dataset.a,k?by(i).serial:show);break;
 case 'serieslike':case 'serieslove':case 'seriesdislike':rateSeries(a.slice(6),a);break;
 case 'showepisodes':focusEpisode();break;
 case 'season':selectSeason(i,true);break;
 case 'episode':play(by(i));break;
 case 'exit':window.tizen.application.getCurrentApplication().exit();break;
 case 'prev':case 'next':{let r=b.closest('section').querySelector('.rail');r.scrollBy({left:(a==='next'?1:-1)*r.clientWidth*.8,behavior:'smooth'});break}
 case 'slide':slide=i;$('.hero').outerHTML=hero();focusOn($('.dot.current'));break;
 case 'start':play(by(i));break;
 case 'restart':play(by(i),true);break;
 case 'dismiss':toggleResume(by(i),b.dataset.a);break;
 case 'open':filmSaga=0;details(by(i));break;
 case 'new':filmSaga=0;openRelease(i);break;
 case 'saga':openSaga(i);break;
 case 'filmsaga':openFilmSaga();break;
 case 'sagafilm':openSagaFilm(by(i));break;
 case 'sagapart':openSagaFilm(sagaPart(i));break;
 case 'close':back();break;
 case 'profiles':profiles();break;
 case 'prefs':if(user)prefs();break;
 case 'cinemaprefs':if(mode==='prefs')openCinemaPrefs(true);else prefs(true);break;
 case 'cinematab':cinemaTab(i);break;
 case 'cinemaoption':cinemaOption(i);break;
 case 'cinemareset':resetCinemaPrefs();break;
 case 'cinemasave':saveCinemaPrefs();break;
 case 'pref':if(draftOptions[i]){toggle(draft,draftOptions[i]);b.classList.toggle('on')}break;
 case 'hidden':hiddenFromPrefs=mode==='prefs';hiddenFilms();break;
 case 'restore':restoreTitles(i,b);break;
 case 'unhide':restoreTitles(null,b);break;
 case 'settings':settings();break;
 case 'retryreleases':releaseTry=0;refreshHome();break;
 case 'releasetmdb':case 'tmdb':tmdbFrom=mode;tmdbPanel();break;
 case 'tmdbsave':saveTmdbKey();break;
 case 'tmdbforget':forgetTmdbKey();break;
 case 'language':chooseLanguage(i);break;
 case 'option':draftLanguages[languageColumn]=languageOptions[languageColumn][i];preferencePanel(languageColumn);break;
 case 'hideSeen':draftHideSeen=!draftHideSeen;b.setAttribute('aria-checked',String(draftHideSeen));break;
 case 'autoNext':draftAutoNext=!draftAutoNext;b.setAttribute('aria-checked',String(draftAutoNext));break;
 case 'replaySubs':draftReplaySubs=!draftReplaySubs;b.setAttribute('aria-checked',String(draftReplaySubs));break;
 case 'save':savePreferences();break;
 case 'user':if(state.users[i]){state.who=i;user=state.users[i];active=null;save();closeBox();navigate('home')}break;
 case 'like':case 'love':case 'dislike':rate([active.id],active.id,a);save();render();details(active,'[data-a="'+a+'"]');notify(opinionNote());break;
 case 'hide':{
  const place=positionOf(last);
  if(!user.hide.includes(active.id))user.hide.push(active.id);
  save();closeBox();render();
  focusOn(show?$('.epPlay')||$('.goBack'):returnTarget(place));
  notify((active.serial?'Épisode':'Film')+' masqué pour '+user.name);break
 }
 case 'play':if(active.remote)absentNotice();else play(active);break;
 case 'offer':openOffer(offerFilm(active),filmOffers(active)[i]);break;
 case 'heroffer':if(heroNow)openOffer(offerFilm(heroNow),filmOffers(heroNow)[i]);break;
 case 'library':page='films';genre='Mes vidéos';render(true);focusOn($('.poster')||$('.chip'));break;
 case 'import':pending=null;input.multiple=true;input.click();break;
 case 'shelf':libraryTab=i;gridCount=gridStep;render();focusOn($('.libraryTabs .on'));break;
 case 'type':searchType=i;gridCount=gridStep;render();focusOn($('.searchFilters [data-a="type-'+i+'"]'));break;
 case 'genres':openGenres($('#genres').hidden);break;
 case 'resetsearch':navigate('search');break;
 case 'genre':genre=['',...genres][i];gridCount=gridStep;render();focusOn(page==='search'?$('.genrePicker'):$('[data-a="genre-'+i+'"]'));break;
 }
});
document.addEventListener('input',e=>{if(e.target.id==='query'){query=e.target.value;gridCount=gridStep;$('#results').innerHTML=searchResults()}});
// OK maintenu répète la touche : une seule action par appui.
document.addEventListener('keydown',e=>{if(e.keyCode===13&&e.repeat&&mode!=='video')e.preventDefault()},true);
document.addEventListener('pointerdown',()=>document.body.classList.remove('keys'));
document.addEventListener('keydown',e=>{
 const k=e.keyCode,el=document.activeElement,field=el.tagName==='INPUT';
 if(k===10009||k===27||(!field&&k===8)){if(!user)return;e.preventDefault();back();return}
 if(mode==='video')return;
 if(mode==='next'&&(k===415||k===10252)){e.preventDefault();playNext(active);return}
 if(mode==='next'&&k===413){e.preventDefault();back();return}
 // Les touches Lecture des télécommandes lancent directement le titre sélectionné.
 // OK garde son rôle habituel d'ouverture de la fiche.
 if(!mode&&(k===415||k===10252)&&el.classList.contains('poster')){
  e.preventDefault();
  if(el.classList.contains('releasePoster')){if(!e.repeat)playRelease(Number(el.dataset.a.split('-')[1]));return}
  if(el.classList.contains('sagaPoster')){if(!e.repeat)playSaga(Number(el.dataset.a.split('-')[1]));return}
  const f=by(Number(el.dataset.a.split('-')[1]));
  if(f&&!e.repeat)play(f.serial?upNext(seriesItems(f.serial)):f);
  return
 }

 if(k===13&&field){e.preventDefault();focusOn(mode==='tmdb'?$('[data-a="tmdbsave"]'):mode?$('#overlay .chip'):$('.grid button')||$('[data-a="resetsearch"]'));return}
 if((k<37||k>40)&&k!==9&&k!==13)return;
 document.body.classList.add('keys');
 if(mode==='hidden'){
  const controls=$$('.manageHead button,.manageRows > *'),j=controls.indexOf(el);
  if(k===13)return;
  e.preventDefault();
  if(k===9){focusOn(controls[(j+(e.shiftKey?-1:1)+controls.length)%controls.length]);return}
  const head=el.closest('.manageHead');
  if(k===37)focusOn($('.manageHead button'));
  if(k===39)focusOn($('.manageHead [data-a="unhide"]'));
  if(k===40)focusOn(head?$('.manageRows > *'):el.nextElementSibling);
  if(k===38&&!head)focusOn(el.previousElementSibling||$('.manageHead button'));
  return
 }
 if(mode==='cinemaPrefs'&&k>=37&&k<=40){e.preventDefault();cinemaKeys(el,k);return}
 if(mode==='prefs'&&k===38&&el.classList.contains('languageBtn')){
  e.preventDefault();focusOn($('.cinemaSetup'));return
 }
 if(mode==='prefs'&&k===40&&el.classList.contains('cinemaSetup')){
  e.preventDefault();focusOn($('.tastePanel .languageBtn'));return
 }
 if(mode==='prefs'&&k===40&&el.classList.contains('languageBtn')){
  e.preventDefault();focusOn($$('.prefCheck')[$$('.languageBtn').indexOf(el)]);return
 }
 if(mode==='prefs'&&el.classList.contains('prefCheck')&&k>=37&&k<=40){
  e.preventDefault();
  // Deux cases par ligne ; une seule colonne sur un écran étroit.
  const checks=$$('.prefCheck'),i=checks.indexOf(el),narrow=innerWidth<=680,last=checks.length-1;
  if(k===38)focusOn(narrow?el.previousElementSibling||$('.languageBtn'):checks[i-2]||$$('.languageBtn')[i]);
  else if(k===40)focusOn(narrow?el.nextElementSibling||$('.tastePanel .chip'):checks[i+2]||(i<last-last%2?checks[last]:$('.tastePanel .chip')));
  else if(!narrow)focusOn(k===37?(i%2?checks[i-1]:null):(i%2?null:checks[i+1]));
  return
 }
 if(mode==='detail'&&filmKeys(el,k)){e.preventDefault();return}
 if(mode==='profiles'&&el.classList.contains('chooseUser')&&k>=37&&k<=40){
  e.preventDefault();
  const i=Number(el.dataset.a.split('-')[1]),columns=innerWidth<=760?2:4;
  pickerIndex=i;
  if((k===37&&i%columns===0)||(k===39&&i%columns===columns-1))return;
  const j=i+(k===37?-1:k===39?1:k===38?-columns:columns);
  // Vers le bas : le bouton de la ligne le plus proche du profil quitté.
  const middle=x=>{const r=x.getBoundingClientRect();return r.left+r.width/2},from=middle(el);
  const under=()=>$$('.pickerActions button').sort((a,b)=>Math.abs(middle(a)-from)-Math.abs(middle(b)-from))[0];
  focusOn(overlay.querySelector('[data-a="user-'+j+'"]')||(j<0&&user?$('.close'):j>=state.users.length?under():null));return
 }
 if(mode==='profiles'&&k>=37&&k<=40){
  e.preventDefault();
  const buttons=$$('.pickerActions button'),index=buttons.indexOf(el);
  const target=overlay.querySelector('[data-a="user-'+pickerIndex+'"]');
  if(index<0){if(k===40)focusOn(target)}
  else if(k===38)focusOn(target);
  else if(k!==40)focusOn(buttons[index+(k===37?-1:1)]);
  return
 }
 if(mode==='language'&&k>=37&&k<=40){
  e.preventDefault();
  if(k===38)focusOn(el.previousElementSibling||$('.languagePanel .close'));
  if(k===40)focusOn(el.classList.contains('close')?$('.languageOpt'):el.nextElementSibling);
  return
 }
 if(!mode&&episodeKeys(el,k)){e.preventDefault();return}
 if(!mode&&el.closest('.hero')){
  // Vers le bas : la carte du film affiché, pour que la une ne change pas en entrant dans son rayon.
  if(k===40&&el.closest('.actions')&&heroCard(heroNow)){e.preventDefault();focusOn(heroCard(heroNow));return}
  // Les points sont décalés vers le bas, hors de l'axe des trois commandes.
  if(k===39&&el.closest('.actions')&&!el.nextElementSibling){e.preventDefault();focusOn($('.dot.current'));return}
  if(el.classList.contains('dot')&&(k===37||k===38||k===39)){
   e.preventDefault();
   if(k===38)focusOn($('.hero .actions button'));
   else focusOn(k===39?el.nextElementSibling:el.previousElementSibling||$('.hero .actions button:last-child'));
   return
  }
 }
 // Sans commande à la une, le menu mène à la carte du film affiché.
 if(!mode&&el.closest('header')&&k===40&&$('.hero')&&!$('.hero button')&&heroCard(heroNow)){e.preventDefault();focusOn(heroCard(heroNow));return}
 if(!mode&&show&&el.closest('header')&&k===40){e.preventDefault();focusOn($('.goBack'));return}
 if(!mode&&page==='search'){
  if(field&&k===40){e.preventDefault();focusOn($('.searchFilters .on'));return}
  if(el.closest('.searchFilters')&&k===38){e.preventDefault();focusOn($('#query'));return}
  if(el.closest('.searchFilters')&&k===40){
   e.preventDefault();focusOn($('#genres:not([hidden]) .on')||$('.grid .poster')||$('[data-a="resetsearch"]'));return
  }
 }
 if(field&&(k===37||k===39))return;
 // Le bouton des sorties peut être à l’autre bout de la ligne sur une grande TV.
 if(!mode&&k===38&&el.closest('.rail')){
  const action=el.closest('.rail').parentNode.querySelector('.releaseAction');
  if(action){e.preventDefault();focusOn(action);return}
 }
 if(!mode&&k===40&&el.classList.contains('releaseAction')){
  const first=el.closest('section').querySelector('.poster');
  if(first){e.preventDefault();focusOn(first);return}
 }
 // Dans un rayon, le voisin est connu sans mesurer toutes les cartes de la page.
 if((k===37||k===39)&&el.closest('.rail,.works,.team')){
  e.preventDefault();focusOn(k===39?el.nextElementSibling:el.previousElementSibling);return
 }
 const root=mode?overlay:document;
 const all=Array.from(root.querySelectorAll('button:not(:disabled),input')).filter(x=>x.offsetWidth&&(!x.closest('.pager')||k===9));
 if(k===9&&mode){e.preventDefault();focusOn(all[(all.indexOf(el)+(e.shiftKey?all.length-1:1))%all.length]);return}
 if(!all.includes(el)){e.preventDefault();focusOn(mode?all[0]:heroSpot()||all[0]);return}
 if(k===13||k===9)return;
 e.preventDefault();
 const horiz=k===37||k===39,dir=(k===37||k===38)?-1:1;
 const rect=el.getBoundingClientRect(),center=r=>[r.left+r.width/2,r.top+r.height/2],[x,y]=center(rect);
 let best=Infinity,choice;
 for(const t of all){
 if(t===el)continue;
 const r=t.getBoundingClientRect(),[u,v]=center(r),dx=u-x,dy=v-y;
 if(horiz){if(dx*dir<3||Math.abs(dy)>Math.max(rect.height,r.height)*.55)continue}
 else{if(dy*dir<Math.min(rect.height,r.height)*.62||u<0||u>innerWidth)continue}
 if(mode&&!horiz&&k===38&&el.closest('.team')&&t.classList.contains('close'))continue;
 if(!mode&&!horiz&&el.closest('header')&&scrollY>60&&k===40&&v<topbar.offsetHeight)continue;
 if(!mode&&!horiz&&k===38&&scrollY>0&&t.closest('header')&&el.closest('.rail,.grid'))continue;
 const weight=horiz?Math.abs(dx)+4*Math.abs(dy):Math.abs(dy)+.34*Math.abs(dx);
 if(weight<best){best=weight;choice=t}
 }
 if(!choice&&!mode&&k===38)choice=$('#top .active');if(choice){if(choice.closest('header'))window.scrollTo(0,0);focusOn(choice)}
});

document.body.classList.add('tv','keys');
