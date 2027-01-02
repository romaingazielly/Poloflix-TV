'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,episode,doc,etat,idTV,imageChargee}=require('./outils');

let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const ouvert={'access-control-allow-origin':'*'};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const q=id=>'http://www.wikidata.org/entity/'+id;
const photo=nom=>'http://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(nom);
// gens : tous les homonymes. oeuvres : titres auxquels ils ont participé. equipe : crédits de l'œuvre Q900.
const reseau=({gens=[],oeuvres=[],equipe=[],personne={},appels=[],extrait='Anne Un est une actrice française.'})=>async page=>{
 const lignes=rows=>({results:{bindings:rows.map(r=>Object.fromEntries(Object.entries(r).filter(x=>x[1]).map(([k,v])=>[k,{value:v}])))}});
 await page.route('https://query.wikidata.org/**',r=>{
  const s=new URL(r.request().url()).searchParams.get('query');
  const genre=s.includes('?n ?p ?img')?'gens':s.includes('?t ?p ?l')?'oeuvres':s.includes('?prop ?p')?'equipe':'personne';
  appels.push(genre+' '+s);
  return r.fulfill({headers:ouvert,json:lignes(genre==='gens'?gens.filter(g=>s.includes('"'+g.n+'"')):genre==='oeuvres'?oeuvres:genre==='equipe'?equipe:[personne])})
 });
 await page.route('https://commons.wikimedia.org/**',r=>r.request().url().includes('api.php')?
  (appels.push('photos '+r.request().url()),r.fulfill({headers:ouvert,json:{query:{pages:new URL(r.request().url()).searchParams.get('titles').split('|').map(title=>({title,imageinfo:[
   {thumburl:'https://thumb.wikimedia.org/330px-'+encodeURIComponent(title.slice(5)),extmetadata:{Artist:{value:'<a href="x">Jo Photo</a>'},LicenseShortName:{value:'CC BY-SA 4.0'}}}]}))}}})):r.abort());
 await page.route('https://thumb.wikimedia.org/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://fr.wikipedia.org/**',r=>{appels.push('wikipedia '+r.request().url());return r.fulfill({headers:ouvert,json:{query:{pages:{1:{extract:extrait}}}}})})
};
const cas=(nom,{videos,avant,cle},fn)=>test(nom,async()=>{
 const page=await app.ouvrir(doc(videos),{etat:etat(),avant:async page=>{
  if(cle)await page.evaluate(()=>localStorage.setItem('poloflix.tmdb','a'.repeat(32)));
  if(avant)await avant(page)
 }});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const film=video('Le Titre',{cast:'Anne Un, Paul Deux',director:'Jean Réal',writers:'Jean Réal, Eva Plume (screenplay)',year:2010});
const autre=video('Autre Film',{cast:'Anne Un',year:2015});
const ouvrir=async(page,f=film)=>{await page.click('[data-a="films"]');await page.click('.grid [data-a="open-'+idTV(f)+'"]')};
const tuile=(page,nom)=>page.locator('.personTile[data-who="'+nom+'"]');
const bio=(page,motif)=>page.waitForFunction(m=>new RegExp(m).test(document.querySelector('#bio').textContent),motif);
const monde={
 gens:[{n:'Anne Un',p:q('Q1'),img:photo('Anne Un (2020).jpg')},{n:'Paul Deux',p:q('Q2'),img:photo('Paul acteur.jpg')},{n:'Paul Deux',p:q('Q3'),img:photo('Paul homonyme.jpg')},{n:'Jean Réal',p:q('Q4')}],
 oeuvres:[{t:q('Q900'),p:q('Q2'),l:'Le Titre'},{t:q('Q901'),p:q('Q3'),l:'Rien à voir'}],
 equipe:[{prop:'http://www.wikidata.org/prop/direct/P161',p:q('Q2'),n:'Paul Deux',l:'fr',img:photo('Paul acteur.jpg')}],
 personne:{desc:'actrice française',b:'1975-09-30T00:00:00Z',bp:'11',place:'Paris',art:'https://fr.wikipedia.org/wiki/Anne_Un'}
};

test('photos, biographie, dates et titres de la collection, sans clé',async()=>{
 const appels=[],page=await app.ouvrir(doc([film,autre]),{etat:etat(),avant:reseau({...monde,appels})});
 try{
  await page.waitForSelector('[data-a="films"]');
  assert.deepEqual(appels,[],'rien n’est demandé à l’accueil');
  await ouvrir(page);
  await tuile(page,'Anne Un').locator('img').waitFor();
  assert.match(await imageChargee(tuile(page,'Anne Un').locator('img[src]')),/330px-Anne%20Un%20\(2020\)\.jpg$/);
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.a),'play','la sélection ne bouge pas');
  await tuile(page,'Anne Un').click();await bio(page,'actrice française');
  assert.match(await page.innerText('#personFacts'),/Naissance : 30 septembre 1975 à Paris · \d+ ans/);
  assert.equal(await page.textContent('#personCredit'),'Texte : Wikipédia, CC BY-SA · Photo : Jo Photo, CC BY-SA 4.0, Wikimedia Commons');
  assert.equal(await page.locator('.works .work').count(),2);
  assert.equal(appels.filter(a=>a.startsWith('photos')).length,1,'une seule demande pour toute l’équipe');
  const avant=appels.length;
  await page.reload();await page.waitForSelector('[data-a="films"]');
  await ouvrir(page);await tuile(page,'Anne Un').click();await bio(page,'actrice française');
  assert.equal(appels.length,avant,'la fiche reste dans la TV');
  assert.deepEqual(page.erreurs,[])
 }finally{await page.context().close()}
});
cas('homonymes : le titre désigne la bonne personne',{videos:[film],avant:reseau(monde)},async page=>{
 await ouvrir(page);await tuile(page,'Paul Deux').locator('img').waitFor();
 assert.match(await imageChargee(tuile(page,'Paul Deux').locator('img[src]')),/Paul%20acteur/)
});
cas('homonymes sans lien avec le titre : aucune photo, aucune fiche inventée',{videos:[film],avant:reseau({...monde,oeuvres:[],equipe:[]})},async page=>{
 await ouvrir(page);await tuile(page,'Anne Un').locator('img').waitFor();
 assert.equal(await tuile(page,'Paul Deux').locator('img').count(),0);
 await tuile(page,'Paul Deux').click();await bio(page,'Plusieurs personnes portent ce nom')
});
cas('réalisateur et scénariste : une vignette par personne, fiche sans photo ni article',{videos:[film],avant:reseau({...monde,personne:{desc:'réalisateur français',b:'1950-01-01T00:00:00Z',bp:'9',d:'2001-05-02T00:00:00Z',dp:'11'}})},async page=>{
 await ouvrir(page);
 assert.equal(await tuile(page,'Jean Réal').count(),1);
 assert.equal(await tuile(page,'Jean Réal').locator('.who > span').innerText(),'Réalisation et scénario');
 assert.equal(await tuile(page,'Eva Plume').locator('.who > span').innerText(),'Scénario');
 assert.equal(await page.innerText('.maker b'),'Jean Réal');
 await tuile(page,'Jean Réal').click();await bio(page,'^Réalisateur français\\.$');
 assert.match(await page.innerText('#personFacts'),/Naissance : 1950\s+Décès : 2 mai 2001$/);
 assert.equal(await page.locator('.personInfo .face img').count(),0)
});
cas('Wikipédia muette et Wikidata en panne une fois : dates et métier quand même',{videos:[film],avant:async page=>{
 let pannes=0;
 await reseau(monde)(page);
 await page.route('https://fr.wikipedia.org/**',r=>r.abort());
 await page.route('https://query.wikidata.org/**',r=>pannes++?r.fallback():r.fulfill({status:502,headers:ouvert,body:''}))
}},async page=>{
 await ouvrir(page);await tuile(page,'Anne Un').click();await bio(page,'^Actrice française\\.$');
 assert.match(await page.innerText('#personFacts'),/30 septembre 1975/)
});
cas('hors ligne : la fiche le dit et le J’aime marche',{videos:[film]},async page=>{
 await ouvrir(page);await tuile(page,'Anne Un').click();await bio(page,'connexion Internet');
 await page.click('[data-a="likeperson"]');
 assert.match(await page.innerText('[data-a="likeperson"]'),/Aimé/);
 await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.who),'Anne Un')
});
cas('série : créateurs et acteurs trouvés par l’identifiant IMDb',{videos:[1,2].map(e=>episode('Ma Série',1,e,{year:2020})),avant:async page=>{
 await reseau({...monde,equipe:[{prop:'x/P170',p:q('Q7'),n:'Léa Crée',l:'fr'},{prop:'x/P58',p:q('Q7'),n:'Léa Crée',l:'fr'},{prop:'x/P161',p:q('Q1'),n:'Anne Un',l:'en',img:photo('Anne.jpg')}]})(page);
 await page.route('https://api.tvmaze.com/**',r=>{
  const url=r.request().url();
  return r.fulfill({headers:ouvert,json:url.includes('episodes')?[1,2].map(n=>({season:1,number:n,name:'T',airdate:'2020-01-01'})):url.includes('search')?[{show:{id:5,name:'Ma Série',premiered:'2020-01-01'}}]:
   {externals:{imdb:'tt123'},_embedded:{cast:[{person:{name:'Anne Un'},character:{name:'Zoé'}}]}}})
 })
}},async page=>{
 await page.click('[data-a="series"]');await page.click('.grid .poster');
 await tuile(page,'Anne Un').locator('img').waitFor();
 assert.equal(await tuile(page,'Anne Un').locator('.who > span').innerText(),'Zoé');
 assert.equal(await tuile(page,'Léa Crée').locator('.who > span').innerText(),'Création et scénario');
 assert.match(await page.innerText('.epAbout'),/De : Léa Crée/);
 assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('epResume')),true);
 await tuile(page,'Anne Un').click();await bio(page,'actrice française')
});
cas('avec une clé TMDB : photos et biographie de TMDB, Wikidata pour le reste',{videos:[film],cle:true,avant:async page=>{
 await reseau({...monde,gens:[]})(page);
 await page.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://api.themoviedb.org/**',r=>{
  const url=r.request().url();
  return r.fulfill({headers:ouvert,json:url.includes('search')?{results:[{id:1,title:'Le Titre',release_date:'1980-01-01'},{id:2,title:'Le Titre',release_date:'2010-05-01'}]}:
   url.includes('movie/2?append_to_response=credits')?{tagline:'Une accroche courte.',credits:{cast:[{id:11,name:'Anne Un',character:'Zoé',profile_path:'/anne.jpg'}],crew:[{id:12,name:'Jean Réal',job:'Director'}]}}:
   url.includes('person/11')?{biography:'Biographie de TMDB.',birthday:'1975-09-30',profile_path:'/anne.jpg'}:{}})
 })
}},async page=>{
 await ouvrir(page);await tuile(page,'Anne Un').locator('img').waitFor();
 assert.equal(await imageChargee(tuile(page,'Anne Un').locator('img[src]')),'https://image.tmdb.org/t/p/w185/anne.jpg');
 // L'accroche arrive avec l'équipe et prend la place du début du résumé.
 assert.equal(await page.innerText('.filmPanel .plot'),'Une accroche courte.');
 await tuile(page,'Anne Un').click();await bio(page,'^Biographie de TMDB\\.$')
});
