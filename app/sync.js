'use strict';
(()=>{
 const get=id=>document.getElementById(id);
 const setup=get('setup'),form=get('pair'),ip=get('adresse'),pin=get('code'),status=get('message'),cancel=get('cancel');
 let database=null,current=null,started=false,busy=false;
 const bundle=window.POLO_BUNDLE;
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
 function record(key,value){
  return new Promise((ok,fail)=>{
   const tx=database.transaction('local',value===undefined?'readonly':'readwrite'),store=tx.objectStore('local');
   const request=value===undefined?store.get(key):store.put(value,key);
   tx.oncomplete=()=>ok(request.result);tx.onabort=tx.onerror=()=>fail()
  })
 }
 async function request(url,format){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  try{
   const r=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
   if(!r.ok)throw Error();
   if(format==='json')return await r.json();
   const blob=await r.blob();
   if(!/^image\/(jpeg|png|webp)$/.test(blob.type)||!blob.size||blob.size>6000000)throw Error();
   return blob
  }finally{clearTimeout(timer)}
 }
 function refs(doc){
  const names=[doc.logo];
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
  return new Promise((ok,fail)=>{
   const tx=database.transaction('local','readwrite'),st=tx.objectStore('local');
   st.put(doc,'catalogue');st.delete('enAttente');
   tx.oncomplete=()=>ok();tx.onabort=tx.onerror=()=>fail()
  })
 }
 function prune(doc){
  const keep=new Set(refs(doc));
  const tx=database.transaction('local','readwrite'),req=tx.objectStore('local').openCursor();
  req.onsuccess=()=>{const cursor=req.result;if(cursor){if(file.test(cursor.key)&&!keep.has(cursor.key))cursor.delete();cursor.continue()}}
 }
 // Les données des images restent dans la TV. Lecture par petites séries près de l'écran.
 function setupPictures(){
  const ready=new Map(),pending=new Map();
  let scheduled=false;
  function paint(img,url){
   if(!img.isConnected)return;
   if(url){img.src=url;return}
   const card=img.closest('.poster');
   if(card&&!card.querySelector('.caption')){
    const label=document.createElement('span');
    label.className='caption';label.textContent=img.alt||card.getAttribute('aria-label');
    card.appendChild(label);card.style.minHeight='calc(var(--w)*1.47)'
   }
   img.remove()
  }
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
     for(const img of targets)paint(img,ready.get(key))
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
   if(!file.test(key)||!img.isConnected)return;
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
    if(!add){if(watched)watched.unobserve(img);return}
    const key=img.getAttribute('data-art');
    if(!watched||ready.has(key)||img.closest('.cover,.filmBg'))fetchLocal(img);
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
 async function launch(doc){
  current=doc;status.textContent='Ouverture du catalogue…';
  window.POLO_PROFILES=doc.profiles;
  if(!bundle)setupPictures();
  const image=name=>file.test(name)?(bundle?'images/'+name:name):'';
  window.POLO_LOGO='';
  if(image(doc.logo)){
   if(bundle)window.POLO_LOGO=image(doc.logo);
   else try{const logo=await record(doc.logo);if(logo)window.POLO_LOGO=URL.createObjectURL(logo)}catch(e){}
  }
  window.POLOFLIX_MEDIA=doc.videos.map(item=>{
   const f={...item,wikiUrl:/^https:\/\/fr\.wikipedia\.org\//.test(item.wikiUrl||'')?item.wikiUrl:'',sn:Number(item.sn)||0,en:Number(item.en)||0,year:Number(item.year)||'',min:Number(item.min)||0,id:parseInt(item.id.slice(0,12),16)+1000,local:true,file:item.name,relinked:true};
   f.art=image(item.art);f.backdrop=image(item.backdrop);
   f.people=item.people.map(p=>({...p,photo:image(p.photo)}));
   return f
  });
  for(const name of ['app','cinema','lecteur']){
   await new Promise((ok,fail)=>{
    const script=document.createElement('script');script.onload=ok;script.onerror=fail;
    script.src=name+'.js';document.body.appendChild(script)
   })
  }
  started=true;setup.hidden=true;
  startHome()
 }
 window.PoloSync=()=>{
  if(bundle){notify('Pour actualiser la collection, réinstalle la version mise à jour.');return}
  setup.hidden=false;form.hidden=false;cancel.hidden=!started;
  status.textContent='Le catalogue actuel reste disponible si la copie échoue.';
  pin.value='';(ip.value?pin:ip).focus()
 };
 cancel.onclick=()=>{if(!busy){setup.hidden=true;focusOn(document.querySelector('#overlay .pickerActions button,.nav.active'))}};
 document.addEventListener('keydown',e=>{
  if(setup.hidden)return;
  e.stopImmediatePropagation();
  if([27,10009].includes(e.keyCode)){
   if(started){e.preventDefault();cancel.click()}
   return
  }
  if(busy)return;
  const order=[ip,pin,...form.querySelectorAll('button:not([hidden])')],i=order.indexOf(document.activeElement);
  if(e.keyCode===38||e.keyCode===40||e.keyCode===13&&i===0){
   e.preventDefault();order[Math.min(order.length-1,Math.max(0,i+(e.keyCode===38?-1:1)))].focus()
  }
 },true);
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||!database)return;
  if(!local(ip.value.trim())||!/^\d{10}$/.test(pin.value.trim())){status.textContent='Vérifie l’adresse locale et les 10 chiffres du code.';return}
  busy=true;
  const base='http://'+ip.value.trim()+':8098/pop/'+pin.value.trim()+'/';
  status.textContent='Connexion au Mac…';
  try{
   const doc=check(await request(base+'catalogue.json','json'));
   for(const action of form.querySelectorAll('.partial'))action.remove();
   if(navigator.storage&&navigator.storage.persist)try{await navigator.storage.persist()}catch(e){}
   await record('enAttente',doc);
   try{localStorage.setItem('poloflix.mac',ip.value.trim())}catch(e){}
   const message=await storeImages(doc,base);
   if(message){
    status.textContent=message+' Copie incomplète. Les images reçues restent en mémoire. Réessaie ou ouvre le catalogue partiel.';
    pin.value='';
    const accept=document.createElement('button');
    accept.type='button';accept.className='btn partial';accept.textContent='Ouvrir la copie partielle';
    accept.onclick=async()=>{if(!busy){await record('catalogue',doc);location.reload()}};
    form.appendChild(accept);
    return
   }
   await promote(doc);
   prune(doc);pin.value='';
   const info='Copie terminée · '+doc.videos.length+' vidéos · '+refs(doc).length+' images. Tu peux éteindre le Mac.';
   if(started){await record('message',info);location.reload();return}
   await launch(doc);notify(info)
  }catch(e){status.textContent='Copie impossible. Vérifie le code, le réseau, le Mac et la mémoire de la TV.'}
  finally{busy=false}
 };
 (async()=>{
  form.hidden=true;
  if(bundle){
   try{await launch(check(bundle))}catch(e){status.textContent='Le catalogue intégré est illisible. Recrée le paquet sur le Mac.'}
   return
  }
  try{ip.value=localStorage.getItem('poloflix.mac')||''}catch(e){}
  try{
   database=await open();
   const last=await record('catalogue')||await record('enAttente');
   if(last){
    await launch(check(last));
    const msg=await record('message');if(msg){notify(msg);await record('message','')}
   }else{form.hidden=false;status.textContent='';ip.focus()}
  }catch(e){status.textContent='Ouverture impossible. Vérifie le stockage local de la TV.';if(database)window.PoloSync()}
 })()
})();
