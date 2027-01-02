'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,episode,doc,etat,idTV,imageChargee}=require('./outils');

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
const ouvrirEpisodes=async page=>{await ouvrir(page);await page.click('.epMore')};
const texte=(page,n)=>page.locator('.epPlay').nth(n).innerText();

const appels=[];
cas('série : image, titre, date, note et résumé de chaque épisode',{avant:tvmaze([fiche(7,'Ma Serie',2020)],{7:[1,2,3].map(n=>ep(n))},appels)},async page=>{
 await ouvrirEpisodes(page);
 await page.keyboard.press('ArrowDown');
 await page.waitForSelector('.epThumb .still');
 assert.equal(await page.locator('.still').count(),3);
 assert.match(await texte(page,1),/Titre 2[\s\S]*Épisode 2 · 2 févr\. 2020 · ★ 8,1[\s\S]*Résumé 2 <img src=x>/);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.a),'episode-'+idTV(serie[1]),'la sélection ne bouge pas');
 // Deuxième ouverture après redémarrage : tout vient de la mémoire de la TV.
 const avant=appels.length;
 await page.reload();await page.waitForSelector('[data-a="series"]');
 await ouvrirEpisodes(page);await page.waitForSelector('.still');
 assert.equal(appels.length,avant);
 assert.ok(appels.every(u=>!/192\.168|\.mkv|Ana/.test(u)))
});
cas('fiche d’un épisode : son résumé, puis celui de la série plus bas',{avant:tvmaze([fiche(7,'Ma Série',2020)],{7:[1,2,3].map(n=>ep(n))})},async page=>{
 await ouvrirEpisodes(page);await page.waitForSelector('.still');
 await page.locator('.epInfo').first().click();
 assert.match(await page.innerText('.plot'),/Résumé 1/);
 assert.match(await page.textContent('.filmType'),/Titre 1/);
 assert.match(await page.innerText('.specs'),/Résumé de la série/)
});
cas('homonyme d’une autre année : la bonne série est choisie',{avant:tvmaze([fiche(1,'Ma Série',1978),fiche(2,'Ma Série',2020)],{1:[1,2,3].map(n=>ep(n,{name:'Ancien'})),2:[1,2,3].map(n=>ep(n))})},async page=>{
 await ouvrirEpisodes(page);await page.waitForSelector('.still');
 assert.match(await texte(page,0),/Titre 1/)
});
cas('série non reconnue ou numérotée autrement : aucun aperçu',{avant:tvmaze([fiche(1,'Autre chose',1990),fiche(2,'Ma Série',2020)],{1:[1,2,3].map(n=>ep(n)),2:[ep(1,{season:4})]})},async page=>{
 await ouvrirEpisodes(page);await page.waitForTimeout(400);
 assert.equal(await page.locator('.still').count(),0);
 assert.match(await texte(page,0),/Épisode 1/)
});
cas('sans Internet : la liste reste utilisable, reprise comprise',{profil:{resume:{[idTV(serie[1])]:{t:600,d:2400,stamp:1}},seen:{[idTV(serie[0])]:1}}},async page=>{
 await ouvrirEpisodes(page);
 assert.match(await texte(page,0),/Vu/);
 assert.match(await texte(page,1),/Reprendre à 10:00/);
 assert.equal(await page.locator('.epBar b').getAttribute('style'),'width:25%')
});
const doublons=[serie[0],{...episode('Ma Série',1,1,{year:2020}),id:'f'.repeat(24),name:'Ma Série S1E1 VO.mkv'}];
cas('deux fichiers du même épisode gardent leur nom',{videos:doublons,avant:tvmaze([fiche(7,'Ma Série',2020)],{7:[ep(1)]})},async page=>{
 await ouvrirEpisodes(page);await page.waitForSelector('.still');
 assert.match(await texte(page,0)+await texte(page,1),/VO\.mkv/)
});

const cle='0123456789abcdef0123456789abcdef';
const tmdb=(saison,appels=[])=>async page=>{
 await tvmaze([fiche(7,'Ma Série',2020)],{7:[1,2,3].map(n=>ep(n))})(page);
 await page.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://api.themoviedb.org/**',r=>{
  const u=new URL(r.request().url());appels.push(u.href);
  const bon=u.searchParams.get('api_key')===cle,json=!bon?{}:u.pathname.includes('/search/')?{results:[{id:9,name:'Ma Série',original_name:'My Show',first_air_date:'2020-01-01'}]}:
   u.pathname.includes('/season/')?{episodes:saison}:{};
  return r.fulfill({status:bon?200:401,headers:{'access-control-allow-origin':'*'},json})
 })
};
const fr=(n,extra)=>({episode_number:n,name:'Titre français '+n,overview:'Résumé français '+n,air_date:'2020-02-0'+n,vote_average:7.456,still_path:'/abc'+n+'.jpg',...extra});
const saisirCle=async(page,valeur)=>{
 await page.click('[data-a="profiles"]');await page.click('#overlay [data-a="settings"]');await page.click('#overlay [data-a="tmdb"]');
 await page.keyboard.type(valeur);await page.keyboard.press('Enter');await page.keyboard.press('Enter')
};
cas('clé TMDB saisie à la télécommande : les fiches anglaises passent en français',{avant:tmdb([fr(1),fr(2,{overview:'',name:'Épisode 2'}),fr(3,{overview:'',air_date:'2021-06-01'})])},async page=>{
 await ouvrirEpisodes(page);await page.waitForSelector('.still');
 assert.match(await texte(page,0),/Titre 1/);
 await saisirCle(page,cle);
 await page.waitForSelector('.settingsPanel');
 assert.match(await page.innerText('.settingsPanel .languageBtn'),/TMDB activé/);
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 await page.waitForFunction(()=>/Résumé français 1/.test(document.querySelector('.epPlay').innerText));
 assert.match(await texte(page,0),/Titre français 1[\s\S]*★ 7,5/);
 assert.match(await texte(page,1),/Titre 2[\s\S]*Résumé 2/,'l’anglais complète un résumé absent');
 assert.doesNotMatch(await texte(page,2),/Résumé 3/,'autre date : pas de mélange');
 assert.match(await imageChargee(page.locator('.epScroll li:first-child .still[src]')),/image\.tmdb\.org\/t\/p\/w300\/abc1/)
});
cas('clé TMDB refusée ou trop courte : rien n’est enregistré',{avant:tmdb([])},async page=>{
 await saisirCle(page,'abc');
 assert.match(await page.innerText('#tmdbState'),/Ici : 3/);
 await page.fill('#tmdb','f'.repeat(32));await page.click('[data-a="tmdbsave"]');
 await page.waitForFunction(()=>/refuse/.test(document.querySelector('#tmdbState').textContent));
 assert.equal(await page.evaluate(()=>localStorage.getItem('poloflix.tmdb')),null)
});

const bouton=page=>page.innerText('.epResume');
const id=n=>idTV(serie[n-1]);
for(const [nom,profil,attendu,n] of [
 ['jamais vue',{},'Voir épisode 1 · saison 1',1],
 ['épisode commencé',{seen:{[id(1)]:5},resume:{[id(2)]:{t:600,d:2400,stamp:9}}},'Reprendre épisode 2 · saison 1',2],
 ['épisode terminé',{seen:{[id(1)]:5}},'Continuer épisode 2 · saison 1',2],
 ['tout vu',{seen:{[id(1)]:5,[id(2)]:6,[id(3)]:7}},'Revoir épisode 1 · saison 1',1]
])cas('bouton principal · '+nom,{profil},async page=>{
 await ouvrir(page);
 assert.equal((await bouton(page)).trim(),attendu);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.a),'start-'+id(n));
 await page.keyboard.press('Enter');
 assert.equal(await page.evaluate(()=>mode+' '+active.id),'video '+id(n))
});
cas('la présentation se replie dans les épisodes et revient en remontant',{},async page=>{
 await ouvrir(page);
 assert.match(await page.innerText('.epIntro'),/Résumé de la série/);
 await page.keyboard.press('ArrowDown');
 assert.equal(await page.isVisible('.epIntro'),false);
 await page.keyboard.press('ArrowUp');
 assert.equal(await page.isVisible('.epIntro'),true);
 assert.equal(await page.evaluate(()=>document.activeElement.className),'btn epResume')
});

const riche=[1,2].map(e=>episode('Ma Série',1,e,{story:'Résumé.',country:'France',rating:8.2,director:'Jean Réal',cast:'Anne Un, Paul Deux'}));
const actif=page=>page.evaluate(()=>document.activeElement.dataset.a);
cas('présentation : acteurs accessibles à la télécommande, avec leur J’aime',{videos:riche},async page=>{
 await ouvrir(page);
 assert.match(await page.innerText('.epAbout'),/8,2[\s\S]*Résumé\.[\s\S]*De : Jean Réal[\s\S]*Pays : France/);
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowRight');
 const tuile=await actif(page);
 await page.keyboard.press('Enter');
 assert.equal(await page.textContent('.personBox h1'),'Anne Un');
 await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
 assert.match(await page.innerText('[data-a="likeperson"]'),/Aimé/);
 await page.keyboard.press('Escape');
 assert.equal(await actif(page),tuile);
 await page.keyboard.press('ArrowDown');
 assert.equal(await actif(page),'episode-'+idTV(riche[0]));
 await page.keyboard.press('Enter');await page.keyboard.press('Escape');
 assert.equal(await actif(page),'episode-'+idTV(riche[0]),'après la lecture, retour aux épisodes')
});
cas('Ma liste et J’aime portent sur la série entière',{videos:riche,profil:{list:[idTV(riche[1])]}},async page=>{
 await ouvrir(page);
 const profil=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('poloflix.08.tv')).users[0]);
 await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
 assert.deepEqual((await profil()).list,[]);
 assert.equal(await actif(page),'serieslist');
 // OK ouvre la bulle des avis sur « J’aime », OK le choisit.
 await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');await page.keyboard.press('Enter');
 assert.equal((await profil()).like.length,1)
});

// Cas vu sur la TV : note, année et genres, mais ni résumé ni acteurs dans la fiche.
const nue=Array.from({length:8},(_,i)=>episode('The Penguin',1,i+1,{year:2024,rating:8.6,genres:['Policier','Drame']}));
const wiki=async page=>{
 const ouvert={'access-control-allow-origin':'*'};
 await tvmaze([fiche(3,'The Penguin',2024)],{3:nue.map((_,i)=>ep(i+1))})(page);
 await page.route('https://api.tvmaze.com/shows/3?embed=cast',r=>r.fulfill({headers:ouvert,json:{name:'The Penguin',premiered:'2024-09-19',externals:{imdb:'tt15435876'},network:{country:{code:'US'}},summary:'<p>English text.</p>',
  _embedded:{cast:[{person:{name:'Colin Farrell',image:null},character:{name:'Oz Cobb'}}]}}}));
 await page.route('https://www.wikidata.org/**',r=>r.fulfill({headers:ouvert,json:r.request().url().includes('wbgetentities')?{entities:{Q1:{sitelinks:{frwiki:{title:'The Penguin'}}}}}:{query:{search:[{title:'Q1'}]}}}));
 await page.route('https://fr.wikipedia.org/**',r=>r.fulfill({headers:ouvert,json:{query:{pages:{1:{extract:'The Penguin est une mini-série.\n\n\n== Synopsis ==\nOswald Cobb monte en puissance dans le monde criminel de Gotham City, une semaine après le drame.\n\n\n== Distribution ==\nX'}}}}}))
};
cas('fiche sans résumé ni acteurs : complétée en français, sans clé',{videos:nue,avant:wiki},async page=>{
 await ouvrir(page);
 await page.waitForFunction(()=>/Oswald/.test(document.querySelector('.epPlot').textContent));
 assert.equal(await page.innerText('.epPlot'),'Oswald Cobb monte en puissance dans le monde criminel de Gotham City, une semaine après le drame.');
 assert.match(await page.innerText('.epAbout'),/8,6[\s\S]*États-Unis[\s\S]*2024/);
 assert.equal(await page.innerText('.epIntro .personTile strong'),'Colin Farrell');
 assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('epResume')),true);
 const ecart=await page.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect();return r('.epResume').top-r('.epIntro .filmMeta').bottom});
 assert.ok(ecart>=16,'bouton collé au texte : '+ecart+' px')
});
cas('épisodes : quatre lignes entières et l’invitation à passer en français',{videos:nue,avant:wiki},async page=>{
 await ouvrirEpisodes(page);await page.waitForSelector('.still');
 const entieres=()=>page.evaluate(()=>{
  const b=document.querySelector('.epScroll').getBoundingClientRect(),l=[...document.querySelectorAll('.epScroll li')].map(x=>x.getBoundingClientRect()).filter(r=>r.bottom>b.top+12&&r.top<b.bottom-12);
  return [l.length,l.every(r=>r.top>=b.top-1&&r.bottom<=b.bottom+1)]
 });
 assert.deepEqual(await entieres(),[4,true]);
 for(let i=0;i<5;i++)await page.keyboard.press('ArrowDown');
 assert.deepEqual(await entieres(),[4,true]);
 for(let i=0;i<6;i++)await page.keyboard.press('ArrowUp');
 assert.match(await page.evaluate(()=>document.activeElement.textContent),/Passer en français/);
 await page.keyboard.press('Enter');
 assert.equal(await page.isVisible('#tmdb'),true);
 await page.keyboard.press('Escape');
 assert.equal(await page.isVisible('.epScroll'),true)
});

cas('la clé saisie par un profil sert à tous, et reste après un redémarrage',{avant:tmdb([fr(1),fr(2),fr(3)])},async page=>{
 await saisirCle(page,cle);await page.waitForSelector('.settingsPanel');
 await page.reload();await page.waitForSelector('[data-a="profiles"]');
 for(const n of [1,2,3]){
  await page.click('[data-a="profiles"]');await page.click('#overlay [data-a="user-'+n+'"]');
  await ouvrirEpisodes(page);
  await page.waitForFunction(()=>/Résumé français 1/.test(document.querySelector('.epPlay').innerText));
  assert.equal(await page.isVisible('.epFrench'),false)
 }
});
cas('Réglages PoloFlix à la télécommande ; plus de bouton Sources',{},async page=>{
 await page.click('[data-a="profiles"]');await page.keyboard.press('ArrowDown');
 assert.equal(await actif(page),'prefs');
 await page.keyboard.press('ArrowRight');
 assert.equal(await actif(page),'settings');
 await page.keyboard.press('Enter');
 assert.equal(await actif(page),'tmdb');
 await page.keyboard.press('Enter');await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 assert.equal(await actif(page),'settings');
 await page.click('#overlay [data-a="prefs"]');
 assert.equal(await page.locator('[data-a="sources"],.prefPanel [data-a="tmdb"]').count(),0)
});
