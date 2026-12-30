'use strict';
// Un test par bug corrigé. Chacun échoue sur la version 0.9.8.
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('crypto');
const {demarrer,video,episode,doc,etat,idTV,box}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());
const focus=page=>page.evaluate(()=>document.activeElement.dataset.a||document.activeElement.id);
const films=Array.from({length:60},(_,i)=>video('Film '+String(i).padStart(3,'0'),{cast:'Jeanne Exemple'}));
const serie=[1,2].map(e=>episode('Ma Série',1,e,{cast:'Jeanne Exemple'}));
const autre=[1,2].map(e=>episode('Autre Série',1,e,{cast:'Jeanne Exemple'}));
async function cas(page,fn){try{await fn();assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}}

// Service local de la TV, avec les réponses UPnP d'une Freebox.
async function simulerService(page,entrees){
 const xml='<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">'+
  entrees.map((e,i)=>'<item id="'+i+'"><dc:title>'+e.name+'</dc:title><upnp:class>object.item.videoItem</upnp:class><res protocolInfo="http-get:*:video/x-matroska:*" size="'+e.size+'">'+e.url+'</res></item>').join('')+'</DIDL-Lite>';
 const echappe=xml.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const soap='<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><Result>'+echappe+'</Result><TotalMatches>'+entrees.length+'</TotalMatches></s:Body></s:Envelope>';
 await page.route(/^http:\/\/127\.0\.0\.1:1855[03]\//,r=>{
  const {pathname:chemin,port}=new URL(r.request().url());
  if(page.appels)page.appels.push(chemin);
  if(page.panne&&chemin.startsWith('/serveur'))return r.fulfill({status:400,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({erreur:page.panne})});
  const corps=chemin==='/etat'?{version:port==='18553'?'0.9.3':'0.9.1'}:chemin.startsWith('/serveur')?{ip:box}:chemin.startsWith('/dossier/')?{xml:soap}:{};
  return r.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(corps)})
 })
}
const videosTV=page=>page.evaluate(()=>POLOFLIX_MEDIA.map(f=>({id:f.id,titre:f.title,file:f.file})));

test('flèche haut dans une grille : remonte d’une ligne sans sauter au menu',async()=>{
 const page=await app.ouvrir(doc(films),{etat:etat()});
 await cas(page,async()=>{
  await page.click('[data-a="films"]');await page.focus('.grid .poster');
  for(let i=0;i<9;i++)await page.keyboard.press('ArrowDown');
  for(let i=8;i>=0;i--){await page.keyboard.press('ArrowUp');assert.equal(await focus(page),'open-'+idTV(films[i*6]))}
 })
});
test('OK maintenu sur un profil ne lance pas le premier film',async()=>{
 const affiche=films.map(f=>({...f,backdrop:'a'.repeat(64)+'.jpg'}));
 const page=await app.ouvrir(doc(affiche),{etat:null});
 await cas(page,async()=>{
  await page.keyboard.down('Enter');
  for(let i=0;i<4;i++)await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.equal(await page.isVisible('.player'),false);
  assert.equal(await page.isVisible('.hero'),true)
 })
});
test('série ouverte depuis un acteur : Retour ramène à l’écran de départ',async()=>{
 const page=await app.ouvrir(doc([...films,...serie,...autre]),{etat:etat()});
 await cas(page,async()=>{
  await page.click('.rail [data-a="show-'+idTV(serie[0])+'"]');
  await page.click('.epMore');
  await page.click('[data-a="open-'+idTV(serie[0])+'"]');
  await page.click('.filmPanel .personTile');
  await page.click('.works [data-a="show-'+idTV(autre[0])+'"]');
  assert.equal(await page.textContent('.epHeading h1'),'Autre Série');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>page),'home')
 })
});
test('Actualiser : une nouvelle vidéo ne prend pas l’identité d’une ancienne',async()=>{
 const lien=n=>'http://'+box+':52424/library/'+n+'.mkv';
 const depuisLien=u=>crypto.createHash('sha256').update(u).digest('hex').slice(0,24);
 // A occupait le lien 1. Après un redémarrage, A est au lien 2 et B prend le lien 1.
 const a=video('A',{url:lien(1),id:depuisLien(lien(1))});
 const page=await app.ouvrir(doc([a]),{etat:etat({seen:{[idTV(a)]:true}})});
 await cas(page,async()=>{
  await simulerService(page,[{name:'B.mkv',size:5,url:lien(1)},{name:'A.mkv',size:a.size,url:lien(2)}]);
  await page.evaluate(()=>PoloSync());
  await Promise.all([page.waitForNavigation(),page.click('#videos')]);
  await page.waitForFunction(()=>window.POLOFLIX_MEDIA&&document.querySelector('#setup').hidden);
  const v=await videosTV(page),A=v.find(x=>x.file==='A.mkv'),B=v.find(x=>x.file==='B.mkv');
  assert.equal(A.id,idTV(a),'A garde son historique');
  assert.notEqual(B.id,A.id);
  const ajouts=page.locator('.rail[aria-label="Ajouts récents"] .poster');
  assert.deepEqual(await ajouts.evaluateAll(nodes=>nodes.map(el=>el.dataset.a)),['open-'+B.id])
 })
});
test('fichier de l’application introuvable : le message ne parle pas d’espace libre',async()=>{
 const page=await app.ouvrir(doc(films),{etat:etat(),avant:p=>p.route('**/cinema.js',r=>r.abort())});
 await cas(page,async()=>{
  await page.waitForFunction(()=>!/^Ouverture|^Confirme/.test(document.querySelector('#message').textContent));
  assert.doesNotMatch(await page.textContent('#message'),/espace libre/)
 })
});
test('le bilan d’une actualisation n’est pas remplacé par celui de la mise à jour',async()=>{
 const page=await app.ouvrir(doc(films),{etat:etat()});
 await cas(page,async()=>{
  await page.goto(app.base+'run.html?controle=nouveau');
  await page.waitForFunction(()=>document.querySelector('#toast').textContent==='Mise à jour appliquée.');
  await simulerService(page,films);
  await page.evaluate(()=>PoloSync());
  await Promise.all([page.waitForNavigation(),page.click('#videos')]);
  await page.waitForFunction(()=>document.querySelector('#toast').textContent);
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#toast'),/60 vidéos/)
 })
});
// Le service est prêt avant l'ouverture : la recherche du lancement le trouve.
const auLancement=entrees=>async page=>{page.appels=[];await simulerService(page,entrees)};
const entree=v=>({name:v.name,size:v.size,url:v.url});
const lienDe=n=>'http://'+box+':52424/library/'+n+'.mkv';
test('lancement : une nouvelle série est ajoutée seule, rien n’est retiré',async()=>{
 const a=video('A',{size:11}),absent=video('Absent',{size:12});
 const nouveaux=[1,2].map(n=>({name:'IT Welcome to Derry S01E0'+n+'.mkv',size:20+n,url:lienDe('derry'+n)}));
 const page=await app.ouvrir(doc([a,absent]),{etat:etat(),avant:auLancement([entree(a),...nouveaux])});
 await cas(page,async()=>{
  await page.evaluate(()=>{window.memePage=true});
  await page.waitForFunction(()=>/2 nouvelles vidéos · IT Welcome to Derry/.test(document.querySelector('#toast').textContent));
  assert.equal(await page.evaluate(()=>window.memePage),true,'aucun rechargement');
  assert.ok(page.appels.includes('/serveur/'+box+':52424,'+box),'adresse des vidéos du catalogue essayée en premier');
  const recents=page.locator('.rail[aria-label="Ajouts récents"] .serie');
  assert.equal(await recents.count(),1);
  assert.match(await recents.innerText(),/2 épisodes ajoutés/);
  assert.notEqual(await focus(page),'','la sélection est conservée');
  await page.click('.rail .serie');
  assert.equal(await page.textContent('.epHeading h1'),'IT Welcome to Derry');
  await page.reload();
  await page.waitForFunction(()=>window.POLOFLIX_MEDIA&&document.querySelector('#setup').hidden);
  assert.deepEqual((await videosTV(page)).map(v=>v.file).sort(),['A.mkv','Absent.mkv',...nouveaux.map(n=>n.name)].sort())
 })
});
test('lancement : un fichier renommé garde son historique et ne crée pas de doublon',async()=>{
 const v=episode('Ancien nom',1,1,{size:777});
 const page=await app.ouvrir(doc([v]),{etat:etat({seen:{[idTV(v)]:5}}),avant:auLancement([{name:'Nouveau nom S01E01.mkv',size:777,url:lienDe('x')}])});
 await cas(page,async()=>{
  await page.waitForFunction(()=>films[0].serial==='Nouveau nom');
  assert.equal(await page.evaluate(()=>films.length),1);
  assert.equal(await page.evaluate(()=>films[0].id),idTV(v));
  assert.equal(await page.evaluate(()=>available[films[0].id]),lienDe('x'))
  assert.equal(await page.locator('.rail[aria-label="Ajouts récents"]').count(),0)
 })
});
test('lancement : l’ajout pendant une fiche ouverte attend sa fermeture',async()=>{
 const a=video('A',{size:11});
 const page=await app.ouvrir(doc([a]),{etat:etat(),avant:auLancement([entree(a),{name:'B.mkv',size:5,url:lienDe('b')}])});
 await cas(page,async()=>{
  await page.click('[data-a="open-'+idTV(a)+'"]');
  await page.waitForFunction(()=>films.length===2);
  assert.ok(await page.isVisible('.filmPanel'));
  await page.keyboard.press('Escape');
  assert.equal(await focus(page),'open-'+idTV(a));
  assert.ok(await page.isVisible('.rail [aria-label="B"]'))
 })
});
test('lancement : un échec reste discret et s’explique dans « Ma Freebox »',async()=>{
 const a=video('A',{size:11});
 const page=await app.ouvrir(doc([a]),{etat:etat(),avant:async p=>{p.panne='mediacoupe';await auLancement([])(p)}});
 await cas(page,async()=>{
  await page.waitForFunction(()=>{PoloSync();return /UPnP AV/.test(document.querySelector('#message').textContent)});
  assert.equal(await page.textContent('#toast'),'');
  assert.equal((await videosTV(page)).length,1);
  page.panne='';
  await page.unroute(/^http:\/\/127\.0\.0\.1:1855[03]\//);
  await simulerService(page,[entree(a)]);
  await Promise.all([page.waitForNavigation(),page.click('#videos')])
 })
});
test('Actualiser : un fichier renommé sur le même lien garde son historique',async()=>{
 const url=lienDe('fixe'),v=episode('Ancien nom',1,1,{size:777,url,id:crypto.createHash('sha256').update(url).digest('hex').slice(0,24)});
 const page=await app.ouvrir(doc([v]),{etat:etat(),avant:auLancement([{name:'Nouveau nom S01E01.mkv',size:777,url}])});
 await cas(page,async()=>{
  await page.waitForFunction(()=>films[0].serial==='Nouveau nom');
  assert.deepEqual(await page.evaluate(()=>films.map(f=>f.id)),[idTV(v)])
 })
});
test('lancement : logo animé pendant la recherche, puis annonce qui reste lisible',async()=>{
 const a=video('A',{size:11});
 const page=await app.ouvrir(doc([a]),{etat:etat(),avant:async p=>{
  await auLancement([entree(a),{name:'B.mkv',size:5,url:lienDe('b')}])(p);
  await p.route(/1855[03]\/dossier/,async r=>{await new Promise(ok=>p.suite=ok);await r.fallback()})
 }});
 await cas(page,async()=>{
  const anime=()=>page.evaluate(()=>getComputedStyle(document.querySelector('.brand'),':after').animationName);
  await page.waitForSelector('#top.working');
  assert.equal(await anime(),'logoGratte');
  async function verifierLogo(){
   const {fixe,anime,fond}=await page.evaluate(()=>{
    const logo=document.querySelector('.brand'),pose=getComputedStyle(logo,':after');
    const taille=s=>[s.width,s.height,s.transform];
    return {fixe:taille(getComputedStyle(logo.querySelector('img'))),anime:taille(pose),fond:pose.backgroundSize}
   });
   assert.deepEqual(anime,fixe,'le personnage garde la même taille sans zoom');
   assert.equal(fond,'500% 125%','cinq poses sans le bandeau du bas')
  }
  await verifierLogo();
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await anime(),'none');
  await verifierLogo();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.click('[data-a="films"]');assert.equal(await anime(),'logoGratte','continue sur un autre écran');
  while(!page.suite)await page.waitForTimeout(50);
  if(process.env.CAPTURE)for(let i=0;i<4;i++){await page.screenshot({path:process.env.CAPTURE+i+'.png',clip:{x:60,y:0,width:480,height:130}});await page.waitForTimeout(170)}
  page.suite();
  await page.waitForSelector('#toast.show');
  if(process.env.CAPTURE){await page.waitForTimeout(300);await page.screenshot({path:process.env.CAPTURE+'fin.png'})}
  await page.waitForTimeout(4000);
  assert.equal(await page.isVisible('#toast.show'),true);
  // Le logo continue pendant la recherche des fiches, puis s'arrête.
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.brand'),':after').animationName==='none');
 })
});
test('annonce pendant une lecture : montrée à la fermeture',async()=>{
 const page=await app.ouvrir(doc(films),{etat:etat()});
 await cas(page,async()=>{
  await page.evaluate(()=>{play(films[0]);announce('Du nouveau')});
  assert.equal(await page.textContent('#toast'),'');
  await page.evaluate(()=>closeBox());
  assert.equal(await page.textContent('#toast'),'Du nouveau')
 })
});
