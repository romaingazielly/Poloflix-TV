'use strict';
// La Freebox reste sur le LAN. Couper tout le réseau du navigateur masquerait
// justement les régressions où Poloflix confond Internet et le disque de la box.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');
const {demarrer,video,episode,doc,etat,idTV,box,imageChargee,racine,grandCatalogue}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const affiche='a'.repeat(64)+'.jpg',fond='b'.repeat(64)+'.jpg';
const a=video('Premier',{art:affiche,backdrop:fond,cast:'Anne Un'}),b=video('Second',{art:affiche});
const ep=episode('Escale',1,1,{art:affiche,backdrop:fond});
const api='https://api.themoviedb.org/',image='https://image.tmdb.org/t/p/w500/exemple.jpg';
const cors={'Access-Control-Allow-Origin':'*'};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const cle='a'.repeat(32);
const copie=(p,values)=>p.evaluate(values=>new Promise((ok,ko)=>{
 const q=indexedDB.open('poloflix-collection-4',1);
 q.onsuccess=()=>{
  const tx=q.result.transaction('local','readwrite');
  for(const [key,value] of Object.entries(values))tx.objectStore('local').put(value,key);
  tx.oncomplete=()=>{q.result.close();ok()};tx.onabort=ko
 }
}),values);
const distant=(tmdb,title)=>({remote:true,id:-tmdb,tmdb,title,art:image,story:'Résumé',genres:[],people:[],offers:[{key:'netflix',name:'Netflix'}]});
async function avecCle(p){
 await p.evaluate(k=>localStorage.setItem('poloflix.tmdb',k),cle);
 const stamp=Date.now();
 await copie(p,{
  nouveautes:{stamp,films:[distant(3,'Au cinéma')]},
  sagas:{films:{'premier|2000':{stamp,c:10,m:1},'second|2000':{stamp,c:10,m:2}},
   sagas:{10:{stamp,id:10,name:'La suite',parts:[distant(1,a.title),distant(3,'Ailleurs'),distant(2,b.title)]}}}
 })
}
const horsLigne=p=>p.addInitScript(()=>Object.defineProperty(navigator,'onLine',{configurable:true,value:false}));
async function connexion(p,on){
 await p.evaluate(on=>{
  Object.defineProperty(navigator,'onLine',{configurable:true,value:on});
  dispatchEvent(new Event(on?'online':'offline'))
 },on);
 await p.waitForFunction(on=>internet.online===on,on)
}
const focus=p=>p.evaluate(()=>document.activeElement.dataset.a||document.activeElement.id);
const complements=async p=>{
 const stamp=Date.now(),bande={stamp,v:2,site:'YouTube',key:'AAAAAAAAAAA',name:'Bande-annonce',lang:'fr'};
 await copie(p,{
  bandes:{'premier|2000':bande,'s:Escale':bande},
  notes:{'premier|2000':{stamp,mc:78}},
  'episodes:Escale':{stamp,french:true,sheet:{imdb:'tt10001',people:[],art:affiche},entries:{
   '1-1':{name:'Arrivée',story:'La gare',image},
   '1-2':{name:'L’attente',date:'2020-03-15'},
   '2-1':{name:'À bord',date:new Date(stamp+3*86400000).toISOString().slice(0,10)}
  }},
  'intros:Escale':{'1-1':{stamp:1,intro:[10,45]}}
 });
 await p.route('https://www.youtube-nocookie.com/**',r=>r.fulfill({contentType:'text/html',body:'<body>Vidéo</body>'}))
};
const lecteur=p=>p.addInitScript(()=>{
 window.webapis={avplay:{
  open(url){this.url=url;this.position=0},setDisplayRect(){},setListener(){},setDisplayMethod(){},setSilentSubtitle(){},
  prepareAsync(ok){ok()},play(){},pause(){},stop(){this.stopped=true},close(){},
  getDuration(){return 4000000},getCurrentTime(){return this.position},getState(){return 'PLAYING'},
  getTotalTrackInfo(){return []},getCurrentStreamInfo(){return []},seekTo(ms,ok){this.position=ms;ok()}
 }}
});
const cas=(name,options,run)=>test(name,async()=>{
 const web=[];
 const p=await app.ouvrir(doc(options.videos||[a,b,ep]),{etat:etat(options.profil),images:true,avant:async p=>{
  p.on('request',r=>{if(r.url().startsWith('https:'))web.push([r.method(),r.url()])});
  await p.route('http://'+box+':52424/**',r=>r.abort());
  if(options.offline)await horsLigne(p);
  if(options.cle)await avecCle(p);
  if(options.avant)await options.avant(p)
 }});
 try{await run(p,web);assert.deepEqual(p.erreurs,[])}finally{await p.context().close()}
});

test('ouverture du module installé sans Internet ni catalogue : aucun contrôle GitHub',async t=>{
 const p=await app.navigateur.newPage(),visites=[];
 t.after(()=>p.context().close());
 p.setDefaultTimeout(5000);
 await horsLigne(p);
 await p.route('**/*',r=>{
  const u=new URL(r.request().url()),file=path.basename(u.pathname);
  visites.push(u.href);
  if(u.origin!=='http://127.0.0.1:8081'||file==='webapis.js')return r.abort();
  return r.fulfill({path:path.join(racine,'app',file)})
 });
 await p.goto('http://127.0.0.1:8081/module/installation/app/start.html');
 await p.waitForSelector('#pair #importer:focus');
 assert.ok(await p.isVisible('#setup .offlineNote'));
 assert.equal(await p.isVisible('#update'),false);
 assert.ok(visites.every(s=>s.startsWith('http://127.0.0.1:8081/module/installation/app/')));
 await p.keyboard.press('ArrowDown');assert.equal(await focus(p),'videos')
});

test('1 000 vidéos et Internet bloqué : le catalogue et la recherche n’attendent pas la réponse',async t=>{
 const p=await app.ouvrir(grandCatalogue(),{images:true,etat:etat(),avant:p=>p.addInitScript(()=>{
  // La réponse arrive en retard, même après l’annulation de la requête.
  const send=window.fetch;
  window.fetch=(url,options)=>options&&options.method==='HEAD'?
   new Promise(ok=>{window.reponseTardive=()=>ok(new Response(null,{status:204}))}):send(url,options)
 })});
 t.after(()=>p.context().close());
 assert.equal(await p.evaluate(()=>films.length),1000);
 await p.click('[data-a="search"]');await p.fill('#query','Film numéro 375');
 const card=p.locator('.grid [data-a="open-'+idTV(video('Film numéro 375'))+'"]');
 await card.waitFor();
 const img=await imageChargee(card.locator('img[src]'));
 assert.match(img,/^[a-f0-9]{64}\.jpg$/);
 await connexion(p,false);
 await p.evaluate(()=>reponseTardive());
 assert.equal(await p.evaluate(()=>internet.online),false);
 assert.ok(await p.isVisible('header .offlineNote'));
 assert.equal(await focus(p),'query');assert.deepEqual(p.erreurs,[])
});

cas('TV hors ligne dès le lancement : catalogue, affiches, sagas locales et reprise sans appel Web',{
 offline:true,cle:true,avant:lecteur,profil:{resume:{[idTV(a)]:{t:360,d:4000,stamp:1}}}
},async(p,web)=>{
 assert.ok(await p.isVisible('header .offlineNote'));
 assert.equal(await p.locator('.rail[aria-label="Nouveautés"],.releasePoster,.offer').count(),0);
 assert.equal(await imageChargee(p.locator('.filmPoster img[src]').first()),affiche);
 await p.click('[data-a="saga-10"]');
 assert.deepEqual(await p.locator('.sagaPanel .work').allTextContents(),['Premier2000 · Encore 1h01','Second2000']);
 await p.keyboard.press('Enter');
 assert.deepEqual(await p.evaluate(()=>[mode,webapis.avplay.url,webapis.avplay.position]),['video',a.url,360000]);
 await p.keyboard.press('Escape');
 await p.click('[data-a="profiles"]');await p.click('[data-a="settings"]');
 assert.equal(await p.locator('[data-a="tmdb"]').count(),0);
 await p.keyboard.press('Escape');await p.click('[data-a="copie"]');
 assert.equal(await p.isVisible('#update'),false);
 for(const name of ['importer','videos','manual','cancel'])assert.ok(await p.isVisible('#'+name));
 await p.keyboard.press('Escape');await p.keyboard.press('Escape');
 await p.evaluate(()=>completeSheets());
 assert.deepEqual(web,[])
});

cas('même périmées, les fiches locales, les biographies et les résumés restent disponibles',{
 offline:true,avant:p=>copie(p,{
  ['equipe:'+idTV(a)]:{stamp:1,people:[{name:'Anne Un',names:['Anne Un'],qid:'Q1',category:'cast',photo:image}],unclear:[]},
  'personne:Q1':{stamp:1,bio:'Biographie enregistrée.'},
  'episodes:Escale':{stamp:1,entries:{'1-1':{story:'Le départ.',name:'La gare',image}},sheet:{story:'L’histoire de la série.'}}
 })
},async(p,web)=>{
 await p.click('[data-a="films"]');await p.click('.grid [data-a="open-'+idTV(a)+'"]');
 await p.click('.personTile');
 await p.waitForFunction(()=>document.querySelector('#bio').textContent==='Biographie enregistrée.');
 assert.equal(await p.innerText('.personInfo .face'),'AU');
 await p.click('[data-a="likeperson"]');await p.keyboard.press('Escape');await p.keyboard.press('Escape');
 await p.click('[data-a="series"]');await p.click('.grid .serie');await p.click('.epMore');
 await p.waitForFunction(()=>document.querySelector('.epStory'));
 assert.match(await p.innerText('.epPlay'),/La gare[\s\S]*Le départ/);
 assert.equal(await p.isVisible('.epFrench'),false);
 assert.equal(await imageChargee(p.locator('.epThumb img[src]')),fond);
 assert.equal(await p.evaluate(async()=>(await PoloRecord('episodes:Escale')).stamp),1);
 assert.deepEqual(web,[])
});

cas('une panne Internet avec le Wi-Fi actif est détectée, puis la TV se reconnecte seule',{
 cle:true,avant:async p=>{
  await p.clock.install();
  await p.route(/^https:/,route=>route.abort())
 }
},async(p,web)=>{
 await p.waitForSelector('header .offlineNote');
 assert.ok(await p.evaluate(()=>navigator.onLine));
 assert.equal(await p.locator('.releasePoster').count(),0);
 assert.deepEqual(web.map(x=>x[0]),['HEAD','HEAD']);
 assert.ok(web.every(([,url])=>!url.includes(cle)&&!url.includes(box)));
 await p.unroute(/^https:/);
 await p.clock.fastForward(21000);
 await p.waitForSelector('.releasePoster');
 assert.equal(await p.isVisible('header .offlineNote'),false)
});

cas('perte et retour du Web sur une fiche distante, une saga et le menu de la Freebox',{cle:true},async p=>{
 await p.click('.releasePoster');await p.waitForSelector('.filmPanel .offer');
 await connexion(p,false);
 assert.equal(await p.locator('.releasePoster,.offer,.filmPanel').count(),0);
 assert.ok(await focus(p));
 await connexion(p,true);
 await p.click('[data-a="saga-10"]');await p.focus('.work.absent');
 await connexion(p,false);
 assert.equal(await p.locator('.work.absent').count(),0);
 assert.match(await focus(p),/^start-|^sagafilm-/);
 await connexion(p,true);
 assert.equal(await p.locator('.work.absent').count(),1);
 await p.keyboard.press('Escape');
 await p.click('[data-a="profiles"]');await p.click('[data-a="copie"]');await p.focus('#update');
 await connexion(p,false);
 assert.equal(await focus(p),'manual');
 await p.keyboard.press('ArrowDown');assert.equal(await focus(p),'cancel');
 await connexion(p,true);
 await p.keyboard.press('ArrowUp');assert.equal(await focus(p),'update')
});

cas('les coupures ne changent ni la recherche, ni la fiche locale, ni la lecture en cours',{cle:true,avant:lecteur},async p=>{
 await p.click('[data-a="search"]');await p.fill('#query','premier');
 await connexion(p,false);
 assert.equal(await p.inputValue('#query'),'premier');assert.equal(await focus(p),'query');
 await p.keyboard.press('Enter');await p.keyboard.press('Enter');
 await connexion(p,true);
 assert.equal(await focus(p),'play');
 await p.keyboard.press('Enter');
 await p.evaluate(()=>{webapis.avplay.position=123000});
 await connexion(p,false);await connexion(p,true);
 assert.deepEqual(await p.evaluate(()=>[mode,webapis.avplay.url,!!webapis.avplay.stopped]),['video',a.url,false]);
 await p.waitForFunction(()=>document.querySelector('.timeNow').textContent==='02:03');
 await p.keyboard.press('Escape');
 assert.equal(await p.evaluate(()=>user.resume[active.id].t),123);
 assert.equal(await focus(p),'open-'+idTV(a))
});

cas('perte d’Internet sans événement du navigateur et retour par la seconde adresse de contrôle',{
 cle:true,avant:p=>p.clock.install()
},async(p,web)=>{
 await p.waitForSelector('.releasePoster');
 await p.route(/^https:/,r=>r.abort());
 await p.clock.fastForward(61000);
 await p.waitForSelector('header .offlineNote');
 assert.equal(await p.locator('.releasePoster').count(),0);
 assert.ok(await p.evaluate(()=>navigator.onLine));
 web.length=0;
 await p.route('https://api.github.com/',r=>r.fulfill({status:403,headers:cors}));
 await p.clock.fastForward(21000);
 await p.waitForSelector('.releasePoster');
 assert.equal(await p.isVisible('header .offlineNote'),false);
 assert.deepEqual(web.filter(([method])=>method==='HEAD').map(([,u])=>new URL(u).host),['cdn.jsdelivr.net','api.github.com'])
});

cas('une requête interrompue ne marque pas la fiche comme introuvable et reprend au retour du Web',{
 videos:[video('Projection')],avant:async p=>{
  await p.addInitScript(()=>{
   const send=window.fetch;
   window.fetch=(url,options)=>{
    if(url.includes('query.wikidata.org')&&!window.interrompue){
     window.enCours=true;
     return new Promise((ok,ko)=>options.signal.addEventListener('abort',()=>{
      window.interrompue=true;ko(new DOMException('interrompu','AbortError'))
     }))
    }
    return send(url,options)
   }
  });
  await p.route('https://query.wikidata.org/**',r=>r.fulfill({headers:cors,json:{results:{bindings:[]}}}))
 }
},async(p,web)=>{
 await p.evaluate(()=>{completeSheets()});
 await p.waitForFunction(()=>window.enCours);
 await connexion(p,false);
 await p.waitForFunction(()=>window.interrompue&&!completing);
 assert.equal(await p.evaluate(()=>Object.keys(webSheets).length),0);
 await connexion(p,true);
 await p.waitForFunction(()=>webSheets['f:projection:0']);
 assert.ok(web.some(([,url])=>url.startsWith('https://query.wikidata.org/')))
});

cas('affiche Web copiée une seule fois puis relue sans Internet après redémarrage',{
 videos:[video('Projection')],avant:async p=>{
  await copie(p,{fiches:{'f:projection:0':{stamp:Date.now(),sheet:{title:'Projection',genres:[],people:[],art:image,backdrop:image,story:'En mémoire.'}}}});
  await p.route(image,r=>r.fulfill({headers:cors,contentType:'image/png',body:pixel}))
 }
},async(p,web)=>{
 const poster=p.locator('.filmPoster img[src]').first();
 assert.equal(await imageChargee(poster),image);
 await p.waitForFunction(async()=>!!await PoloRecord('imageWeb:'+films[0].art));
 assert.equal(web.filter(([,url])=>url===image).length,1);
 web.length=0;await horsLigne(p);await p.reload();
 assert.equal(await imageChargee(poster),image);
 assert.match(await poster.getAttribute('src'),/^blob:/);
 await p.evaluate(()=>{
  const f=films[0];updateMedia([{...f,url:f.url+'?nouveau',art:'',backdrop:'',story:'',online:false}])
 });
 assert.equal(await imageChargee(poster),image);
 assert.equal(await p.evaluate(()=>films[0].story),'En mémoire.');
 assert.deepEqual(web,[])
});

cas('jaquette absente du cache : le titre reste visible, la photo revient sans quitter Films',{
 offline:true,videos:[video('Projection')],avant:async p=>{
  await copie(p,{fiches:{'f:projection:0':{stamp:Date.now(),sheet:{title:'Projection',genres:[],people:[],art:image}}}});
  await p.route(image,r=>r.fulfill({headers:cors,contentType:'image/png',body:pixel}))
 }
},async(p,web)=>{
 await p.click('[data-a="films"]');
 const card=p.locator('.grid .filmPoster');
 await card.locator('template.waitingPicture').waitFor({state:'attached'});
 assert.ok(await card.locator('.posterInfo b').isVisible());
 assert.ok((await card.boundingBox()).height>100);assert.deepEqual(web,[]);
 await card.focus();
 await connexion(p,true);
 assert.equal(await imageChargee(card.locator('img[src]')),image);
 assert.equal(await focus(p),'open-'+idTV(video('Projection')))
});

cas('stockage saturé : seules les copies Web cèdent leur place aux données locales',{offline:true},async p=>{
 const result=await p.evaluate(async([image,affiche])=>{
  await PoloRecord('imageWeb:'+image,new Blob(['exemple']));
  await PoloRecord('imagesWeb',[['imageWeb:'+image,7]]);
  const put=IDBObjectStore.prototype.put;
  let tries=0;
  IDBObjectStore.prototype.put=function(value,key){
   if(key==='durees'&&!tries++)throw new DOMException('TV pleine','QuotaExceededError');
   return put.call(this,value,key)
  };
  try{await PoloRecord('durees',[[12,2700]])}finally{IDBObjectStore.prototype.put=put}
  return [tries,await PoloRecord('durees'),!!await PoloRecord('imagesWeb'),!!await PoloRecord('imageWeb:'+image),
   !!await PoloRecord(affiche),(await PoloRecord('catalogue')).videos.length]
 },[image,affiche]);
 assert.deepEqual(result,[2,[[12,2700]],false,false,true,3])
});

cas('affiche personnalisée non téléchargée : utiliser la jaquette du disque pendant la coupure',{
 offline:true,avant:async p=>{
  await copie(p,{fiches:{['fix:'+a.name]:{stamp:Date.now(),fix:true,tmdb:1,art:image}}});
  await p.route(image,r=>r.fulfill({headers:cors,contentType:'image/png',body:pixel}))
 }
},async(p,web)=>{
 await p.click('[data-a="films"]');
 const card=p.locator('.grid [data-a="open-'+idTV(a)+'"]');
 assert.equal(await imageChargee(card.locator('img[src]')),affiche);
 await card.click();
 await p.focus('.filmPanel .extra');
 assert.equal(await imageChargee(p.locator('.miniPoster[src]')),affiche);
 assert.deepEqual(web,[]);
 await connexion(p,true);
 await p.waitForFunction(()=>['.miniPoster','.grid img[data-art^="https:"]'].every(s=>{
  const img=document.querySelector(s);
  return img&&img.complete&&img.naturalWidth===1
 }));
 assert.equal(await imageChargee(p.locator('.miniPoster')),image);
 assert.equal(await imageChargee(card.locator('img')),image);
 assert.ok(await p.isVisible('.filmPanel .extra:focus'))
});

cas('un aperçu illisible est retiré du cache et remplacé par le fond local de la série',{
 offline:true,avant:p=>copie(p,{'episodes:Escale':{stamp:1,entries:{'1-1':{name:'La gare',image}}}})
},async(p,web)=>{
 await p.evaluate(image=>PoloRecord('imageWeb:'+image,new Blob(['incomplet'],{type:'image/jpeg'})),image);
 await p.click('[data-a="series"]');await p.click('.grid .serie');await p.click('.epMore');
 await p.waitForFunction(async image=>!await PoloRecord('imageWeb:'+image),image);
 assert.equal(await imageChargee(p.locator('.epThumb img[data-art="'+fond+'"][src]')),fond);
 assert.deepEqual(web,[])
});

cas('la perte du réseau pendant la saisie TMDB ramène aux réglages locaux sans écraser la clé',{cle:true},async p=>{
 await p.click('[data-a="profiles"]');await p.click('[data-a="settings"]');
 await p.click('[data-a="tmdb"]');await p.fill('#tmdb','b'.repeat(32));
 await connexion(p,false);
 assert.equal(await p.locator('#tmdb,[data-a="tmdb"]').count(),0);
 assert.equal(await p.evaluate(()=>tmdbKey()),cle);
 assert.equal(await focus(p),'close');
 await p.keyboard.press('Escape');
 assert.equal(await focus(p),'settings');
 await connexion(p,true);
 await p.keyboard.press('Enter');
 assert.equal(await focus(p),'tmdb')
});

cas('fiches hors ligne : notes et repères conservés, aucune vidéo ou correction distante',{
 offline:true,cle:true,avant:complements,profil:{list:[idTV(ep)]}
},async(p,web)=>{
 await p.click('[data-a="films"]');await p.click('.grid [data-a="open-'+idTV(a)+'"]');
 assert.equal(await p.locator('.filmScores [aria-label="Metacritic : 78 / 100"]').count(),1);
 assert.equal(await p.locator('[data-a="fix"],[data-a="trailer"]').count(),0);
 await p.keyboard.press('Escape');
 await p.click('[data-a="series"]');await p.click('.grid .serie');
 await p.waitForFunction(()=>previews.has('Escale'));
 assert.equal(await p.locator('[data-a^="trailer"],.epAbsent,.absentSeason').count(),0);
 assert.deepEqual(await p.evaluate(async id=>(await loadIntro(by(id))).intro,idTV(ep)),[10,45]);
 await p.click('.epMore');assert.match(await p.innerText('.epPlay'),/Arrivée/);
 await p.click('[data-a="home"]');
 assert.equal(await p.locator('.rail[aria-label="Prochainement"]').count(),0);
 assert.deepEqual(web,[])
});

cas('la coupure ferme une bande-annonce ou une correction et rend la main au film local',{
 cle:true,avant:complements
},async p=>{
 await p.click('[data-a="films"]');await p.click('.grid [data-a="open-'+idTV(a)+'"]');
 await p.focus('[data-a="fix"]');await connexion(p,false);
 assert.equal(await focus(p),'play');
 assert.equal(await p.locator('[data-a="fix"],[data-a="trailer"]').count(),0);
 // La bande-annonce du fond repart avec Internet et s'arrête avec lui.
 await connexion(p,true);
 await p.waitForSelector('.filmBg iframe',{state:'attached'});
 await connexion(p,false);
 assert.equal(await p.locator('iframe,[data-a="trailer"]').count(),0);
 assert.equal(await focus(p),'play');
 await connexion(p,true);await p.click('[data-a="fix"]');await p.waitForSelector('.fixBox');
 await connexion(p,false);
 assert.equal(await p.locator('.fixBox,[data-a="fix"]').count(),0);
 assert.equal(await focus(p),'play');
 assert.equal(await p.innerText('#filmTitle'),a.title)
});

cas('hors ligne, une saison absente cède la sélection au premier épisode de la Freebox',{
 cle:true,avant:complements,profil:{list:[idTV(ep)]}
},async p=>{
 const row='.rail[aria-label="Prochainement"]';
 await p.waitForSelector(row);
 await connexion(p,false);
 assert.equal(await p.locator(row).count(),0);
 await connexion(p,true);await p.waitForSelector(row);
 await p.click('[data-a="series"]');await p.click('.grid .serie');
 await p.click('[data-a^="trailer-"]');await p.waitForSelector('iframe');
 await connexion(p,false);
 assert.equal(await p.locator('iframe,[data-a^="trailer-"]').count(),0);
 assert.equal(await focus(p),'start-'+idTV(ep));
 await connexion(p,true);await p.click('.epMore');await p.click('.absentSeason');
 await p.focus('.epAbsent button');await connexion(p,false);
 assert.equal(await p.locator('.epAbsent,.absentSeason').count(),0);
 assert.equal(await focus(p),'episode-'+idTV(ep));
 await connexion(p,true);
 assert.equal(await p.locator('.absentSeason').count(),1);
 assert.equal(await focus(p),'episode-'+idTV(ep))
});

cas('série sans clé : la sélection revient à un épisode si la traduction et les absents disparaissent ensemble',{
 avant:complements
},async p=>{
 await p.click('[data-a="series"]');await p.click('.grid .serie');await p.click('.epMore');
 await p.waitForSelector('.epAbsent');await p.focus('.epFrench');
 await connexion(p,false);
 assert.equal(await focus(p),'episode-'+idTV(ep));
 assert.equal(await p.locator('.epAbsent,.epFrench:visible').count(),0)
});

cas('une série consultée hors ligne reçoit ses aperçus au retour du réseau',{
 offline:true,avant:p=>p.route('https://api.tvmaze.com/**',r=>{
  const url=r.request().url();
  const json=url.includes('search')?[{show:{name:'Escale',id:7}}]:url.includes('episodes')?[{season:1,number:1,name:'La gare',summary:'Le départ.'}]:{};
  return r.fulfill({headers:cors,json})
 })
},async(p,web)=>{
 await p.click('[data-a="series"]');await p.click('.grid .serie');await p.click('.epMore');
 await p.evaluate(()=>loadPreviews(show));
 assert.deepEqual(web,[]);
 await connexion(p,true);
 await p.waitForSelector('.epStory');
 assert.match(await p.innerText('.epPlay'),/Le départ/);
 assert.ok(await p.isVisible('.epFrench'));
 await p.focus('.epFrench');await connexion(p,false);
 assert.equal(await focus(p),'episode-'+idTV(ep));
 assert.equal(await p.isVisible('.epFrench'),false);
 assert.equal(web.some(([,url])=>url.startsWith(api)),false)
});

cas('import hors ligne : les profils et le nouveau catalogue remplacent la copie sans télécharger le module',{
 offline:true,avant:async p=>{
  const catalogue=doc([b,video('Nouveau',{genres:['Aventure']})],{profiles:['Bob','Ana','Clara','Denis']});
  await p.route('http://127.0.0.1:18553/**',r=>{
   const path=new URL(r.request().url()).pathname;
   const json=path==='/etat'?{version:'0.9.3'}:path.startsWith('/autoriser')?{ok:true,ip:box}:
    path==='/catalogue'?catalogue:path==='/historique'?{fichiers:[{nom:'Ana.csv',texte:'Title,Date\nNouveau,01/10/2025'}]}:{};
   return r.fulfill({headers:cors,json})
  })
 },profil:{list:[idTV(b)]}
},async(p,web)=>{
 await p.click('[data-a="profiles"]');await p.click('[data-a="copie"]');
 const pages=[];
 p.on('framenavigated',frame=>pages.push(frame.url()));
 await p.click('#importer');
 await p.waitForSelector('#setup',{state:'hidden'});
 assert.deepEqual(pages,[]);
 assert.deepEqual(await p.evaluate(()=>[user.name,state.who,films.map(f=>f.title),netflixHistory().matched]),['Ana',1,['Second','Nouveau'],1]);
 assert.equal(await p.locator('.rail[aria-label="Ma liste"] [data-a="open-'+idTV(b)+'"]').count(),1);
 await p.click('[data-a="films"]');assert.equal(await p.locator('.grid button').count(),2);
 await p.click('.grid [data-a="open-'+idTV(b)+'"]');assert.equal(await focus(p),'play');
 assert.deepEqual(web,[])
});
