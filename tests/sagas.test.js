'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,doc,etat,idTV}=require('./outils');

let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const ouvert={'access-control-allow-origin':'*'};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const futur=new Date().getFullYear()+2;
const partie=(id,title,annee)=>({id,title,original_title:title,release_date:annee+'-05-01',overview:'Résumé de '+title+'.',vote_average:7,genre_ids:[12],poster_path:'/p'+id+'.jpg',backdrop_path:'/f'+id+'.jpg'});
// Ce que TMDB connaît : trois sagas et un film seul. « Inconnu » n'y est pas.
const connus=[partie(1,'Dunes 1',2001),partie(2,'Dunes 2',2003),partie(3,'Dunes 3',2005),partie(4,'Dunes 4',futur),partie(21,'Solo 1',2010),partie(22,'Solo 2',2012),partie(50,'Film Seul',2015)];
const collections={10:{id:10,name:'Les Dunes - Saga',overview:'Quatre films dans le désert.',poster_path:'/saga10.jpg',backdrop_path:'/fond10.jpg',parts:[connus[2],connus[0],connus[3],connus[1]]},
 20:{id:20,name:'Solo Collection',overview:'',poster_path:null,backdrop_path:null,parts:[connus[4],connus[5]]}};
const sagaDe=id=>id<10?10:id<30?20:0;
// Répond à la place de TMDB et note les adresses demandées.
const tmdb=(appels=[])=>async page=>{
 await page.evaluate(()=>localStorage.setItem('poloflix.tmdb','a'.repeat(32)));
 await page.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://api.themoviedb.org/**',r=>{
  const url=new URL(r.request().url()),json=x=>r.fulfill({headers:ouvert,json:x});
  appels.push(url.pathname+url.search);
  if(url.pathname==='/3/search/movie')return json({results:connus.filter(x=>x.title===url.searchParams.get('query'))});
  const film=url.pathname.match(/^\/3\/movie\/(\d+)$/),saga=url.pathname.match(/^\/3\/collection\/(\d+)$/);
  if(film){
   const c=collections[sagaDe(Number(film[1]))];
   return json({runtime:120,belongs_to_collection:c?{id:c.id,name:c.name}:null,credits:{cast:[],crew:[]}})
  }
  if(saga&&collections[saga[1]])return json(collections[saga[1]]);
  return r.fulfill({status:404,headers:ouvert,json:{}})
 })
};
const d1=video('Dunes 1',{year:2001}),d3=video('Dunes 3',{year:2005}),solo=video('Solo 1',{year:2010}),seul=video('Film Seul',{year:2015}),inconnu=video('Inconnu',{year:1999});
const films=[d1,d3,solo,seul,inconnu,video('Dunes 2',{year:1950}),...Array.from({length:4},(_,i)=>video('Autre '+i))];
const cas=(nom,options,fn)=>test(nom,async()=>{
 const page=await app.ouvrir(doc(films),{etat:etat(options.profil),avant:options.avant});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const focus=page=>page.evaluate(()=>document.activeElement.dataset.a);
const etatPage=page=>page.evaluate(()=>mode);
const rayon=page=>page.locator('.rail[aria-label="Sagas"]');
const attendre=page=>page.waitForSelector('.rail[aria-label="Sagas"] [data-a="saga-10"]');
const cartes=page=>page.locator('.sagaPanel .work').evaluateAll(list=>list.map(b=>b.dataset.a+(b.classList.contains('absent')?' absent':'')));

const appels=[];
cas('accueil : une carte par saga dont deux films au moins sont sur la Freebox',{avant:tmdb(appels)},async page=>{
 await attendre(page);
 // « Solo » n'a qu'un film sur la Freebox. « Dunes 2 » de 1950 n'est pas celui de la saga.
 assert.deepEqual(await rayon(page).locator('button').evaluateAll(list=>list.map(b=>b.dataset.a)),['saga-10']);
 assert.equal(await rayon(page).locator('button').getAttribute('aria-label'),'Saga Les Dunes · 2 films sur 4');
 assert.ok(appels.every(u=>!/192\.168|\.mkv|Ana|api_key=(?!a{32})/.test(u)),'seuls les titres partent chez TMDB');
 assert.equal(appels.filter(u=>u.startsWith('/3/collection/10')).length,1);
 // Après un redémarrage, tout vient de la mémoire de la TV, dès le premier affichage.
 await page.waitForFunction(()=>!sagaScan);
 const avant=appels.filter(u=>!u.startsWith('/3/discover')).length;
 await page.reload();await page.waitForSelector('[data-a="films"]');
 assert.equal(await rayon(page).locator('[data-a="saga-10"]').count(),1);
 await page.waitForFunction(()=>!sagaScan);
 assert.equal(appels.filter(u=>!u.startsWith('/3/discover')).length,avant)
});
cas('vue saga : films dans l’ordre, absents grisés, retour à chaque étape',{avant:tmdb()},async page=>{
 await attendre(page);
 await page.focus('[data-a="saga-10"]');
 await page.keyboard.press('Enter');
 assert.equal(await etatPage(page),'saga');
 assert.equal(await focus(page),'start-'+idTV(d1));
 assert.match(await page.innerText('.sagaPanel .primary'),/Lecture · Dunes 1/);
 assert.match(await page.innerText('.sagaPanel .filmType'),/saga · 4 films · 2 sur la freebox/i);
 assert.equal(await page.innerText('.sagaPanel h1'),'Les Dunes');
 // Une page entière, sans fenêtre ni croix : seul « Retour », en haut à gauche, comme sur une fiche.
 assert.deepEqual(await page.evaluate(()=>{const r=document.querySelector('.sagaPanel').getBoundingClientRect();return [r.left,r.top,r.width===innerWidth,r.height===innerHeight]}),[0,0,true,true]);
 assert.equal(await page.locator('#overlay .box, #overlay .close:not(.filmBack)').count(),0);
 assert.equal((await page.innerText('.sagaPanel .filmBack')).trim(),'Retour');
 assert.deepEqual(await cartes(page),['sagafilm-'+idTV(d1),'sagapart-2 absent','sagafilm-'+idTV(d3),'sagapart-4 absent']);
 assert.match(await page.innerText('[data-a="sagapart-2"]'),/Dunes 2[\s\S]*2003 · Pas sur la Freebox/);
 assert.match(await page.innerText('[data-a="sagapart-4"]'),/À venir/);
 // Un film absent : fiche avec lecture grisée, puis retour sur sa carte.
 await page.keyboard.press('ArrowDown');
 assert.equal(await focus(page),'sagafilm-'+idTV(d1));
 await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
 assert.equal(await etatPage(page),'detail');
 assert.equal(await page.locator('.filmPanel [data-a="play"]').getAttribute('aria-disabled'),'true');
 assert.match(await page.innerText('.filmType'),/film · saga les dunes/i);
 await page.keyboard.press('Escape');
 assert.equal(await etatPage(page),'saga');
 assert.equal(await focus(page),'sagapart-2');
 // Un film de la Freebox : sa fiche habituelle, puis retour sur sa carte.
 await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
 assert.equal(await page.innerText('#filmTitle'),'Dunes 3');
 assert.equal(await page.locator('.filmPanel [data-a="play"]').getAttribute('aria-disabled'),null);
 // Son bouton « Saga » ramène à la vue, comme Retour.
 await page.click('.filmPanel [data-a="filmsaga"]');
 assert.equal(await focus(page),'sagafilm-'+idTV(d3));
 await page.keyboard.press('Escape');
 assert.equal(await etatPage(page),'');
 assert.equal(await focus(page),'saga-10')
});
cas('fiche d’un film : bouton « Saga », même avec un seul film sur la Freebox',{avant:tmdb()},async page=>{
 await attendre(page);
 await page.click('[data-a="films"]');
 await page.click('.grid [data-a="open-'+idTV(solo)+'"]');
 await page.waitForSelector('.filmPanel [data-a="filmsaga"]');
 assert.match(await page.innerText('.filmPanel [data-a="filmsaga"]'),/Saga Solo/);
 // À la télécommande : bas depuis « Lecture », puis OK.
 assert.equal(await focus(page),'play');
 await page.keyboard.press('ArrowDown');
 assert.equal(await focus(page),'filmsaga');
 await page.keyboard.press('ArrowUp');
 assert.equal(await focus(page),'play');
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 assert.equal(await focus(page),'sagafilm-'+idTV(solo));
 assert.deepEqual(await cartes(page),['sagafilm-'+idTV(solo),'sagapart-22 absent']);
 await page.keyboard.press('Escape');
 assert.equal(await etatPage(page),'detail');
 assert.equal(await focus(page),'filmsaga');
 await page.keyboard.press('Escape');
 assert.equal(await etatPage(page),'');
 // Un film sans saga n'a pas de bouton.
 await page.click('.grid [data-a="open-'+idTV(seul)+'"]');
 await page.waitForTimeout(200);
 assert.equal(await page.locator('.filmPanel [data-a="filmsaga"]').count(),0)
});
cas('saga commencée : le film suivant est proposé, la touche Lecture le lance',{avant:tmdb(),profil:{seen:{[idTV(d1)]:Date.now()}}},async page=>{
 await attendre(page);
 await page.focus('[data-a="saga-10"]');
 await page.keyboard.press('Enter');
 assert.match(await page.innerText('.sagaPanel .primary'),/Lecture · Dunes 3/);
 assert.match(await page.innerText('[data-a="sagafilm-'+idTV(d1)+'"]'),/2001 · Vu/);
 await page.keyboard.press('Escape');
 await page.evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{keyCode:415,bubbles:true,cancelable:true})));
 assert.equal(await etatPage(page),'video');
 assert.equal(await page.evaluate(()=>active.title),'Dunes 3');
 await page.keyboard.press('Escape');
 assert.equal(await focus(page),'saga-10')
});
cas('film masqué pour le profil : il ne compte pas dans la saga',{avant:tmdb(),profil:{hide:[idTV(d3)]}},async page=>{
 await page.waitForFunction(()=>sagas.size===2&&!sagaScan);
 assert.equal(await rayon(page).count(),0);
 await page.click('[data-a="films"]');
 await page.click('.grid [data-a="open-'+idTV(d1)+'"]');
 await page.click('.filmPanel [data-a="filmsaga"]');
 assert.deepEqual(await cartes(page),['sagafilm-'+idTV(d1),'sagapart-2 absent','sagapart-4 absent'])
});
const sansCle=[];
cas('sans clé TMDB : ni rayon ni demande',{avant:async page=>{await tmdb(sansCle)(page);await page.evaluate(()=>localStorage.removeItem('poloflix.tmdb'))}},async page=>{
 await page.waitForTimeout(300);
 assert.equal(await rayon(page).count(),0);
 assert.deepEqual(sansCle,[])
});
