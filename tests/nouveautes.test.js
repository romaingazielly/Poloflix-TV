'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,doc,etat,idTV,attendreImagesWeb}=require('./outils');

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
// Plateformes en France : Netflix, sa variante avec publicité et Canal+, en abonnement.
// Prime Video, Disney+, la location et l'achat (Canal VOD, Amazon Video…) ne sont pas proposés. Une offre américaine ne compte pas.
const offre=(provider_id,provider_name)=>({provider_id,provider_name,logo_path:'/logo'+provider_id+'.jpg'});
const plateformes={results:{US:{flatrate:[offre(119,'Amazon Prime Video')]},
 FR:{link:'https://www.themoviedb.org/movie/101/watch',rent:[offre(9999,'Vidéo Club'),offre(2,'Apple TV Store'),offre(58,'Canal VOD'),offre(10,'Amazon Video')],
  buy:[offre(2,'Apple TV Store'),offre(10,'Amazon Video')],flatrate:[offre(337,'Disney Plus'),offre(8,'Netflix'),offre(1796,'Netflix Standard with Ads'),offre(119,'Amazon Prime Video'),offre(381,'Canal+')]}}};
// film : la sortie qui a ces plateformes.
const tmdb=(appels=[],liste=sorties,offres=null,film=101)=>async page=>{
 await page.evaluate(()=>localStorage.setItem('poloflix.tmdb','a'.repeat(32)));
 await page.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://api.themoviedb.org/**',r=>{
  const url=new URL(r.request().url());appels.push(url.pathname+url.search);
  if(url.pathname==='/3/discover/movie')return r.fulfill({headers:ouvert,json:{results:liste}});
  if(offres&&url.pathname==='/3/movie/'+film+'/watch/providers')return r.fulfill({headers:ouvert,json:offres});
  if(/^\/3\/movie\/\d+$/.test(url.pathname))return r.fulfill({headers:ouvert,json:offres&&url.pathname.endsWith('/'+film)?{...fiche,'watch/providers':offres}:fiche});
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
 await page.focus('.rail [data-a="new-101"]');
 await page.keyboard.press('Enter');
 assert.equal(await focus(page),'play');
 const lecture=page.locator('.filmPanel [data-a="play"]');
 assert.equal(await lecture.getAttribute('aria-disabled'),'true');
 assert.equal(await page.innerText('.filmPanel .absentNote'),'Pas sur la Freebox');
 assert.equal(await page.locator('.filmPanel .actions button').count(),1,'ni liste, ni J’aime, ni masquage');
 assert.match(await page.innerText('.filmType'),/nouveauté/i);
 assert.match(await page.innerText('.plot'),/Résumé de Film Nouveau/);
 await page.waitForSelector('.personTile[data-who="Jeanne Réal"]');
 assert.match(await page.innerText('.filmMeta'),/2h12[\s\S]*Science-fiction/);
 assert.match(await page.innerText('.specs'),/Pays\s+France/);
 assert.doesNotMatch(await page.innerText('.filmPanel'),/Note TMDB|7,3/);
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
 await page.focus('.rail [data-a="new-101"]');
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
 await page.click('.prefChoice:has-text("Comédie")');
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
// Une plateforme propose le film en France : son logo sur la carte, un bouton sur la fiche.
const vus=[];
cas('nouveauté sur une plateforme : logos sur la carte, boutons sur la fiche',{avant:tmdb(vus,sorties,plateformes)},async page=>{
 await attendreRayon(page);
 const carte=rayon(page).locator('[data-a="new-101"]');
 // La variante avec publicité ne fait pas de doublon. Ni Prime Video, ni Canal VOD, ni aucune location.
 assert.match(await carte.getAttribute('aria-label'),/Film Nouveau · Sur Netflix, Canal\+$/);
 assert.deepEqual(await carte.locator('.offerBadges img').evaluateAll(l=>l.map(i=>new URL(i.src).pathname.split('/').pop())),['logo8.jpg','logo381.jpg']);
 assert.equal(await rayon(page).locator('.offerBadges img').count(),2,'les autres films n’ont pas de plateforme');
 assert.equal(vus.filter(u=>/^\/3\/movie\/\d+\/watch\/providers/.test(u)).length,3,'une demande par film de la liste');
 assert.ok(vus.filter(u=>/watch\/providers/.test(u)).every(u=>!/192\.168|\.mkv|Ana|Autre|Already/.test(u)),"la demande des plateformes ne dit rien du catalogue ni du profil");
 await carte.focus();
 await page.keyboard.press('Enter');
 assert.equal(await focus(page),'offer-0');
 assert.deepEqual(await page.locator('.filmPanel .actions button').evaluateAll(l=>l.map(b=>b.getAttribute('aria-label'))),
  ['Voir sur Netflix','Voir sur Canal+']);
 assert.deepEqual(await page.locator('.filmPanel .offer').allInnerTexts(),['Voir sur Netflix','Voir sur Canal+']);
 assert.equal(await page.locator('.filmPanel [data-a="play"]').count(),0,'plus de lecture grisée');
 assert.equal(await page.innerText('.filmPanel .absentNote'),'Pas sur la Freebox');
 await page.waitForSelector('.personTile[data-who="Jeanne Réal"]');
 assert.match(await page.innerText('.specs'),/Disponible sur\s+Netflix, Canal\+ \(source : JustWatch\)/);
 assert.ok(vus.some(u=>/^\/3\/movie\/101\?append_to_response=credits,watch\/providers/.test(u)),'les plateformes arrivent avec la fiche, sans autre demande');
 // Les plateformes n'ont pas bougé : la sélection reste où elle est.
 assert.equal(await focus(page),'offer-0');
 await page.keyboard.press('ArrowRight');
 assert.equal(await focus(page),'offer-1');
 await page.keyboard.press('ArrowDown');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.who),'Jeanne Réal');
 await page.keyboard.press('ArrowUp');
 assert.equal(await focus(page),'offer-0');
 // Sur l'ordinateur, sans l'adresse du film chez Netflix, rien à ouvrir : un message.
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>/Netflix s’ouvre depuis la TV/.test(document.querySelector('#toast').textContent));
 await page.keyboard.press('Escape');
 assert.equal(await focus(page),'new-101')
});
// Fausse TV Samsung : les applis installées sont données par leur nom, les ouvertures sont notées.
const tv=(...noms)=>async page=>{
 await page.addInitScript(noms=>{
  const applis=noms.map(name=>({id:'tv.'+name.toLowerCase().replace(/\W/g,''),name})),ici=applis.map(a=>a.id);
  window.lancements=[];
  // L'appli ouverte prend l'écran : Poloflix est caché, puis revient. « muette » : la TV dit oui sans rien ouvrir.
  const partir=()=>{for(const cache of [true,false]){Object.defineProperty(document,'hidden',{configurable:true,value:cache});document.dispatchEvent(new Event('visibilitychange'))}};
  window.tizen={ApplicationControl:function(operation,uri,mime,category,data){Object.assign(this,{operation,data})},
   ApplicationControlData:function(key,value){Object.assign(this,{key,value})},
   application:{
    getAppsInfo:ok=>setTimeout(()=>ok([{id:'tv.reglages',name:'Réglages'},...applis])),
    launch(id,ok,echec){if(ici.includes(id)){lancements.push({id});ok();if(!window.toutMuet)partir()}else echec({name:'NotFoundError'})},
    launchAppControl(c,id,ok,echec){if(ici.includes(id)){lancements.push({id,operation:c.operation,cle:c.data[0].key,valeur:c.data[0].value[0]});ok();if(!window.muette&&!window.toutMuet)partir()}else echec({name:'NotFoundError'})}
   }}
 },noms)
};
// Répond à la place de JustWatch : l'adresse du film chez chaque plateforme. Un homonyme est cité avant lui,
// et seule la page d'abonnement d'une plateforme compte, pas celle de sa boutique.
const chez=(monetizationType,standardWebURL)=>({monetizationType,standardWebURL});
const gti='amzn1.dv.gti.0a1b2c3d-1111-2222-3333-444455556666';
const adresses=[chez('BUY','https://app.primevideo.com/detail?gti='+gti),chez('RENT','https://www.canalplus.com/cinema/film-nouveau/h/321_40099'),
 chez('CINEMA','https://www.mk2.com/film/film-nouveau'),chez('RENT','https://exemple.invalid/https://www.netflix.com/title/11111111'),
 chez('FLATRATE','http://www.netflix.com/title/81234567'),chez('FLATRATE','https://www.canalplus.com/cinema/film-nouveau/h/321_50001')];
const justwatch=(demandes,film,offers=adresses)=>page=>page.route('https://apis.justwatch.com/graphql',r=>{
 demandes.push(r.request().postDataJSON());
 const titre=(tmdbId,offers)=>({node:{content:{externalIds:{tmdbId:String(tmdbId)}},offers}});
 return r.fulfill({headers:ouvert,json:{data:{popularTitles:{edges:[titre(7,[chez('FLATRATE','https://www.netflix.com/title/99999999')]),...(film?[titre(film,offers)]:[])]}}}})
});
const lancements=page=>page.evaluate(()=>window.lancements);
const relance='http://samsung.com/appcontrol/operation/eden_resume',savoir=[];
cas('sur la TV : OK ouvre l’appli de la plateforme, à la page du film quand elle est connue',{avant:async page=>{
 await tmdb([],sorties,plateformes)(page);await tv('Netflix','CANAL+')(page);await justwatch(savoir,101)(page)
}},async page=>{
 await attendreRayon(page);
 await page.focus('.rail [data-a="new-101"]');
 await page.keyboard.press('Enter');
 await page.waitForSelector('.personTile[data-who="Jeanne Réal"]');
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.lancements.length===1);
 assert.deepEqual(await lancements(page),[{id:'tv.netflix',operation:relance,cle:'PAYLOAD',
  valeur:'{"values":"m=https://www.netflix.com/title/81234567&source_type=4"}'}]);
 // JustWatch ne reçoit que le titre de la sortie, une seule fois : ni clé TMDB, ni profil, ni catalogue.
 assert.equal(savoir.length,1);
 assert.deepEqual(savoir[0].variables,{c:'FR',l:'fr',f:{searchQuery:'Film Nouveau',objectTypes:['MOVIE']}});
 assert.doesNotMatch(JSON.stringify(savoir),/a{32}|Ana|Autre|Already|192\.168|\.mkv/);
 // Canal+ : son appli ne sait ouvrir que son accueil.
 await page.click('[data-a="offer-1"]');
 await page.waitForFunction(()=>window.lancements.length===2);
 assert.deepEqual((await lancements(page))[1],{id:'tv.canal'});
 assert.equal(savoir.length,1);
 assert.equal(await page.evaluate(()=>mode),'detail')
});
cas('sur la TV : une ouverture annoncée mais sans effet passe à l’essai suivant, puis le dit',{avant:async page=>{
 await tmdb([],sorties,plateformes)(page);await tv('Netflix')(page);await justwatch([],101)(page);
 await page.addInitScript(()=>{window.muette=true})
}},async page=>{
 await attendreRayon(page);
 await page.focus('.rail [data-a="new-101"]');
 await page.keyboard.press('Enter');
 await page.waitForSelector('.personTile[data-who="Jeanne Réal"]');
 // La page du film ne s'ouvre pas : l'appli est lancée à son accueil. Un second OK entre-temps ne lance rien de plus.
 await page.keyboard.press('Enter');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.lancements.length===2,null,{timeout:9000});
 assert.deepEqual((await lancements(page)).map(l=>[l.id,l.operation]),[['tv.netflix',relance],['tv.netflix',undefined]]);
 // Rien ne s'ouvre et la liste des applis ne répond pas : un message, au lieu d'un silence.
 await page.waitForFunction(()=>!opening);
 await page.evaluate(()=>{window.toutMuet=true;tvApps=null;tizen.application.getAppsInfo=()=>{};platformOf('netflix').apps.splice(0,9,'tv.netflix')});
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>/n’a pas ouvert Netflix/.test(document.querySelector('#toast').textContent),null,{timeout:15000})
});
cas('sur la TV : la touche Lecture d’une carte ouvre la première plateforme, à l’accueil si JustWatch ne connaît pas le film',{avant:async page=>{
 await tmdb([],sorties,plateformes)(page);await tv('Netflix')(page);await justwatch([],0)(page)
}},async page=>{
 await attendreRayon(page);
 await page.focus('.rail [data-a="new-101"]');
 await page.evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{keyCode:415,bubbles:true})));
 await page.waitForFunction(()=>window.lancements.length===1);
 assert.deepEqual(await lancements(page),[{id:'tv.netflix'}]);
 assert.equal(await page.evaluate(()=>mode),'');
 // Une appli absente de la TV : un message, rien ne s'ouvre.
 await page.keyboard.press('Enter');
 await page.waitForSelector('.filmPanel .offer');
 await page.click('[data-a="offer-1"]');
 await page.waitForFunction(()=>/Canal\+ n’est pas installée/.test(document.querySelector('#toast').textContent));
 assert.equal((await lancements(page)).length,1);
 assert.equal(await page.evaluate(()=>mode),'detail')
});
// Dans TizenBrew, la page n'a pas d'accès « tizen » : le service applis01.js ouvre l'appli à sa place.
// « ouvre » : l'appli prend l'écran. « panne » : le service est injoignable. Sinon, la raison d'un échec.
const parService=reponses=>async page=>{
 await tmdb([],sorties,plateformes)(page);await justwatch([],101)(page);
 await page.addInitScript(reponses=>{
  window.demandes=[];window.onglets=[];window.reponses=reponses;window.open=(...a)=>{window.onglets.push(a[0]);return null};
  window.poloApps={prepare:async()=>{window.pret=true},ask:async path=>{
   window.demandes.push(path);
   const suite=window.reponses[path]||window.reponses.sinon||'absente';
   if(Array.isArray(suite))return {ids:suite};
   if(suite==='panne')throw Error('service');
   if(suite!=='ouvre')throw Object.assign(Error('appli'),{reason:suite});
   for(const cache of [true,false]){Object.defineProperty(document,'hidden',{configurable:true,value:cache});document.dispatchEvent(new Event('visibilitychange'))}
   return {ok:true}
  }}
 },reponses)
};
const voirSur=async(page,n)=>{
 await attendreRayon(page);await page.focus('.rail [data-a="new-101"]');await page.keyboard.press('Enter');
 await page.waitForSelector('.personTile[data-who="Jeanne Réal"]');await page.click('[data-a="offer-'+n+'"]')
};
const demandes=(page,n)=>page.waitForFunction(n=>window.demandes.length===n&&!opening,n).then(()=>page.evaluate(()=>window.demandes));
const aucunSite=async page=>assert.deepEqual(await page.evaluate(()=>window.onglets),[]);
cas('dans TizenBrew : l’appli de la TV s’ouvre par le service, jamais le site de la plateforme',{avant:parService({
 '/applis/netflix':['3201907018807'],'/fiche/netflix/3201907018807/81234567':'ouvre','/applis/canal':['3201606009910'],'/accueil/canal/3201606009910':'ouvre'})},async page=>{
 await voirSur(page,0);await demandes(page,2);
 assert.equal(await page.evaluate(()=>window.pret),true,'le service démarre dès l’ouverture de la fiche');
 await page.click('[data-a="offer-1"]');
 assert.deepEqual(await demandes(page,4),['/applis/netflix','/fiche/netflix/3201907018807/81234567','/applis/canal','/accueil/canal/3201606009910']);
 await aucunSite(page)
});
cas('dans TizenBrew : l’interface réseau de la TV en dernier recours',{avant:parService({'/applis/canal':[],'/reseau/canal/3201606009910':'ouvre'})},async page=>{
 await voirSur(page,1);
 assert.deepEqual(await demandes(page,4),['/applis/canal','/accueil/canal/guMmq95nKK.CanalPlusLauncher','/accueil/canal/3201606009910','/reseau/canal/3201606009910']);
 await aucunSite(page)
});
cas('dans TizenBrew : un échec se dit, sans ouvrir de site',{avant:parService({'/applis/netflix':'panne','/applis/canal':[]})},async page=>{
 const message=texte=>page.waitForFunction(t=>document.querySelector('#toast').textContent.includes(t)&&!opening,texte);
 await voirSur(page,0);await message('ne répond pas');
 await page.click('[data-a="offer-1"]');await message('Canal+ n’est pas installée');
 await page.evaluate(()=>{window.reponses.sinon='refus'});
 await page.click('[data-a="offer-1"]');await message('ne permet pas d’ouvrir Canal+');
 await aucunSite(page)
});
// Sur un ordinateur, la page du film chez la plateforme s'ouvre dans un nouvel onglet.
const onglets=page=>page.addInitScript(()=>{window.onglets=[];window.open=(...a)=>{window.onglets.push(a.slice(0,2));return null}});
cas('sur l’ordinateur : « Voir sur … » ouvre la page du film chez la plateforme',{avant:async page=>{
 await tmdb([],sorties,plateformes)(page);await justwatch([],101)(page);await onglets(page)
}},async page=>{
 await attendreRayon(page);
 await page.focus('.rail [data-a="new-101"]');
 await page.keyboard.press('Enter');
 await page.waitForSelector('.personTile[data-who="Jeanne Réal"]');
 for(const i of [0,1])await page.click('[data-a="offer-'+i+'"]');
 await page.waitForFunction(()=>window.onglets.length===2);
 // La page de l'abonnement chez chaque plateforme, jamais celle de la boutique de location.
 assert.deepEqual(await page.evaluate(()=>window.onglets),[['https://www.netflix.com/title/81234567','_blank'],
  ['https://www.canalplus.com/cinema/film-nouveau/h/321_50001','_blank']]);
 assert.match(await page.textContent('#toast'),/Ouverture de Canal\+/)
});
// « Déjà Là » est une sortie et un film de la Freebox : sa lecture reste, ses plateformes la suivent.
const ailleurs=[];
cas('nouveauté présente sur la Freebox : « Voir sur … » à côté de la lecture',{avant:async page=>{
 await tmdb([],sorties,plateformes,102)(page);await justwatch(ailleurs,102)(page);await onglets(page)
}},async page=>{
 await attendreRayon(page);
 const carte=rayon(page).locator('[data-a="open-'+idTV(local)+'"]');
 await page.waitForFunction(()=>twins.size===1&&filmOffers([...twins.values()][0]).length===2);
 await carte.focus();
 await page.keyboard.press('Enter');
 await page.waitForSelector('.filmPanel .offer');
 assert.equal(await focus(page),'play');
 assert.equal(await page.locator('.filmPanel [data-a="play"]').getAttribute('aria-disabled'),null);
 assert.deepEqual(await page.locator('.filmPanel .actions button').evaluateAll(l=>l.slice(0,3).map(b=>b.getAttribute('aria-label')||b.innerText.trim())),
  ['Lecture','Voir sur Netflix','Voir sur Canal+']);
 assert.equal(await page.locator('.filmPanel .absentNote').count(),0);
 assert.match(await page.innerText('.specs'),/Disponible sur\s+Netflix, Canal\+ \(source : JustWatch\)/);
 await page.keyboard.press('ArrowRight');
 assert.equal(await focus(page),'offer-0');
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.onglets.length===1);
 assert.deepEqual(await page.evaluate(()=>window.onglets[0]),['https://www.netflix.com/title/81234567','_blank']);
 assert.equal(await page.evaluate(()=>mode),'detail');
 // Seul le titre de la sortie est envoyé, pas le nom du fichier.
 assert.equal(ailleurs.length,1);
 assert.equal(ailleurs[0].variables.f.searchQuery,'Déjà Là');
 assert.doesNotMatch(JSON.stringify(ailleurs),/a{32}|Ana|Autre|Already|192\.168|\.mkv/);
 // Un film de la Freebox qui n'est pas une sortie n'a pas ces boutons.
 await page.keyboard.press('Escape');
 await page.evaluate(n=>details(by(n)),idTV(ancien));
 assert.equal(await page.locator('.filmPanel .offer').count(),0)
});
// Les plateformes ne sont connues qu'à l'ouverture de la fiche, comme pour un film absent d'une saga.
cas('plateformes arrivées après l’ouverture de la fiche : elles remplacent la lecture grisée',{avant:async page=>{
 await tmdb([],sorties,plateformes)(page);
 await page.route('https://api.themoviedb.org/3/movie/*/watch/providers*',r=>r.fulfill({status:500,headers:ouvert,json:{}}))
}},async page=>{
 await attendreRayon(page);
 assert.match(await rayon(page).locator('[data-a="new-101"]').getAttribute('aria-label'),/Pas sur la Freebox/);
 await page.focus('.rail [data-a="new-101"]');
 await page.keyboard.press('Enter');
 await page.waitForSelector('.filmPanel .offer');
 assert.equal(await focus(page),'offer-0');
 assert.equal(await page.locator('.filmPanel [data-a="play"]').count(),0);
 assert.equal(await page.locator('.filmPanel .actions button').count(),2)
});
// Une version précédente proposait aussi la location chez Canal VOD et Prime Video.
cas('une liste gardée avec Canal VOD et Prime Video : ces logos disparaissent sans attendre le lendemain',{avant:tmdb([],sorties,plateformes)},async page=>{
 await attendreRayon(page);
 await page.evaluate(async()=>{
  const saved=await PoloRecord('nouveautes'),logo=n=>'https://image.tmdb.org/t/p/w92/logo'+n+'.jpg';
  saved.films.find(f=>f.tmdb===101).offers=[{key:'netflix',name:'Netflix',logo:logo(8),kind:''},
   {key:'canal',name:'Canal+',logo:logo(58),kind:'Location'},{key:'prime',name:'Prime Video',logo:logo(10),kind:'Location'}];
  await PoloRecord('nouveautes',saved)
 });
 await page.reload();await attendreRayon(page);
 const carte=rayon(page).locator('[data-a="new-101"]');
 assert.match(await carte.getAttribute('aria-label'),/Film Nouveau · Sur Netflix$/);
 assert.deepEqual(await carte.locator('.offerBadges img').evaluateAll(l=>l.map(i=>new URL(i.src).pathname.split('/').pop())),['logo8.jpg'])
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
 await page.focus('#top .active');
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
// Un seuil gardé par une version précédente (« minimum ») ne filtre plus rien.
const {minimum:ancienSeuil,...choixCine}=cine.users[0].cinema;
const scenarios=[action,...[
 [201,'Anglais','en',7.9,[35]],[202,'Français','fr',7,[35]],[203,'Trop bas','fr',6.9,[35]],
 [204,'Sans avis','fr',0,[35]],[205,'Comédie horrifique','fr',9,[35,27]]
].map(([id,title,original_language,vote_average,genre_ids])=>sortie(id,title,{original_language,vote_average,genre_ids}))];
const appelsCinema=[];
cas('ancienne note minimale ignorée, genre à éviter en recul, langue originale prioritaire, profil et cache indépendants',{
 etat:cine,avant:tmdb(appelsCinema,scenarios)
},async page=>{
 await page.waitForSelector('[data-a="new-202"]');
 assert.deepEqual(await cartes(page),['new-202','new-203','new-204','new-201','new-205']);
 await page.reload();await page.waitForSelector('[data-a="new-202"]');
 assert.deepEqual(await cartes(page),['new-202','new-203','new-204','new-201','new-205']);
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
 assert.deepEqual(await cartes(page),['Français','Trop bas','Sans avis','Anglais','Comédie horrifique'].map(t=>'open-'+idTV(video(t))));
 assert.deepEqual(await page.locator('.rail').evaluateAll(l=>l.slice(0,2).map(e=>e.getAttribute('aria-label'))),['Nouveautés','Reprendre la lecture'])
});
cas('une sélection vide explique les critères et permet de les assouplir sans effacer les genres',{
 etat:etat({genres:['Western'],cinema:{discovery:'only'}}),avant:tmdb([],[action,comedie])
},async page=>{
 await page.waitForSelector('[data-a="criteria"]');
 assert.match(await page.innerText('.releaseStatus'),/Aucun film/);
 await page.click('[data-a="criteria"]');
 assert.equal(await page.innerText('#prefTitle'),'Découvertes');
 await page.click('[data-a="prefreset"]');await page.click('[data-a="save"]');
 assert.deepEqual(await cartes(page),['new-111','new-110']);
 assert.deepEqual(await page.evaluate(()=>user.genres),['Western'])
});
const ouvrirPrefs=async page=>{
 await page.click('[data-a="profiles"]');await page.click('#overlay [data-a="prefs"]');
 assert.equal(await focus(page),'preftab-0')
};
const genreVise=async(page,nom)=>{
 const index=await page.locator('.prefChoice').evaluateAll((l,nom)=>l.findIndex(el=>el.textContent===nom),nom);
 for(let i=0;i<Math.floor(index/3);i++)await page.keyboard.press('ArrowDown');
 for(let i=0;i<index%3;i++)await page.keyboard.press('ArrowRight');
 assert.equal(await page.evaluate(()=>document.activeElement.textContent),nom);
 await page.keyboard.press('Enter');
 for(let i=0;i<=index%3;i++)await page.keyboard.press('ArrowLeft')
};
cas('télécommande : tous les réglages du profil dans un seul panneau à onglets, gardés au redémarrage',{
 etat:etat(),avant:tmdb([],scenarios)
},async page=>{
 await page.waitForSelector('[data-a="new-202"]');
 await ouvrirPrefs(page);
 assert.deepEqual(await page.locator('.prefTab > span').evaluateAll(l=>l.map(el=>el.firstChild.textContent)),
  ['Genres préférés','Genres à éviter','Découvertes','Langues originales','Audio par défaut','Sous-titres par défaut','Affichage et lecture','Préférences Netflix']);
 await touchesCinema(page,'ArrowRight');await genreVise(page,'Comédie');
 assert.equal(await focus(page),'preftab-0');
 await touchesCinema(page,'ArrowDown','ArrowRight');await genreVise(page,'Horreur');
 await touchesCinema(page,'ArrowDown');
 // Le genre choisi deux onglets plus haut, pas encore enregistré, active déjà « Découvertes ».
 assert.doesNotMatch(await page.innerText('#prefHint'),/Choisis/);
 await touchesCinema(page,'ArrowRight','ArrowDown','Enter','ArrowLeft','ArrowDown','ArrowRight','Enter','ArrowLeft','ArrowDown','ArrowDown','ArrowRight','ArrowRight','Enter','ArrowLeft','ArrowLeft','ArrowDown','ArrowDown');
 assert.equal(await focus(page),'preftab-7');
 await touchesCinema(page,'ArrowDown');
 assert.equal(await focus(page),'save');
 await page.keyboard.press('Enter');
 assert.deepEqual(await cartes(page),['new-202','new-203','new-204','new-201','new-205']);
 await page.reload();await page.waitForSelector('[data-a="new-202"]');
 assert.deepEqual(await page.evaluate(()=>user.cinema),choixCine);
 assert.deepEqual(await page.evaluate(()=>[user.genres,user.languages]),[['Comédie'],['Automatique','Français']]);
 assert.deepEqual(await cartes(page),['new-202','new-203','new-204','new-201','new-205'])
});
cas('Retour annule tous les onglets ; les films masqués gardent le brouillon',{etat:cine},async page=>{
 await ouvrirPrefs(page);
 await page.click('[data-a="prefreset"]');await page.keyboard.press('Escape');
 assert.deepEqual(await page.evaluate(()=>[mode,user.cinema]),['',choixCine]);
 await ouvrirPrefs(page);
 await page.click('.prefTab:has-text("Affichage et lecture")');
 await page.click('.prefChoice:has-text("Masquer les films vus")');
 await page.click('.prefPanel [data-a="hidden"]');await page.keyboard.press('Escape');
 assert.equal(await focus(page),'hidden');
 assert.equal(await page.getAttribute('.prefChoice:has-text("Masquer les films vus")','aria-pressed'),'true');
 await page.click('[data-a="save"]');
 assert.equal(await page.evaluate(()=>user.hideSeen),true)
});
cas('un genre est préféré ou à éviter, pas les deux',{etat:etat({genres:['Comédie','Drame']})},async page=>{
 await ouvrirPrefs(page);
 await page.click('.prefTab:has-text("Genres à éviter")');await page.click('.prefChoice:has-text("Comédie")');
 assert.deepEqual(await page.evaluate(()=>[prefDraft.genres,prefDraft.excluded]),[['Drame'],['Comédie']]);
 await page.click('.prefTab:has-text("Genres préférés")');await page.click('.prefChoice:has-text("Comédie")');
 assert.deepEqual(await page.evaluate(()=>[prefDraft.genres,prefDraft.excluded]),[['Drame','Comédie'],[]])
});
// Vingt-quatre sorties pour vingt places : la plus populaire est un film d’horreur, une autre ferme la liste.
const foule=Array.from({length:24},(_,i)=>sortie(600+i,'Sortie '+i,{genre_ids:i===0?[27,53]:i===23?[27]:[[28],[18],[35],[12]][i%4]}));
cas('genre à éviter : il recule sans être écarté, sauf si vingt films passent devant',{
 etat:etat({cinema:{excluded:['Horreur']}}),avant:tmdb([],foule)
},async page=>{
 await page.waitForSelector('[data-a="new-601"]');
 const ids=await cartes(page),rang=ids.indexOf('new-600');
 assert.equal(ids.length,20);
 assert.ok(rang>0,'affiché, plus en tête : '+rang);
 assert.equal(ids.includes('new-623'),false);
 // Une personne aimée compense largement.
 assert.ok(await page.evaluate(()=>{user.genres=['Thriller'];advice=null;const f=releaseRanking(releaseList.map(f=>({f,source:f}))).films;return f[0].tmdb===600}))
});

cas('sans clé, les sorties cinéma restent activables même si les critères écartent tous les films locaux',{
 films:[local],etat:etat({genres:['Western'],cinema:{discovery:'only'}}),avant:sansTmdb
},async page=>{
 await page.waitForSelector('.releaseStatus [data-a="criteria"]');
 await page.focus('.releaseStatus [data-a="criteria"]');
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
cas('une fiche locale et la sortie associée contribuent toutes les deux aux genres à éviter',{
 films:[video('Gag',{year:annee,genres:['Policier']}),video('Course',{year:annee,genres:['Drame']})],
 etat:etat({cinema:{excluded:['Crime','Action']}}),avant:tmdb([],[comedie,action,sorties[0]])
},async page=>{
 await page.waitForSelector('[data-a="new-101"]');
 assert.equal((await cartes(page))[0],'new-101');assert.equal((await cartes(page)).length,3)
});
cas('sans genres cochés, une personnalité préférée départage les sorties même en mode strict',{
 films:[video('Gag',{year:annee,cast:'Anne Un',genres:['Comédie']})],
 etat:etat({people:['Anne Un'],cinema:{discovery:'only'}}),avant:tmdb([],[action,comedie])
},async page=>{
 await page.waitForSelector('[data-a="new-111"]');
 assert.deepEqual(await cartes(page),['open-'+idTV(video('Gag')),'new-111'])
});
cas('réglages abîmés : remis aux valeurs de départ, panneau utilisable',{
 etat:etat({cinema:{excluded:42,minimum:'invalide',languages:[null,'Klingon'],discovery:'ancienne'}}),
 avant:tmdb([],[action,comedie])
},async page=>{
 await page.waitForSelector('[data-a="new-111"]');
 assert.deepEqual(await page.evaluate(()=>user.cinema),{excluded:[],languages:[],discovery:'first'});
 await ouvrirPrefs(page);await page.click('.prefChoice:has-text("Comédie")');await page.click('[data-a="save"]');
 assert.deepEqual(await cartes(page),['new-110','new-111']);
 await ouvrirPrefs(page);
 assert.deepEqual(await page.locator('.prefChoice[aria-pressed="true"]').allTextContents(),['Comédie'])
});

// ——— La une de l'accueil suit le rayon « Nouveautés » ———
const unes=[sortie(501,'Premier Film'),sortie(502,'Second Film'),sortie(102,'Déjà Là',{original_title:'Already Here'})];
const titreUne=(page,titre)=>page.waitForFunction(t=>document.querySelector('.hero h1').textContent===t,titre);
const une=page=>page.evaluate(()=>({titre:document.querySelector('.hero h1').textContent,
 boutons:Array.from(document.querySelectorAll('.hero button')).map(b=>b.dataset.a),ici:!!document.activeElement.closest('.hero')}));
const surCarte=page=>page.evaluate(()=>!!document.activeElement.closest('.rail[aria-label="Nouveautés"]')&&document.activeElement.dataset.a);
cas('à la une : le film du rayon « Nouveautés », puis celui que la télécommande y sélectionne',{avant:async page=>{
 await tmdb([],unes,plateformes,501)(page);await justwatch([],501)(page);await onglets(page)
}},async page=>{
 await page.waitForSelector('.rail [data-a="new-501"]');
 await page.focus('.hero button');
 // Le premier film du rayon, avec ses plateformes, sans « Voir la fiche » : sa carte est juste dessous. Plus de points : le rayon sert de sommaire.
 const premier={titre:'Premier Film',boutons:['heroffer-0','heroffer-1'],ici:true};
 assert.deepEqual(await une(page),premier);
 assert.equal(await page.locator('.hero .dot').count(),0);
 assert.match(await page.innerText('.hero .meta'),/7,3 \/ 10/);
 assert.match(await page.innerText('.hero .copy p'),/Résumé de Premier Film/);
 // Vers le bas : la carte du film affiché. La page ne descend que de quelques lignes, la une reste à l'écran.
 await page.keyboard.press('ArrowDown');
 assert.equal(await surCarte(page),'new-501');
 const vue=await page.evaluate(()=>{const c=document.activeElement.getBoundingClientRect(),h=document.querySelector('.hero h1').getBoundingClientRect();
  return {carte:c.top>0&&c.bottom<=innerHeight,titre:h.top>=document.querySelector('#top').offsetHeight,haut:scrollY<innerHeight*.25,menu:document.querySelector('#top').classList.contains('solid')}});
 assert.deepEqual(vue,{carte:true,titre:true,haut:true,menu:false});
 // La carte suivante : ses données remplacent celles de la une.
 await page.keyboard.press('ArrowRight');
 await titreUne(page,'Second Film');
 assert.deepEqual((await une(page)).boutons,[]);
 assert.equal(await page.innerText('.hero .absentNote'),'Pas sur la Freebox');
 assert.match(await page.innerText('.hero .copy p'),/Résumé de Second Film/);
 // Un film du rayon présent sur la Freebox garde sa lecture et sa liste.
 await page.keyboard.press('ArrowRight');
 await titreUne(page,'Already Here');
 assert.deepEqual((await une(page)).boutons,['start-','list-'].map(a=>a+idTV(local)));
 // Un passage rapide ne charge rien : seule la carte où la sélection s'arrête compte.
 await page.evaluate(()=>{
  window.vus=[];
  new MutationObserver(()=>vus.push(document.querySelector('.hero h1').textContent)).observe(document.querySelector('#main'),{childList:true,subtree:true});
  for(let i=0;i<2;i++)document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{keyCode:37,bubbles:true,cancelable:true}))
 });
 await titreUne(page,'Premier Film');
 assert.equal(await surCarte(page),'new-501');
 assert.equal((await page.evaluate(()=>vus)).includes('Second Film'),false);
 // Vers le haut : les commandes de la une, qui ne change pas. Vers le bas : retour à la même carte.
 await page.keyboard.press('ArrowUp');
 assert.deepEqual(await une(page),premier);
 await page.keyboard.press('ArrowDown');
 assert.equal(await surCarte(page),'new-501');
 // Un film sans commande à la une : vers le haut, le menu. Vers le bas, retour à sa carte, sans changer la une.
 await page.keyboard.press('ArrowRight');
 await titreUne(page,'Second Film');
 const second={titre:'Second Film',boutons:[],ici:false};
 await page.keyboard.press('ArrowUp');
 assert.equal(await page.evaluate(()=>!!document.activeElement.closest('header')),true);
 await page.keyboard.press('ArrowDown');
 assert.equal(await surCarte(page),'new-502');
 assert.deepEqual(await une(page),second);
 // OK sur la carte ouvre la fiche du film affiché. Retour ramène à la carte, la une inchangée.
 await page.keyboard.press('Enter');
 await page.waitForSelector('.filmPanel');
 assert.equal(await page.innerText('#filmTitle'),'Second Film');
 await page.keyboard.press('Escape');
 assert.equal(await surCarte(page),'new-502');
 assert.deepEqual(await une(page),second);
 // Un redessin de l'accueil garde le film choisi. Revenir à l'accueil repart du premier film du rayon.
 await page.evaluate(()=>refreshPage());
 assert.deepEqual(await une(page),second);
 await page.click('[data-a="home"]');
 assert.deepEqual(await une(page),premier);
 // « Voir sur … » ouvre la plateforme du film affiché, sans quitter l'accueil.
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.onglets.length===1);
 assert.deepEqual(await page.evaluate(()=>window.onglets),[['https://www.netflix.com/title/81234567','_blank']]);
 assert.equal(await page.evaluate(()=>mode),'')
});
cas('logos : un film du rayon déjà sur la Freebox montre aussi ses plateformes',{avant:tmdb([],unes,plateformes,102)},async page=>{
 const carte=rayon(page).locator('[data-a="open-'+idTV(local)+'"]');
 await carte.locator('.offerBadges img').first().waitFor();
 assert.equal(await carte.locator('.offerBadges img').count(),2);
 assert.match(await carte.getAttribute('aria-label'),/Sur Netflix, Canal\+/);
 // Les autres rayons gardent la jaquette simple.
 assert.equal(await page.locator('.rail:not([aria-label="Nouveautés"]) .offerBadges').count(),0)
});
const pannes={actives:true,demandes:[]};
cas('logos : une disponibilité sans réponse est redemandée à l’accueil suivant, pas le lendemain',{avant:async page=>{
 await tmdb([],unes)(page);
 await page.route(/\/movie\/\d+\/watch\/providers/,r=>{
  const id=Number(r.request().url().match(/movie\/(\d+)/)[1]);pannes.demandes.push(id);
  if(pannes.actives&&id===502)return r.fulfill({status:503,headers:ouvert,json:{}});
  return r.fulfill({headers:ouvert,json:id===502?plateformes:{results:{}}})
 })
}},async page=>{
 await page.waitForSelector('.rail [data-a="new-502"]');
 await page.waitForFunction(()=>!offersBusy&&offersTry>0);
 assert.equal(await page.locator('[data-a="new-502"] .offerBadges').count(),0);
 pannes.actives=false;pannes.demandes.length=0;
 await page.reload();
 await page.waitForSelector('.rail [data-a="new-502"] .offerBadges img');
 assert.deepEqual(pannes.demandes,[502],'seul le film sans réponse est redemandé')
});
// Faux lecteur YouTube : il annonce son état à la page, comme le vrai.
const lecteurYoutube='<body style="background:#000"><script>const dire=s=>parent.postMessage(JSON.stringify({event:"infoDelivery",info:{playerState:s}}),"*");'+
 'addEventListener("message",e=>{let d;try{d=JSON.parse(e.data)}catch(x){return}if(d.event==="listening"||d.func==="playVideo")dire(1);if(d.func==="pauseVideo")dire(2)})</script></body>';
const bandesDemandees=[];
const cadre=page=>page.evaluate(()=>{const f=document.querySelector('#heroTrailer iframe');return f?(f.src.match(/embed\/([\w-]+)/)||[])[1]:null});
cas('à la une : la bande-annonce du film sélectionné se lance quand elle est prête, pas si l’écran a changé',{avant:async page=>{
 await tmdb([],unes)(page);
 await page.route(/^https:\/\/api\.themoviedb\.org\/3\/movie\/\d+\/videos/,r=>{
  const id=new URL(r.request().url()).pathname.split('/')[3];bandesDemandees.push(id);
  return r.fulfill({headers:ouvert,json:{results:[{site:'YouTube',type:'Trailer',key:('V'+id).padEnd(11,'x'),iso_639_1:'fr',official:true,name:'Bande-annonce'}]}})
 });
 await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//,r=>r.fulfill({contentType:'text/html',body:lecteurYoutube}))
}},async page=>{
 await page.waitForSelector('.rail [data-a="new-501"]');
 await page.focus('#top .active');
 // Le lecteur du film affiché se charge caché : l'image reste. Prête, la vidéo la remplace.
 await page.waitForSelector('#heroTrailer iframe',{state:'attached'});
 assert.equal(await cadre(page),'V501xxxxxxx');
 assert.equal(await page.locator('.hero .cover.playing').count(),0,'l’image reste pendant le chargement');
 await page.waitForSelector('.hero .cover.playing');
 // Entrer dans le rayon sur la carte du même film ne coupe rien.
 await page.keyboard.press('ArrowDown');
 assert.equal(await surCarte(page),'new-501');
 await page.waitForTimeout(700);
 assert.equal(await cadre(page),'V501xxxxxxx');
 assert.equal(await page.locator('.hero .cover.playing').count(),1);
 // Une autre carte : ses données d'abord, la vidéo précédente s'arrête aussitôt, puis la sienne se lance.
 await page.keyboard.press('ArrowRight');
 await titreUne(page,'Second Film');
 assert.notEqual(await cadre(page),'V501xxxxxxx');
 assert.equal(await page.locator('.hero .cover.playing').count(),0);
 await page.waitForSelector('#heroTrailer iframe[src*="V502xxxxxxx"]',{state:'attached'});
 await page.waitForSelector('.hero .cover.playing');
 // Pause de la télécommande sur la carte : l'image revient. Lecture garde son rôle sur une carte.
 await page.evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{keyCode:19,bubbles:true,cancelable:true})));
 await page.waitForFunction(()=>document.querySelector('#heroTrailer iframe').dataset.state==='pause');
 assert.equal(await page.locator('.hero .cover.playing').count(),0);
 // Retour au premier film, puis sa fiche ouverte avant que la vidéo soit prête : elle ne se lance pas à la une.
 await page.keyboard.press('ArrowLeft');
 await titreUne(page,'Premier Film');
 await page.waitForSelector('#heroTrailer iframe[src*="V501xxxxxxx"]',{state:'attached'});
 await page.keyboard.press('Enter');
 await page.waitForSelector('.filmPanel');
 await page.waitForFunction(()=>!document.querySelector('#heroTrailer iframe'));
 await page.waitForTimeout(5200);
 assert.equal(await cadre(page),null);
 assert.equal(await page.locator('.hero .cover.playing').count(),0);
 // Une seule demande de vidéos par film.
 assert.deepEqual(bandesDemandees,['501','502'])
});

const lecteursCharges=[],imagesChargees=[];
const deuxBandes=async page=>{
 await tmdb([],unes)(page);
 await page.route('https://image.tmdb.org/**',r=>{
  imagesChargees.push(r.request().url());
  return r.fulfill({headers:ouvert,contentType:'image/png',body:pixel})
 });
 await page.route(/^https:\/\/api\.themoviedb\.org\/3\/movie\/\d+\/videos/,r=>{
  const id=new URL(r.request().url()).pathname.split('/')[3];
  return r.fulfill({headers:ouvert,json:{results:[{site:'YouTube',type:'Trailer',key:('F'+id).padEnd(11,'x'),iso_639_1:'fr'}]}})
 });
 await page.route('https://www.youtube-nocookie.com/**',r=>{
  lecteursCharges.push(new URL(r.request().url()).pathname);
  return r.fulfill({contentType:'text/html',body:lecteurYoutube})
 })
};
cas('nouveautés : même image et même lecteur sur l’accueil, la fiche et au retour, même après un détour',{avant:deuxBandes},async page=>{
 await page.waitForSelector('.rail [data-a="new-501"]');
 await page.focus('#top .active');await page.keyboard.press('ArrowDown');
 await page.waitForSelector('.hero .cover.playing');
 const fond=await page.getAttribute('.hero .cover img','src'),affiche=await page.getAttribute('.releasePoster img','src');
 assert.match(fond,/^blob:/);assert.match(affiche,/^blob:/);
 await page.evaluate(()=>{window.initial=heroFrame().contentWindow});
 assert.deepEqual(lecteursCharges,['/embed/F501xxxxxxx']);
 await page.keyboard.press('Enter');
 await page.waitForSelector('.filmBg.playing');
 assert.equal(await page.evaluate(()=>backFrame().contentWindow===initial),true);
 assert.equal(await page.getAttribute('.filmBg img','src'),fond);
 await page.waitForSelector('.miniPoster[src]',{state:'attached'});
 assert.equal(await page.getAttribute('.miniPoster','src'),affiche);
 assert.equal(await page.locator('#heroTrailer iframe').count(),0);
 await page.keyboard.press('Escape');
 await page.waitForSelector('.hero .cover.playing');
 assert.equal(await page.evaluate(()=>heroFrame().contentWindow===initial),true);
 assert.equal(await surCarte(page),'new-501');
 await page.keyboard.press('ArrowRight');
 await page.waitForFunction(()=>heroFrame()&&heroFrame().src.includes('F502')&&heroFrame().dataset.state==='play');
 await page.keyboard.press('ArrowLeft');
 await page.waitForFunction(()=>heroFrame()&&heroFrame().src.includes('F501')&&heroFrame().dataset.state==='play');
 assert.equal(await page.evaluate(()=>heroFrame().contentWindow===initial),true);
 // Une vidéo terminée peut aussi repartir du début sur la fiche, sans recréer le lecteur.
 await page.frames().find(f=>/F501/.test(f.url())).evaluate(()=>dire(0));
 await page.waitForFunction(()=>!heroFrame());
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>backFrame()&&backFrame().dataset.state==='play');
 assert.equal(await page.evaluate(()=>backFrame().contentWindow===initial),true);
 assert.deepEqual(lecteursCharges,['/embed/F501xxxxxxx','/embed/F502xxxxxxx']);
 const sorties=imagesChargees.filter(u=>/\/(fond|affiche)/.test(u));
 assert.equal(sorties.length,6);
 assert.equal(new Set(sorties).size,6);
 await page.evaluate(()=>dispatchEvent(new Event('offline')));
 await page.waitForFunction(()=>!document.querySelector('.trailerLayer'))
});

cas('nouveautés : chargement irrégulier, mise en mémoire tampon et erreur sans déplacement du rayon',{avant:async page=>{
 await tmdb([],favoris)(page);
 await page.route(/^https:\/\/api\.themoviedb\.org\/3\/movie\/\d+\/videos/,r=>r.fulfill({headers:ouvert,json:{results:[{site:'YouTube',type:'Trailer',key:'AAAAAAAAAAA',iso_639_1:'fr'}]}}));
 await page.route('https://www.youtube-nocookie.com/**',r=>r.fulfill({contentType:'text/html',body:lecteurYoutube}))
}},async page=>{
 await page.waitForSelector('.rail [data-a="new-300"]');
 await page.focus('#top .active');await page.keyboard.press('ArrowDown');
 for(let i=0;i<9;i++)await page.keyboard.press('ArrowRight');
 await titreUne(page,'Rire 9');
 await page.waitForFunction(()=>heroFrame()&&heroFrame().release===309&&heroFrame().dataset.state==='play');
 const position=()=>page.evaluate(()=>{
  const r=heroRail();
  return [r.scrollLeft,r.getBoundingClientRect().top,scrollY,document.activeElement.dataset.a]
 });
 const avant=await position();
 assert.ok(avant[0]>0);assert.equal(avant[3],'new-309');
 const lecteur=page.frames().find(f=>/youtube/.test(f.url()));
 await lecteur.evaluate(()=>dire(3));
 await page.waitForFunction(()=>heroFrame().dataset.state==='buffer');
 await page.waitForTimeout(4300);
 assert.equal(await page.locator('.hero .cover.playing').count(),0,'pas de fondu sur une vidéo bloquée');
 assert.deepEqual(await position(),avant);
 await lecteur.evaluate(()=>dire(1));
 await page.waitForSelector('.hero .cover.playing');
 await lecteur.evaluate(()=>{
  // Un bouton du lecteur tente de prendre la sélection pendant la mise en mémoire tampon.
  dire(3);
  const b=document.createElement('button');document.body.appendChild(b);b.focus();
  document.body.scrollIntoView({block:'end'});
  dire(1)
 });
 await page.waitForTimeout(200);
 assert.equal(await page.locator('.hero .cover.playing').count(),1);
 assert.deepEqual(await position(),avant);
 await lecteur.evaluate(()=>parent.postMessage({event:'onError'},'*'));
 await page.waitForFunction(()=>!heroFrame());
 assert.equal(await page.locator('.hero .cover.playing').count(),0);
 assert.deepEqual(await position(),avant)
});

const prechargees=[];
cas('les 60 sorties sont préchargées une fois, même hors écran et après un changement de profil',{avant:async page=>{
 await tmdb()(page);
 await page.route('https://api.themoviedb.org/3/discover/movie**',r=>{
  const n=Number(new URL(r.request().url()).searchParams.get('page')||1);
  const results=Array.from({length:20},(_,i)=>sortie(20*n+i,'Film de la page '+n+' '+i,{original_language:'fr'}));
  return r.fulfill({headers:ouvert,json:{total_pages:8,results}})
 });
 await page.route('https://image.tmdb.org/**',r=>{
  prechargees.push(new URL(r.request().url()).pathname);
  return r.fulfill({headers:ouvert,contentType:'image/png',body:pixel})
 })
}},async page=>{
 await attendreImagesWeb(page,120);
 assert.equal(await rayon(page).locator('button').count(),20);
 assert.equal(new Set(prechargees).size,120);
 assert.ok(prechargees.includes('/t/p/w1280/fond79.jpg'));
 await page.evaluate(()=>{state.who=1;user=state.users[1];navigate('home')});
 await page.waitForSelector('.releasePoster img[src^="blob:"]');
 await page.reload();
 await page.waitForSelector('.hero .cover img[src^="blob:"]');
 await page.waitForSelector('.releasePoster img[src^="blob:"]');
 assert.equal(prechargees.length,120)
});

const vimeo=[];
cas('nouveauté déjà sur la Freebox : fond TMDB et lecteur Vimeo partagés même pendant le chargement',{avant:async page=>{
 await tmdb([],[unes[2]])(page);
 await page.route('https://image.tmdb.org/**',r=>r.fulfill({headers:ouvert,contentType:'image/png',body:pixel}));
 await page.route(/^https:\/\/api\.themoviedb\.org\/3\/movie\/102\/videos/,r=>r.fulfill({headers:ouvert,json:{results:[{site:'Vimeo',type:'Trailer',key:'123456789',iso_639_1:'fr'}]}}));
 await page.route('https://player.vimeo.com/**',r=>{
  vimeo.push(r.request().url());
  return r.fulfill({contentType:'text/html',body:'<body></body>'})
 })
}},async page=>{
 await page.waitForSelector('#heroTrailer iframe',{state:'attached'});
 const src=await page.getAttribute('.hero .cover img','src');
 assert.match(src,/^blob:/);
 await page.focus('.hero .primary');await page.keyboard.press('ArrowDown');
 assert.equal(await surCarte(page),'open-'+idTV(local));
 await page.keyboard.press('Enter');
 await page.waitForSelector('#detailTrailer iframe',{state:'attached'});
 await page.waitForSelector('.filmBg img[src]');
 assert.equal(await page.getAttribute('.filmBg img','src'),src);
 const lecteur=page.frames().find(f=>/player.vimeo.com/.test(f.url()));
 await lecteur.evaluate(()=>parent.postMessage({event:'playing'},'*'));
 await page.waitForFunction(()=>backFrame().dataset.state==='play');
 await page.keyboard.press('Escape');
 await page.waitForSelector('#heroTrailer iframe',{state:'attached'});
 assert.equal(vimeo.length,1);
 assert.equal(lecteur.isDetached(),false);
 await lecteur.evaluate(()=>parent.postMessage({event:'error'},'*'));
 await page.waitForFunction(()=>!heroFrame());
 assert.equal(await surCarte(page),'open-'+idTV(local))
});
