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
 await page.route('http://127.0.0.1:18550/**',r=>{
  const chemin=new URL(r.request().url()).pathname;
  const corps=chemin==='/etat'?{version:'0.9.1'}:chemin==='/serveur'?{ip:box}:chemin.startsWith('/dossier/')?{xml:soap}:{};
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
  assert.notEqual(B.id,A.id)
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
