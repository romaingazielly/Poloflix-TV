'use strict';
// Le réseau local peut fonctionner même quand la Freebox n'a plus Internet.
// Seules les demandes Web passent ici. UPnP, le lecteur et les services TV
// continuent d'utiliser directement leurs adresses locales.
const internet=(()=>{
 let online=false,probe=null,timer,lastCheck=0;
 const requests=new Set();
 function status(up){
  const changed=online!==up;
  online=up;
  document.documentElement.classList.toggle('offline',!up);
  if(!up)for(const request of requests)request.abort();
  if(changed)window.dispatchEvent(new Event('poloflix-connexion'));
  clearTimeout(timer);
  if(!document.hidden)timer=setTimeout(check,up?60000:20000)
 }
 function disconnect(){
  const pending=probe;
  probe=null;
  if(pending)pending.abort();
  status(false)
 }
 // Une réponse HTTP, même 403 ou 500, prouve que le réseau répond.
 // Pas de clé, de titre ni de données de la TV dans ces deux adresses.
 async function check(){
  if(navigator.onLine===false){disconnect();return}
  if(probe||document.hidden)return;
  lastCheck=Date.now();
  for(const url of ['https://cdn.jsdelivr.net/gh/romaingazielly/Poloflix-TV@main/package.json','https://api.github.com/']){
   const controller=probe=new AbortController(),deadline=setTimeout(()=>controller.abort(),2200);
   try{
    await fetch(url,{method:'HEAD',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
    if(probe===controller){probe=null;status(true)}
    return
   }catch(e){if(probe!==controller)return}
   finally{clearTimeout(deadline)}
  }
  probe=null;status(false)
 }
 window.addEventListener('offline',disconnect);
 window.addEventListener('online',check);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else check()});
 check();

 // « send » : un corps JSON envoyé en POST, pour les services qui ne répondent pas à une simple adresse.
 async function get(url,image=false,send=null){
  if(!online)throw Error('hors ligne');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  requests.add(controller);
  try{
   const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:image?'force-cache':'default',signal:controller.signal,
    ...(send?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(send)}:{})});
   if(!r.ok)throw Object.assign(Error('réponse '+r.status),{status:r.status});
   return image?await r.blob():await r.json()
  }catch(e){
   // Une panne isolée d'un fournisseur ne suffit pas à couper les autres.
   if(!image&&online&&!e.status&&Date.now()-lastCheck>5000)check();
   throw e
  }finally{requests.delete(controller);clearTimeout(timer)}
 }
 return {get online(){return online},get}
})();
const askJSON=(url,send)=>internet.get(url,false,send);
const serviceAddress=port=>window.PoloLocal?window.PoloLocal.address(port):'http://127.0.0.1:'+port;
