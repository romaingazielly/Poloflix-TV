'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,doc,etat,idTV}=require('./outils');

let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const ouvert={'access-control-allow-origin':'*'};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const annee=new Date().getFullYear();
const sortie=(id,title,extra)=>({id,title,original_title:title,release_date:annee+'-01-15',overview:'Résumé de '+title+'.',vote_average:7.26,
 genre_ids:[878,18],poster_path:'/affiche'+id+'.jpg',backdrop_path:'/fond'+id+'.jpg',...extra});
const sorties=[sortie(101,'Film Nouveau'),sortie(102,'Déjà Là',{original_title:'Already Here'}),sortie(103,'Sans Affiche',{poster_path:null}),sortie(104,'Film Caché')];
const fiche={runtime:132,production_countries:[{iso_3166_1:'FR'}],original_language:'fr',overview:'',
 credits:{crew:[{id:5,name:'Jeanne Réal',job:'Director',profile_path:'/jr.jpg'},{id:6,name:'Eva Plume',job:'Screenplay'}],
  cast:[{id:7,name:'Anne Un',character:'Léa',profile_path:'/au.jpg'},{id:8,name:'Paul Deux',character:'Tom'}]}};
// Répond à la place de TMDB et note les adresses demandées.
const tmdb=(appels=[],liste=sorties)=>async page=>{
 await page.evaluate(()=>localStorage.setItem('poloflix.tmdb','a'.repeat(32)));
 await page.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://api.themoviedb.org/**',r=>{
  const url=new URL(r.request().url());appels.push(url.pathname+url.search);
  if(url.pathname==='/3/discover/movie')return r.fulfill({headers:ouvert,json:{results:liste}});
  if(/^\/3\/movie\/\d+$/.test(url.pathname))return r.fulfill({headers:ouvert,json:fiche});
  if(/^\/3\/person\/\d+$/.test(url.pathname))return r.fulfill({headers:ouvert,json:{biography:'Anne Un est une actrice.',birthday:'1980-02-03'}});
  return r.fulfill({status:404,headers:ouvert,json:{}})
 })
};
const local=video('Already Here',{year:annee}),cache=video('Film Caché',{year:annee}),ancien=video('Film Nouveau',{year:1950});
const films=[local,cache,ancien,...Array.from({length:6},(_,i)=>video('Autre '+i,{cast:i?'':'Anne Un'}))];
const cas=(nom,options,fn)=>test(nom,async()=>{
 const page=await app.ouvrir(doc(films),{etat:etat({hide:[idTV(cache)]}),avant:options.avant});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const rayon=page=>page.locator('.rail[aria-label="Nouveautés"]');
const focus=page=>page.evaluate(()=>document.activeElement.dataset.a);
const attendreRayon=page=>page.waitForSelector('.rail[aria-label="Nouveautés"] [data-a="new-101"]');

const appels=[];
cas('accueil : les sorties populaires, et le film déjà sur la Freebox avec sa propre fiche',{avant:tmdb(appels)},async page=>{
 await attendreRayon(page);
 const cartes=await rayon(page).locator('button').evaluateAll(list=>list.map(b=>b.dataset.a));
 // 103 n'a pas d'affiche, 104 est masqué pour ce profil, l'homonyme de 1950 n'est pas le même film.
 assert.deepEqual(cartes,['new-101','open-'+idTV(local)]);
 assert.match(await rayon(page).locator('[data-a="new-101"]').getAttribute('aria-label'),/Film Nouveau · Pas sur la Freebox/);
 assert.match(await page.locator('.railNote').innerText(),/TMDB/);
 const demandes=appels.filter(u=>u.startsWith('/3/discover/movie'));
 assert.equal(demandes.length,1);
 assert.match(demandes[0],/sort_by=popularity\.desc.*region=FR.*release_date\.gte=\d{4}-\d\d-\d\d.*language=fr-FR/);
 assert.ok(demandes.every(u=>!/192\.168|\.mkv|Ana|Autre|Already/.test(u)),'la demande des nouveautés ne dit rien du catalogue ni du profil');
 assert.ok(appels.every(u=>!/192\.168|\.mkv|Ana/.test(u)));
 // Après un redémarrage, la liste vient de la mémoire de la TV, dès le premier affichage.
 await page.reload();await page.waitForSelector('[data-a="films"]');
 assert.equal(await rayon(page).locator('[data-a="new-101"]').count(),1);
 assert.equal(appels.filter(u=>u.startsWith('/3/discover/movie')).length,1)
});
cas('fiche d’une nouveauté : lecture grisée, équipe et durée',{avant:tmdb()},async page=>{
 await attendreRayon(page);
 await page.focus('[data-a="new-101"]');
 await page.keyboard.press('Enter');
 assert.equal(await focus(page),'play');
 const lecture=page.locator('.filmPanel [data-a="play"]');
 assert.equal(await lecture.getAttribute('aria-disabled'),'true');
 assert.equal(await page.innerText('.absentNote'),'Pas sur la Freebox');
 assert.equal(await page.locator('.filmPanel .actions button').count(),1,'ni liste, ni J’aime, ni masquage');
 assert.match(await page.innerText('.filmType'),/nouveauté/i);
 assert.match(await page.innerText('.plot'),/Résumé de Film Nouveau/);
 await page.waitForSelector('.personTile[data-who="Jeanne Réal"]');
 assert.match(await page.innerText('.filmMeta'),/7,3 \/ 10[\s\S]*2 h 12[\s\S]*Science-fiction/);
 assert.match(await page.innerText('.specs'),/Pays\s+France[\s\S]*Note TMDB\s+7,3 \/ 10/);
 // OK sur le bouton grisé : un message, aucune lecture.
 await page.keyboard.press('Enter');
 assert.match(await page.textContent('#toast'),/n’est pas sur la Freebox/);
 assert.equal(await page.evaluate(()=>mode),'detail');
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('poloflix.08.tv')).users[0].resume),{});
 // Une personne de l'équipe : sa fiche, ses titres de la collection, puis retour.
 await page.keyboard.press('ArrowDown');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.who),'Jeanne Réal');
 await page.locator('.personTile[data-who="Anne Un"]').click();
 await page.waitForFunction(()=>/actrice/.test(document.querySelector('#bio').textContent));
 assert.equal(await page.locator('.works .work').count(),1);
 await page.click('[data-a="returnfilm"]');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.who),'Anne Un');
 await page.keyboard.press('Escape');
 assert.equal(await focus(page),'new-101','retour sur la carte du rayon')
});
cas('touche Lecture sur une nouveauté : un message, pas de lecture',{avant:tmdb()},async page=>{
 await attendreRayon(page);
 await page.focus('[data-a="new-101"]');
 await page.evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{keyCode:415,bubbles:true})));
 assert.match(await page.textContent('#toast'),/n’est pas sur la Freebox/);
 assert.equal(await page.evaluate(()=>mode),'')
});
const sansCle=[];
cas('sans clé TMDB : ni rayon ni demande',{avant:async page=>{await tmdb(sansCle)(page);await page.evaluate(()=>localStorage.removeItem('poloflix.tmdb'))}},async page=>{
 await page.waitForTimeout(300);
 assert.equal(await rayon(page).count(),0);
 assert.deepEqual(sansCle,[])
});
cas('TMDB ne répond pas : l’accueil reste entier',{avant:async page=>{
 await page.evaluate(()=>localStorage.setItem('poloflix.tmdb','a'.repeat(32)));
 await page.route('https://api.themoviedb.org/**',r=>r.fulfill({status:500,headers:ouvert,json:{}}))
}},async page=>{
 await page.waitForTimeout(300);
 assert.equal(await rayon(page).count(),0);
 assert.ok(await page.locator('.rail').count()>0)
});
