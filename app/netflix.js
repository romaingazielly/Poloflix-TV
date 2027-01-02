'use strict';
// Historique Netflix d'un profil, rapproché du catalogue sur la TV. Le fichier ne donne
// qu'un titre (« Série: Saison 1: Épisode ») et une date : ni année, ni genre, ni avis.
// Un second fichier, facultatif, décrit les titres absents de la Freebox.
function csvRows(text){
 const rows=[];let row=[],cell='',quoted=false;
 const s=String(text).replace(/^\ufeff/,'');
 for(let i=0;i<s.length;i++){
  const c=s[i];
  if(quoted){if(c!=='"')cell+=c;else if(s[i+1]==='"'){cell+='"';i++}else quoted=false}
  else if(c==='"')quoted=true;
  else if(c===','||c===';'){row.push(cell);cell=''}
  else if(c==='\n'){row.push(cell);rows.push(row);row=[];cell=''}
  else if(c!=='\r')cell+=c
 }
 if(cell||row.length){row.push(cell);rows.push(row)}
 return rows
}
const dateParts=s=>{const m=/^\s*(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4})\s*$/.exec(s||'');return m&&m.slice(1).map(Number)};
function netflixRows(text){
 const rows=csvRows(text).filter(r=>r.length>1&&r[0].trim()&&dateParts(r[r.length-1]));
 // Jour ou mois en premier : tout le fichier suit le même ordre. Sans indice, jour d'abord.
 const monthFirst=rows.some(r=>dateParts(r[r.length-1])[1]>12);
 return rows.map(r=>{
  let [a,b,c]=dateParts(r[r.length-1]);
  let y=c,m=monthFirst?a:b,d=monthFirst?b:a;
  if(a>31){y=a;m=b;d=c}
  if(y<100)y+=2000;
  const stamp=m>=1&&m<=12?Date.UTC(y,m-1,d,12):0;
  return {title:r[0].trim(),stamp:Math.min(stamp,Date.now())}
 })
}
// « Ana.csv », « Netflix - Ana.csv » ou « NetflixViewingHistory_Ana.csv ».
function netflixOwner(name){
 const base=name.replace(/\.csv$/i,''),words=base.split(/[\s_.()\-]+/).map(norm);
 const rest=norm(base).replace(/netflix|viewinghistory/g,'');
 const found=state.users.filter(u=>norm(u.name)&&(rest===norm(u.name)||words.includes(norm(u.name))));
 return found.length===1?found[0].name:''
}
let netflixFiles=[];
const seasonMark=/^(saison|season|partie|part|volume|vol|chapitre|chapter|livre|book|tome|mini-?s[eé]rie|limited series|s[eé]rie limit[eé]e|[eé]p\.|[eé]pisode|collection)(?=[\s.]|\d|$)/i;
// Netflix sépare par « : » collé au mot. Précédé d'une espace, il fait partie du titre français.
function netflixParts(title){
 const out=[];let from=0,m;const cut=/:\s+/g;
 while(m=cut.exec(title))if(m.index&&!/\s/.test(title[m.index-1])){out.push(title.slice(from,m.index));from=cut.lastIndex}
 out.push(title.slice(from));return out
}
const titleKeys=(...names)=>new Set(names.filter(Boolean).flatMap(n=>[norm(n),norm(String(n).replace(/\s*\((19|20)\d\d\)\s*$/,''))]).filter(Boolean));
const plainCut=s=>norm(s.replace(/\s*[(:–-]\s*(version longue|version intégrale|extended|director.s cut)[^)]*\)?\s*$/i,''));
// Regroupe les lignes en films et séries. « names » : du plus précis au plus général.
function netflixGroups(rows){
 const first=new Map(),groups=new Map();
 const split=rows.map(r=>netflixParts(r.title));
 rows.forEach((r,i)=>{if(split[i].length>1){const k=norm(split[i][0]);if(!first.has(k))first.set(k,new Set());first.get(k).add(r.title)}});
 rows.forEach((r,i)=>{
  const parts=split[i],n=parts.findIndex((p,j)=>j>0&&seasonMark.test(p));
  // Sans mention de saison, trois titres au même début forment une série.
  const show=n>0?parts.slice(0,n):parts.length>1&&first.get(norm(parts[0])).size>2?parts.slice(0,1):null;
  const title=show?show.join(': '):r.title,key=(show?'s:':'f:')+(norm(title)||title);
  let g=groups.get(key);
  if(!g)groups.set(key,g={key,title,series:!!show,stamp:0,titles:new Set(),episodes:[],
   names:show?(show.length>1?[title,show[0]]:[title]):[title],maybeShow:!show&&parts.length>1?parts[0]:''});
  g.stamp=Math.max(g.stamp,r.stamp);g.titles.add(r.title);
  // Un épisode n'est identifié que si le fichier donne son numéro.
  const tail=parts.slice(show?show.length:1),number=/^(?:[eé]p\.|[eé]pisode)\s*(\d+)$/i.exec(tail[tail.length-1]||'');
  const seasonNo=/^(?:saison|season|partie|part)\s+(\d+)$/i.exec(tail[0]||'');
  if(number&&(tail.length===1||seasonNo||/^mini/i.test(tail[0])))g.episodes.push({sn:seasonNo?Number(seasonNo[1]):1,en:Number(number[1]),stamp:r.stamp})
 });
 return Array.from(groups.values())
}
let netflixIndex=null;
function catalogueIndex(){
 if(netflixIndex)return netflixIndex;
 const movies=new Map(),shows=new Map();
 const put=(map,keys,f)=>{for(const k of keys){if(!map.has(k))map.set(k,[]);map.get(k).push(f)}};
 for(const f of films)if(!f.serial)put(movies,titleKeys(f.title,f.original),f);
 for(const f of uniqueShows(films.filter(x=>x.serial)))put(shows,titleKeys(f.serial,seriesName(f),f.original),f);
 return netflixIndex={movies,shows}
}
// Fiches des titres absents de la Freebox : { "s:maserie": {title, genres, director, cast, country, language}, … }
// Un même genre porte plusieurs noms selon la source : prendre celui du catalogue.
const sameGenres=['crime policier','fantastique fantasy','histoire historique history','mystere mystery','musique musical music','familial famille family','drame drama','comedie comedy','horreur horror','guerre war','aventure adventure','documentaire documentary','romance romantique'].map(x=>x.split(' '));
const catalogueGenres=new Map();
function localGenre(name){
 const key=norm(name),group=sameGenres.find(x=>x.includes(key))||[];
 return catalogueGenres.get(key)||catalogueGenres.get(group.find(k=>catalogueGenres.has(k)))||name
}
const netflixSheets=new Map();
function readNetflix(){
 netflixFiles=Array.isArray(window.POLO_NETFLIX)?window.POLO_NETFLIX.map(f=>({...f,owner:/\.csv$/i.test(f.nom)?netflixOwner(f.nom):''})):[];
 catalogueGenres.clear();netflixSheets.clear();
 for(const genre of genres)catalogueGenres.set(norm(genre),genre);
 for(const file of netflixFiles.filter(f=>/\.json$/i.test(f.nom)))try{
  const text=v=>typeof v==='string'?v:'';
  for(const [key,x] of Object.entries(JSON.parse(file.texte)))if(x&&Array.isArray(x.genres)){
   const f={id:'netflix:'+key,serial:'',title:text(x.title),director:text(x.director),cast:text(x.cast),country:text(x.country),language:text(x.language)};
   f.genres=cleanGenres([...x.genres.filter(g=>typeof g==='string').map(localGenre),...originGenres(f)]);netflixSheets.set(key,f)
  }
 }catch(e){}
}
readNetflix();
const netflixCache=new Map();
function netflixHistory(u=user){
 if(netflixCache.has(u.name))return netflixCache.get(u.name);
 const {movies,shows}=catalogueIndex(),seen=new Map(),outside=[],watched=new Map();
 const files=netflixFiles.filter(f=>f.owner===u.name),groups=netflixGroups(files.flatMap(f=>netflixRows(f.texte)));
 let matched=0,unclear=0,described=0;
 for(const g of groups){
  const film=movies.get(norm(g.title))||movies.get(plainCut(g.title));
  let found=g.series?null:film;
  if(!found)found=g.names.concat(g.maybeShow||[]).map(n=>g.series||n===g.maybeShow?shows.get(norm(n)):null).find(Boolean)||film;
  const value=g.series&&g.titles.size>=5?1.5:1;
  if(!found){
   const sheet=netflixSheets.get(g.key);
   if(sheet){described++;outside.push({f:sheet,stamp:g.stamp,value})}
   continue
  }
  // Deux œuvres du même nom : le fichier ne permet pas de choisir. Deux copies du même film, si.
  if(new Set(found.map(f=>f.serial?titleKey(f):f.year)).size>1){unclear++;continue}
  matched++;
  for(const f of found){
   seen.set(titleKey(f),{f,stamp:g.stamp,value});
   if(!f.serial)watched.set(f.id,g.stamp);
   else for(const e of g.episodes)for(const x of films)if(x.serial===f.serial&&x.sn===e.sn&&x.en===e.en)watched.set(x.id,Math.max(watched.get(x.id)||0,e.stamp))
  }
 }
 const result={seen,outside,watched,total:groups.length,matched,unclear,described};
 netflixCache.set(u.name,result);return result
}
// Marque comme vus les films et les épisodes identifiés. « elsewhere » retient ceux qui
// viennent de Netflix, pour les retirer si le fichier disparaît.
function applyNetflix(){
 let changed=false;
 for(const u of state.users){
  const {watched}=netflixHistory(u);
  for(const id of Object.keys(u.elsewhere))if(!watched.has(Number(id))){delete u.elsewhere[id];delete u.seen[id];changed=true}
  for(const [id,stamp] of watched)if(!u.seen[id]&&!u.resume[id]){u.seen[id]=stamp||true;u.elsewhere[id]=true;changed=true}
 }
 if(changed)save()
}
applyNetflix();
// Date du fichier sur le disque de la Freebox : la même pour toutes les TV. Le service 0.9.3 ne la donne pas,
// la TV garde alors le jour de son import.
const netflixDate=()=>Math.max(0,...netflixFiles.filter(f=>f.owner===user.name).map(f=>Number(f.date)||0));
const longDay=stamp=>new Date(stamp).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}).replace(/^1 /,'1er ');
function netflixStatus(){
 if(!netflixHistory().total)return 'Non importées';
 const date=netflixDate();
 return date?'Importées le '+longDay(date):'Importées, date inconnue'
}
// Un témoin, pas un réglage : ni bouton ni sélection. Il suit les fichiers importés depuis la Freebox.
function netflixPanel(){
 const h=netflixHistory(),on=h.total>0,own=netflixFiles.some(f=>f.owner===user.name),out=[];
 const lost=netflixFiles.filter(f=>!f.owner&&/\.csv$/i.test(f.nom)).map(f=>f.nom);
 if(on){
  const rest=h.total-h.matched-h.described-h.unclear;
  out.push(countLabel(h.total,'titre')+'. '+h.matched+' dans ta collection, '+h.described+' avec une fiche, '+(h.unclear?h.unclear+' ambigu'+(h.unclear>1?'s':'')+', ':'')+rest+' sans information.');
  if(!netflixDate())out.push('Pour noter la date, choisis « Ma Freebox » puis « Importer depuis la Freebox ».')
 }else out.push(own?'Le fichier de ce profil est vide ou illisible.':
  'Place l’historique de '+user.name+', nommé « '+user.name+'.csv », dans le dossier Poloflix/Netflix de la Freebox, puis choisis « Ma Freebox » et « Importer depuis la Freebox ».');
 if(lost.length)out.push('Fichier sans profil : '+lost.join(', ')+'. Donne-lui le nom du profil.');
 return '<div class="netflixCheck" role="checkbox" aria-checked="'+on+'" aria-disabled="true">'+checkMark(on)+'<span>Préférences Netflix<small>'+netflixStatus()+'</small></span></div>'+
  out.map(t=>'<p class="netflixNote">'+esc(t)+'</p>').join('')
}
