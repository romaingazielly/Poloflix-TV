'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {demarrer,video,episode,doc,etat,idTV,racine,box}=require('./outils');

let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const films=Array.from({length:120},(_,i)=>video('Film '+String(i).padStart(3,'0'),{genres:[i%2?'Comédie':'Drame'],cast:i%10?'':'Jeanne Exemple'}));
const serie=[1,2].flatMap(s=>[1,2,3].map(e=>episode('Ma Série',s,e,{cast:'Jeanne Exemple'})));
const catalogue=doc([...films,...serie]);
const OK='Enter',HAUT='ArrowUp',BAS='ArrowDown',GAUCHE='ArrowLeft',DROITE='ArrowRight',RETOUR='Escape';
const focus=page=>page.evaluate(()=>document.activeElement.dataset.a||document.activeElement.id);
const memoire=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('poloflix.08.tv')));
const touches=async(page,...liste)=>{for(const t of liste)await page.keyboard.press(t)};
// Chaque test se termine sans erreur JavaScript dans la page.
const cas=(nom,options,fn)=>test(nom,async()=>{
 const page=await app.ouvrir(options.catalogue||catalogue,{etat:etat(),...options});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});

test('le code reste lisible par les anciennes TV (ES2018)',()=>{
 const acorn=require('acorn');
 const fichiers=['service.js','service091.js','service093.js','service094.js','mkv098.js','mkv099.js','applis01.js','bandes01.js',...fs.readdirSync(path.join(racine,'app')).filter(f=>f.endsWith('.js')).map(f=>'app/'+f)];
 for(const f of fichiers)assert.doesNotThrow(()=>acorn.parse(fs.readFileSync(path.join(racine,f),'utf8'),{ecmaVersion:2018}),f)
});
test('le numéro de version est le même partout',()=>{
 const lire=f=>fs.readFileSync(path.join(racine,f),'utf8'),v=JSON.parse(lire('package.json')).version;
 assert.ok(lire('app/run.html').includes('<title>Poloflix '+v+'</title>'));
 assert.ok(lire('app/collection.js').includes("window.POLO_VERSION='"+v+"'"))
});

cas('premier lancement : choisir un profil à la télécommande',{etat:null},async page=>{
 assert.equal(await focus(page),'user-0');
 await touches(page,DROITE,OK);
 assert.equal((await memoire(page)).who,1);
 assert.equal(await page.isVisible('.rail'),true)
});
cas('sans catalogue, l’écran d’import s’affiche',{avant:page=>page.evaluate(()=>new Promise(ok=>{
 const q=indexedDB.open('poloflix-collection-4',1);
 q.onsuccess=()=>{const tx=q.result.transaction('local','readwrite');tx.objectStore('local').clear();tx.oncomplete=()=>{q.result.close();ok()}}
}))},async page=>{assert.equal(await focus(page),'importer')});
cas('Films : descendre jusqu’au dernier titre, puis remonter',{},async page=>{
 await page.click('[data-a="films"]');
 await page.focus('.grid .poster');
 for(let i=0;i<19;i++)await touches(page,BAS);
 await touches(page,DROITE,DROITE,DROITE,DROITE,DROITE);
 assert.equal(await focus(page),'open-'+idTV(films[119]));
 assert.equal(await page.locator('.grid .poster').count(),120);
 for(let i=0;i<19;i++)await touches(page,HAUT);
 assert.equal(await focus(page),'open-'+idTV(films[5]))
});
cas('fiche : ajouter à la liste, puis revenir sur le même titre',{},async page=>{
 await page.click('[data-a="films"]');
 await page.focus('.grid .poster');
 for(let i=0;i<14;i++)await touches(page,BAS);
 const id=idTV(films[84]);
 assert.equal(await focus(page),'open-'+id);
 await touches(page,OK);
 assert.equal(await focus(page),'play');
 await touches(page,DROITE,OK);
 assert.deepEqual((await memoire(page)).users[0].list,[id]);
 await touches(page,RETOUR);
 assert.equal(await focus(page),'open-'+id);
 assert.equal(await page.evaluate(()=>{const r=document.activeElement.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}),true)
});
cas('masquer un film, puis le réafficher',{},async page=>{
 const id=idTV(films[0]);
 await page.click('[data-a="films"]');
 await page.click('.grid [data-a="open-'+id+'"]');
 await page.click('[data-a="hide"]');
 assert.equal(await page.locator('[data-a="open-'+id+'"]').count(),0);
 await page.click('[data-a="list"]');
 await page.click('[data-a="hidden"]');
 await page.click('[data-a="restore-'+id+'"]');
 await touches(page,RETOUR);
 await page.click('[data-a="films"]');
 assert.equal(await page.locator('[data-a="open-'+id+'"]').count(),1)
});
cas('masquer les films vus',{etat:etat({seen:{[idTV(films[0])]:true}})},async page=>{
 const vu='.grid [data-a="open-'+idTV(films[0])+'"]';
 await page.click('[data-a="films"]');
 assert.equal(await page.locator(vu).count(),1);
 await page.click('[data-a="profiles"]');await page.click('[data-a="prefs"]');
 await page.click('.prefTab:has-text("Affichage et lecture")');await page.click('.prefChoice:has-text("Masquer les films vus")');await page.click('[data-a="save"]');
 await page.click('[data-a="films"]');
 assert.equal(await page.locator(vu).count(),0)
});
cas('recherche par titre, sans accent, et par acteur',{},async page=>{
 await page.click('[data-a="search"]');
 await page.fill('#query','ma serie');
 assert.equal(await page.locator('.grid .poster').count(),1);
 await page.fill('#query','JEANNE');
 assert.equal(await page.locator('.grid .poster').count(),13);
 await page.fill('#query','introuvable');
 assert.equal(await page.locator('.grid .poster').count(),0);
 await page.fill('#query','film 119');
 await touches(page,OK);
 assert.equal(await focus(page),'open-'+idTV(films[119]))
});
cas('filtrer les films par genre',{},async page=>{
 await page.click('[data-a="films"]');
 await page.click('.chip:has-text("Comédie")');
 assert.equal(await page.getAttribute('.grid .poster','data-a'),'open-'+idTV(films[1]))
});
cas('série : épisodes, saisons et retour',{},async page=>{
 await page.click('[data-a="series"]');
 await touches(page,OK);
 assert.equal(await focus(page),'start-'+idTV(serie[0]));
 await touches(page,BAS,BAS);
 assert.equal(await focus(page),'episode-'+idTV(serie[0]));
 await touches(page,GAUCHE,BAS,DROITE);
 assert.equal(await focus(page),'episode-'+idTV(serie[3]));
 await touches(page,RETOUR);
 assert.equal(await focus(page),'show-'+idTV(serie[0]))
});
cas('changer de profil change la liste',{etat:etat({list:[idTV(films[7])]})},async page=>{
 const titre='.grid [data-a="open-'+idTV(films[7])+'"]';
 await page.click('[data-a="list"]');
 assert.equal(await page.locator(titre).count(),1);
 await page.click('[data-a="profiles"]');await page.click('[data-a="user-1"]');
 await page.click('[data-a="list"]');
 assert.equal(await page.locator(titre).count(),0)
});
cas('le genre préféré passe en tête de la sélection',{etat:etat({genres:['Comédie']})},async page=>{
 const titres=await page.locator('section:has(h2:text("Sélection pour Ana")) .poster').evaluateAll(l=>l.map(x=>x.getAttribute('aria-label')));
 assert.equal(titres.length,12);
 for(const t of titres)assert.equal(Number(t.slice(-3))%2,1,t)
});
cas('ouvrir et fermer le lecteur',{},async page=>{
 await page.click('[data-a="films"]');
 await touches(page,BAS,OK,OK);
 await page.waitForSelector('.player');
 await touches(page,RETOUR);
 assert.equal(await page.isVisible('.player'),false);
 assert.match(await focus(page),/^open-/)
});
cas('série loin dans la grille : Retour retrouve sa place',{catalogue:doc(Array.from({length:90},(_,i)=>episode('Série '+String(i).padStart(2,'0'),1,1)))},async page=>{
 await page.click('[data-a="series"]');
 for(let i=0;i<13;i++)await touches(page,BAS);
 const avant=await focus(page);
 await touches(page,OK);
 assert.match(await focus(page),/^start-/);
 await touches(page,RETOUR);
 assert.equal(await focus(page),avant);
 assert.equal(await page.evaluate(()=>{const r=document.activeElement.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}),true)
});
async function portraitSansNom(page,selecteur){
 const image=page.locator(selecteur);
 await image.evaluate(i=>i.decode());
 assert.equal(await image.getAttribute('src'),'logo.webp');
 assert.equal(await image.getAttribute('alt'),'');
 assert.ok(await image.evaluate(i=>{
  const style=getComputedStyle(i),r=i.getBoundingClientRect();
  return style.objectFit==='cover'&&style.objectPosition==='50% 0%'&&r.height>0&&r.height/r.width<=.81
 }),selecteur+' doit couper le bandeau sous le personnage')
}
test('logo sans nom au démarrage, y compris depuis les anciennes tuiles',async()=>{
 const page=await app.navigateur.newPage();
 try{
  await page.route('**/demarrage.js',r=>r.abort());
  for(const fichier of ['start','index','tv09','tv091']){
   await page.goto(app.base+fichier+'.html');
   await portraitSansNom(page,'h1 img');
   assert.equal(await page.textContent('h1'),'')
  }
 }finally{await page.close()}
});
cas('logo sans nom au choix du profil et dans l’en-tête',{etat:null},async page=>{
 await portraitSansNom(page,'.pickerBrand');
 await touches(page,OK);
 await portraitSansNom(page,'.brand img');
 assert.equal(await page.textContent('.brand'),'')
});
