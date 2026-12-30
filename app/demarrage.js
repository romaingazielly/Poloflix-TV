'use strict';
// Point d’entrée stable, y compris pour les tuiles des versions précédentes.
// Les ressources d’une ouverture utilisent toutes la même révision Git.
(async()=>{
 const repo='romaingazielly/Poloflix-TV', prefix='gh/'+repo;
 const origin='http://127.0.0.1:8081';
 const valid=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
 const info=document.getElementById('info');
 const pinned=sha=>'/module/'+encodeURIComponent(prefix+'@'+sha)+'/app/run.html';
 const lastKey='poloflix.tv.revision';
 const manual=location.search==='?verifier';
 let last='';
 try{last=localStorage.getItem(lastKey)||''}catch(e){}
 async function read(url,ms){
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),ms);
  try{
   const r=await fetch(url,{signal:c.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
   if(!r.ok)throw Error();
   return await r.text()
  }finally{clearTimeout(timer)}
 }
 async function available(sha){
  if(!valid(sha))return false;
  try{
   const html=await read(pinned(sha),5000);
   return html.includes('<meta name="poloflix-tv" content="1">')
  }catch(e){return false}
 }
 function go(path,status){
  location.replace(path+(manual?'?controle='+status:''))
 }
 if(location.origin!==origin){go('run.html','indisponible');return}
 if(navigator.onLine===false){
  info.textContent='Ouverture hors ligne…';
  go('run.html','indisponible');return
 }
 let head='';
 try{
  const result=JSON.parse(await read('https://api.github.com/repos/'+repo+'/git/ref/heads/main',3500));
  if(result.ref==='refs/heads/main'&&result.object.type==='commit'&&valid(result.object.sha))head=result.object.sha
 }catch(e){}
 if(head&&await available(head)){
  go(pinned(head),head===last?'actuel':'nouveau');return
 }
 info.textContent='Ouverture de la version disponible…';
 if(last!==head&&await available(last)){go(pinned(last),'indisponible');return}
 go('run.html','indisponible')
})();
