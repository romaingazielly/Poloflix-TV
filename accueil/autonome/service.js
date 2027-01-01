'use strict';
// Ce fichier et les deux services du dépôt sont assemblés par paquet-local.js.
// Les applications file: partagent une origine opaque. Seule l'instance lancée
// par notre interface doit pouvoir utiliser les services de la TV.
let session='',started=false;
module.exports.onStart=function(){};
module.exports.onRequest=function(){
 const request=tizen.application.getCurrentApplication().getRequestedAppControl();
 if(!request||request.callerAppId!=='PoloLocal1.Poloflix')return;
 const data=Array.from(request.appControl&&request.appControl.data||[]).find(x=>x&&x.key==='session');
 if(!data||!data.value||typeof data.value[0]!=='string'||!/^[a-f0-9]{48}$/.test(data.value[0]))return;
 session='/'+data.value[0]+'/';
 if(!started){startServices(accept);started=true}
};
module.exports.onExit=function(){session=''};
function accept(req){
 if(!session||!req.url.startsWith(session)||!['null','file://',undefined].includes(req.headers.origin))return false;
 req.url=req.url.slice(session.length-1);
 return true
}
