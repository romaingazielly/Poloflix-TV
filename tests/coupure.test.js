'use strict';
// Coupures en pleine lecture : le film repart seul, au même endroit, avec ses sous-titres.
// Vrai service MKV et vrai MKV court fabriqué par Chromium ; la Freebox est simulée et envoie le film
// à peine plus vite qu'il n'est lu. Chaque cas a sa Freebox et son service : ils se jouent ensemble.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('http'),fs=require('fs'),path=require('path');
const {demarrer,video,doc,etat,idTV,box,racine}=require('./outils');
const {generer}=require('./apercu');
const duree=60,code=fs.readFileSync(path.join(racine,'mkv099.js'),'utf8');
let app,film;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
test.before(async()=>{
 app=await demarrer({lancement:{args:['--autoplay-policy=no-user-gesture-required']}});
 const atelier=await app.navigateur.newPage(),blocs=[];
 await atelier.exposeFunction('poloEcrire',data=>{blocs.push(Buffer.from(data,'base64'))});
 await atelier.goto(app.base+'style.css');
 await atelier.evaluate(generer,{duree,largeur:320,hauteur:180,cadence:5});
 film=Buffer.concat(blocs);await atelier.close()
});
// Le service garde un minuteur d'une minute : sans sortie explicite, il retiendrait le test.
test.after(async()=>{await app.fermer();setImmediate(()=>process.exit())});

// etat.mode : « ok », « muette » (la connexion en cours ne donne plus rien) ou « coupee » (plus aucune connexion).
async function freebox(){
 const f={mode:'ok',prises:new Set()};
 f.serveur=http.createServer((req,res)=>{
  if(f.mode==='coupee'){req.socket.destroy();return}
  if(req.url==='/api_version'){res.end(JSON.stringify({api_base_url:'/api/',api_version:'10.0'}));return}
  const m=String(req.headers.range||'').match(/^bytes=(\d+)-(\d*)$/),total=film.length;
  let a=m?+m[1]:0;const b=m&&m[2]?Math.min(+m[2],total-1):total-1;
  res.writeHead(m?206:200,{'Content-Type':'video/x-matroska','Accept-Ranges':'bytes','Content-Length':b-a+1,...(m?{'Content-Range':'bytes '+a+'-'+b+'/'+total}:{})});
  if(b-a<=65536){res.end(film.subarray(a,b+1));return}
  f.prises.add(req.socket);
  let muette=false,debit=film.length/duree*3;
  const envoi=setInterval(()=>{
   if(f.mode==='muette')muette=true;
   if(muette||res.writableNeedDrain)return;
   const c=film.subarray(a,Math.min(b+1,a+Math.ceil(debit)));
   debit=film.length/duree*.15;a+=c.length;res.write(c);
   if(a>b){clearInterval(envoi);res.end()}
  },100);
  res.on('close',()=>{clearInterval(envoi);f.prises.delete(req.socket)})
 });
 await new Promise(ok=>f.serveur.listen(0,'127.0.0.1',ok));
 f.port=f.serveur.address().port;
 f.couper=()=>{f.mode='coupee';f.prises.forEach(s=>s.destroy())};
 return f
}
// Le service du dépôt, sur un port libre et avec cette Freebox.
async function service(f){
 const libre=http.createServer();await new Promise(ok=>libre.listen(0,'127.0.0.1',ok));
 const port=libre.address().port;await new Promise(ok=>libre.close(ok));
 const s={port,ouvertures:0,prises:new Set()};
 s.lancer=()=>new Promise(ok=>{
  const faux={...http,
   get:(o,...r)=>http.get(o.host===box?{...o,host:'127.0.0.1',port:f.port}:o,...r),
   createServer:g=>{
    s.serveur=http.createServer((req,res)=>{if(req.url==='/ouvrir')s.ouvertures++;return g(req,res)});
    s.serveur.on('connection',c=>{s.prises.add(c);c.on('close',()=>s.prises.delete(c))});
    s.serveur.on('listening',ok);return s.serveur
   }};
  new Function('require','process',code.replace('18552',port).replace('http://127.0.0.1:8081',new URL(app.base).origin))(n=>n==='http'?faux:require(n),{env:{}})
 });
 s.arreter=()=>{s.serveur.close();s.prises.forEach(c=>c.destroy())};
 await s.lancer();return s
}
const cas=(t,nom,run)=>t.test(nom,async()=>{
 const f=await freebox(),s=await service(f),film=video('Film');
 const p=await app.ouvrir(doc([film]),{etat:etat(),ecran:{width:640,height:360},avant:p=>p.route('http://'+box+':52424/**',r=>r.continue({url:'http://127.0.0.1:'+f.port+'/film.mkv'}))});
 try{
  await p.route('http://127.0.0.1:18552/**',r=>r.continue({url:r.request().url().replace(':18552',':'+s.port)}));
  // Comme dans l'application : le service est relancé s'il ne répond plus.
  await p.exposeFunction('poloService',async()=>{if(!s.serveur.listening){if(s.perdu)throw Error('service');await s.lancer()}});
  await p.evaluate(()=>{window.poloMKV=()=>window.poloService()});
  await p.evaluate(id=>play(by(id)),idTV(film));
  await p.waitForFunction(()=>{const v=document.querySelector('.player video');return v&&v.currentTime>1&&!document.querySelector('.languages').disabled},null,{timeout:20000});
  await p.click('.languages');await p.click('.tracks [data-col="1"][data-index="4"]');
  await sousTitre(p,'00:03');
  await run(p,f,s);
  assert.deepEqual(p.erreurs,[])
 }finally{await p.context().close();if(s.serveur.listening)s.arreter();f.serveur.close();f.prises.forEach(c=>c.destroy())}
});
const sousTitre=(p,heure)=>p.waitForFunction(h=>document.querySelector('.player .subtitles').textContent==='Sous-titre français · '+h,heure,{timeout:30000});
const message=(p,debut)=>p.waitForFunction(d=>document.querySelector('.playStatus').textContent.startsWith(d),debut,{timeout:25000});
const lecteur=p=>p.evaluate(()=>{const v=document.querySelector('.player video');return {temps:v.currentTime,pause:v.paused,service:v.currentSrc.includes('/film/'),message:document.querySelector('.playStatus').textContent}});
// Repris au même endroit : le temps repart de là où il s'est arrêté, sans saut, sur le service.
async function repris(p,avant){
 await p.waitForFunction(t=>{const v=document.querySelector('.player video');return v.currentTime>t+.3&&!document.querySelector('.playStatus').textContent},avant,{timeout:25000});
 const l=await lecteur(p);
 assert.ok(l.temps<avant+4,'reprise à '+l.temps+' au lieu de '+avant);
 assert.equal(l.service,true)
}
const menu=async p=>{await p.click('.languages');return p.innerText('.trackFoot')};

test('coupures pendant la lecture',{concurrency:true},async t=>{
 await Promise.all([
  cas(t,'Freebox muette : message, puis reprise au même endroit avec les sous-titres',async(p,f)=>{
   f.mode='muette';setTimeout(()=>{f.mode='ok'},1000);
   await message(p,'Chargement');const {temps}=await lecteur(p);
   await message(p,'Connexion à la Freebox perdue');
   await repris(p,temps);
   const suivant=Math.ceil((temps-3)/6)*6+3;
   await sousTitre(p,'00:'+String(suivant).padStart(2,'0'));
   assert.match(await menu(p),/^MKV · 2 audio · 2 sous-titres · Reprise à 00:\d\d \(image figée\)/)
  }),
  cas(t,'Freebox injoignable : essais répétés jusqu’à son retour',async(p,f)=>{
   f.couper();
   await message(p,'Connexion à la Freebox perdue');const {temps}=await lecteur(p);
   await pause(6000);
   assert.match((await lecteur(p)).message,/^Connexion à la Freebox perdue/);
   f.mode='ok';
   await repris(p,temps)
  }),
  cas(t,'service arrêté : relancé, même position',async(p,f,s)=>{
   s.arreter();
   await message(p,'Chargement');const {temps}=await lecteur(p);
   await repris(p,temps);
   assert.match(await menu(p),/^MKV .*\(service arrêté\)/)
  }),
  cas(t,'service impossible à relancer : la vidéo d’origine prend le relais au même endroit',async(p,f,s)=>{
   s.perdu=true;s.arreter();
   await message(p,'Chargement');const {temps}=await lecteur(p);
   await p.waitForFunction(t=>{const v=document.querySelector('.player video');return !v.currentSrc.includes('/film/')&&v.currentTime>t},temps,{timeout:25000});
   assert.ok((await lecteur(p)).temps<temps+4)
  }),
  cas(t,'en pause, rien n’est relancé',async(p,f,s)=>{
   const avant=s.ouvertures;
   await p.keyboard.press('Space');
   await p.waitForFunction(()=>document.querySelector('.player video').paused);
   f.mode='muette';await pause(12500);
   const l=await lecteur(p);
   assert.deepEqual([l.pause,l.message,s.ouvertures],[true,'',avant])
  })
 ])
});
