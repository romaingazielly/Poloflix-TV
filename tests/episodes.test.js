'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,episode,doc,etat,idTV}=require('./outils');

let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const serie=[1,2,3].map(e=>episode('Ma Série',1,e,{year:2020,story:'Résumé de la série.'}));
const fiche=(id,name,annee)=>({score:1,show:{id,name,premiered:annee+'-01-01'}});
const ep=(n,extra)=>({season:1,number:n,name:'Titre '+n,airdate:'2020-02-0'+n,rating:{average:8.1},
 summary:'<p>Résumé <b>'+n+'</b> &lt;img src=x&gt;</p>',image:{medium:'https://static.tvmaze.com/'+n+'.jpg'},...extra});
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
// Répond à la place de TVmaze et note les adresses demandées.
const tvmaze=(shows,episodes,appels=[])=>async page=>{
 await page.route('https://static.tvmaze.com/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://api.tvmaze.com/**',r=>{
  const url=r.request().url();appels.push(url);
  const m=url.match(/shows\/(\d+)\/episodes/);
  return r.fulfill({headers:{'access-control-allow-origin':'*'},json:m?episodes[m[1]]||[]:shows})
 })
};
const cas=(nom,options,fn)=>test(nom,async()=>{
 const page=await app.ouvrir(doc(options.videos||serie),{etat:etat(options.profil),avant:options.avant});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const ouvrir=async page=>{await page.click('[data-a="series"]');await page.click('.grid .poster')};
const texte=(page,n)=>page.locator('.epPlay').nth(n).innerText();

const appels=[];
cas('série : image, titre, date, note et résumé de chaque épisode',{avant:tvmaze([fiche(7,'Ma Serie',2020)],{7:[1,2,3].map(n=>ep(n))},appels)},async page=>{
 await ouvrir(page);
 await page.keyboard.press('ArrowDown');
 await page.waitForSelector('.epThumb .still');
 assert.equal(await page.locator('.still').count(),3);
 assert.match(await texte(page,1),/Titre 2[\s\S]*Épisode 2 · 2 févr\. 2020 · ★ 8,1[\s\S]*Résumé 2 <img src=x>/);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.a),'episode-'+idTV(serie[1]),'la sélection ne bouge pas');
 // Deuxième ouverture après redémarrage : tout vient de la mémoire de la TV.
 const avant=appels.length;
 await page.reload();await page.waitForSelector('[data-a="series"]');
 await ouvrir(page);await page.waitForSelector('.still');
 assert.equal(appels.length,avant);
 assert.ok(appels.every(u=>!/192\.168|\.mkv|Ana/.test(u)))
});
cas('fiche d’un épisode : son résumé, puis celui de la série plus bas',{avant:tvmaze([fiche(7,'Ma Série',2020)],{7:[1,2,3].map(n=>ep(n))})},async page=>{
 await ouvrir(page);await page.waitForSelector('.still');
 await page.locator('.epInfo').first().click();
 assert.match(await page.innerText('.plot'),/Résumé 1/);
 assert.match(await page.textContent('.filmType'),/Titre 1/);
 assert.match(await page.innerText('.specs'),/Résumé de la série/)
});
cas('homonyme d’une autre année : la bonne série est choisie',{avant:tvmaze([fiche(1,'Ma Série',1978),fiche(2,'Ma Série',2020)],{1:[1,2,3].map(n=>ep(n,{name:'Ancien'})),2:[1,2,3].map(n=>ep(n))})},async page=>{
 await ouvrir(page);await page.waitForSelector('.still');
 assert.match(await texte(page,0),/Titre 1/)
});
cas('série non reconnue ou numérotée autrement : aucun aperçu',{avant:tvmaze([fiche(1,'Autre chose',1990),fiche(2,'Ma Série',2020)],{1:[1,2,3].map(n=>ep(n)),2:[ep(1,{season:4})]})},async page=>{
 await ouvrir(page);await page.waitForTimeout(400);
 assert.equal(await page.locator('.still').count(),0);
 assert.match(await texte(page,0),/Épisode 1/)
});
cas('sans Internet : la liste reste utilisable, reprise comprise',{profil:{resume:{[idTV(serie[1])]:{t:600,d:2400,stamp:1}},seen:{[idTV(serie[0])]:1}}},async page=>{
 await ouvrir(page);
 assert.match(await texte(page,0),/Vu/);
 assert.match(await texte(page,1),/Reprendre à 10:00/);
 assert.equal(await page.locator('.epBar b').getAttribute('style'),'width:25%')
});
const doublons=[serie[0],{...episode('Ma Série',1,1,{year:2020}),id:'f'.repeat(24),name:'Ma Série S1E1 VO.mkv'}];
cas('deux fichiers du même épisode gardent leur nom',{videos:doublons,avant:tvmaze([fiche(7,'Ma Série',2020)],{7:[ep(1)]})},async page=>{
 await ouvrir(page);await page.waitForSelector('.still');
 assert.match(await texte(page,0)+await texte(page,1),/VO\.mkv/)
});
