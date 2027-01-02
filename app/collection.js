'use strict';
(()=>{
 window.POLO_VERSION='0.9.36';
 const revision=location.pathname.match(/\/module\/gh%2Fromaingazielly%2FPoloflix-TV%40([a-f0-9]{40})\/app\/run\.html$/i);
 function rememberVersion(){
  if(!revision)return;
  try{localStorage.setItem('poloflix.tv.revision',revision[1])}catch(e){}
 }
 const get=id=>document.getElementById(id);
 const setup=get('setup'),form=get('pair'),status=get('message'),cancel=get('cancel');
 let database=null,current=null,started=false,busy=false;
 
 const file=/^[0-9a-f]{64}\.(?:webp|jpg|png)$/;
 function local(host){
  const n=host.split('.');
  return n.length===4&&n.every(x=>/^(0|[1-9]\d{0,2})$/.test(x)&&+x<=255)&&(+n[0]===10||(+n[0]===192&&+n[1]===168)||(+n[0]===172&&+n[1]>=16&&+n[1]<=31))
 }
 function check(doc){
  if(!doc||doc.format!==4||!Array.isArray(doc.videos)||!doc.videos.length||!local(doc.freebox))throw Error();
  for(const item of doc.videos){
   const u=new URL(item.url);
   if(u.protocol!=='http:'||u.hostname!==doc.freebox||u.username||u.password||!/^[a-f0-9]{24}$/.test(item.id)||!Array.isArray(item.people)||!Array.isArray(item.genres))throw Error()
  }
  return doc
 }
 function open(){
  return new Promise((ok,fail)=>{
   const q=indexedDB.open('poloflix-collection-4',1);
   q.onupgradeneeded=()=>q.result.createObjectStore('local');
   q.onsuccess=()=>ok(q.result);q.onerror=q.onblocked=()=>fail()
  })
 }
 function exists(key){
  return new Promise((ok,fail)=>{
   const store=database.transaction('local','readonly').objectStore('local');
   const q=store.count(key);
   q.onsuccess=()=>ok(q.result>0);q.onerror=()=>fail()
  })
 }
 let cacheFull=false;
 function transaction(mode,operation){
  return new Promise((ok,fail)=>{
   const tx=database.transaction('local',mode);
   let request;
   try{request=operation(tx.objectStore('local'))}catch(e){tx.abort();fail(e);return}
   tx.oncomplete=()=>ok(request&&request.result);tx.onabort=()=>fail(tx.error)
  })
 }
 // Le catalogue, les photos du disque et les réglages ont priorité. Si la TV
 // manque de place, libérer uniquement les images Web puis réessayer l'écriture.
 let freeing=null;
 async function saveLocal(operation){
  try{return await transaction('readwrite',operation)}catch(e){
   if(!e||e.name!=='QuotaExceededError')throw e;
   cacheFull=true;
   if(!freeing)freeing=transaction('readwrite',store=>{
    store.delete(IDBKeyRange.bound('imageWeb:','imageWeb;',false,true));
    store.delete('imagesWeb')
   }).finally(()=>{freeing=null});
   await freeing;
   return transaction('readwrite',operation)
  }
 }
 function record(key,value){
  return value===undefined?transaction('readonly',store=>store.get(key)):saveLocal(store=>store.put(value,key))
 }
 // Service 0.9.4 ou 0.9.3, ou 0.9.1 s’ils ne démarrent pas.
 let servicePort=18550;
 async function request(url,format,body,timeout=30000){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  try{
   const r=await fetch(serviceAddress(servicePort)+'/'+url,{method:'POST',body,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
   if(!r.ok)throw Error((await r.json()).erreur);
   if(format==='json')return await r.json();
   const blob=await r.blob();
   if(!/^image\/(jpeg|png|webp)$/.test(blob.type)||!blob.size||blob.size>6000000)throw Error();
   return blob
  }finally{clearTimeout(timer)}
 }
 function refs(doc){
  const names=[];
  for(const x of doc.videos)names.push(x.art);
  for(const x of doc.videos)names.push(x.backdrop);
  for(const x of doc.videos)for(const p of x.people)names.push(p.photo);
  return [...new Set(names.filter(t=>file.test(t)))]
 }
 async function storeImages(doc,base){
  const names=refs(doc);
  let progress=0,miss=0,full=false;
  async function worker(){
   while(progress<names.length&&!full){
    const path=names[progress++];
    if(progress%5===1)status.textContent='Copie des images · '+progress+' / '+names.length;
    try{
     if(await exists(path))continue;
     const blob=await request(base+path);
     try{await record(path,blob)}catch(e){full=true}
    }catch(e){miss++}
   }
  }
  await Promise.all([worker(),worker(),worker()]);
  return full?'Mémoire TV pleine. Certaines images manquent.':miss?miss+' images indisponibles.':''
 }
 function promote(doc){
  return saveLocal(store=>{store.put(doc,'catalogue');store.delete('enAttente')})
 }
 function prune(doc){
  const keep=new Set(refs(doc));
  const tx=database.transaction('local','readwrite'),req=tx.objectStore('local').openCursor();
  req.onsuccess=()=>{const cursor=req.result;if(cursor){if(file.test(cursor.key)&&!keep.has(cursor.key))cursor.delete();cursor.continue()}}
 }
 // Cache facultatif des images Web effectivement consultées. L'index et les
 // blobs sont modifiés ensemble, sans évincer les images importées du disque.
 function cachePicture(key,blob){
  if(cacheFull&&blob)return;
  transaction('readwrite',store=>{
   const index=store.get('imagesWeb');
   index.onsuccess=()=>{
    const list=(index.result||[]).filter(pair=>pair[0]!==key);
    if(!blob){store.delete(key);store.put(list,'imagesWeb');return}
    list.push([key,blob.size]);
    let bytes=list.reduce((sum,pair)=>sum+pair[1],0);
    while(bytes>48*1024*1024||list.length>800){
     const [old,size]=list.shift();
     if(old.startsWith('imageWeb:'))store.delete(old);
     bytes-=size
    }
    store.put(blob,key);store.put(list,'imagesWeb')
   }
  }).catch(e=>{if(e&&e.name==='QuotaExceededError')cacheFull=true})
 }
 // Les images du catalogue sont lues près de l'écran. Pour les nouveautés, les affiches et
 // les fonds partagent aussi leur téléchargement et leur URL locale entre l'accueil et la fiche.
 function setupPictures(){
  const ready=new Map(),pending=new Map();
  const downloads=new Map(),direct=new Set(),recent=new Map();
  let batch=null,retained=0;
  function forgetPicture(item){
   if(item.src)URL.revokeObjectURL(item.src);
   if(item.blob)retained-=item.blob.size;
   item.src=item.blob=null
  }
  let scheduled=false;
  async function diskPicture({batch:group,name}){
   const disk=await group.disk;
   if(disk){
    if(disk.unreachable||!disk.names.has(name))return;
    try{return await disk.read(name)}catch(e){
     if(e.name==='AbortError'||e.name==='TypeError')disk.unreachable=true;
     else disk.names.delete(name)
    }
   }else if(group.saved&&group.saved.has(name)&&internet.online){
    // La TV a pu évincer cette image après la fermeture de la session de préchargement.
    // Relire seulement ce fichier, sans lancer un nouveau nettoyage du dossier.
    const until=Date.now()+3000;
    const reload=window.PoloBox(async box=>{
     if(group!==batch||Date.now()>=until)return;
     const files=await box.pictures([name],false);
     if(files.names.has(name))return files.read(name)
    },true);
    return Promise.race([reload,delay(3000)]).catch(()=>null)
   }
  }
  async function webPicture(url,item){
   const key='imageWeb:'+url;
   const copy=await record(key).catch(()=>null);
   if(copy instanceof Blob&&copy.size)return copy;
   if(item){
    const blob=await diskPicture(item);
    if(blob){cachePicture(key,blob);return blob}
   }
   if(!internet.online||direct.has(url))return null;
   try{
    const blob=await internet.get(url,true);
    if(!blob.size||!/^image\/(jpeg|png|webp|avif)$/.test(blob.type))return null;
    if(blob.size<=3000000)cachePicture(key,blob);
    return blob
   }catch(e){
    // Certains hébergeurs autorisent l'affichage mais pas la copie (CORS).
    if(internet.online&&e.name==='TypeError')direct.add(url);
    return null
   }
  }
  function picture(url){
   const item=recent.get(url);
   if(item&&item.blob)return Promise.resolve(item.blob);
   if(!downloads.has(url))downloads.set(url,webPicture(url,item).then(blob=>{
    const current=recent.get(url);
    if(current&&blob&&blob.size<=3000000){
     current.blob=blob;retained+=blob.size;
     // Ne pas épingler tous les gros fonds en mémoire sur une TV peu équipée.
     for(const other of recent.values()){
      if(retained<=48*1024*1024)break;
      if(other!==current&&other.blob&&!other.users)forgetPicture(other)
     }
    }
    return blob
   }).finally(()=>downloads.delete(url)));
   return downloads.get(url)
  }
  // La Freebox ne reçoit que des noms d'images TMDB sans clé, ni profil. On amorce
  // la première bannière et les jaquettes avant les autres fonds, par petits groupes.
  window.PoloReleasePictures=(list,complete=false)=>{
   if(!list.length||!internet.online||batch&&batch.list===list)return;
   const urls=new Set([list[0].backdrop,...list.map(f=>f.art),...list.map(f=>f.backdrop)]);
   for(const [url,item] of recent)if(!urls.has(url)){
    forgetPicture(item);
    recent.delete(url)
   }
   let start;
   const current=batch={list,disk:new Promise(ok=>{start=ok})};
   const images=[];
   for(const url of urls){
    const m=/^https:\/\/image\.tmdb\.org\/t\/p\/(w342|w1280)\/([\w-]{1,120}\.(?:jpg|png))$/.exec(url);
    if(!m)continue;
    const item=recent.get(url)||{name:'polo-v1-'+m[1]+'-'+m[2],url};
    item.batch=current;recent.set(url,item);images.push(item)
   }
   if(!images.length)return;
   let index=0,writing=Promise.resolve();
   // Un seul envoi WebSocket à la fois. Une écriture refusée ne doit pas bloquer
   // la lecture des autres images ni faire refaire leurs téléchargements.
   function copy(disk,item,blob){
    if(!blob||blob.size>3000000||disk.names.has(item.name))return;
    writing=writing.then(async()=>{
     if(current!==batch||busy||disk.failed||disk.unreachable)return;
     try{await disk.write(item.name,blob);disk.names.add(item.name)}catch(e){if(e.message!=='format')disk.failed=true}
    });
    return writing
   }
   const early=[];
   async function worker(){
    while(index<images.length&&current===batch&&internet.online){
     const item=images[index++];
     const blob=await picture(item.url),disk=await current.disk;
     if(disk)await copy(disk,item,blob);
     else early.push(item)
    }
   }
   const loaded=Promise.all([worker(),worker(),worker(),worker()]).catch(()=>{});
   // Une box lente ou absente ne doit pas retarder indéfiniment le premier affichage.
   const timeout=setTimeout(()=>start(null),1500);
   // Laisser d'abord l'import se terminer et la synchronisation des profils prendre son tour.
   delay(0).then(()=>window.PoloBox(async box=>{
    if(current!==batch)return;
    const disk=await box.pictures(images.map(i=>i.name),complete);
    current.disk=Promise.resolve(disk);start(disk);
    await loaded;
    // Rattraper les images déjà arrivées si la connexion à la box a dépassé le délai.
    for(const item of early)await copy(disk,item,item.blob);
    current.saved=disk.names;current.disk=Promise.resolve(null)
   },true)).catch(()=>{}).finally(()=>{clearTimeout(timeout);start(null);current.disk=Promise.resolve(null)})
  };
  window.addEventListener('poloflix-connexion',()=>{if(!internet.online)batch=null});
  function release(img){
   if(img.recent){img.recent.users--;delete img.recent}
   if(!img.dataset.object)return;
   URL.revokeObjectURL(img.dataset.object);delete img.dataset.object
  }
  async function displayWeb(img,key){
   const blob=await picture(key);
   if(!img.isConnected||img.dataset.art!==key)return;
   if(blob){
    release(img);
    const item=recent.get(key);
    if(item&&item.blob){
     if(!item.src)item.src=URL.createObjectURL(item.blob);
     img.recent=item;item.users=(item.users||0)+1;
     paint(img,item.src);return
    }
    img.dataset.object=URL.createObjectURL(blob);
    paint(img,img.dataset.object)
   }else paint(img,internet.online&&direct.has(key)?key:'')
  }
  function paint(img,url){
   if(!img.isConnected)return;
   if(url){img.src=url;return}
   if(img.dataset.fallback){
    if(!internet.online&&img.dataset.art.startsWith('https://')){
     img.dataset.retry=img.dataset.art;
     if(img.classList.contains('still'))img.dataset.still='1'
    }
    img.dataset.art=img.dataset.fallback;delete img.dataset.fallback;
    img.classList.remove('still');
    fetchLocal(img);return
   }
   // Même remplacement par le titre qu'en cas d'image illisible.
   if(img.closest('.filmPoster'))revealPoster(img);
   if(img.closest('.nextStill')){img.closest('.nextStill').remove();return}
   if(img.dataset.art.startsWith('https://')&&!internet.online){
    // La page restera ouverte au retour d'Internet, y compris pendant une recherche.
    const saved=document.createElement('template');
    saved.className='waitingPicture';img.replaceWith(saved);saved.content.appendChild(img)
   }else img.remove()
  }
  // Une copie illisible ne doit ni cacher l'affiche de secours, ni être
  // réutilisée indéfiniment par les prochains lancements.
  document.addEventListener('error',e=>{
   const img=e.target;
   if(img.tagName!=='IMG'||!img.dataset.art||!img.isConnected)return;
   const item=recent.get(img.dataset.art);
   if(item&&img.src===item.src){
    forgetPicture(item);
    cachePicture('imageWeb:'+item.url,null)
   }else if(img.dataset.object){
    cachePicture('imageWeb:'+img.dataset.art,null);release(img)
   }
   if(img.dataset.fallback||img.closest('.nextStill')){
    e.stopImmediatePropagation();img.removeAttribute('src');paint(img,'')
   }
  },true);
  window.addEventListener('poloflix-connexion',()=>{
   if(internet.online){
    direct.clear();
    document.querySelectorAll('img[data-retry]').forEach(img=>{
     img.dataset.fallback=img.dataset.art;img.dataset.art=img.dataset.retry;delete img.dataset.retry;
     if(img.dataset.still){img.classList.add('still');delete img.dataset.still}
     fetchLocal(img)
    });
    document.querySelectorAll('template.waitingPicture').forEach(t=>t.replaceWith(t.content))
   }else{
    document.querySelectorAll('img[data-art][src^="https://"]').forEach(img=>{
     if(!img.complete){img.removeAttribute('src');paint(img,'')}
    })
   }
  });
  function next(){
   if(!scheduled&&pending.size){scheduled=true;setTimeout(flush,0)}
  }
  function flush(){
   scheduled=false;
   const keys=[...pending.keys()].slice(0,16);
   if(!keys.length)return;
   let tx;
   function complete(){
    for(const key of keys){
     const targets=pending.get(key)||[];
     pending.delete(key);
     for(const img of targets)if(img.dataset.art===key)paint(img,ready.get(key))
    }
    scheduled=false;next()
   }
   try{
    scheduled=true;
    tx=database.transaction('local','readonly');
    const store=tx.objectStore('local');
    tx.oncomplete=tx.onabort=complete;
    for(const key of keys){
     const req=store.get(key);
     req.onsuccess=()=>{
      if(req.result)ready.set(key,URL.createObjectURL(req.result))
     }
    }
   }catch(e){if(tx){try{tx.abort()}catch(_){complete()}}else complete()}
  }
  function fetchLocal(img){
   const key=img.getAttribute('data-art');
   if(!img.isConnected)return;
   if(key.startsWith('https://')){displayWeb(img,key);return}
   if(!file.test(key)){paint(img,'');return}
   if(ready.has(key)){paint(img,ready.get(key));return}
   if(!pending.has(key))pending.set(key,[]);
   pending.get(key).push(img);next()
  }
  const watched=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{
   for(const e of entries)if(e.isIntersecting){watched.unobserve(e.target);fetchLocal(e.target)}
  },{rootMargin:'250px 420px'}):null;
  const collect=(node,add)=>{
   if(node.nodeType!==1)return;
   const visit=img=>{
    if(!add){
     if(watched)watched.unobserve(img);
     release(img);
     return
    }
    const key=img.getAttribute('data-art');
    if(!watched||ready.has(key)||img.closest('.cover,.filmBg,.epCover'))fetchLocal(img);
    else watched.observe(img)
   };
   if(node.matches('img[data-art]'))visit(node);
   node.querySelectorAll('img[data-art]').forEach(visit)
  };
  new MutationObserver(changes=>{
   for(const c of changes){
    c.removedNodes.forEach(n=>collect(n,false));
    c.addedNodes.forEach(n=>collect(n,true))
   }
  }).observe(document.body,{childList:true,subtree:true})
 }
 // Le cache des durées reste indépendant des profils et des imports du catalogue.
 const timeKey=item=>JSON.stringify([item.id,item.size,item.rev||item.url]);
 const times=new Map(),image=name=>file.test(name)?name:'';
 function toMedia(item){
  const f={...item,wikiUrl:/^https:\/\/fr\.wikipedia\.org\//.test(item.wikiUrl||'')?item.wikiUrl:'',sn:Number(item.sn)||0,en:Number(item.en)||0,year:Number(item.year)||'',min:Number(item.min)||0,id:parseInt(item.id.slice(0,12),16)+1000,local:true,file:item.name,relinked:true};
  f.timeKey=timeKey(item);f.measured=times.get(f.timeKey)||0;
  f.art=image(item.art);f.backdrop=image(item.backdrop);
  f.people=item.people.map(p=>({...p,photo:image(p.photo)}));
  return f
 }
 async function launch(doc){
  current=doc;status.textContent='Ouverture du catalogue…';
  window.POLO_PROFILES=doc.profiles;
  setupPictures();
  try{window.POLO_NETFLIX=await record('netflix')||[]}catch(e){window.POLO_NETFLIX=[]}
  try{window.POLO_RELEASES=await record('nouveautes')||null}catch(e){window.POLO_RELEASES=null}
  try{window.POLO_SAGAS=await record('sagas')||null}catch(e){window.POLO_SAGAS=null}
  try{
   const stored=new Map(await record('durees')||[]);
   for(const item of doc.videos){
    const id=timeKey(item),seconds=stored.get(id);
    if(Number.isFinite(seconds)&&seconds>0)times.set(id,seconds)
   }
  }catch(e){}
  window.PoloDuration=(id,seconds)=>{
   times.set(id,seconds);
   record('durees',Array.from(times)).catch(()=>{})
  };
  try{window.POLO_FICHES=await record('fiches')||{}}catch(e){window.POLO_FICHES={}}
  // Fiches d’épisodes, à part du catalogue pour survivre à un nouvel import.
  window.PoloRecord=record;
  window.POLOFLIX_MEDIA=doc.videos.map(toMedia);
  // Téléchargés ensemble, exécutés dans cet ordre.
  await Promise.all(['app','episodes','reperes','netflix','personnes','nouveautes','preferences','sagas','cinema','lecteur','fiches','complements','suivi','partage'].map(name=>new Promise((ok,fail)=>{
    const script=document.createElement('script');script.async=false;script.onload=ok;script.onerror=()=>fail(Error('chargement'));
    script.src=name+'.js';document.body.appendChild(script)
  })));
  started=true;setup.hidden=true;
  startHome()
 }
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const json=(path,body)=>request(path,'json',body);
 const update=get('update');
 function connection(){
  const focused=document.activeElement===update;
  update.hidden=!internet.online||!!window.PoloLocal;
  if(focused&&update.hidden)get('manual').focus();
  if(started){
   connectionChanged();
   if(internet.online)Promise.resolve(silent).then(()=>completeSheets())
  }
 }
 window.addEventListener('poloflix-connexion',connection);
 connection();
 update.onclick=()=>{
  if(!busy&&!update.hidden)location.replace('/module/'+encodeURIComponent('gh/romaingazielly/Poloflix-TV@main')+'/app/start.html?verifier')
 };
 const importer=get('importer'),videos=get('videos');
 const address=get('address'),manual=get('manual'),display=get('display');
 const pad=Array.from(address.querySelectorAll('button'));
 let digits='',explicit='',hint='',saved='',access='';
 try{saved=localStorage.getItem('poloflix.freebox')||''}catch(e){}
 try{hint=window.webapis.network.getGateway()||''}catch(e){}
 const valid=ip=>typeof ip==='string'&&local(ip);
 function autoIP(){
  return [saved,current&&current.freebox,hint].find(valid)||''
 }
 function updateDigits(){
  display.textContent=digits||'Adresse IPv4';
 }
 function editIP(){
  if(busy)return;
  digits=explicit||autoIP();
  updateDigits();
  form.hidden=true;address.hidden=false;
  show('Entre l’adresse locale de la Freebox avec les chiffres et les points. Utilise les flèches et OK.');
  pad[digits?12:0].focus()
 }
 function hideIP(){
  address.hidden=true;form.hidden=false;manual.focus()
 }
 function tap(key){
  if(key==='retour'){hideIP();show('');return}
  if(key==='valider'){
   if(!valid(digits)){show(messages.adresse);return}
   explicit=digits;hideIP();run(fromDisk);return
  }
  if(key==='effacer')digits=digits.slice(0,-1);
  else if(key==='vider')digits='';
  else if(key==='.'){
   if(/\d$/.test(digits)&&digits.split('.').length<4)digits+='.'
  }else if(/^\d$/.test(key)){
   const group=digits.split('.').pop();
   if(group.length>=3||Number(group+key)>255||group==='0'){
    if(digits.split('.').length<4)digits+='.'+key
   }else digits+=key
  }
  updateDigits()
 }
 function padKey(e){
  const k=e.keyCode;
  e.preventDefault();
  if([27,10009].includes(k)){tap('retour');return}
  if(k===8){tap('effacer');return}
  if(k>=48&&k<=57){tap(String(k-48));return}
  const i=Math.max(0,pad.indexOf(document.activeElement));
  if(k===13){if(!e.repeat)pad[i].click();return}
  let j=i;
  if(k===37&&i%3)j--;
  if(k===39&&i%3<2)j++;
  if(k===38)j-=3;
  if(k===40)j+=3;
  if(pad[j])pad[j].focus()
 }
 pad.forEach(b=>b.onclick=()=>tap(b.getAttribute('data-ip')));
 manual.onclick=editIP;
 const messages={
  origine:'TV01 · Ouvre Poloflix depuis l’accueil de TizenBrew.',
  canal:'TV02 · TizenBrew ne répond pas à la demande de démarrage du service.',
  module:'TV03 · Poloflix ne figure pas dans la liste des modules reçue de TizenBrew.',
  echec:'TV04 · TizenBrew signale un échec au chargement du service Poloflix.',
  attente:'TV05 · Le service Poloflix ne répond pas encore. Réessaie l’import dans quelques instants.',
  actif:'TV06 · TizenBrew indique que le service est chargé mais la liaison locale ne répond pas.',
  ancien:'TV07 · Seul l’ancien service répond sur la TV.',
  versionService:'TV08 · Le service TV répond avec une version incompatible.',
  serviceAbsent:'Le service d’import n’est pas chargé sur cette TV. Relance Poloflix une fois Internet rétabli.',
  serviceLocal:'Le service local de Poloflix ne répond pas. Ferme l’application et relance-la. Les vidéos déjà importées restent accessibles.',
  box:'Adresse introuvable. Choisis « Saisir l’adresse de la Freebox » et indique son adresse IPv4 locale.',
  adresse:'Adresse locale incorrecte. Vérifie les quatre nombres et les points.',
  injoignable:'Freebox OS ne répond pas. Vérifie le réseau de la TV ou saisis l’adresse locale de la Freebox.',
  autre:'Cet appareil ne répond pas comme une Freebox. Choisis « Saisir l’adresse de la Freebox » pour corriger l’adresse.',
  dossier:'La Freebox a répondu mais le dossier multimédia est inaccessible.',
  reseau:'Connexion impossible. Vérifie que la TV est sur le réseau principal de la Freebox.',
  delai:'La Freebox a mis trop de temps à répondre. Réessaie.',
  refus:'Demande refusée sur la Freebox. Relance l’import pour réessayer.',
  expire:'Autorisation expirée. Relance l’import et confirme sur la Freebox.',
  droits:'Dans Freebox OS, autorise Poloflix TV à accéder aux fichiers, puis relance l’import.',
  applications:'Les demandes d’autorisation sont désactivées dans Freebox OS.',
  disque:'Catalogue introuvable. Vérifie le dossier Poloflix à la racine du disque et les droits sur les fichiers. Tu peux aussi actualiser les vidéos.',
  format:'Catalogue illisible ou incompatible. La copie précédente reste disponible.',
  chargement:window.PoloLocal?'Un fichier de Poloflix Local manque. Vérifie l’installation de l’application.':'Un fichier de Poloflix n’a pas pu être chargé. Vérifie l’accès à Internet et relance Poloflix.',
  volume:'Catalogue trop volumineux pour la TV.',
  lecture:'Lecture du disque impossible. Vérifie le partage et les droits dans Freebox OS.',
  mediacoupe:'La Freebox répond mais pas son serveur multimédia. Dans Freebox OS, active « UPnP AV » dans les paramètres, puis réessaie.',
  upnp:'La TV ne détecte pas le serveur multimédia. Vérifie le réseau local. Tu peux toujours importer le catalogue.',
  vide:'Aucune vidéo trouvée. Vérifie les dossiers du serveur multimédia.',
  stockage:'La TV ne peut pas conserver la collection. Vérifie l’espace libre.',
  occupe:'Une opération est déjà en cours. Réessaie dans quelques instants.'
 };
 function show(text){status.textContent=text}
 function controls(){return Array.from(form.querySelectorAll('button:not([hidden]):not(:disabled)'))}
 window.PoloSync=()=>{
  setup.hidden=false;form.hidden=false;cancel.hidden=!started;
  show((silentError?'Recherche automatique des nouvelles vidéos : '+silentError+' ':'')+(access?'':'Le premier import demande une confirmation sur le boîtier Freebox Server. ')+(window.PoloPartage&&window.PoloPartage.status()?window.PoloPartage.status()+' ':'')+'Pour rechercher uniquement les vidéos, choisis « Actualiser les vidéos ».');
  importer.focus()
 };
 cancel.onclick=()=>{if(!busy){setup.hidden=true;focusOn(document.querySelector('#overlay .pickerActions [data-a="copie"]')||document.querySelector('#top .active'))}};
 document.addEventListener('keydown',e=>{
  if(setup.hidden)return;
  e.stopImmediatePropagation();
  if(!address.hidden){padKey(e);return}
  if([27,10009].includes(e.keyCode)){
   if(started||busy){e.preventDefault();cancel.click()}
   return
  }
  if(busy)return;
  const order=controls(),i=order.indexOf(document.activeElement);
  if(!order.length)return;
  if(e.keyCode===13){e.preventDefault();if(!e.repeat)order[Math.max(0,i)].click()}
  else if([37,38,39,40].includes(e.keyCode)){
   e.preventDefault();order[Math.min(order.length-1,Math.max(0,i+(e.keyCode<=38?-1:1)))].focus()
  }
 },true);
 // TizenBrew identifie un service par le nom complet du module, même
 // si son serviceFile change. Le service compatible a donc une référence
 // de publication fixe, indépendante de la révision de l’interface.
 const serviceRepo='gh/romaingazielly/Poloflix-TV';
 const serviceRelease=serviceRepo+'@487ad24a6ba906871fc8db37de21ffad95408867';
 const serviceVersion='0.9.1';
 const localOrigin='http://127.0.0.1:8081';
 async function health(port){
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),1100);
  try{
   const r=await fetch(serviceAddress(port)+'/etat',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:c.signal});
   if(!r.ok)return '';
   return (await r.json()).version||''
  }catch(e){return ''}finally{clearTimeout(timer)}
 }
 async function embeddedService(port,version){
  if(await health(port)===version)return;
  try{
   await window.PoloLocal.launch();
   for(let i=0;i<16;i++){
    if(await health(port)===version)return;
    await delay(250)
   }
  }catch(e){}
  throw Error('serviceLocal')
 }
 function recover(release=serviceRelease,fileName='service091.js'){
  const listModules=4,startService=6,getStatuses=7;
  if(!internet.online)return Promise.resolve('serviceAbsent');
  if(location.origin!==localOrigin)return Promise.resolve('origine');
  return new Promise(resolve=>{
   let ws,timer,asked=false,refresh=false;
   const lost=()=>{if(!internet.online)finish('serviceAbsent')};
   const finish=reason=>{
    window.removeEventListener('poloflix-connexion',lost);
    clearTimeout(timer);
    if(ws){ws.onclose=ws.onerror=ws.onmessage=ws.onopen=null;try{ws.close()}catch(e){}}
    resolve(reason)
   };
   function send(type,payload){
    try{ws.send(JSON.stringify({type,payload}))}catch(e){finish('canal')}
   }
   function check(){
    send(getStatuses,null);
    clearTimeout(timer);
    timer=setTimeout(()=>finish('attente'),3000)
   }
   try{
    window.addEventListener('poloflix-connexion',lost);
    ws=new WebSocket('ws://127.0.0.1:8081');
    timer=setTimeout(()=>finish('canal'),5500);
    ws.onclose=ws.onerror=()=>finish('canal');
    ws.onopen=()=>send(listModules,false);
    ws.onmessage=e=>{
     let msg;
     try{msg=JSON.parse(e.data)}catch(err){return}
     if(msg.type===listModules&&!asked){
      const isOurs=m=>m&&[serviceRepo,serviceRepo+'@main',serviceRelease].includes(m.fullName)&&
       m.appName==='Poloflix'&&m.packageType==='app'&&m.moduleType==='gh';
      if(!Array.isArray(msg.payload)||!msg.payload.some(isOurs)){
       if(refresh){finish('module');return}
       refresh=true;send(listModules,true);return
      }
      asked=true;
      // Aucun ajout ni suppression dans le gestionnaire. Seul le service
      // publié de Poloflix est lancé, jamais une URL fournie par le réseau.
      send(startService,{appName:'Poloflix',packageType:'app',moduleType:'gh',
       name:release.slice(3),fullName:release,serviceFile:fileName});
      clearTimeout(timer);
      timer=setTimeout(check,1200)
     }else if(msg.type===getStatuses&&asked&&Array.isArray(msg.payload)){
      const own=msg.payload.find(m=>m&&m.name===release);
      if(!own){finish('attente');return}
      finish(own.hasCrashed?'echec':'actif')
     }
    }
   }catch(e){finish('canal')}
  })
 }
 let startingMKV=null;
 window.poloMKV=async()=>{
  if(window.PoloLocal)return embeddedService(18552,'0.9.9');
  if(location.origin!==localOrigin)throw Error('service');
  if(await health(18552)==='0.9.9')return;
  // Sans le service MKV déjà prêt, passer directement au lecteur de la TV.
  if(!internet.online)throw Error('service');
  if(!startingMKV)startingMKV=(async()=>{
   const release=serviceRepo+'@db039828bce96d93cb2bd42b65b8ff95b5e4a313';
   const pending=recover(release,'mkv099.js');
   for(let i=0;i<24&&internet.online;i++){
    await delay(350);
    if(await health(18552)==='0.9.9')return
   }
   await pending;throw Error('service')
  })().finally(()=>{startingMKV=null});
  return startingMKV
 };
 // Deux petits services réservés à TizenBrew, chacun à une référence fixe : ouvrir Netflix et Canal+, que la page ne peut
 // pas lancer elle-même, et garder les bandes-annonces sur la Freebox. Absents sur un ordinateur et dans Poloflix Local.
 function helper(port,release,fileName){
  let starting=null;
  const ready=async()=>await health(port)==='0.1';
  function prepare(){
   if(!starting)starting=(async()=>{
    if(await ready())return;
    if(!internet.online)throw Error('service');
    let reason='';
    recover(serviceRepo+'@'+release,fileName).then(result=>{reason=result});
    for(let i=0;i<24&&internet.online;i++){
     await delay(350);
     if(await ready())return;
     if(['origine','canal','module','echec'].includes(reason))break
    }
    throw Error('service')
   })().finally(()=>{starting=null});
   return starting
  }
  async function ask(path,body=null,wait=6000){
   await prepare();
   const c=new AbortController(),timer=setTimeout(()=>c.abort(),wait);
   try{
    const r=await fetch(serviceAddress(port)+path,{method:'POST',body,credentials:'omit',cache:'no-store',redirect:'error',signal:c.signal}),answer=await r.json();
    if(!r.ok)throw Object.assign(Error('service'),{reason:answer.erreur});
    return answer
   }finally{clearTimeout(timer)}
  }
  return {prepare,ask}
 }
 if(!window.PoloLocal&&location.origin===localOrigin){
  window.poloApps=helper(18560,'c67b1d333dd810159e08d4cfc6f72a6f3bce06c7','applis01.js');
  const trailers=helper(18562,'4ca809f233472a33a584245b0ecf30bd17fe51fd','bandes01.js');
  // L’autorisation de la Freebox reste entre la page et le service, dans la TV.
  window.poloTrailers={prepare:trailers.prepare,url:name=>serviceAddress(18562)+'/lire/'+name,stop:name=>trailers.ask('/arreter/'+name).catch(()=>{}),
   film:(allocine,versions)=>trailers.ask('/film',JSON.stringify({allocine,versions,jeton:access,ip:autoIP()}),20000)}
 }
 async function connect(){
  if(await health(18550)===serviceVersion)return;
  if(!internet.online)throw Error('serviceAbsent');
  await delay(400);
  if(await health(18550)===serviceVersion)return;
  const legacy=await health(18549)==='0.9';
  show(legacy?'Ancienne version du service détectée. Mise à niveau…':'Connexion au service Poloflix…');
  let reason='attente';
  const launch=recover().then(result=>{reason=result});
  const until=Date.now()+16500;
  while(internet.online&&Date.now()<until){
   await delay(450);
   const v=await health(18550);
   if(v===serviceVersion)return;
   if(v)throw Error('versionService');
   if(['origine','module','echec'].includes(reason))break
  }
  await launch;
  if(await health(18550)===serviceVersion)return;
  throw Error(legacy&&reason==='attente'?'ancien':reason)
 }
 // Le service 0.9.3 joint le serveur multimédia directement, réutilise l’autorisation de la
 // Freebox et lit l’historique Netflix. Le 0.9.4 garde en plus les profils sur le disque.
 // Le cache utilise le service de la même révision que l'interface TizenBrew.
 // Le partage des profils reste conditionné à sa propre référence.
 const profileRelease='';
 const cacheRelease=revision&&revision[1]||profileRelease;
 const services=[[18556,'0.9.4',cacheRelease,'service094.js'],[18553,'0.9.3','44864474527dcb055c84b403c285d1e1d6e621e8','service093.js']];
 async function connectBest(){
  if(window.PoloLocal){
   servicePort=18556;
   await embeddedService(servicePort,'0.9.4');
   return
  }
  servicePort=18550;
  for(const [port,version,release,name] of services){
   if(!release)continue;
   const ready=async()=>await health(port)===version;
   let ok=await ready(),reason='';
   if(!ok&&internet.online){
    recover(serviceRepo+'@'+release,name).then(result=>{reason=result});
    for(let i=0;i<24&&!ok&&internet.online;i++){
     await delay(350);ok=await ready();
     if(['origine','canal','module','echec'].includes(reason))break
    }
   }
   if(ok){servicePort=port;return}
  }
  await connect()
 }
 // Le service traite une demande à la fois : recherche des vidéos et profils passent l’un après l’autre.
 let turn=Promise.resolve();
 function inTurn(job){const result=turn.then(job);turn=result.catch(()=>{});return result}
 // Ouvre la Freebox avec l’autorisation gardée, sans jamais faire apparaître de demande sur le boîtier.
 window.PoloBox=(job,pictures=false)=>inTurn(async()=>{
  if(busy||!access||!valid(autoIP())||!window.PoloLocal&&!(pictures?cacheRelease:profileRelease))return;
  await connectBest();
  if(servicePort!==18556||busy)return;
  try{
   await json('jeton/'+encodeURIComponent(access));
   await json('reprendre/'+autoIP());
   return await job({read:()=>json('profils'),write:doc=>json('profils/ecrire',JSON.stringify(doc)),
    pictures:async(names,complete)=>({
     names:new Set((await json('nouveautes',JSON.stringify({names,complete}))).names),
     read:name=>request('nouveautes/lire/'+name,'image',null,3000),
     // Un type vide évite une requête CORS préalable. Le service vérifie le contenu.
     write:(name,blob)=>json('nouveautes/ecrire/'+name,blob.slice(0,blob.size,''))
    })})
  }finally{await json('quitter').catch(()=>{})}
 });
 async function fromDisk(){
  show('Connexion à la Freebox…');
  const ip=explicit||autoIP();
  const url=ip?'autoriser/'+(explicit?'manuel':'auto')+'/'+ip:'autoriser';
  explicit='';
  if(access&&servicePort!==18550)await json('jeton/'+encodeURIComponent(access));
  let auth=await json(url);
  if(auth.pending){
   show('Sur le boîtier Freebox Server, accepte la demande de Poloflix TV avec la flèche indiquée sur son écran.');
   for(let n=0;n<90&&auth.pending;n++){await delay(1500);auth=await json('attendre')}
  }
  if(!auth.ok)throw Error('expire');
  // Gardée dans la TV : la Freebox ne redemande un appui que si elle est révoquée.
  if(typeof auth.jeton==='string'&&auth.jeton&&auth.jeton!==access){
   access=auth.jeton;
   await record('acces',access).catch(()=>{})
  }
  if(valid(auth.ip)){
   saved=auth.ip;
   try{localStorage.setItem('poloflix.freebox',saved)}catch(e){}
  }
  show('Lecture du catalogue et des profils…');
  const raw=await json('catalogue');
  let doc;
  try{doc=check(raw)}catch(e){throw Error('format')}
  if(navigator.storage&&navigator.storage.persist)try{await navigator.storage.persist()}catch(e){}
  let netflix=null;
  if(servicePort!==18550)try{
   const list=(await json('historique')).fichiers;
   if(Array.isArray(list)){
    // Sans date du disque (service 0.9.3) : le jour où la TV a importé ce contenu.
    const before=await record('netflix')||[],dated=f=>(before.find(x=>x.nom===f.nom&&x.texte===f.texte)||{}).date||Date.now();
    netflix=list.filter(f=>f&&typeof f.nom==='string'&&typeof f.texte==='string').map(f=>({nom:f.nom,texte:f.texte,date:f.date>0?f.date:dated(f)}))
   }
  }catch(e){}
  const warning=await storeImages(doc,'image/');
  return {doc,warning,netflix}
 }
 function parseXML(text){
  if(!text||/<!DOCTYPE/i.test(text))throw Error('upnp');
  const xml=new DOMParser().parseFromString(text,'text/xml');
  if(xml.getElementsByTagName('parsererror').length)throw Error('upnp');
  return xml
 }
 const tags=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
 const field=(node,name)=>(tags(node,name)[0]||{}).textContent||'';
 function resourceSeconds(value){
  const m=/^(\d+):([0-5]\d):([0-5]\d(?:\.\d+)?)$/.exec((value||'').trim());
  return m?Number(m[1])*3600+Number(m[2])*60+Number(m[3]):0
 }
 async function linkId(text){
  const sum=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(sum)).slice(0,12).map(x=>('0'+x.toString(16)).slice(-2)).join('')
 }
 async function asRow(item,path,ip){
  const name=field(item,'title').trim();
  for(const res of tags(item,'res')){
   const mime=(res.getAttribute('protocolInfo')||'').split(':')[2]||'';
   if(/^(audio|image)\//i.test(mime)||!(/^video\//i.test(mime)||/videoitem/i.test(field(item,'class'))||/\.(mkv|mp4|mov|avi|m4v|webm|m2?ts|mpg|mpeg)$/i.test(name)))continue;
   let u;try{u=new URL(res.textContent.trim())}catch(e){continue}
   if(u.protocol!=='http:'||u.hostname!==ip||u.username||u.password)continue;
   const url=u.href;
   const id=await linkId(url);
   const clean=name.replace(/\.(mkv|mp4|mov|avi|m4v|webm|m2?ts|mpg|mpeg)$/i,'').replace(/[._]+/g,' ').trim();
   const ep=clean.match(/^(.*?)\s*[- ]?S(\d{1,2})\s*E(\d{1,3})\b/i);
   const serial=ep?ep[1].trim()||path.split('/').pop():'';
   return {id,url,name,folder:path,mediaSeconds:resourceSeconds(res.getAttribute('duration')),size:Number(res.getAttribute('size'))||0,serial,
    title:serial?serial+' · S'+ep[2]+'E'+ep[3]:clean||'Vidéo',sn:ep?+ep[2]:0,en:ep?+ep[3]:0,
    genres:[],people:[],art:'',backdrop:'',story:'',director:'',cast:'',year:'',min:0}
  }
 }
 // Un fichier peut changer d'adresse entre deux actualisations. Ne rapprocher
 // deux fichiers par nom et taille que si la correspondance est unique.
 const signature=x=>JSON.stringify([x.name,x.size]);
 function uniqueFiles(list){
  const map=new Map();
  for(const x of list){
   const key=signature(x);map.set(key,map.has(key)?null:x)
  }
  return map
 }
 // Date de découverte sur cette TV. Le premier catalogue sert de référence.
 function dateAdditions(doc){
  const old=current?current.videos:[],byId=new Map(old.map(x=>[x.id,x]));
  const names=uniqueFiles(old),now=uniqueFiles(doc.videos),stamp=Date.now();
  for(const x of doc.videos){
   const prior=byId.get(x.id)||now.get(signature(x))&&names.get(signature(x));
   const date=prior?prior.addedOnTV:current&&stamp;
   if(date)x.addedOnTV=date;else delete x.addedOnTV
  }
 }
 // Adresses à essayer sans attendre l’annonce du serveur : d’abord celle des vidéos du catalogue.
 function mediaHints(){
  const out=[];
  try{const u=new URL(current.videos[0].url);if(u.port)out.push(u.hostname+':'+u.port)}catch(e){}
  return Array.from(new Set(out.concat([current&&current.freebox,saved,hint].filter(valid)))).join(',')
 }
 // « quiet » : recherche au lancement, sans message, arrêtée si l’utilisateur en demande une.
 async function readServer(quiet){
  const say=quiet?()=>{}:show;
  say('Recherche du serveur multimédia de la Freebox…');
  const hints=servicePort!==18550?mediaHints():'';
  const {ip}=await json('serveur'+(hints?'/'+hints:''));
  if(!local(ip))throw Error('upnp');
  const rows=[],seen=new Set(),visited=new Set(),queue=[['0','']];
  while(queue.length){
   const [id,path]=queue.shift();if(visited.has(id))continue;
   if(visited.size>=10000)throw Error('volume');
   visited.add(id);
   say('Dossiers parcourus · '+visited.size+'   Vidéos · '+rows.length);
   let start=0,previous='';
   while(start<100000){
    if(quiet&&stopSilent)throw Error('arret');
    const soap=parseXML((await json('dossier/'+start+'/'+encodeURIComponent(id))).xml);
    const raw=field(soap,'Result');
    if(!raw||raw===previous)break;
    previous=raw;
    const entries=Array.from(parseXML(raw.trim()).documentElement.children);
    if(!entries.length)break;
    for(const entry of entries){
     if(entry.localName==='container'){
      const title=field(entry,'title'),key=entry.getAttribute('id');
      if(key&&!/^(poloflix|photos|pictures|images|audio|music|musique)$/i.test(title))queue.push([key,path+'/'+title])
     }else if(entry.localName==='item'){
      const row=await asRow(entry,path,ip);
      if(row&&!seen.has(row.url)){rows.push(row);seen.add(row.url)}
     }
    }
    start+=entries.length;
    const total=Number(field(soap,'TotalMatches'));
    if(total&&start>=total)break
   }
  }
  if(!rows.length)throw Error('vide');
  return {ip,rows}
 }
 // « keep » : garde les vidéos absentes du serveur. Un disque débranché ne vide pas le catalogue.
 async function merge(ip,rows,keep){
  const old=current?current.videos:[];
  const names=uniqueFiles(old),now=uniqueFiles(rows),links=new Map(old.map(x=>[x.url,x]));
  const videos=rows.map(x=>{
   const same=links.get(x.url);
   const y=same&&same.name===x.name&&same.size===x.size?same:now.get(signature(x))&&names.get(signature(x));
   return y?Object.assign({},y,{url:x.url,folder:x.folder,mediaSeconds:x.mediaSeconds||y.mediaSeconds||0}):x
  });
  // Fichier renommé : même taille exacte, ancien nom disparu. Il garde sa fiche et son historique.
  const present=new Set(rows.map(signature)),fresh=new Set(rows);
  const matched=new Set(videos.filter(x=>!fresh.has(x)).map(x=>x.id)),bySize=list=>{
   const map=new Map();
   for(const x of list)if(x.size)map.set(x.size,map.has(x.size)?null:x);
   return map
  };
  const gone=bySize(old.filter(x=>!matched.has(x.id)&&!present.has(signature(x)))),arrived=bySize(videos.filter(x=>fresh.has(x)));
  videos.forEach((x,i)=>{
   const y=fresh.has(x)&&arrived.get(x.size)&&gone.get(x.size);
   if(!y)return;
   const sheet=y.story||y.art||y.people.length;
   videos[i]=Object.assign({},y,{url:x.url,name:x.name,folder:x.folder,mediaSeconds:x.mediaSeconds||y.mediaSeconds||0,serial:x.serial,sn:x.sn,en:x.en,title:sheet&&!x.serial&&!y.serial?y.title:x.title})
  });
  // La Freebox peut réattribuer un lien. Une nouvelle vidéo ne reprend jamais
  // l’identifiant, donc l’historique, d’une ancienne.
  const taken=new Set(old.map(x=>x.id));
  for(const x of videos)if(fresh.has(x)&&taken.has(x.id))x.id=await linkId(JSON.stringify([x.url,x.name,x.size]));
  const known=new Set(videos.map(x=>x.id)),used=new Set(videos.map(x=>x.url));
  const added=videos.filter(x=>!taken.has(x.id));
  if(current){
   const stamp=Date.now();
   for(const x of added)x.addedOnTV=stamp
  }
  if(keep)for(const x of old)if(!known.has(x.id)){
   const u=new URL(x.url);u.hostname=ip;
   // Un lien repris par un autre fichier lancerait la mauvaise vidéo.
   if(!used.has(u.href))videos.push(Object.assign({},x,{url:u.href}))
  }
  return {added,doc:check({format:4,freebox:ip,profiles:current&&current.profiles,logo:current&&current.logo,videos})}
 }
 async function fromMedia(){
  const {ip,rows}=await readServer(false);
  return {doc:(await merge(ip,rows,false)).doc,warning:''}
 }
 // Recherche des nouvelles vidéos à chaque lancement, pendant que le catalogue est utilisable.
 let silent=null,stopSilent=false,silentError='';
 async function searchNew(){
  try{
   if(busy||stopSilent)return;
   activity(true);
   await connectBest();
   if(stopSilent)return;
   const {ip,rows}=await readServer(true),{doc,added}=await merge(ip,rows,true);
   if(stopSilent)return;
   const before=new Map(current.videos.map(x=>[x.id,JSON.stringify(x)]));
   const changed=doc.videos.filter(x=>before.get(x.id)!==JSON.stringify(x)),ids=new Set(doc.videos.map(x=>x.id));
   const lost=current.videos.filter(x=>!ids.has(x.id));
   if(!changed.length&&!lost.length)return;
   try{await promote(doc)}catch(e){throw Error('stockage')}
   current=doc;
   updateMedia(changed.map(toMedia),lost.map(x=>toMedia(x).id));
   if(added.length){
    const names=Array.from(new Set(added.map(x=>x.serial||x.title)));
    announce(added.length+(added.length>1?' nouvelles vidéos':' nouvelle vidéo')+' · '+names.slice(0,2).join(', ')+(names.length>2?'…':''))
   }
  }catch(e){if(e.message!=='arret')silentError=messages[e.message]||'connexion interrompue.'}
  finally{if(typeof activity==='function')activity(false)}
 }
 async function run(source){
  if(busy||!database)return;
  busy=true;
  let button=source===fromDisk?importer:videos;
  update.disabled=importer.disabled=manual.disabled=videos.disabled=true;
  show('Démarrage du service TV…');
  try{
   stopSilent=true;silentError='';
   if(silent)await silent;
   await turn;
   await connectBest();
   let data;
   try{data=await source()}finally{if(source===fromDisk)try{await json('fermer')}catch(e){}}
   const {doc,warning,netflix}=data;
   if(source===fromDisk)dateAdditions(doc);
   try{await promote(doc)}catch(e){throw Error('stockage')}
   if(source===fromDisk&&!warning)prune(doc);
   // Le dossier fait foi : un fichier retiré du disque est oublié. Une erreur de lecture ne change rien.
   let extra='';
   if(netflix)try{
    await record('netflix',netflix);
    if(netflix.length)extra=' · Netflix : '+netflix.length+' fichier'+(netflix.length>1?'s':'')
   }catch(e){extra=' · Historique Netflix non enregistré'}
   else if(source===fromDisk)extra=' · Historique Netflix non lu';
   const info=(warning?warning+' ':'')+doc.videos.length+' vidéos · Freebox'+extra;
   if(started&&!internet.online){
    current=doc;window.POLO_PROFILES=doc.profiles;
    if(netflix)window.POLO_NETFLIX=netflix;
    window.POLOFLIX_MEDIA=doc.videos.map(toMedia);
    setup.hidden=true;replaceCatalogue();notify(info);return
   }
   if(started){await record('message',info);location.reload();return}
   await launch(doc);notify(info);
   completeSheets();
   if(source===fromDisk)setTimeout(window.PoloPartage.sync,0);
   if(window.lecteur)window.lecteur.prepare()
  }catch(e){if(['box','adresse','injoignable','autre'].includes(e.message))button=manual;show(messages[e.message]||'Connexion interrompue. Vérifie le réseau et relance Poloflix.')}
  finally{busy=false;update.disabled=importer.disabled=manual.disabled=videos.disabled=false;if(!setup.hidden)button.focus()}
 }
 importer.onclick=()=>run(fromDisk);
 videos.onclick=()=>run(fromMedia);
 (async()=>{
  form.hidden=true;
  try{
   database=await open();
   access=await record('acces').catch(()=>'')||'';
   const last=await record('catalogue')||await record('enAttente');
   if(last){
    await launch(check(last));
    const msg=await record('message');if(msg){notify(msg);await record('message','')}
    // Les profils d’abord : les reprises d’une autre TV arrivent avant le choix du film.
    silent=window.PoloPartage.sync().then(()=>delay(1500)).then(()=>inTurn(searchNew));
    silent.then(()=>completeSheets());
    // Le service de lecture démarre ensuite, avant la première vidéo.
    silent.then(()=>{if(window.lecteur)window.lecteur.prepare()})
   }else window.PoloSync();
   rememberVersion();
   const note={'?controle=actuel':'Poloflix est à jour.','?controle=nouveau':'Mise à jour appliquée.','?controle=indisponible':'Vérification indisponible. Version disponible chargée.'}[location.search];
   // Un rechargement ne doit pas répéter cette annonce.
   if(note)history.replaceState(null,'',location.pathname);
   if(note){if(started)notify(note);else show(note)}
  }catch(e){if(database)window.PoloSync();show(messages[e&&e.message]||messages.stockage)}
 })()
})();
