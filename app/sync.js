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
     if(await record(path))continue;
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
 async function launch(doc){
  current=doc;status.textContent='Ouverture du catalogue…';
  const urls=new Map();
  async function image(name){
   if(!name||!file.test(name))return '';
   if(bundle)return 'images/'+name;
   if(!urls.has(name))urls.set(name,record(name).then(b=>b?URL.createObjectURL(b):'').catch(()=>''));
   return urls.get(name)
  }
  window.POLO_LOGO=await image(doc.logo);
  window.POLOFLIX_MEDIA=await Promise.all(doc.videos.map(async item=>{
   const f={...item,wikiUrl:/^https:\/\/fr\.wikipedia\.org\//.test(item.wikiUrl||'')?item.wikiUrl:'',sn:Number(item.sn)||0,en:Number(item.en)||0,year:Number(item.year)||'',min:Number(item.min)||0,id:parseInt(item.id.slice(0,12),16)+1000,local:true,file:item.name,relinked:true};
   f.art=await image(item.art);f.backdrop=await image(item.backdrop);
   f.people=await Promise.all(item.people.map(async p=>({...p,photo:await image(p.photo)})));
   return f
  }));
  for(const name of ['app','cinema','lecteur']){
   await new Promise((ok,fail)=>{
    const script=document.createElement('script');script.onload=ok;script.onerror=fail;
    script.src=name+'.js';document.body.appendChild(script)
   })
  }
  started=true;setup.hidden=true;
  render(true);focusOn(document.querySelector('.hero button,.poster,.nav.active'))
 }
 window.PoloSync=()=>{
  if(bundle){notify('Pour actualiser la collection, réinstalle la version mise à jour.');return}
  setup.hidden=false;form.hidden=false;cancel.hidden=!started;
  status.textContent='Le catalogue actuel reste disponible si la copie échoue.';
  pin.value='';(ip.value?pin:ip).focus()
 };
 cancel.onclick=()=>{if(!busy){setup.hidden=true;document.querySelector('.nav.active').focus()}};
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
