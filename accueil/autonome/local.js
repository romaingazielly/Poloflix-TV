'use strict';
// Dans le paquet TV, les deux services sont fournis avec l'application.
// La page file: n'a pas d'origine propre. Elle transmet un identifiant
// aléatoire de session au service par le canal privé de Tizen.
window.PoloLocal=(()=>{
 const bytes=crypto.getRandomValues(new Uint8Array(24));
 const session=Array.from(bytes,v=>('0'+v.toString(16)).slice(-2)).join('');
 let starting=null;
 function launch(){
  if(!starting)starting=new Promise((ok,fail)=>{
   const timer=setTimeout(()=>fail(Error('serviceLocal')),5000);
   const data=new tizen.ApplicationControlData('session',[session]);
   const action=new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/default',null,null,null,[data]);
   tizen.application.launchAppControl(action,'PoloLocal1.Freebox',
    ()=>{clearTimeout(timer);ok()},()=>{clearTimeout(timer);fail(Error('serviceLocal'))})
  }).finally(()=>{starting=null});
  return starting
 }
 return {launch,address:port=>'http://127.0.0.1:'+(port+2)+'/'+session}
})();
