'use strict';
// Ouvre les fichiers du paquet TV depuis le disque, sans le lanceur TizenBrew.
// Les deux services s'exécutent réellement. Seuls Tizen et la Freebox sont simulés.
const test=require('node:test'),assert=require('node:assert/strict');
const http=require('node:http'),vm=require('node:vm'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {generer}=require('./apercu');
const {box,video,doc,idTV,imageChargee}=require('./outils');
const fichiers=require('../accueil/paquet-local')();
const fichier=uri=>fichiers.find(f=>f.uri===uri).data.toString();
const media=video('Local',{art:'a'.repeat(64)+'.jpg',story:'Depuis le disque de la Freebox.'});
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');

test('paquet autonome : version, ressources et service compatibles avec les TV',()=>{
 const names=fichiers.map(f=>f.uri);
 for(const name of names.filter(n=>n.endsWith('.js')))require('acorn').parse(fichier(name),{ecmaVersion:2018});
 assert.equal(new Set(names).size,names.length);
 assert.ok(fichier('config.xml').includes('version="'+require('../package.json').version+'"'));
 assert.ok(fichier('config.xml').includes('src="service/poloflix.js"'));
 assert.ok(!names.some(n=>/tmdb|\.env|\.mkv|\.csv|\.json/.test(n)));
 for(const match of fichier('run.html').matchAll(/(?:src|href)="([^"]+)"/g)){
  if(!match[1].startsWith('$WEBAPIS'))assert.ok(names.includes(match[1]),match[1])
 }
});

// Freebox OS pour l'import initial. Aucune découverte ni requête sur le vrai réseau.
function freebox(req,res,film){
 const json=value=>res.end(JSON.stringify(value)),result=value=>json({success:true,result:value});
 if(req.url===new URL(media.url).pathname){
  const plage=req.headers.range.match(/^bytes=(\d+)-(\d*)$/);
  const debut=Number(plage[1]),fin=Math.min(Number(plage[2]||film.length-1),film.length-1);
  res.writeHead(206,{'Content-Range':'bytes '+debut+'-'+fin+'/'+film.length,'Content-Length':fin-debut+1,'Accept-Ranges':'bytes','Content-Type':'video/x-matroska'});
  return res.end(film.subarray(debut,fin+1))
 }
 if(req.url==='/api_version')return json({api_base_url:'/api/',api_version:'10.0'});
 const resource=req.url.slice('/api/v4/'.length);
 if(resource==='login/authorize/')return result({app_token:'test',track_id:4});
 if(resource==='login/authorize/4')return result({status:'granted'});
 if(resource==='login/')return result({challenge:'test'});
 if(resource==='login/session/')return result({session_token:'autorisation',permissions:{explorer:true}});
 if(resource==='login/logout/')return result({});
 const val=Buffer.from(resource.split('/').pop(),'base64').toString();
 if(val==='/')return result([{type:'dir',path:Buffer.from('/Disque').toString('base64')}]);
 if(val==='/Disque/Poloflix')return result([]);
 if(val==='/Disque/Poloflix/catalogue-tv.json')return json(doc([media]));
 if(val==='/Disque/Poloflix/Images/'+media.art)return res.end(pixel);
 res.writeHead(404);res.end()
}
test('démarrage à froid sans Internet : service local, autorisation, import, redémarrage et lecture',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'poloflix-local-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const {uri,data} of fichiers){
  const file=path.join(dir,uri);
  fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data)
 }
 let film;
 const boxServer=http.createServer((req,res)=>freebox(req,res,film)),serveurs=[boxServer];
 t.after(()=>serveurs.forEach(s=>s.close()));
 await new Promise(ok=>boxServer.listen(0,'127.0.0.1',ok));
 const localHTTP={
  request(options,cb){
   assert.equal(options.host,box);
   return http.request({...options,host:'127.0.0.1',port:boxServer.address().port},cb)
  },
  get(options,cb){
   assert.equal(options.host,box);
   return http.get({...options,host:'127.0.0.1',port:boxServer.address().port},cb)
  },
  createServer(cb){const s=http.createServer(cb);serveurs.push(s);return s}
 };
 let appel;
 const service={exports:{}};
 const modules={http:localHTTP,crypto:require('node:crypto'),url:require('node:url'),dns:{lookup:(n,v,cb)=>cb(null,box)}};
 vm.runInNewContext(fichier('service/poloflix.js'),{
  module:service,require:name=>modules[name],Buffer,process:{env:{}},clearTimeout,
  setTimeout:(fn,delay)=>setTimeout(fn,delay).unref(),
  tizen:{application:{getCurrentApplication:()=>({getRequestedAppControl:()=>appel})}}
 });
 service.exports.onStart();
 const navigateur=await chromium.launch();
 t.after(()=>navigateur.close());
 const p=await navigateur.newPage(),erreurs=[],web=[];
 p.setDefaultTimeout(8000);
 p.on('pageerror',e=>erreurs.push(e.message));
 await p.route(/^https:/,r=>{web.push(r.request().url());return r.abort()});
 await p.route('http://'+box+':52424/**',r=>r.abort());
 await p.exposeFunction('lancerService',(id,data)=>{
  assert.equal(id,'PoloLocal1.Freebox');
  appel={appControl:{data},callerAppId:'PoloLocal1.Poloflix'};
  service.exports.onRequest()
 });
 await p.addInitScript(box=>{
  Object.defineProperty(navigator,'onLine',{value:false});
  window.tizen={
   ApplicationControlData:function(key,value){this.key=key;this.value=value},
   ApplicationControl:function(op,uri,mime,cat,data){this.data=data},
   application:{launchAppControl:(a,id,ok,ko)=>window.lancerService(id,a.data).then(ok,ko)}
  };
  window.webapis={network:{getGateway:()=>box},avplay:{
   open(url){this.url=url},setDisplayRect(){},setListener(){},setDisplayMethod(){},setSilentSubtitle(){},
   prepareAsync(ok){ok()},play(){},pause(){},stop(){},close(){},getDuration(){return 6000000},
   getCurrentTime(){return 0},getState(){return 'PLAYING'},getTotalTrackInfo(){return []},getCurrentStreamInfo(){return []}
  }}
 },box);
 const ouvrir=()=>p.goto(pathToFileURL(path.join(dir,'run.html')).href);
 await ouvrir();await p.click('#importer');
 await p.waitForSelector('[data-a="user-0"]');
 await p.keyboard.press('Enter');
 assert.equal(await imageChargee(p.locator('.filmPoster img[src]').first()),media.art);
 // Les autres origines et les pages file: sans la session de la TV sont refusées.
 const endpoint=await p.evaluate(()=>serviceAddress(18553));
 const etat=(url,origin)=>fetch(url+'/etat',{method:'POST',headers:{Origin:origin}}).then(r=>r.status);
 assert.equal(await etat(endpoint,'null'),200);
 assert.equal(await etat(endpoint,'https://exemple.test'),403);
 assert.equal(await etat('http://127.0.0.1:18555','null'),403);
 assert.equal(await etat(await p.evaluate(()=>serviceAddress(18552)),'null'),200);
 // Un autre appel Tizen, ou un appel incomplet, ne peut pas changer la session.
 appel={appControl:{data:[{key:'session',value:['a'.repeat(48)]}]},callerAppId:'autre'};
 service.exports.onRequest();
 appel={appControl:{},callerAppId:'PoloLocal1.Poloflix'};
 service.exports.onRequest();
 assert.equal(await etat(endpoint,'null'),200);
 // Même en perdant le LAN, l'interface et les images de la TV restent disponibles.
 await p.context().setOffline(true);
 await p.reload();await p.waitForSelector('.filmPoster');
 assert.ok(await p.isVisible('header .offlineNote'));
 assert.equal(await imageChargee(p.locator('.filmPoster img[src]').first()),media.art);
 await p.context().setOffline(false);
 await p.click('.filmPoster[data-a="open-'+idTV(media)+'"]');await p.keyboard.press('Enter');
 assert.deepEqual(await p.evaluate(()=>[mode,webapis.avplay.url]),['video',media.url]);
 await p.evaluate(()=>window.PoloLocal.launch());
 assert.equal(await etat(endpoint,'null'),403);
 // Sans AVPlay : décoder un vrai MKV court à travers le service du paquet.
 await p.keyboard.press('Escape');
 const blocs=[];
 await p.exposeFunction('poloEcrire',data=>{blocs.push(Buffer.from(data,'base64'))});
 await p.evaluate(generer,{duree:12,largeur:640,hauteur:360,cadence:10});
 film=Buffer.concat(blocs);
 await p.evaluate(()=>{delete window.webapis.avplay});
 await p.click('.filmPoster[data-a="open-'+idTV(media)+'"]');await p.keyboard.press('Enter');
 await p.waitForFunction(()=>{
  const v=document.querySelector('.player video');
  return v&&v.videoWidth===640&&!v.paused&&v.currentTime>0
 });
 assert.ok(await p.evaluate(()=>document.querySelector('.player video').currentSrc.startsWith(serviceAddress(18552)+'/film/')));
 await p.click('.languages');
 assert.equal(await p.locator('.tracks [data-col="0"]').count(),2);
 await p.click('.tracks [data-col="1"][data-index="4"]');
 await p.evaluate(()=>{document.querySelector('.player video').currentTime=3.1});
 await p.waitForFunction(()=>document.querySelector('.player .subtitles').textContent.includes('Sous-titre français'));
 await p.keyboard.press('Escape');
 assert.deepEqual(erreurs,[]);assert.deepEqual(web,[]);
 service.exports.onExit()
});
