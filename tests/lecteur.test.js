'use strict';
// Démarrage et fluidité de la lecture, avec un service MKV et un lecteur Samsung simulés.
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,doc,etat,idTV,box}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const videos=[video('Premier film'),video('Second film')];
const [a,b]=videos.map(idTV);
const cas=(name,options,run)=>test(name,async()=>{
 const p=await app.ouvrir(doc(videos),{etat:etat(),avant:async p=>{
  await p.route('http://'+box+':52424/**',r=>r.abort());
  if(options.avant)await options.avant(p)
 }});
 try{await run(p);assert.deepEqual(p.erreurs,[])}finally{await p.context().close()}
});
const attendre=async condition=>{
 for(let i=0;i<160;i++){if(condition())return;await new Promise(r=>setTimeout(r,25))}
 throw Error('délai dépassé')
};
// Service MKV : chaque ouverture reçoit une nouvelle clé et remplace la précédente.
async function pont(p,{vivant=true,lent=0}={}){
 const appels=[],adresses=[],entetes=[];
 let cle='';
 await p.evaluate(()=>{window.poloMKV=async()=>{}});
 await p.route('http://127.0.0.1:18552/**',r=>{
  const chemin=new URL(r.request().url()).pathname.slice(1);
  const repondre=(status,data)=>r.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
  // Lecture de l'en-tête pour les chapitres et le format : à part des appels de la lecture.
  if(/^film\/[a-f0-9]{40}\/0\.mkv$/.test(chemin)){entetes.push(chemin);return r.fulfill({status:404})}
  appels.push(chemin);
  if(chemin==='ouvrir'){
   adresses.push(r.request().postData());
   const suivante=String(adresses.length).repeat(40);
   return setTimeout(()=>{cle=suivante;repondre(200,{key:cle,audio:[{number:1,codec:'A_AAC',lang:'fre',name:'',forced:false,main:true}],subs:[],images:0})},lent)
  }
  if(chemin.startsWith('texte/'))return vivant&&chemin.split('/')[1]===cle?repondre(200,[]):repondre(404,{});
  if(chemin.startsWith('fermer/'))return repondre(200,{});
  r.fulfill({status:404})
 });
 const nombre=debut=>appels.filter(x=>x.startsWith(debut)).length;
 return {appels,adresses,entetes,nombre}
}
const lien=v=>v.url;

cas('la fiche ouvre le fichier : la lecture le réutilise sans le rouvrir',{},async p=>{
 const s=await pont(p);
 await p.evaluate(id=>details(by(id)),a);
 await attendre(()=>s.nombre('ouvrir')===1);
 // Redessiner la fiche ne redemande rien.
 await p.evaluate(id=>details(by(id)),a);
 await p.evaluate(()=>play(active));
 await attendre(()=>s.nombre('film/')>0);
 assert.deepEqual(s.adresses,[lien(videos[0])],s.appels.join(' '));
 const cle='1'.repeat(40);
 assert.deepEqual(s.appels.slice(0,3),['ouvrir','texte/'+cle+'/0/0','film/'+cle+'/1.mkv'])
});

cas('Lecture avant la fin de l’ouverture anticipée : la réponse attendue sert à la lecture',{},async p=>{
 const s=await pont(p,{lent:250});
 await p.evaluate(id=>details(by(id)),a);
 await attendre(()=>s.nombre('ouvrir')===1);
 await p.evaluate(()=>play(active));
 await attendre(()=>s.nombre('film/')>0);
 const cle='1'.repeat(40);
 assert.deepEqual(s.appels.slice(0,3),['ouvrir','texte/'+cle+'/0/0','film/'+cle+'/1.mkv'])
});

cas('Lecture dès l’ouverture de la fiche : une seule ouverture',{},async p=>{
 const s=await pont(p);
 await p.evaluate(id=>{details(by(id));play(active)},a);
 await attendre(()=>s.nombre('film/')>0);
 assert.deepEqual(s.appels.slice(0,2),['ouvrir','film/'+'1'.repeat(40)+'/1.mkv'])
});

cas('fichier que le service ne suit plus : rouvert au moment de la lecture',{},async p=>{
 const s=await pont(p,{vivant:false});
 await p.evaluate(id=>details(by(id)),a);
 await attendre(()=>s.nombre('ouvrir')===1);
 await p.evaluate(()=>play(active));
 await attendre(()=>s.nombre('film/')>0);
 assert.deepEqual(s.adresses,[lien(videos[0]),lien(videos[0])]);
 assert.equal(s.appels.find(x=>x.startsWith('film/')),'film/'+'2'.repeat(40)+'/1.mkv')
});

cas('lecture d’un autre film que celui de la fiche : son fichier est ouvert en dernier',{},async p=>{
 const s=await pont(p);
 // Lecture lancée avant la fin de l’ouverture anticipée.
 await p.evaluate(([fiche,autre])=>{details(by(fiche));closeBox();play(by(autre))},[a,b]);
 await attendre(()=>s.nombre('film/')>0);
 assert.equal(s.adresses[s.adresses.length-1],lien(videos[1]));
 assert.equal(s.appels.find(x=>x.startsWith('film/')),'film/'+String(s.adresses.length).repeat(40)+'/1.mkv');
 // Fiche ouverte pendant la lecture : le fichier en cours reste celui du service.
 const avant=s.nombre('ouvrir');
 await p.evaluate(id=>window.lecteur.prepare(by(id)),a);
 await new Promise(r=>setTimeout(r,300));
 assert.equal(s.nombre('ouvrir'),avant)
});

const lecteurSimule=p=>p.addInitScript(()=>{
 window.webapis={avplay:{
  open(){this.position=0},setDisplayRect(){},setListener(){},setDisplayMethod(){},setSilentSubtitle(){},
  prepareAsync(ok){ok()},play(){},pause(){},stop(){},close(){},
  getDuration(){return 4000000},getCurrentTime(){return this.position},getState(){return 'PLAYING'},
  getTotalTrackInfo(){return []},getCurrentStreamInfo(){return []},seekTo(ms,ok){this.position=ms;ok()}
 }}
});
cas('pendant la lecture : page masquée, barre redessinée seulement quand elle est visible',{avant:lecteurSimule},async p=>{
 const visible=()=>p.evaluate(()=>getComputedStyle(document.querySelector('#main')).visibility);
 const temps=()=>p.textContent('.timeNow');
 assert.equal(await visible(),'visible');
 await p.evaluate(id=>play(by(id)),a);
 assert.equal(await visible(),'hidden');
 await p.evaluate(()=>{webapis.avplay.position=60000});
 await p.waitForFunction(()=>document.querySelector('.timeNow').textContent==='01:00');
 await p.waitForSelector('.player.sleep',{state:'attached'});
 await p.evaluate(()=>{webapis.avplay.position=600000});
 await p.waitForTimeout(1200);
 assert.equal(await temps(),'01:00');
 // Au réveil, la barre est à jour sans attendre.
 await p.keyboard.press('ArrowDown');
 assert.equal(await temps(),'10:00');
 assert.equal(await p.evaluate(()=>document.querySelector('.player').classList.contains('sleep')),false);
 await p.keyboard.press('Escape');
 assert.equal(await visible(),'visible')
});
