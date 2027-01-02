'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,episode,doc,etat,idTV,imageChargee}=require('./outils');

let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const ouvert={'access-control-allow-origin':'*'};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const nue=(nom,extra)=>video(nom,{genres:[],year:'',min:0,...extra});
const garni=video('Déjà Rempli',{art:'d'.repeat(64)+'.jpg',story:'Son résumé.',genres:['Drame'],year:1999});
const film=(id,title,annee,extra)=>({id,title,original_title:title,release_date:annee+'-05-01',vote_count:100,...extra});
const detail=x=>({runtime:120,overview:'Résumé de '+x.title+'.',poster_path:'/p'+x.id+'.jpg',backdrop_path:'/f'+x.id+'.jpg',genres:[{name:'Science-Fiction'},{name:'Aventure'}],
 origin_country:['FR'],original_language:'fr',vote_average:7.84,credits:{cast:[{id:1,name:'Anne Un',character:'Zoé',profile_path:'/a.jpg'}],crew:[{id:2,name:'Jean Réal',job:'Director'}]},...x});
// Répond à la place de TMDB. Une recherche ne connaît que les films donnés.
const tmdb=({films=[],series=[],appels=[],cle=true,code=200})=>async page=>{
 if(cle)await page.evaluate(()=>localStorage.setItem('poloflix.tmdb','a'.repeat(32)));
 await page.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://api.themoviedb.org/**',r=>{
  const u=new URL(r.request().url()),q=(u.searchParams.get('query')||'').toLowerCase(),id=Number((u.pathname.match(/\/(?:movie|tv)\/(\d+)/)||[])[1]);
  appels.push(u.pathname.slice(3)+(q?' '+q+' '+(u.searchParams.get('year')||''):''));
  if(code!==200)return r.fulfill({status:code,headers:ouvert,json:{}});
  const json=u.pathname.endsWith('/search/movie')?{results:films.filter(f=>f.title.toLowerCase().includes(q)||f.original_title.toLowerCase().includes(q))}:
   u.pathname.endsWith('/search/tv')?{results:series.filter(s=>s.original_name.toLowerCase().includes(q))}:
   /\/movie\/\d+$/.test(u.pathname)?detail(films.find(f=>f.id===id)):
   /season/.test(u.pathname)?{episodes:[1,2,3].map(n=>({episode_number:n,name:'Titre '+n,overview:'Texte '+n,air_date:'2025-10-0'+n,still_path:'/s'+n+'.jpg'}))}:
   {...series.find(s=>s.id===id),overview:'Résumé de la série.',poster_path:'/serie.jpg',backdrop_path:'/fond.jpg',genres:[{name:'Action & Adventure'},{name:'Drame'}],origin_country:['US'],original_language:'en',vote_average:8,
    aggregate_credits:{cast:[{id:3,name:'Bill Clown',roles:[{character:'Pennywise'}],profile_path:'/b.jpg'}]},external_ids:{}};
  return r.fulfill({headers:ouvert,json})
 })
};
const cas=(nom,{videos,avant,profil},fn)=>test(nom,async()=>{
 const page=await app.ouvrir(doc(videos),{etat:etat(profil),avant});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const lire=(page,f)=>page.evaluate(id=>{const f=by(id);return {title:f.title,year:f.year,art:f.art,story:f.story,genres:f.genres,director:f.director,cast:f.cast,country:f.country,language:f.language,rating:f.rating}},idTV(f));
const fini=page=>page.waitForFunction(()=>typeof completeSheets==='function').then(()=>page.evaluate(()=>completeSheets()));

const inception=nue('Le.Titre.2010.MULTi.1080p.BluRay.x264'),appels=[];
cas('film déjà importé sans fiche : jaquette, résumé, genres et équipe, gardés dans la TV',{videos:[garni,inception],avant:tmdb({films:[film(1,'Le Titre',1980),film(2,'Le Titre',2010)],appels})},async page=>{
 await fini(page);
 const f=await lire(page,inception);
 assert.deepEqual(f,{title:'Le Titre',year:2010,art:'https://image.tmdb.org/t/p/w500/p2.jpg',story:'Résumé de Le Titre.',genres:['Science-fiction','Aventure','Français'],director:'Jean Réal',cast:'Anne Un',country:'France',language:'français',rating:7.8});
 assert.equal((await lire(page,garni)).story,'Son résumé.','une fiche existante ne change pas');
 assert.match(await page.textContent('#toast'),/Fiche complétée · Le Titre/);
 await page.click('[data-a="films"]');
 assert.equal(await imageChargee(page.locator('.grid [data-a="open-'+idTV(inception)+'"] img[src]')),f.art);
 assert.equal(await page.locator('.chip',{hasText:'Science-fiction'}).count(),1,'le nouveau genre devient un filtre');
 await page.click('.grid [data-a="open-'+idTV(inception)+'"]');
 assert.doesNotMatch(await page.innerText('.filmPanel'),/Note TMDB|7,8/,'la note de TMDB n’est pas affichée');
 assert.ok(appels.every(a=>!/1080|bluray|192\.168/i.test(a)),'seul le titre est envoyé');
 await page.keyboard.press('Escape');
 // Au lancement suivant, la fiche est là avant toute demande.
 await page.route('https://api.themoviedb.org/**',r=>r.abort());
 await page.reload();await page.waitForFunction(()=>window.POLOFLIX_MEDIA&&document.querySelector('#setup').hidden);
 assert.equal((await lire(page,inception)).art,f.art)
});
const derry=[1,2].map(e=>nue('IT Welcome to Derry S01E0'+e,{serial:'IT Welcome to Derry',sn:1,en:e,title:'IT Welcome to Derry · S01E0'+e}));
cas('série sans fiche : jaquette dans les rayons sans avoir à l’ouvrir',{videos:[garni,...derry],avant:tmdb({series:[{id:9,name:'Ça : Bienvenue à Derry',original_name:'IT: Welcome to Derry',first_air_date:'2025-10-26'},{id:8,name:'x',original_name:'it welcome to derry fan film',first_air_date:'2020-01-01'}].map(s=>({...s,original_name:s.original_name.replace(':','')}))})},async page=>{
 await fini(page);
 const f=await lire(page,derry[1]);
 assert.equal(f.art,'https://image.tmdb.org/t/p/w500/serie.jpg');
 assert.deepEqual(f.genres,['Action','Aventure','Drame']);
 assert.equal(f.title,'IT Welcome to Derry · S01E02');
 await page.click('[data-a="series"]');
 assert.equal(await imageChargee(page.locator('.grid .serie img[src]')),f.art);
 await page.click('.grid .serie');
 assert.match(await page.innerText('.epPlot'),/Résumé de la série/);
 assert.equal(await page.locator('.personTile[data-who="Bill Clown"] .who > span').innerText(),'Pennywise')
});
const ancien=episode('Ma Série',1,1,{art:garni.art,genres:['Western'],people:[{name:'Léa Crée',role:'Création',category:'creator',photo:''}]}),nouveau=nue('Ma Série S02E01',{serial:'Ma Série',sn:2,en:1,title:'Ma Série · S02E01'}),aucun=[];
cas('nouvel épisode d’une série connue : reprend sa fiche sans rien demander',{videos:[nouveau,ancien],avant:tmdb({appels:aucun})},async page=>{
 await page.evaluate(()=>updateMedia([by(films[0].id)]));await fini(page);
 const f=await lire(page,nouveau);
 assert.equal(f.art,garni.art);assert.deepEqual(f.genres,['Western']);
 // Le rayon « Nouveautés » interroge TMDB de son côté : seules les demandes de fiches comptent.
 assert.deepEqual(aucun.filter(a=>a!=='discover/movie'),[])
});
const sansAnnee=nue('Homonyme',{mediaSeconds:95*60}),flou=nue('Flou'),perso=nue('Anniversaire Mamie',{mediaSeconds:600}),telephone=nue('VID_20240712_1530'),prive=[];
cas('homonymes, vidéos personnelles et titres inconnus : jamais une fiche au hasard',{videos:[garni,sansAnnee,flou,perso,telephone],
 avant:tmdb({appels:prive,films:[film(1,'Homonyme',1980,{runtime:180,vote_count:900}),film(2,'Homonyme',2015,{runtime:94}),film(3,'Flou',1990),film(4,'Flou',2001),film(5,'Anniversaire Mamie',2001)]})},async page=>{
 await fini(page);
 assert.equal((await lire(page,sansAnnee)).year,2015,'la durée du fichier choisit');
 for(const f of [flou,perso,telephone])assert.equal((await lire(page,f)).art,'');
 assert.ok(prive.every(a=>!/mamie|vid/.test(a)),'les vidéos personnelles ne sont pas envoyées');
 await page.evaluate(()=>settings());
 assert.match(await page.innerText('.sheetsNote'),/Sans fiche : Flou, Anniversaire Mamie, VID_20240712_1530/);
 const n=prive.length;await fini(page);
 assert.equal(prive.length,n,'un titre introuvable n’est pas redemandé à chaque lancement')
});
cas('noms de fichiers : titre et année',{videos:[garni]},async page=>{
 const lus=await page.evaluate(()=>['Blade.Runner.2049.2017.2160p.mkv','1917 (2019).mkv','2012.mkv','Wonder Woman 1984.mkv','The French Dispatch.mkv','[Groupe] Amélie (2001) [1080p].mkv','Charlotte s Web.avi','Dune.FRENCH.BDRip.x264.mkv','IMG_1234.MOV'].map(n=>fileTitles(n).map(t=>t.title+'|'+t.year)));
 assert.deepEqual(lus,[['Blade Runner 2049|2017','Blade Runner 2049 2017|0'],['1917|2019','1917 (2019)|0'],['2012|0'],['Wonder Woman|1984','Wonder Woman 1984|0'],['The French Dispatch|0'],['Amélie|2001','Amélie (2001)|0'],['Charlotte s Web|0'],['Dune|0'],[]])
});
cas('hors ligne : rien ne change et l’essai suivant reste possible',{videos:[garni,inception]},async page=>{
 await fini(page);
 assert.equal((await lire(page,inception)).art,'');
 assert.equal(await page.evaluate(()=>Object.keys(webSheets).length),0)
});
// Sans clé, ou si TMDB refuse : Wikidata reconnaît le film, Cinemeta donne l'affiche, Wikipédia le résumé.
const libre=options=>async page=>{
 await tmdb(options)(page);
 const lignes=rows=>({results:{bindings:rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,{value:v}])))}});
 await page.route('https://www.wikidata.org/**',r=>{
  const u=new URL(r.request().url());
  return r.fulfill({headers:ouvert,json:u.searchParams.get('action')==='query'?{query:{search:[{title:'Q5'}]}}:{entities:{Q5:{sitelinks:{frwiki:{title:'Le Titre'}}}}}})
 });
 await page.route('https://query.wikidata.org/**',r=>{
  const s=new URL(r.request().url()).searchParams.get('query'),t='http://www.wikidata.org/entity/Q5';
  return r.fulfill({headers:ouvert,json:lignes(s.includes('?links')?[{t,l:'Le Titre',lang:'fr',d:'2010-07-21T00:00:00Z',min:'148',imdb:'tt55',links:'80'},{t,l:'Le Titre',lang:'fr',d:'2010-07-08T00:00:00Z',imdb:'tt55',links:'80'}]:
   s.includes('P495')?[{c:'États-Unis'},{o:'anglais'}]:[])})
 });
 await page.route('https://v3-cinemeta.strem.io/**',r=>r.fulfill({headers:ouvert,json:{meta:{poster:'https://images.metahub.space/poster/medium/tt55/img',background:'https://images.metahub.space/background/medium/tt55/img',genres:['Adventure','Sci-Fi'],cast:['Anne Un'],director:['Jean Réal'],imdbRating:'8.8'}}}));
 await page.route('https://images.metahub.space/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://fr.wikipedia.org/**',r=>r.fulfill({headers:ouvert,json:{query:{pages:{1:{extract:'Le Titre est un film.'}}}}}))
};
for(const [nom,options] of [['sans clé TMDB',{cle:false}],['clé TMDB refusée',{code:401}]])cas(nom+' : les sources libres donnent la fiche',{videos:[garni,inception],avant:libre(options)},async page=>{
 await fini(page);
 assert.deepEqual(await lire(page,inception),{title:'Le Titre',year:2010,art:'https://images.metahub.space/poster/medium/tt55/img',story:'Le Titre est un film.',genres:['Aventure','Science-fiction'],director:'Jean Réal',cast:'Anne Un',country:'États-Unis',language:'anglais',rating:8.8})
});
cas('affiche inaccessible : le titre s’affiche à sa place',{videos:[garni,inception],avant:async page=>{await tmdb({films:[film(2,'Le Titre',2010)]})(page);await page.route('https://image.tmdb.org/**',r=>r.abort())}},async page=>{
 await fini(page);await page.click('[data-a="films"]');
 await page.waitForFunction(id=>/Le Titre/.test((document.querySelector('.grid [data-a="open-'+id+'"] .caption')||{}).textContent||''),idTV(inception))
});
// ——— Texte court en haut de la fiche, résumé complet en bas ———
const long='M. Jean Petit quitte la ville de J. R. Dupont pour retrouver sa sœur disparue depuis dix ans. Il découvre alors un secret de famille. '+'La suite du récit ajoute bien des détails. '.repeat(9).trim();
const textes=page=>page.evaluate(()=>({haut:document.querySelector('.filmPanel .plot').textContent,bas:Array.from(document.querySelectorAll('.specs .about p')).map(p=>p.textContent)}));
test('fiche : le début du résumé en haut sans phrase coupée, le résumé complet en bas, jamais deux fois le même texte',async()=>{
 const page=await app.ouvrir(doc([video('Long',{story:long}),video('Court',{story:'Une seule phrase suffit ici.'}),video('Muet',{story:''})]),{etat:etat({})});
 try{
  const lire=async titre=>{await page.evaluate(t=>details(films.find(f=>f.title===t)),titre);return textes(page)};
  assert.deepEqual(await lire('Long'),{haut:'M. Jean Petit quitte la ville de J. R. Dupont pour retrouver sa sœur disparue depuis dix ans.',bas:[long]});
  assert.deepEqual(await lire('Court'),{haut:'Une seule phrase suffit ici.',bas:[]});
  assert.deepEqual(await lire('Muet'),{haut:'Résumé indisponible.',bas:[]});
  assert.deepEqual(page.erreurs,[])
 }finally{await page.context().close()}
});
