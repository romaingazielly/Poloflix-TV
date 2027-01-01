'use strict';
// Tri et filtres des pages Films et Séries, épisodes absents ou annoncés, rayon « Prochainement », bilan du profil.
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,episode,doc,etat,idTV}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const jour=ecart=>new Date(Date.now()+ecart*864e5).toISOString().slice(0,10);
const annee=new Date().getFullYear();
// Quatre films aux années, notes, durées et dates d'ajout différentes.
const films=[video('Alpha',{year:2001,rating:6,min:120,genres:['Drame'],cast:'Anne Un, Paul Deux',director:'Jean Réal'}),
 video('Bravo',{year:1995,rating:9,min:90,genres:['Drame','Comédie'],cast:'Anne Un',director:'Jean Réal',addedOnTV:Date.now()-864e5}),
 video('Charlie',{year:2015,rating:7,min:150,genres:['Action']}),
 video('Delta',{year:1988,rating:8,min:100,genres:['Action'],addedOnTV:Date.now()-3*864e5})];
const [alpha,bravo,charlie,delta]=films.map(idTV);
const serie=[1,2,4].map(n=>episode('Ma Série',1,n,{year:2020,genres:['Drame']}));
const vieille=[1,2].map(n=>episode('Vieille Série',1,n,{year:1999,rating:9.5}));
const cas=(nom,options,fn)=>test(nom,async()=>{
 const page=await app.ouvrir(doc(options.videos||films),{etat:etat(options.profil),avant:options.avant});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const grille=page=>page.$$eval('.grid .poster',list=>list.map(b=>b.getAttribute('aria-label').split(' · ')[0]));
const focus=page=>page.evaluate(()=>document.activeElement.dataset.a);
const choisir=async(page,bouton,libelle)=>{
 await page.click('.entry [data-a="'+bouton+'"]');
 await page.click('.languageOpt:has-text("'+libelle+'")')
};

cas('films : tri gardé par le profil, « Non vus » et décennie se combinent avec le genre',{profil:{seen:{[bravo]:Date.now()}}},async page=>{
 await page.click('[data-a="films"]');
 assert.deepEqual(await grille(page),['Alpha','Bravo','Charlie','Delta']);
 assert.equal((await page.innerText('.entry [data-a="sort"]')).trim(),'Tri : Ordre du catalogue');
 // La première sélection de la page reste le filtre des genres.
 assert.equal(await focus(page),'genre-0');
 // À la télécommande : haut vers le tri, OK, bas jusqu'à « Mieux notés », OK.
 await page.keyboard.press('ArrowUp');
 assert.equal(await focus(page),'sort');
 await page.keyboard.press('Enter');
 assert.equal(await page.getAttribute('.languageOpt.selected','data-a'),'sortpick-0');
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 assert.deepEqual(await grille(page),['Bravo','Delta','Charlie','Alpha']);
 assert.equal(await focus(page),'sort');
 assert.equal((await page.innerText('.entry [data-a="sort"]')).trim(),'Tri : Mieux notés');
 for(const [libelle,ordre] of [['Ajouts récents',['Bravo','Delta','Alpha','Charlie']],['Année, du plus récent',['Charlie','Alpha','Bravo','Delta']],['Année, du plus ancien',['Delta','Bravo','Alpha','Charlie']],
  ['Durée, du plus court',['Bravo','Delta','Alpha','Charlie']],['Durée, du plus long',['Charlie','Alpha','Delta','Bravo']],['Titre, de A à Z',['Alpha','Bravo','Charlie','Delta']]]){
  await choisir(page,'sort',libelle);
  assert.deepEqual(await grille(page),ordre,libelle)
 }
 await choisir(page,'sort','Mieux notés');
 // Le tri survit au redémarrage, pas les filtres.
 await page.reload();await page.waitForSelector('[data-a="films"]');await page.click('[data-a="films"]');
 assert.deepEqual(await grille(page),['Bravo','Delta','Charlie','Alpha']);
 await page.click('.entry [data-a="unseen"]');
 assert.deepEqual(await grille(page),['Delta','Charlie','Alpha']);
 assert.equal(await page.getAttribute('.entry [data-a="unseen"]','aria-pressed'),'true');
 assert.equal(await focus(page),'unseen');
 // Genre, décennie et « Non vus » ensemble.
 await page.click('.genreFilters .chip:has-text("Action")');
 assert.deepEqual(await grille(page),['Delta','Charlie']);
 await choisir(page,'decades','Années 1980');
 assert.deepEqual(await grille(page),['Delta']);
 assert.equal((await page.innerText('.entry [data-a="decades"]')).trim(),'Années 1980');
 await choisir(page,'decades','Années 1990');
 assert.equal(await page.locator('.grid .poster').count(),0);
 assert.equal(await page.innerText('.page .empty'),'Aucun titre ne correspond à ces filtres.');
 await page.click('.entry [data-a="unseen"]');await page.click('.genreFilters .chip:has-text("Tous les genres")');
 assert.deepEqual(await grille(page),['Bravo']);
 await choisir(page,'decades','Toutes les années');
 assert.deepEqual(await grille(page),['Bravo','Delta','Charlie','Alpha'])
});

cas('séries : tri par note ou par ajout, « Non terminées »',{videos:[...serie,...vieille],
 profil:{seen:Object.fromEntries(vieille.map(v=>[idTV(v),Date.now()]))}},async page=>{
 await page.click('[data-a="series"]');
 assert.deepEqual(await grille(page),['Ma Série','Vieille Série']);
 await choisir(page,'sort','Mieux notées');
 assert.deepEqual(await grille(page),['Vieille Série','Ma Série']);
 await choisir(page,'sort','Année, du plus récent');
 assert.deepEqual(await grille(page),['Ma Série','Vieille Série']);
 await page.click('.entry [data-a="unseen"]');
 assert.deepEqual(await grille(page),['Ma Série']);
 assert.equal((await page.innerText('.entry [data-a="unseen"]')).trim(),'Non terminées')
});

// Fiche de la série gardée par la TV : cinq épisodes dans la saison 1, un sixième annoncé dans la saison 2.
const fiche=page=>page.evaluate(async([hier,bientot,plusTard])=>{
 const db=await new Promise((ok,ko)=>{const q=indexedDB.open('poloflix-collection-4',1);q.onsuccess=()=>ok(q.result);q.onerror=ko});
 const entree=(n,date)=>({name:'Titre '+n,story:'Résumé '+n,date,rating:8,image:'https://static.tvmaze.com/'+n+'.jpg'});
 await new Promise((ok,ko)=>{
  const tx=db.transaction('local','readwrite');
  tx.objectStore('local').put({stamp:Date.now(),french:false,sheet:{imdb:'',story:'',art:'',backdrop:'',genres:[],people:[]},
   entries:{'1-1':entree(1,'2020-02-01'),'1-2':entree(2,'2020-02-08'),'1-3':entree(3,hier),'1-4':entree(4,hier),'1-5':entree(5,bientot),'2-1':entree(6,plusTard),'3-1':entree(7,plusTard)}},'episodes:Ma Série');
  tx.oncomplete=ok;tx.onerror=ko
 });
 db.close()
},[jour(-1),jour(3),jour(30)]);

cas('série : épisodes absents grisés à leur place, épisodes annoncés, saison suivante',{videos:serie,avant:fiche},async page=>{
 await page.click('[data-a="series"]');await page.click('.grid .poster');await page.click('.epMore');
 await page.waitForSelector('.epAbsent');
 const lignes=await page.$$eval('.epScroll li',list=>list.map(li=>(li.classList.contains('epAbsent')?'absent ':'')+li.querySelector('.epName strong').textContent+' | '+(li.querySelector('.epAway')||{textContent:''}).textContent));
 assert.equal(lignes.length,5);
 assert.deepEqual(lignes.slice(0,4),['Titre 1 | ','Titre 2 | ','absent Titre 3 | Pas sur la Freebox','Titre 4 | ']);
 assert.match(lignes[4],/^absent Titre 5 \| Prochainement · \d/);
 assert.match(await page.innerText('.epList h2'),/3 épisodes · 1 absent · 1 à venir/);
 // La saison suivante est annoncée, pas la saison 3.
 assert.deepEqual(await page.$$eval('.seasonChoice',list=>list.map(b=>b.innerText.replace(/\s+/g,' ').trim())),['Saison 1 3','Saison 2 Absente']);
 // Un épisode à venir ne montre pas son image ; un épisode absent ne se lit pas.
 assert.equal(await page.locator('.epAbsent').nth(1).locator('img').count(),0);
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
 assert.equal(await focus(page),'absent-1-3');
 await page.keyboard.press('Enter');
 assert.equal(await page.innerText('#toast'),'Cet épisode n’est pas sur la Freebox');
 assert.equal(await page.evaluate(()=>mode),'');
 await page.keyboard.press('ArrowDown');
 assert.equal(await focus(page),'episode-'+idTV(serie[2]));
 // Saison 2 : un seul épisode, annoncé.
 await page.click('[data-a="season-2"]');
 assert.equal(await page.locator('.epScroll li').count(),1);
 await page.keyboard.press('Enter');
 assert.equal(await page.innerText('#toast'),'Cet épisode n’est pas encore sorti')
});

cas('accueil : « Prochainement » pour une série suivie, rien pour une série jamais ouverte',{videos:[...serie,...vieille],
 profil:{seen:{[idTV(serie[0])]:Date.now()}},avant:fiche},async page=>{
 await page.waitForSelector('.rail[aria-label="Prochainement"]');
 const cartes=await page.$$eval('.rail[aria-label="Prochainement"] .poster',list=>list.map(b=>b.getAttribute('aria-label')));
 assert.equal(cartes.length,1);
 assert.match(cartes[0],/^Ma Série · S1 E5 · \S+/);
 // OK ouvre la série.
 await page.click('.rail[aria-label="Prochainement"] .poster');
 assert.equal(await page.innerText('.epHeading h1'),'Ma Série')
});
cas('accueil : pas de rayon « Prochainement » sans série suivie',{videos:[...serie,...vieille],avant:fiche},async page=>{
 await page.waitForSelector('header .nav');
 await page.waitForTimeout(500);
 assert.equal(await page.locator('.rail[aria-label="Prochainement"]').count(),0)
});

const cetteAnnee=new Date(annee,0,2,12).getTime(),anDernier=new Date(annee-1,5,15).getTime();
cas('bilan du profil : temps, genres, visages, puis rétrospective d’une année',{videos:[...films,...serie],profil:{
 seen:{[alpha]:cetteAnnee,[bravo]:anDernier,[charlie]:cetteAnnee,[idTV(serie[0])]:cetteAnnee},elsewhere:{[charlie]:true},
 resume:{[delta]:{t:600,d:6000,stamp:cetteAnnee}}}},async page=>{
 await page.click('[data-a="list"]');
 await page.click('.entry [data-a="bilan"]');
 await page.waitForSelector('.bilanPanel');
 assert.equal(await page.innerText('.manageHead h1'),'Bilan de Ana');
 const tuiles=()=>page.$$eval('.bilanTile',list=>list.map(x=>x.innerText.replace(/\s+/g,' ').trim()));
 // Alpha (2 h), Bravo (1 h 30), un épisode (1 h 40) et dix minutes de Delta. Charlie, vu ailleurs, ne compte pas.
 assert.deepEqual(await tuiles(),['5 h 20 devant Poloflix','2 films vus','1 épisode vu','1 série suivie']);
 assert.deepEqual(await page.$$eval('.bilanBars',list=>list[0]&&Array.from(list[0].querySelectorAll('li')).map(li=>li.querySelector('span').textContent+' '+li.querySelector('b').textContent)),['Drame 5 h 10','Comédie 1 h 30']);
 assert.deepEqual(await page.$$eval('.bilanNames li',list=>list.map(li=>li.innerText.replace(/\s+/g,' ').trim())),['Anne Un 2 titres']);
 assert.match(await page.innerText('.bilanFacts'),/Film le plus long Alpha 2 h[\s\S]*Film le mieux noté Bravo ★ 9[\s\S]*Derrière la caméra Jean Réal 2 titres/);
 assert.deepEqual(await page.$$eval('.bilanYears .chip',list=>list.map(x=>x.textContent.trim())),['Depuis toujours',String(annee),String(annee-1)]);
 // À la télécommande : droite jusqu'à l'année, OK.
 await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
 assert.equal(await focus(page),'bilanyear-'+annee);
 await page.keyboard.press('Enter');
 assert.equal(await page.innerText('.manageHead h1'),'Rétrospective '+annee+' de Ana');
 assert.deepEqual(await tuiles(),['3 h 50 devant Poloflix','1 film vu','1 épisode vu','1 série suivie']);
 assert.equal(await page.locator('.bilanCols div').count(),12);
 assert.match(await page.getAttribute('.bilanCols','aria-label'),/^janvier : 3 h 40, février : 0 min/);
 assert.match(await page.innerText('.bilanFacts'),/Premier titre de l’année/);
 assert.equal(await focus(page),'bilanyear-'+annee);
 await page.click('[data-a="bilanyear-'+(annee-1)+'"]');
 assert.deepEqual(await tuiles(),['1 h 30 devant Poloflix','1 film vu','0 épisode vu','0 série suivie']);
 await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>mode),'');
 assert.equal(await focus(page),'bilan')
});
cas('bilan vide : un message, pas de chiffres',{},async page=>{
 await page.click('[data-a="list"]');await page.click('.entry [data-a="bilan"]');
 assert.match(await page.innerText('.bilanBody'),/Aucun film ni épisode terminé pour ce profil/);
 assert.equal(await page.locator('.bilanTile').count(),0)
});
