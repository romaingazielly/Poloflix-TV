'use strict';
// Données des profils sur le disque de la Freebox, dans Poloflix/Profils. TizenBrew, Poloflix Local et
// d'autres TV retrouvent ainsi les mêmes listes, avis, reprises et réglages. La TV garde sa copie :
// disque débranché ou réseau coupé, rien ne change à l'écran et l'envoi attend le lancement suivant.
const sharedSets=['genres','people','list','like','love','dislike','hide','dismissed'];
const sharedMaps=['resume','seen','elsewhere','pistes'];
const sharedChoices={cinema:cinemaDefaults(),languages:defaultLanguages(),hideSeen:false,autoNext:true,replaySubs:true,subs:{size:1,back:0},sort:{films:'',series:''}};
const sharedIds=['list','like','love','dislike','hide','dismissed'],sharedIdMaps=['resume','seen','elsewhere'];
const plainObject=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
// Texte comparable : ni l'ordre des champs, ni celui d'une liste de titres ne comptent.
function canon(v,key){
 if(Array.isArray(v)){const rows=v.map(x=>canon(x));return '['+(sharedSets.includes(key)?rows.sort():rows).join()+']'}
 if(v&&typeof v==='object')return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(v[k],k)).join()+'}';
 return JSON.stringify(v===undefined?null:v)
}
const same=(a,b)=>canon(a)===canon(b);
function sharedUser(u){
 const out={name:u.name};
 for(const k of sharedSets)out[k]=Array.isArray(u[k])?u[k].slice():[];
 for(const k of sharedMaps)out[k]={...plainObject(u[k])};
 for(const k in sharedChoices)out[k]=u[k]===undefined?sharedChoices[k]:u[k];
 return out
}
const correctionsOf=sheets=>Object.keys(sheets).filter(k=>k.startsWith('fix:')).reduce((o,k)=>{o[k]=sheets[k];return o},{});
const localData=()=>({users:state.users.map(sharedUser),tmdb:tmdbKey(),corrections:correctionsOf(webSheets),decalages:{...subShifts}});

// Fusion à trois : « base » est la dernière version commune. Ce qui n'a changé que d'un côté
// est repris, un retrait compris. Changé des deux côtés, le plus récent l'emporte.
const stampOf=v=>typeof v==='number'?v:Number(v&&v.stamp)||0;
function pick(base,mine,theirs){
 if(same(mine,theirs)||same(mine,base))return theirs;
 if(same(theirs,base)||theirs===undefined)return mine;
 return mine===undefined||stampOf(theirs)>stampOf(mine)?theirs:mine
}
function mergeMap(base,mine,theirs){
 const out={};
 for(const k of new Set([...Object.keys(theirs),...Object.keys(mine)])){
  const v=pick(base[k],mine[k],theirs[k]);
  if(v!==undefined)out[k]=v
 }
 return out
}
function mergeSet(base,mine,theirs){
 return Array.from(new Set([...theirs,...mine])).filter(x=>{
  const a=mine.includes(x),b=theirs.includes(x);
  return a&&b||!base.includes(x)
 })
}
function mergeUser(base,mine,theirs){
 // Un champ ajouté par une version plus récente est conservé.
 const out={...theirs,name:theirs.name},b=sharedUser(base||{name:''}),m=sharedUser(mine),t=sharedUser(theirs);
 for(const k of sharedSets)out[k]=mergeSet(b[k],m[k],t[k]);
 for(const k of sharedMaps)out[k]=mergeMap(b[k],m[k],t[k]);
 for(const k in sharedChoices)out[k]=pick(b[k],m[k],t[k]);
 // Vu en entier sur une TV après la reprise gardée par l'autre.
 for(const id of Object.keys(out.resume))if(typeof out.seen[id]==='number'&&out.seen[id]>stampOf(out.resume[id]))delete out.resume[id];
 // Un seul avis par titre, même après deux choix différents.
 for(const id of out.dislike.slice())if(out.like.includes(id)){
  if(m.dislike.includes(id)){out.like=out.like.filter(x=>x!==id);out.love=out.love.filter(x=>x!==id)}
  else out.dislike=out.dislike.filter(x=>x!==id)
 }
 return out
}
function mergeData(base,mine,theirs){
 if(!theirs)return mine;
 const old=base||{users:[],tmdb:'',corrections:{},decalages:{}},find=(list,name)=>list.find(u=>norm(u.name)===norm(name));
 const users=theirs.users.map(t=>{const m=find(mine.users,t.name);return m?mergeUser(find(old.users,t.name),m,t):t});
 // Le profil créé par défaut avant tout import ne s'ajoute pas à ceux de la Freebox.
 for(const m of mine.users)if(!find(users,m.name)&&!same(m,sharedUser({name:m.name})))users.push(m);
 return {users,tmdb:pick(old.tmdb,mine.tmdb,theirs.tmdb)||'',corrections:mergeMap(old.corrections,mine.corrections,theirs.corrections),decalages:mergeMap(old.decalages,mine.decalages,theirs.decalages)}
}

// Une même vidéo peut avoir un autre identifiant dans un autre catalogue. Le nom et la taille du
// fichier voyagent avec les données. Un identifiant sans vidéo ici est gardé pour les autres TV.
const fileMark=f=>JSON.stringify([f.file,f.size]);
function readData(doc){
 const marks=new Map(),files=plainObject(doc.fichiers),kept={},ids=new Map();
 for(const f of films){const k=fileMark(f);marks.set(k,marks.has(k)?null:f)}
 function here(id){
  if(ids.has(id))return ids.get(id);
  const mark=files[id],own=by(id),known=Array.isArray(mark)&&mark.length===2;
  let to=id;
  if(known&&!(own&&fileMark(own)===JSON.stringify(mark))){
   const match=marks.get(JSON.stringify(mark));
   if(match)to=match.id;
   // Même identifiant, autre fichier : ne pas donner l'historique d'un film à un autre.
   else if(own&&own.file!==mark[0]&&own.size!==mark[1])to=-Math.abs(id)
  }
  if(known&&!by(to))kept[to]=mark;
  ids.set(id,to);return to
 }
 const users=doc.users.filter(u=>u&&typeof u.name==='string'&&u.name.trim()&&u.name.length<=32).map(u=>{
  const out={...u,...sharedUser(u)};
  for(const k of sharedIds)out[k]=Array.from(new Set(out[k].filter(x=>Number.isSafeInteger(x)||k==='dismissed'&&typeof x==='string').map(x=>typeof x==='string'?x:here(x))));
  for(const k of sharedIdMaps){
   const map={};
   for(const id of Object.keys(out[k]))if(Number.isSafeInteger(Number(id)))map[here(Number(id))]=out[k][id];
   out[k]=map
  }
  return out
 });
 if(!users.length)throw Error('profils');
 return {data:{users,tmdb:/^[0-9a-f]{32}$/.test(doc.tmdb)?doc.tmdb:'',corrections:correctionsOf(plainObject(doc.corrections)),decalages:plainObject(doc.decalages)},kept}
}
function fileMarks(data,kept){
 const out={};
 for(const u of data.users)for(const id of [].concat(...sharedIds.map(k=>u[k]),...sharedIdMaps.map(k=>Object.keys(u[k])))){
  const f=by(Number(id));
  if(f)out[id]=[f.file,f.size];else if(kept[id])out[id]=kept[id]
 }
 return out
}
function useData(data,mine){
 if(!same(data.users,mine.users)){
  const name=user&&user.name;
  localStorage.setItem(profileKey,JSON.stringify({who:data.users.findIndex(u=>u.name===name),users:data.users}));
  state=loadProfiles();user=state.users[state.who]||null;
  shown=advice=tokenWeights=netflixIndex=null;vectors.clear();netflixCache.clear();applyNetflix();
  if(mode==='profiles')profiles();
  else if(!user)startHome();
  else if(mode||page==='search')stale=true;
  else refreshPage()
 }
 if(!same(data.decalages,mine.decalages)){subShifts={...data.decalages};window.PoloRecord('decalages',subShifts).catch(()=>{})}
 if(!same(data.corrections,mine.corrections)){
  const changed=films.filter(f=>!f.serial&&!same(data.corrections['fix:'+f.file],mine.corrections['fix:'+f.file]));
  for(const f of changed)if(!data.corrections['fix:'+f.file])dropFix(f);
  for(const k of Object.keys(mine.corrections))delete webSheets[k];
  Object.assign(webSheets,data.corrections);
  window.PoloRecord('fiches',webSheets).catch(()=>{});
  if(changed.length)updateMedia(changed)
 }
 if(data.tmdb!==mine.tmdb){
  if(data.tmdb)localStorage.setItem(tmdbSlot,data.tmdb);else localStorage.removeItem(tmdbSlot);
  previewLoads.clear();teamLoads.clear();
  if(data.tmdb){completeSheets();loadReleases();loadSagas()}
 }
}
window.PoloPartage=(()=>{
 let timer=0,running=null,note='',failed='';
 async function exchange(box){
  const base=await window.PoloRecord('partage')||null,got=await box.read();
  // Disque débranché : ne pas recommencer un autre dossier ailleurs.
  if(!got.donnees&&base&&!got.disque)throw Error('disque');
  // Le film en cours écrit sa position : attendre la fin de la lecture.
  if(mode==='video'){later();return}
  const remote=got.donnees?readData(got.donnees):null,mine=localData(),n=remote?got.donnees.n:0;
  // Une version du disque plus ancienne que la dernière commune ne vaut pas un retrait.
  const data=mergeData(base&&remote&&n>=base.n?base.data:null,mine,remote&&remote.data);
  const first=!base&&remote;
  useData(data,mine);
  let last=n;
  if(!remote||!same(data,remote.data)){
   last=n+1;
   await box.write({format:1,n:last,at:Date.now(),app:window.POLO_VERSION,...data,fichiers:fileMarks(data,remote?remote.kept:{})})
  }
  await window.PoloRecord('partage',{n:last,data});
  note='Profils enregistrés sur la Freebox à '+new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})+'.';failed='';
  if(first)notify('Profils retrouvés sur la Freebox')
 }
 async function attempt(){
  for(let i=0;i<2;i++)try{return await window.PoloBox(exchange)}catch(e){
   if(e.message==='conflit'&&!i)continue;
   failed={droits:'Dans Freebox OS, autorise Poloflix TV à accéder aux fichiers.',expire:'Relance « Importer depuis la Freebox » pour renouveler l’autorisation.',
    disque:'Le disque qui contient le dossier Poloflix est absent.',profils:'Le fichier des profils sur le disque est illisible.'}[e.message]||'Nouvel essai au prochain lancement.';
   return
  }
 }
 function sync(){
  clearTimeout(timer);
  if(!running)running=attempt().finally(()=>{running=null});
  return running
 }
 function later(){clearTimeout(timer);timer=setTimeout(()=>mode==='video'?later():sync(),20000)}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)later()});
 return {sync,changed:later,status:()=>failed?'Profils non enregistrés sur la Freebox. '+failed:note}
})();
