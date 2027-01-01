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
 assert.doesNotMatch(await page.locator('.railNote').innerText(),/TMDB|·\s*$/);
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
 assert.deepEqual(await page.locator('.rail').evaluateAll(l=>l.slice(0,3).map(e=>e.getAttribute('aria-label'))),['Nouveautés','Reprendre la lecture','Ma liste']);
 assert.deepEqual(await cartes(page),['new-110','new-111']);
 assert.equal(await page.innerText('.railNote'),'Sorties cinéma pour Ana');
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

const touchesCinema=async(page,...keys)=>{for(const key of keys)await page.keyboard.press(key)};
const favoris=Array.from({length:20},(_,i)=>sortie(300+i,'Rire '+i,{genre_ids:[35],original_language:'en'}));
const surprises=Array.from({length:10},(_,i)=>sortie(400+i,'Exploit '+i,{genre_ids:[28],original_language:'fr'}));
const aime=video('Sport',{genres:['Action'],backdrop:'f'.repeat(64)+'.jpg'});
const contresens=etat({genres:['Comédie'],like:[idTV(aime)],resume:{[idTV(aime)]:{d:3600,t:420,stamp:Date.now()}},cinema:{languages:['Français']}});
cas('priorité absolue aux genres cochés, même contre les goûts déduits, la langue et la popularité',{
 films:[aime],etat:contresens,avant:tmdb([],[...surprises,...favoris.slice(0,10)])
},async page=>{
 await page.waitForSelector('[data-a="new-300"]');
 const ids=await cartes(page);
 assert.deepEqual(ids.slice(0,10),favoris.slice(0,10).map(f=>'new-'+f.id));
 assert.ok(ids.slice(10).every(id=>id.startsWith('new-4')));
 await page.focus('.hero button');
 await page.keyboard.press('ArrowDown');
 assert.equal(await focus(page),'new-300');
 await page.keyboard.press('ArrowDown');
 assert.ok(await page.evaluate(()=>!!document.activeElement.closest('.watchRow')))
});
const plusieursPages=async page=>{
 await tmdb()(page);
 await page.route('https://api.themoviedb.org/3/discover/movie?*',r=>{
  const page2=new URL(r.request().url()).searchParams.get('page')==='2';
  return r.fulfill({headers:ouvert,json:{total_pages:2,results:page2?favoris:surprises}})
 })
};
for(const [discovery,count] of [['first',20],['only',20],['more',15]]){
 cas('découvertes '+discovery+' avec vingt films dans les genres du profil',{
  etat:etat({genres:['Comédie'],cinema:{discovery}}),avant:plusieursPages
 },async page=>{
  await page.waitForSelector('[data-a="new-300"]');
  const ids=await cartes(page);
  assert.equal(ids.length,20);
  assert.equal(ids.filter(id=>id.startsWith('new-3')).length,count);
  assert.ok(ids.slice(count).every(id=>id.startsWith('new-4')))
 })
}
const cine=etat({genres:['Comédie'],cinema:{languages:['Français'],excluded:['Horreur'],minimum:7,discovery:'only'}});
const scenarios=[action,...[
 [201,'Anglais','en',7.9,[35]],[202,'Français','fr',7,[35]],[203,'Trop bas','fr',6.9,[35]],
 [204,'Sans avis','fr',0,[35]],[205,'Comédie horrifique','fr',9,[35,27]]
].map(([id,title,original_language,vote_average,genre_ids])=>sortie(id,title,{original_language,vote_average,genre_ids}))];
const appelsCinema=[];
cas('exclusions et note minimale strictes, langue originale prioritaire, profil et cache indépendants',{
 etat:cine,avant:tmdb(appelsCinema,scenarios)
},async page=>{
 await page.waitForSelector('[data-a="new-202"]');
 assert.deepEqual(await cartes(page),['new-202','new-201']);
 await page.reload();await page.waitForSelector('[data-a="new-202"]');
 assert.deepEqual(await cartes(page),['new-202','new-201']);
 await page.click('[data-a="profiles"]');await page.click('[data-a="user-1"]');
 assert.deepEqual(await cartes(page),scenarios.map(x=>'new-'+x.id));
 assert.equal(await page.innerText('.railNote'),'Sorties populaires en France');
 const demandes=appelsCinema.filter(u=>u.includes('/discover/movie'));
 assert.equal(demandes.length,1);
 assert.doesNotMatch(demandes[0],/with_genres|without_genres|original_language|vote_average|Ana|Horreur|Com.die/)
});
cas('sans clé, le film local le mieux classé respecte le profil et précède la reprise',{
 films:[aime,...scenarios.slice(1).map(x=>video(x.title,{year:annee,genres:x.id===205?['Comédie','Horreur']:['Comédie'],rating:x.vote_average,language:x.original_language}))],
 etat:etat({...cine.users[0],resume:{[idTV(aime)]:{d:4000,t:200,stamp:Date.now()}}}),avant:sansTmdb
},async page=>{
 await page.waitForSelector('[data-a="releasetmdb"]');
 assert.deepEqual(await cartes(page),['open-'+idTV(video('Français')),'open-'+idTV(video('Anglais'))]);
 assert.deepEqual(await page.locator('.rail').evaluateAll(l=>l.slice(0,2).map(e=>e.getAttribute('aria-label'))),['Nouveautés','Reprendre la lecture'])
});
cas('une sélection vide explique les critères et permet de les assouplir sans effacer les genres',{
 etat:etat({genres:['Comédie'],cinema:{excluded:['Comédie','Action']}}),avant:tmdb([],[action,comedie])
},async page=>{
 await page.waitForSelector('[data-a="cinemaprefs"]');
 assert.match(await page.innerText('.releaseStatus'),/Aucun film/);
 await page.click('[data-a="cinemaprefs"]');
 await page.click('[data-a="cinemareset"]');await page.click('[data-a="cinemasave"]');
 assert.deepEqual(await cartes(page),['new-110','new-111']);
 assert.deepEqual(await page.evaluate(()=>user.genres),['Comédie'])
});
const optionsCinema=async page=>{
 await page.click('[data-a="profiles"]');await page.click('#overlay [data-a="prefs"]');
 await touchesCinema(page,'ArrowUp','Enter');
 assert.equal(await focus(page),'cinematab-0')
};
cas('télécommande : régler les quatre critères, sauvegarder et retrouver les choix au redémarrage',{
 etat:etat({genres:['Comédie']}),avant:tmdb([],scenarios)
},async page=>{
 await page.waitForSelector('[data-a="new-202"]');
 await optionsCinema(page);
 await touchesCinema(page,'ArrowRight','ArrowDown','Enter','ArrowLeft');
 assert.equal(await focus(page),'cinematab-0');
 await touchesCinema(page,'ArrowDown','ArrowDown','ArrowRight');
 const index=await page.locator('.cinemaChoice').evaluateAll(l=>l.findIndex(el=>el.textContent==='Horreur'));
 for(let i=0;i<Math.floor(index/3);i++)await page.keyboard.press('ArrowDown');
 for(let i=0;i<index%3;i++)await page.keyboard.press('ArrowRight');
 assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Horreur');
 await page.keyboard.press('Enter');
 for(let i=0;i<=index%3;i++)await page.keyboard.press('ArrowLeft');
 await touchesCinema(page,'ArrowDown','ArrowRight','Enter','ArrowLeft','ArrowDown','ArrowRight','ArrowDown','ArrowRight','Enter','ArrowDown','ArrowDown');
 assert.equal(await focus(page),'cinemasave');
 await page.keyboard.press('Enter');
 assert.deepEqual(await cartes(page),['new-202','new-201']);
 await page.reload();await page.waitForSelector('[data-a="new-202"]');
 assert.deepEqual(await page.evaluate(()=>user.cinema),cine.users[0].cinema);
 assert.deepEqual(await page.evaluate(()=>user.languages),['Automatique','Désactivés']);
 assert.deepEqual(await cartes(page),['new-202','new-201'])
});
cas('Retour annule les réglages cinéma et préserve le brouillon de préférences du profil',{etat:cine},async page=>{
 await optionsCinema(page);
 await page.click('[data-a="cinemareset"]');await page.keyboard.press('Escape');
 assert.equal(await focus(page),'cinemaprefs');
 await page.click('[data-a="save"]');
 assert.deepEqual(await page.evaluate(()=>user.cinema),cine.users[0].cinema)
});

cas('sans clé, les sorties cinéma restent activables même si les critères écartent tous les films locaux',{
 films:[local],etat:cine,avant:sansTmdb
},async page=>{
 await page.waitForSelector('.releaseStatus [data-a="cinemaprefs"]');
 await page.focus('.releaseStatus [data-a="cinemaprefs"]');
 await page.keyboard.press('ArrowRight');
 assert.equal(await focus(page),'releasetmdb');
 await page.keyboard.press('Enter');
 assert.ok(await page.isVisible('#tmdb'));
 assert.deepEqual(page.demandes,[])
});

cas('une ancienne liste acquiert les langues originales sans attendre le lendemain',{
 etat:etat({cinema:{languages:['Français']}}),avant:tmdb([],scenarios.slice(1,3))
},async page=>{
 await page.waitForSelector('[data-a="new-202"]');
 await page.evaluate(async()=>{
  const saved=await PoloRecord('nouveautes');
  for(const film of saved.films)delete film.originalLanguage;
  await PoloRecord('nouveautes',saved)
 });
 // Les scripts du catalogue peuvent arriver après le chargement de la page.
 await Promise.all([
  page.waitForResponse(r=>r.url().includes('/discover/movie?')&&r.ok()),
  page.reload()
 ]);
 await page.waitForSelector('.rail[aria-label="Nouveautés"] > [data-a="new-202"]:first-child');
 assert.deepEqual(await cartes(page),['new-202','new-201'])
});
cas('une fiche locale et la sortie associée contribuent toutes les deux aux exclusions',{
 films:[video('Gag',{year:annee,genres:['Policier']}),video('Course',{year:annee,genres:['Drame']})],
 etat:etat({cinema:{excluded:['Crime','Action']}}),avant:tmdb([],[comedie,action,sorties[0]])
},async page=>{
 await page.waitForSelector('[data-a="new-101"]');
 assert.deepEqual(await cartes(page),['new-101'])
});
cas('sans genres cochés, une personnalité préférée départage les sorties même en mode strict',{
 films:[video('Gag',{year:annee,cast:'Anne Un',genres:['Comédie']})],
 etat:etat({people:['Anne Un'],cinema:{discovery:'only'}}),avant:tmdb([],[action,comedie])
},async page=>{
 await page.waitForSelector('[data-a="new-111"]');
 assert.deepEqual(await cartes(page),['open-'+idTV(video('Gag')),'new-111'])
});
cas('les genres modifiés dans le panneau cinéma sont aussi ceux du profil',{
 etat:etat({cinema:{excluded:42,minimum:'invalide',languages:[null,'Klingon'],discovery:'ancienne'}}),
 avant:tmdb([],[action,comedie])
},async page=>{
 await page.waitForSelector('[data-a="new-111"]');
 assert.deepEqual(await page.evaluate(()=>user.cinema),{excluded:[],minimum:0,languages:[],discovery:'first'});
 await optionsCinema(page);
 await page.click('[data-a="cinematab-1"]');
 await page.click('.cinemaChoice:has-text("Comédie")');
 await page.click('[data-a="cinemasave"]');
 assert.deepEqual(await cartes(page),['new-110','new-111']);
 await page.click('[data-a="profiles"]');await page.click('#overlay [data-a="prefs"]');
 assert.deepEqual(await page.locator('.tastePanel .chip.on').allTextContents(),['Comédie'])
});
