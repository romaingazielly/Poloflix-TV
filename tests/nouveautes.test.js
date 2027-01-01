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
 const page=await app.ouvrir(doc(options.films||films),{etat:options.etat||etat({hide:[idTV(cache)]}),avant:options.avant});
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
 assert.match(await page.innerText('.filmMeta'),/7,3 \/ 10[\s\S]*2h12[\s\S]*Science-fiction/);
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
const sansTmdb=async page=>{
 page.demandes=[];
 await tmdb(page.demandes)(page);
 await page.evaluate(()=>localStorage.removeItem('poloflix.tmdb'))
};
const cartes=page=>rayon(page).locator('button').evaluateAll(list=>list.map(b=>b.dataset.a));
cas('sans clé : seuls les films récents de la Freebox et l’activation à la télécommande',{avant:sansTmdb},async page=>{
 await page.waitForSelector('[data-a="releasetmdb"]');
 assert.deepEqual(await cartes(page),['open-'+idTV(local)]);
 assert.match(await page.innerText('.railNote'),/Sur la Freebox/);
 assert.deepEqual(page.demandes,[]);
 await rayon(page).locator('button').first().focus();
 await page.keyboard.press('ArrowUp');
 assert.equal(await focus(page),'releasetmdb');
 await page.keyboard.press('Enter');
 assert.ok(await page.isVisible('#tmdb'));
 await page.keyboard.press('Escape');
 assert.equal(await focus(page),'releasetmdb')
});
cas('sans film récent : activation depuis l’accueil et affichage immédiat',{films:[ancien],avant:async page=>{
 await sansTmdb(page);
 await page.route('https://api.themoviedb.org/3/configuration?*',r=>r.fulfill({headers:ouvert,json:{}}))
}},async page=>{
 await page.click('[data-a="releasetmdb"]');
 await page.fill('#tmdb','b'.repeat(32));
 await page.keyboard.press('Enter');await page.keyboard.press('Enter');
 await attendreRayon(page);
 assert.equal(await page.locator('.releaseAction,.releaseStatus').count(),0);
 assert.equal(await page.evaluate(()=>mode),'');
 assert.ok(await focus(page))
});
cas('TMDB indisponible : la Freebox reste utilisable et Réessayer relance la demande',{avant:async page=>{
 await tmdb()(page);
 await page.route('https://api.themoviedb.org/3/discover/movie?*',r=>r.fulfill({status:500,headers:ouvert,json:{}}),{times:1})
}},async page=>{
 await page.waitForSelector('[data-a="retryreleases"]');
 assert.deepEqual(await cartes(page),['open-'+idTV(local)]);
 await page.click('[data-a="retryreleases"]');await attendreRayon(page);
 assert.equal(await page.locator('.releaseAction').count(),0)
});
cas('une clé refusée peut être remplacée directement depuis l’accueil',{avant:async page=>{
 await tmdb()(page);
 await page.route('https://api.themoviedb.org/3/discover/movie?*',r=>r.fulfill({status:401,headers:ouvert,json:{}}))
}},async page=>{
 await page.waitForSelector('[data-a="releasetmdb"]');
 assert.match(await page.innerText('.railNote'),/refusée/);
 await page.click('[data-a="releasetmdb"]');
 assert.ok(await page.isVisible('#tmdb'))
});

const comedie=sortie(110,'Gag',{genre_ids:[35]}),action=sortie(111,'Course',{genre_ids:[28]});
const profils=etat({genres:['Comédie'],list:[idTV(ancien)],resume:{[idTV(local)]:{d:3600,t:15,stamp:Date.now()}}});
profils.users[1].genres=['Action'];
const requetes=[];
cas('un seul cache et un ordre différent dès le changement de profil',{etat:profils,avant:tmdb(requetes,[action,comedie])},async page=>{
 await page.waitForSelector('[data-a="new-110"]');
 assert.deepEqual(await page.locator('.rail').evaluateAll(l=>l.slice(0,3).map(e=>e.getAttribute('aria-label'))),['Reprendre la lecture','Nouveautés','Ma liste']);
 assert.deepEqual(await cartes(page),['new-110','new-111']);
 assert.match(await page.innerText('.railNote'),/pour Ana/);
 await page.click('[data-a="profiles"]');await page.click('[data-a="user-1"]');
 assert.deepEqual(await cartes(page),['new-111','new-110']);
 assert.match(await page.innerText('.railNote'),/pour Bob/);
 await page.reload();await page.waitForSelector('[data-a="new-111"]');
 assert.deepEqual(await cartes(page),['new-111','new-110']);
 await page.click('[data-a="profiles"]');await page.click('[data-a="user-2"]');
 assert.match(await page.innerText('.railNote'),/populaires/);
 assert.deepEqual(await cartes(page),['new-111','new-110']);
 const liste=requetes.filter(u=>u.includes('/discover/movie'));
 assert.equal(liste.length,1);
 assert.doesNotMatch(liste[0],/Ana|Bob|genres|Com.die|Action|Already|192\.168/)
});
const reference=video('La seule comédie',{genres:['Comédie']});
for(const [motif,signal] of [['un film aimé',{like:[idTV(reference)]}],['un film vu',{seen:{[idTV(reference)]:Date.now()}}],['ma liste',{list:[idTV(reference)]}]]){
 cas('sans genre choisi, '+motif+' suffit à personnaliser les sorties',{
  films:[reference],etat:etat(signal),avant:tmdb([],[action,comedie])
 },async page=>{
  await page.waitForSelector('[data-a="new-110"]');
  assert.deepEqual(await cartes(page),['new-110','new-111'])
 })
}
cas('un genre absent de la Freebox peut être choisi dans les préférences',{etat:etat(),avant:tmdb([],[action,comedie])},async page=>{
 await page.waitForSelector('[data-a="new-110"]');
 await page.click('[data-a="profiles"]');await page.click('#overlay [data-a="prefs"]');
 await page.click('.tastePanel .chip:has-text("Comédie")');
 await page.click('[data-a="save"]');
 assert.deepEqual(await cartes(page),['new-110','new-111'])
});
cas('recherche sur plusieurs pages, doublons, panne partielle et limite de 20 films',{
 etat:etat({genres:['Comédie'],seen:{[idTV(local)]:true},hideSeen:true}),avant:async page=>{
  await tmdb()(page);
  await page.route('https://api.themoviedb.org/3/discover/movie?*',r=>{
   const n=Number(new URL(r.request().url()).searchParams.get('page')||1);
   const debut=[sorties[1],...Array.from({length:19},(_,i)=>sortie(200+i,'Course '+i,{genre_ids:[28]}))];
   return r.fulfill({status:n===3?500:200,headers:ouvert,json:{total_pages:8,results:n===1?debut:[comedie,comedie,action]}})
  })
 }
},async page=>{
 await page.waitForSelector('[data-a="new-110"]');
 const l=await cartes(page);
 assert.equal(l.length,20);assert.equal(new Set(l).size,20);
 assert.equal(l[0],'new-110');
 assert.ok(!l.includes('open-'+idTV(local))&&!l.includes('new-102'))
});

cas('sans clé, le classement local dépend du profil et de l’année du film', {
 films:[ancien,video('Gags',{year:annee-1,genres:['Comédie']}),video('Course',{year:annee,genres:['Action']}),video('Futur',{year:annee+1})],
 etat:profils,avant:sansTmdb
},async page=>{
 await page.waitForSelector('[data-a="releasetmdb"]');
 const noms=()=>rayon(page).locator('button').evaluateAll(l=>l.map(b=>b.getAttribute('aria-label')));
 assert.deepEqual(await noms(),['Gags','Course']);
 await page.click('[data-a="profiles"]');await page.click('[data-a="user-1"]');
 assert.deepEqual(await noms(),['Course','Gags']);
 assert.deepEqual(page.demandes,[])
});
const dateSortie=jours=>new Date(Date.now()-jours*864e5).toISOString().slice(0,10);
cas('à genres identiques, une sortie de la semaine remonte devant un film du mois dernier',{
 etat:etat({genres:['Comédie']}),avant:tmdb([],[
  {...comedie,release_date:dateSortie(40)},sortie(115,'Rires',{genre_ids:[35],release_date:dateSortie(1)})])
},async page=>{
 await page.waitForSelector('[data-a="new-115"]');
 assert.deepEqual(await cartes(page),['new-115','new-110'])
});
