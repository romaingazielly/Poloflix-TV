'use strict';
// Compléments de la fiche : notes de la presse, bande-annonce en fond de fiche, correction de la fiche.
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,episode,doc,etat,idTV,grandCatalogue}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const ouvert={'access-control-allow-origin':'*'};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const film=video('Le Titre',{year:2010,rating:7.5,story:'Le résumé du catalogue.'}),autre=video('Autre Film',{year:2015});
const serie=[1,2].map(n=>episode('Ma Série',1,n,{year:2020}));
const cas=(nom,options,fn)=>test(nom,async()=>{
 const page=await app.ouvrir(doc(options.videos||[film,autre]),{etat:etat(options.profil),images:!!options.images,avant:async page=>{
  if(options.cle)await page.evaluate(()=>localStorage.setItem('poloflix.tmdb','a'.repeat(32)));
  if(options.avant)await options.avant(page)
 }});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const ouvrir=async(page,f=film)=>{await page.click('[data-a="films"]');await page.click('.grid [data-a="open-'+idTV(f)+'"]')};
const focus=page=>page.evaluate(()=>document.activeElement.dataset.a);

// Wikidata : les notes du film Q900. Un homonyme de 1950 porte le même titre.
const q=id=>({type:'uri',value:'http://www.wikidata.org/entity/'+id}),v=value=>({type:'literal',value});
const note=(par,score,methode,titre={})=>({by:q(par),score:v(score),...(methode?{how:q(methode)}:{}),...titre});
const notes=titre=>[note('Q37312','8.8/10','',titre),note('Q105584','8.1/10','Q108403540',titre),note('Q105584','87%','Q108403393',titre),note('Q150248','74/100','',titre)];
const wikidata=(demandes,parTitre)=>page=>page.route('https://query.wikidata.org/**',r=>{
 const query=new URL(r.request().url()).searchParams.get('query');
 if(!/P444/.test(query))return r.fulfill({headers:ouvert,json:{results:{bindings:[]}}});
 demandes.push(query);
 const bon={t:q('Q900'),l:v('Le Titre'),d:v('2010-05-01T00:00:00Z')},homonyme={t:q('Q901'),l:v('Le Titre'),d:v('1950-01-01T00:00:00Z')};
 return r.fulfill({headers:ouvert,json:{results:{bindings:parTitre?[...notes(bon),note('Q37312','2.0/10','',homonyme)]:notes()}}})
});

const sansCle=[];
cas('notes de la presse sans clé : le bon film par son titre et son année, gardées par la TV',{avant:wikidata(sansCle,true)},async page=>{
 await ouvrir(page);
 await page.waitForSelector('.filmScores [aria-label^="Metacritic"]');
 // La note IMDb du catalogue passe avant celle de Wikidata. Le Tomatomètre passe avant la note moyenne de Rotten Tomatoes.
 assert.deepEqual(await page.$$eval('.filmScores .scoreBy',list=>list.map(x=>x.getAttribute('aria-label'))),['IMDb : 7,5 / 10','Rotten Tomatoes : 87 %','Metacritic : 74 / 100']);
 // Des logos à la place des noms, juste au-dessus du résumé.
 assert.deepEqual(await page.$$eval('.filmScores .scoreBy',list=>list.map(x=>[x.textContent,x.querySelectorAll('svg').length])),[['7,5',1],['87 %',1],['74',1]]);
 assert.equal(await page.evaluate(()=>document.querySelector('.filmScores').nextElementSibling.className),'plot');
 const lignes=await page.$$eval('.specRows p',list=>list.map(x=>x.textContent.trim()));
 assert.ok(lignes.length&&!lignes.some(x=>/IMDb|Rotten|Metacritic/.test(x)),'les notes ne sont qu’en haut : '+lignes.join(' | '));
 assert.equal(await focus(page),'play','la sélection ne bouge pas');
 assert.equal(sansCle.length,1);
 assert.match(sansCle[0],/inlabel:\\"Le Titre\\"/);
 assert.ok(!/Ana|Bob|192\.168|\.mkv/.test(sansCle[0]));
 // Sans clé TMDB : ni bande-annonce, ni demande à TMDB ou à YouTube (elles feraient échouer le test).
 assert.equal(await page.locator('[data-a="trailer"]').count(),0);
 await page.reload();await page.waitForSelector('[data-a="films"]');
 await ouvrir(page);
 assert.deepEqual(await page.$$eval('.filmScores .scoreBy',list=>list.map(x=>x.getAttribute('aria-label'))),['IMDb : 7,5 / 10','Rotten Tomatoes : 87 %','Metacritic : 74 / 100']);
 assert.equal(sansCle.length,1,'les notes restent dans la TV')
});

// Un film récent reconnu chez TMDB : Wikidata n'a pas sa note IMDb, Cinemeta la donne. Une panne n'efface rien.
const tardif=video('Le Récent',{year:2026,rating:0}),chezCinemeta=[];
cas('note IMDb absente de Wikidata : Cinemeta la donne, la tache verte sous 60 %',{videos:[tardif,autre],cle:true,avant:async page=>{
 await page.route('https://api.themoviedb.org/**',r=>{
  const chemin=new URL(r.request().url()).pathname;
  return r.fulfill({headers:ouvert,json:/\/external_ids$/.test(chemin)?{imdb_id:'tt0000055'}:/search\/movie$/.test(chemin)?{results:[{id:55,title:'Le Récent',original_title:'Le Récent',release_date:'2026-01-01'}]}:{results:[]}})
 });
 await page.route('https://query.wikidata.org/**',r=>r.fulfill({headers:ouvert,json:{results:{bindings:/P444/.test(new URL(r.request().url()).searchParams.get('query'))?[note('Q105584','39%','Q108403393')]:[]}}}));
 await page.route('https://v3-cinemeta.strem.io/**',r=>{chezCinemeta.push(r.request().url());return r.fulfill({headers:ouvert,json:{meta:{imdbRating:'6.9'}}})})
}},async page=>{
 await ouvrir(page,tardif);
 await page.waitForSelector('.filmScores .scoreBy');
 assert.deepEqual(await page.$$eval('.filmScores .scoreBy',list=>list.map(x=>x.getAttribute('aria-label'))),['IMDb : 6,9 / 10','Rotten Tomatoes : 39 %']);
 assert.match(await page.innerHTML('.filmScores .scoreBy:last-child'),/#0fc755/);
 assert.deepEqual(chezCinemeta,['https://v3-cinemeta.strem.io/meta/movie/tt0000055.json'],'seul l’identifiant IMDb est envoyé')
});

// Fiche de la série déjà dans la TV, avec son identifiant IMDb.
const ficheSerie=page=>page.evaluate(async()=>{
 const db=await new Promise((ok,ko)=>{const q=indexedDB.open('poloflix-collection-4',1);q.onsuccess=()=>ok(q.result);q.onerror=ko});
 const entree=n=>({name:'Titre '+n,story:'Résumé '+n,date:'2020-02-0'+n,rating:8,image:'https://static.tvmaze.com/'+n+'.jpg'});
 await new Promise((ok,ko)=>{
  const tx=db.transaction('local','readwrite');
  tx.objectStore('local').put({stamp:Date.now(),entries:{'1-1':entree(1),'1-2':entree(2)},french:false,sheet:{imdb:'tt1234567',ended:true,story:'',art:'',backdrop:'',genres:[],people:[]}},'episodes:Ma Série');
  tx.oncomplete=ok;tx.onerror=ko
 });
 db.close()
});
const pourSerie=[];
cas('série : ses notes par l’identifiant IMDb, au-dessus de son résumé',{videos:serie,avant:async page=>{await ficheSerie(page);await wikidata(pourSerie,false)(page)}},async page=>{
 await page.click('[data-a="series"]');await page.click('.grid .poster');
 await page.waitForSelector('.epAbout .scoreLine .scoreBy');
 assert.deepEqual(await page.$$eval('.epAbout .scoreLine .scoreBy',list=>list.map(x=>x.getAttribute('aria-label'))),['IMDb : 8,8 / 10','Rotten Tomatoes : 87 %','Metacritic : 74 / 100']);
 assert.equal(await page.evaluate(()=>document.querySelector('.scoreLine').nextElementSibling.className),'epPlot');
 assert.equal(pourSerie.length,1);
 assert.match(pourSerie[0],/wdt:P345 "tt1234567"/);
 assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('epResume')),true)
});

// TMDB : le film du catalogue (55), un autre film au même titre (77), leurs vidéos et leurs affiches.
const tmdb=(appels,videos)=>async page=>{
 await page.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/png',body:pixel}));
 await page.route('https://api.themoviedb.org/**',r=>{
  const url=new URL(r.request().url()),chemin=url.pathname.slice(3),json=x=>r.fulfill({headers:ouvert,json:x});
  appels.push(chemin+url.search.replace(/&?api_key=[^&]*/,''));
  if(chemin==='search/movie')return json({results:/Titre/.test(url.searchParams.get('query'))?[
   {id:55,title:'Le Titre',original_title:'Le Titre',release_date:'2010-03-03',poster_path:'/p55.jpg'},
   {id:77,title:'Le Titre',original_title:'The Good One',release_date:'1999-01-01',poster_path:'/p77.jpg'}]:[]});
  if(/^movie\/\d+\/videos$/.test(chemin))return json({results:videos});
  if(chemin==='movie/55/images'||chemin==='movie/77/images')return json({posters:[{file_path:'/en.jpg',iso_639_1:'en'},{file_path:'/fr.jpg',iso_639_1:'fr'},{file_path:'/nu.jpg',iso_639_1:null}]});
  if(chemin==='movie/77')return json({id:77,title:'Le Bon Film',original_title:'The Good One',release_date:'1999-01-01',runtime:111,overview:'Le bon résumé.',poster_path:'/bon.jpg',backdrop_path:'/fond.jpg',
   genres:[{name:'Comédie'}],origin_country:['FR'],original_language:'fr',vote_average:7.4,imdb_id:'tt0000077',belongs_to_collection:null,
   credits:{cast:[{id:1,name:'Anne Un',character:'Elle'}],crew:[{id:2,name:'Jean Réal',job:'Director'}]}});
  if(/^movie\/\d+$/.test(chemin))return json({id:55,runtime:100,belongs_to_collection:null,credits:{cast:[],crew:[]}});
  return json({results:[]})
 })
};
const bandes=[{site:'YouTube',type:'Teaser',key:'AAAAAAAAAAA',iso_639_1:'fr',official:true,name:'Teaser'},
 {site:'YouTube',type:'Trailer',key:'BBBBBBBBBBB',iso_639_1:'en',official:true,name:'Official Trailer'},
 {site:'YouTube',type:'Trailer',key:'CCCCCCCCCCC',iso_639_1:'fr',official:true,name:'Bande-annonce VF'},
 {site:'YouTube',type:'Featurette',key:'DDDDDDDDDDD',iso_639_1:'fr',official:true,name:'Coulisses'}];
const youtube=[],appelsBande=[];
// Faux lecteur YouTube : il annonce son état à la fiche, comme le vrai.
const lecteurYoutube='<body style="background:#000"><script>const recu=[],dire=s=>parent.postMessage(JSON.stringify({event:"infoDelivery",info:{playerState:s}}),"*");'+
 'addEventListener("message",e=>{let d;try{d=JSON.parse(e.data)}catch(x){return}if(d.func)recu.push(d.func+(d.func==="setVolume"?d.args[0]:""));if(d.event==="listening"||d.func==="playVideo")dire(1);if(d.func==="pauseVideo")dire(2)})</script></body>';
const ordres=page=>page.frames().find(f=>/youtube/.test(f.url())).evaluate(()=>recu.filter(x=>x!=='addEventListener'));
const fond=page=>page.evaluate(()=>{const f=document.querySelector('.filmBg iframe');return f?f.dataset.state||'':null});
const telecommande=(page,code)=>page.evaluate(k=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{keyCode:k,bubbles:true,cancelable:true})),code);
cas('bande-annonce : elle démarre seule en fond de fiche et rend l’image à la fin',{cle:true,avant:async page=>{
 await tmdb(appelsBande,bandes)(page);await wikidata([],false)(page);
 await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//,r=>{youtube.push(r.request().url());return r.fulfill({contentType:'text/html',body:lecteurYoutube})})
}},async page=>{
 await ouvrir(page);
 await page.waitForSelector('.filmBg iframe',{state:'attached'});
 assert.equal(await page.locator('.filmPanel [data-a="trailer"]').count(),1,'un seul bouton « Bande-annonce »');
 assert.equal(await focus(page),'play','la sélection ne bouge pas');
 // La bande-annonce française passe avant l'anglaise et le teaser. Le lecteur est sans commandes.
 const src=await page.getAttribute('.filmBg iframe','src');
 assert.match(src,/^https:\/\/www\.youtube-nocookie\.com\/embed\/CCCCCCCCCCC\?/);
 assert.match(src,/&controls=0&/);
 // Le lecteur démarre caché et sans le son : ni image ni son de la vidéo tant que ses commandes sont à l'écran.
 assert.match(src,/&mute=1&/);
 await page.waitForFunction(()=>document.querySelector('.filmBg iframe').dataset.state==='play');
 assert.equal(await page.locator('.filmBg.playing').count(),0);
 assert.deepEqual(await ordres(page),[]);
 // Puis l'image et le son arrivent ensemble, le son en fondu.
 await page.waitForSelector('.filmBg.playing');
 await page.waitForFunction(()=>true);await page.waitForTimeout(900);
 assert.deepEqual(await ordres(page),['setVolume0','unMute','setVolume20','setVolume40','setVolume60','setVolume80','setVolume100']);
 assert.equal(youtube.length,1);
 // YouTube ne reçoit que l'identifiant de la vidéo.
 assert.ok(!/Titre|Ana|192\.168/.test(youtube[0]));
 // Pause et Lecture de la télécommande : en pause, l'image revient. Le son est coupé avant la pause,
 // pour que la reprise se fasse elle aussi cachée et en silence.
 await telecommande(page,19);
 await page.waitForFunction(()=>document.querySelector('.filmBg iframe').dataset.state==='pause');
 assert.equal(await page.locator('.filmBg.playing').count(),0);
 assert.deepEqual((await ordres(page)).slice(-2),['mute','pauseVideo']);
 await telecommande(page,415);
 await page.waitForFunction(()=>document.querySelector('.filmBg iframe').dataset.state==='play');
 assert.equal(await page.locator('.filmBg.playing').count(),0);
 assert.equal((await ordres(page)).pop(),'playVideo');
 // Descendre dans la fiche met en pause, remonter relance.
 await page.setViewportSize({width:1920,height:420});
 await page.evaluate(()=>{document.querySelector('.filmPanel').scrollTop=9999});
 await page.waitForFunction(()=>document.querySelector('.filmBg iframe').dataset.state==='pause');
 await page.evaluate(()=>{document.querySelector('.filmPanel').scrollTop=0});
 await page.waitForFunction(()=>document.querySelector('.filmBg iframe').dataset.state==='play');
 await page.waitForSelector('.filmBg.playing');
 // Fin de la vidéo : l'image revient et la bande-annonce ne repart pas.
 await page.frames().find(f=>/youtube/.test(f.url())).evaluate(()=>dire(0));
 await page.waitForFunction(()=>!document.querySelector('.filmBg iframe'));
 assert.equal(await page.locator('.filmBg.playing').count(),0);
 await page.waitForTimeout(2600);
 assert.equal(await fond(page),null);
 assert.equal(await focus(page),'play');
 // Gardée par la TV : pas de nouvelle demande de vidéos à la réouverture, où elle repart.
 const demandes=appelsBande.filter(x=>/videos/.test(x)).length;
 await page.keyboard.press('Escape');await page.click('.grid [data-a="open-'+idTV(film)+'"]');
 await page.waitForSelector('.filmBg iframe',{state:'attached'});
 assert.equal(appelsBande.filter(x=>/videos/.test(x)).length,demandes);
 assert.equal(demandes,1);
 // Quitter la fiche arrête tout.
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('iframe').count(),0)
});
// Le plein écran agrandit le lecteur du fond. « chargements » compte les ouvertures du lecteur : une seconde repartirait du début.
const sansHabillage=async page=>{
 const r=await page.evaluate(()=>{const f=document.querySelector('.filmBg iframe,#detailTrailer iframe,#detailTrailer video'),b=f.getBoundingClientRect();
  return {place:[b.left,b.top,b.width,b.height],vue:[0,0,innerWidth,innerHeight],visible:getComputedStyle(f).visibility,titre:getComputedStyle(document.querySelector('#filmTitle')).visibility,lecture:getComputedStyle(document.querySelector('.filmPanel [data-a="play"],.filmPanel .actions button')).visibility}});
 assert.deepEqual(r.place,r.vue);assert.deepEqual([r.visible,r.titre,r.lecture],['visible','hidden','hidden'])
};
let chargements=0;
const avecLecteur=(liste=bandes)=>async page=>{
 chargements=0;await tmdb([],liste)(page);await wikidata([],false)(page);
 await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//,r=>{chargements++;return r.fulfill({contentType:'text/html',body:lecteurYoutube})})
};
const etatLecteur=(page,voulu)=>page.waitForFunction(v=>{const f=document.querySelector('.filmBg iframe');return f&&f.dataset.state===v},voulu);
cas('bande-annonce en plein écran : la vidéo déjà commencée continue, sans habillage, et la fiche revient avec Retour',{cle:true,avant:avecLecteur()},async page=>{
 await ouvrir(page);
 await page.waitForSelector('.filmBg.playing');await page.waitForTimeout(900);
 const avant=await ordres(page);
 await page.evaluate(()=>{window.lecteurAvant=document.querySelector('.filmBg iframe')});
 // À la télécommande : Bas depuis Lecture, puis OK.
 await page.keyboard.press('ArrowDown');
 while(await focus(page)!=='trailer')await page.keyboard.press('ArrowRight');
 await page.keyboard.press('Enter');
 await sansHabillage(page);
 assert.equal(await focus(page),'trailerplay');
 assert.equal(await page.evaluate(()=>window.lecteurAvant===document.querySelector('.filmBg iframe')),true);
 assert.deepEqual(await ordres(page),avant,'ni pause, ni retour au début, ni coupure du son');
 // Les commandes s'effacent, une touche les ramène sans agir sur la fiche cachée.
 await page.waitForSelector('#trailerView.quiet',{state:'attached'});
 await page.keyboard.press('ArrowDown');
 assert.equal(await page.locator('#trailerView.quiet').count(),0);
 assert.equal(await focus(page),'trailerplay');
 // En pause, l'image reste à l'écran, et la reprise garde le son.
 await page.keyboard.press('Enter');
 await etatLecteur(page,'pause');await sansHabillage(page);
 assert.equal(await page.locator('.filmBg.playing').count(),1);
 assert.equal(await page.innerText('#trailerView .primary'),'Lecture');
 await telecommande(page,415);await etatLecteur(page,'play');
 assert.deepEqual((await ordres(page)).slice(avant.length),['pauseVideo','playVideo']);
 // Retour : la fiche, sa sélection, et la vidéo qui continue derrière.
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#trailerView,html.trailerFull').count(),0);
 assert.equal(await focus(page),'trailer');
 assert.equal(await page.evaluate(()=>mode==='detail'&&document.querySelector('.filmBg').classList.contains('playing')),true);
 assert.deepEqual((await ordres(page)).slice(avant.length),['pauseVideo','playVideo']);
 assert.equal(chargements,1);
 // Quittée en pause : l'image de la fiche revient.
 await page.click('.filmPanel [data-a="trailer"]');await telecommande(page,19);await etatLecteur(page,'pause');
 await page.click('#trailerView [data-a="close"]');
 assert.equal(await page.locator('.filmBg.playing').count(),0);
 // Rouverte, elle reprend là où elle était.
 await page.click('.filmPanel [data-a="trailer"]');
 await etatLecteur(page,'play');await page.waitForSelector('.filmBg.playing',{state:'attached'});
 assert.ok(!(await ordres(page)).some(x=>/^seekTo/.test(x)));
 // La fin ramène à la fiche. Le bouton la relance ensuite.
 await page.frames().find(f=>/youtube/.test(f.url())).evaluate(()=>dire(0));
 await page.waitForFunction(()=>!document.querySelector('#trailerView'));
 assert.equal(await focus(page),'trailer');
 assert.equal(await page.locator('#toast.show').count(),0);
 assert.equal(chargements,1);
 await page.click('.filmPanel [data-a="trailer"]');
 await page.waitForSelector('.filmBg.playing',{state:'attached'});await sansHabillage(page);
 assert.equal(chargements,2);
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>mode),'');
 assert.equal(await page.locator('iframe').count(),0)
});
cas('bande-annonce en plein écran demandée avant son départ : elle se montre dès qu’elle joue, sans second lecteur',{cle:true,avant:avecLecteur()},async page=>{
 await ouvrir(page);
 await page.click('.filmPanel [data-a="trailer"]');
 const debut=Date.now();
 await page.waitForSelector('.filmBg.playing',{state:'attached'});
 assert.ok(Date.now()-debut<3000,'sans les quatre secondes du fond');
 await sansHabillage(page);
 assert.equal(chargements,1);
 // Connexion perdue : retour à la fiche, sur une commande qui existe encore.
 await page.evaluate(()=>{dispatchEvent(new Event('offline'))});
 assert.equal(await page.locator('#trailerView,html.trailerFull,iframe').count(),0);
 assert.equal(await focus(page),'play')
});
cas('bande-annonce en plein écran illisible : retour à la fiche avec un message',{cle:true,avant:avecLecteur()},async page=>{
 await ouvrir(page);
 await page.waitForSelector('.filmBg iframe',{state:'attached'});await etatLecteur(page,'play');
 await page.click('.filmPanel [data-a="trailer"]');
 await page.frames().find(f=>/youtube/.test(f.url())).evaluate(()=>parent.postMessage(JSON.stringify({event:'onError',info:150}),'*'));
 await page.waitForFunction(()=>!document.querySelector('#trailerView'));
 assert.match(await page.innerText('#toast.show'),/Bande-annonce indisponible/);
 assert.equal(await focus(page),'trailer')
});
cas('sans bande-annonce chez TMDB : pas de bouton',{cle:true,avant:avecLecteur([])},async page=>{
 await ouvrir(page);await page.waitForTimeout(1200);
 assert.equal(await page.locator('.filmPanel [data-a="trailer"]').count(),0)
});
// À la une de l'accueil : le film doit avoir une image pour y figurer.
const uneFilm=Object.assign(grandCatalogue(1,0,0).videos[0],{title:'Le Titre',year:2010});
const une=page=>page.evaluate(()=>{const f=document.querySelector('#heroTrailer iframe');return f?f.dataset.state||'':null});
cas('bande-annonce à la une : elle joue derrière l’image, survit au redessin de l’accueil et s’arrête avec lui',{cle:true,images:true,videos:[uneFilm],avant:async page=>{
 await tmdb([],bandes)(page);await wikidata([],false)(page);
 await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//,r=>r.fulfill({contentType:'text/html',body:lecteurYoutube}))
}},async page=>{
 await page.waitForSelector('.hero').catch(async e=>{throw new Error('pas de une : '+JSON.stringify(await page.evaluate(()=>({films:films.length,une:features().length,page,mode,texte:document.querySelector('main').innerText.slice(0,200)}))))});
 assert.equal(await page.innerText('.hero h1'),'Le Titre');
 await page.waitForSelector('#heroTrailer iframe',{state:'attached'});
 const src=await page.getAttribute('#heroTrailer iframe','src');
 assert.match(src,/^https:\/\/www\.youtube-nocookie\.com\/embed\/CCCCCCCCCCC\?/);
 assert.match(src,/&controls=0&/);
 assert.match(src,/&mute=1&/);
 assert.equal(await page.locator('.hero .cover.playing').count(),0,'l’image reste pendant le démarrage');
 assert.deepEqual(await ordres(page),[],'pas de son avant l’image');
 await page.waitForSelector('.hero .cover.playing');
 assert.deepEqual((await ordres(page)).slice(0,2),['setVolume0','unMute']);
 // Le calque occupe la place de l'image : les 83 % de droite, sur la hauteur de la une.
 const place=await page.evaluate(()=>{const r=e=>document.querySelector(e).getBoundingClientRect(),c=r('#heroTrailer'),h=r('.hero');return [c.top-h.top,c.right-h.right,c.height-h.height,Math.round(c.width/h.width*100)]});
 assert.deepEqual(place,[0,0,0,83]);
 // L'accueil se redessine (nouveautés, synchronisation…) : même lecteur, vidéo toujours affichée.
 await page.evaluate(()=>{window.avant=document.querySelector('#heroTrailer iframe');refreshPage()});
 assert.equal(await page.evaluate(()=>window.avant===document.querySelector('#heroTrailer iframe')&&document.querySelector('.hero .cover').classList.contains('playing')),true);
 // Pause de la télécommande : l'image revient. Lecture : la vidéo reprend.
 assert.match(await focus(page),/^start-/);
 await telecommande(page,19);
 await page.waitForFunction(()=>document.querySelector('#heroTrailer iframe').dataset.state==='pause');
 assert.equal(await page.locator('.hero .cover.playing').count(),0);
 await telecommande(page,415);
 await page.waitForFunction(()=>document.querySelector('#heroTrailer iframe').dataset.state==='play');
 // Descendre dans la page met en pause, remonter relance.
 await page.setViewportSize({width:1920,height:400});
 await page.evaluate(()=>scrollTo(0,300));
 await page.waitForFunction(()=>document.querySelector('#heroTrailer iframe').dataset.state==='pause');
 await page.evaluate(()=>scrollTo(0,0));
 await page.waitForFunction(()=>document.querySelector('#heroTrailer iframe').dataset.state==='play');
 await page.setViewportSize({width:1920,height:1080});
 // Ouvrir la fiche arrête la vidéo de la une : celle de la fiche prend le relais. Au retour, elle repart.
 await page.click('.hero [data-a^="open-"]');
 await page.waitForFunction(()=>!document.querySelector('#heroTrailer iframe'));
 await page.waitForSelector('.filmBg iframe',{state:'attached'});
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('.filmBg iframe'));
 await page.waitForSelector('#heroTrailer iframe',{state:'attached'});
 await page.waitForFunction(()=>document.querySelector('#heroTrailer iframe').dataset.state==='play');
 // Fin de la vidéo : l'image revient et la bande-annonce ne repart pas.
 await page.frames().find(f=>/youtube/.test(f.url())).evaluate(()=>dire(0));
 await page.waitForFunction(()=>!document.querySelector('#heroTrailer iframe'));
 assert.equal(await page.locator('.hero .cover.playing').count(),0);
 await page.waitForTimeout(2800);
 assert.equal(await une(page),null)
});
// Les langues du profil choisissent la bande-annonce et ses sous-titres.
const langues=(nom,profil,origine,attendu,sousTitres,demande)=>{
 const appels=[];
 cas('bande-annonce et langues du profil : '+nom,{cle:true,profil:{languages:profil},avant:async page=>{
  await tmdb(appels,[...bandes,{site:'YouTube',type:'Trailer',key:'KKKKKKKKKKK',iso_639_1:'ko',official:true,name:'예고편'},
   {site:'YouTube',type:'Trailer',key:'VVVVVVVVVVV',iso_639_1:'fr',official:true,name:'Bande-annonce VOSTFR'}])(page);await wikidata([],false)(page);
  await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//,r=>r.fulfill({contentType:'text/html',body:lecteurYoutube}))
 }},async page=>{
  await page.evaluate(langue=>{films.find(f=>f.title==='Le Titre').language=langue},origine);
  await ouvrir(page);
  await page.waitForSelector('.filmBg iframe',{state:'attached'});
  const src=await page.getAttribute('.filmBg iframe','src');
  assert.match(src,new RegExp('/embed/'+attendu+'\\?'));
  assert.equal((src.match(/cc_lang_pref=(\w+)&cc_load_policy=1/)||[])[1]||'',sousTitres);
  assert.match(appels.find(x=>/videos/.test(x)),new RegExp('include_video_language='+demande+'&'))
 })
};
langues('audio anglais, sous-titres français',['Anglais','Français'],'','BBBBBBBBBBB','fr','en,fr,null');
langues('audio anglais sans sous-titres',['Anglais','Désactivés'],'','BBBBBBBBBBB','','en,fr,null');
langues('audio français, sous-titres français : pas de sous-titres dans la langue de la vidéo',['Français','Français'],'','CCCCCCCCCCC','','fr,en,null');
langues('version originale d’un film coréen, sous-titres français : la VOSTFR, déjà sous-titrée',['Version originale','Français'],'coréen','VVVVVVVVVVV','','ko,fr,en,null');
langues('version originale d’un film coréen sans sous-titres : la bande-annonce coréenne',['Version originale','Désactivés'],'coréen','KKKKKKKKKKK','','ko,fr,en,null');
langues('réglages d’origine : la VF avant la VOSTFR',['Automatique','Désactivés'],'anglais','CCCCCCCCCCC','','fr,en,null');
langues('langue absente chez TMDB : le français, sous-titré dans la langue voulue',['Espagnol','Désactivés'],'','CCCCCCCCCCC','es','es,fr,en,null');

const appelsFix=[];
cas('corriger la fiche : le bon film, une autre affiche, puis la fiche d’origine',{cle:true,avant:async page=>{await tmdb(appelsFix,[])(page);await wikidata([],false)(page)}},async page=>{
 const titre=()=>page.innerText('#filmTitle');
 // L'écriture dans la TV se termine un instant après l'affichage : le rechargement l'attend.
 const garde=voulu=>page.waitForFunction(async voulu=>{const r=await window.PoloRecord('fiches')||{};return Object.keys(r).some(k=>k.startsWith('fix:'))===voulu},voulu);
 await ouvrir(page);
 await page.click('.filmPanel [data-a="fix"]');
 // Le nom du fichier lance la recherche : les films proposés portent leur année.
 await page.waitForSelector('[data-a="fixpick-1"]');
 assert.equal(await page.inputValue('#fixQuery'),'Le Titre');
 assert.deepEqual(await page.$$eval('.fixHits .manageTitle',list=>list.map(x=>x.innerText.replace(/\s+/g,' ').trim())),['Le Titre 2010','Le Titre 1999 · The Good One']);
 assert.equal(await focus(page),'fixpick-0');
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('#filmTitle')&&document.querySelector('#filmTitle').textContent==='Le Bon Film');
 assert.match(await page.innerText('.filmMeta'),/1999/);
 assert.equal(await page.innerText('.plot'),'Le bon résumé.');
 assert.equal(await page.locator('.personTile[data-who="Jean Réal"]').count(),1);
 // La fiche corrigée se montre par le haut.
 assert.equal(await focus(page),'play');
 // La grille et un redémarrage gardent la correction.
 await page.keyboard.press('Escape');
 await page.waitForSelector('.grid .poster[aria-label="Le Bon Film"]');
 await garde(true);await page.reload();await page.waitForSelector('[data-a="films"]');
 await ouvrir(page);
 assert.equal(await titre(),'Le Bon Film');
 // Autre affiche : les françaises d'abord, puis celles sans texte.
 await page.click('.filmPanel [data-a="fix"]');
 await page.waitForSelector('[data-a="fixpick-0"]');
 await page.click('[data-a="fixarts"]');
 await page.waitForSelector('.fixPosters');
 assert.deepEqual(await page.$$eval('.fixPoster img',list=>list.map(x=>x.getAttribute('src').replace(/^.*\//,''))),['fr.jpg','nu.jpg','en.jpg']);
 assert.equal(await focus(page),'fixart-0');
 // Retour revient au panneau de correction, puis à la fiche.
 await page.keyboard.press('Escape');
 assert.equal(await focus(page),'fixarts');
 await page.click('[data-a="fixarts"]');await page.waitForSelector('.fixPosters');
 await page.keyboard.press('Enter');
 await page.waitForSelector('.filmPanel .miniPoster');
 assert.equal(await page.getAttribute('.filmPanel .miniPoster','data-art'),'https://image.tmdb.org/t/p/w500/fr.jpg');
 assert.equal(await titre(),'Le Bon Film');
 // Fiche d'origine : le catalogue reprend la main, après redémarrage aussi.
 await page.click('.filmPanel [data-a="fix"]');
 await page.waitForSelector('[data-a="fixreset"]');
 await page.click('[data-a="fixreset"]');
 await page.waitForFunction(()=>document.querySelector('#filmTitle')&&document.querySelector('#filmTitle').textContent==='Le Titre');
 assert.equal(await page.innerText('.plot'),'Le résumé du catalogue.');
 await garde(false);await page.reload();await page.waitForSelector('[data-a="films"]');
 await ouvrir(page);
 assert.equal(await titre(),'Le Titre');
 // TMDB n'a reçu que des titres et des numéros de film.
 assert.ok(!appelsFix.some(x=>/Ana|192\.168|\.mkv/.test(x)))
});

cas('corriger la fiche : tout en bas, sous « À propos », à la télécommande',{},async page=>{
 await ouvrir(page);
 assert.equal(await page.locator('.filmHead [data-a="fix"]').count(),0);
 assert.equal(await page.evaluate(()=>document.querySelector('.filmBody').lastElementChild.className),'fixRow');
 // Un résumé plus haut que l'écran défile en entier avant que la sélection n'arrive au bouton.
 await page.evaluate(()=>{document.querySelector('.specRows').style.height='1800px'});
 const visible=()=>page.evaluate(()=>{const r=document.querySelector('.fixRow button').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight});
 let appuis=0;
 while(await focus(page)!=='fix'&&appuis<12){await page.keyboard.press('ArrowDown');appuis++}
 assert.ok(appuis>3&&appuis<12,'appuis : '+appuis);
 assert.ok(await visible());
 // Rien sous le bouton. Haut revient à « À propos », puis au reste de la fiche.
 await page.keyboard.press('ArrowDown');assert.equal(await focus(page),'fix');
 await page.keyboard.press('ArrowUp');
 assert.ok(await page.evaluate(()=>document.activeElement.classList.contains('extra')));
 for(let i=0;i<8&&await focus(page)!=='play';i++)await page.keyboard.press('ArrowUp');
 assert.equal(await focus(page),'play')
});

cas('corriger la fiche sans clé TMDB : le panneau l’explique',{},async page=>{
 await ouvrir(page);
 await page.click('.filmPanel [data-a="fix"]');
 assert.match(await page.innerText('.fixBox'),/Fichier : Le Titre\.mkv[\s\S]*clé gratuite/);
 assert.equal(await focus(page),'tmdb');
 await page.keyboard.press('Escape');
 assert.equal(await focus(page),'fix')
});

// Les bandes-annonces en fichier. Chromium ne lit pas le H.264 : la vidéo est enregistrée dans la page, en WebM.
const fichiers=(reponse={nom:'v1'},liste=bandes)=>async page=>{
 await tmdb([],liste)(page);
 await page.route('https://query.wikidata.org/**',r=>{
  const query=new URL(r.request().url()).searchParams.get('query');
  return r.fulfill({headers:ouvert,json:{results:{bindings:/P1265/.test(query)&&/"(55|77)"/.test(query)?[{a:v('4321')}]:[]}}})
 });
 await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\//,r=>r.fulfill({contentType:'text/html',body:lecteurYoutube}));
 await page.addInitScript(reponse=>{
  const pret=(async()=>{
   const c=document.createElement('canvas');c.width=320;c.height=180;
   const x=c.getContext('2d'),e=new MediaRecorder(c.captureStream(25),{mimeType:'video/webm'}),t=[];
   e.ondataavailable=d=>t.push(d.data);e.start(100);
   const fin=new Promise(ok=>e.onstop=ok),b=setInterval(()=>{x.fillStyle='hsl('+Date.now()%360+',80%,50%)';x.fillRect(0,0,320,180)},40);
   await new Promise(ok=>setTimeout(ok,1500));clearInterval(b);e.stop();await fin;
   return URL.createObjectURL(new Blob(t,{type:'video/webm'}))
  })();
  window.demandes=[];window.arrets=[];let adresse='';
  window.poloTrailers={prepare:()=>Promise.resolve(),url:()=>reponse.illisible?'data:video/mp4;base64,AAAA':adresse,stop:nom=>{window.arrets.push(nom);return Promise.resolve()},
   film:async(id,versions)=>{window.demandes.push([id,versions.join()]);adresse=await pret;if(reponse.erreur)throw Object.assign(Error('service'),{reason:reponse.erreur==='service'?undefined:reponse.erreur});return {nom:reponse.nom}}}
 },reponse)
};
const bouclee=page=>page.evaluate(()=>{const v=document.querySelector('.trailerLayer video');v.loop=true;window.gardee=v});
cas('bande-annonce en fichier : elle passe avant YouTube, et rien ne reste ouvert en quittant la fiche',{cle:true,avant:fichiers()},async page=>{
 await ouvrir(page);
 await page.waitForSelector('#detailTrailer.visible video');await bouclee(page);
 assert.equal(await page.locator('iframe').count(),0,'YouTube n’est pas appelé');
 assert.deepEqual(await page.evaluate(()=>window.demandes),[['4321','vf,vost,vo']]);
 assert.equal(await focus(page),'play');
 assert.equal(await page.locator('.filmBg.playing').count(),1);
 // Le son arrive en fondu après l'image.
 await page.waitForFunction(()=>!window.gardee.muted&&window.gardee.volume===1);
 await telecommande(page,19);
 await page.waitForFunction(()=>window.gardee.paused&&window.gardee.muted&&!document.querySelector('.filmBg.playing'));
 await telecommande(page,415);
 await page.waitForSelector('.filmBg.playing');
 // Quitter la fiche vide la vidéo : la TV retrouve son décodeur.
 await page.keyboard.press('Escape');
 assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('video,iframe').length,window.gardee.paused,window.gardee.getAttribute('src'),window.arrets]),[0,true,null,['v1']]);
 // Rouverte, elle est redemandée au service, qui la lit sur la Freebox.
 await page.click('.grid [data-a="open-'+idTV(film)+'"]');
 await page.waitForSelector('#detailTrailer.visible video');
 assert.equal(await page.evaluate(()=>window.demandes.length),2)
});
cas('bande-annonce en fichier : jouée même quand TMDB n’en propose pas, et l’image revient à la fin',{cle:true,avant:fichiers({nom:'v1'},[])},async page=>{
 await ouvrir(page);
 await page.waitForSelector('#detailTrailer.visible video');
 await page.waitForFunction(()=>!document.querySelector('video'));
 assert.equal(await page.locator('.filmBg.playing').count(),0);
 await page.waitForTimeout(1200);
 assert.equal(await page.locator('video,iframe').count(),0,'elle ne repart pas')
});
for(const [nom,reponse] of [['absente d’AlloCiné',{erreur:'absente'}],['service injoignable',{erreur:'service'}],['fichier illisible par la TV',{nom:'v1',illisible:true}]])
 cas('bande-annonce en fichier, '+nom+' : YouTube prend le relais',{cle:true,avant:fichiers(reponse)},async page=>{
  await ouvrir(page);
  await page.waitForSelector('.filmBg iframe',{state:'attached'});
  assert.match(await page.getAttribute('.filmBg iframe','src'),/embed\/CCCCCCCCCCC/);
  await page.waitForSelector('.filmBg.playing');
  assert.equal(await page.locator('video').count(),0);
  assert.equal(await page.evaluate(()=>window.demandes.length),1)
 });
cas('bande-annonce en fichier à la une : la même vidéo continue dans la fiche, et s’arrête quand le film commence',{cle:true,images:true,videos:[uneFilm],avant:fichiers()},async page=>{
 await page.waitForSelector('#heroTrailer.visible video');await bouclee(page);
 await page.waitForSelector('.hero .cover.playing');
 await page.evaluate(()=>refreshPage());
 assert.equal(await page.evaluate(()=>window.gardee===document.querySelector('#heroTrailer video')),true);
 await page.click('.hero [data-a^="open-"]');
 await page.waitForSelector('#detailTrailer.visible video');
 assert.equal(await page.evaluate(()=>window.gardee===document.querySelector('#detailTrailer video')),true);
 // En plein écran aussi, sans coupure, puis en repassant par la fiche.
 await page.waitForFunction(()=>!window.gardee.muted&&window.gardee.volume===1);
 await page.evaluate(()=>{window.coupures=[];for(const nom of ['pause','emptied','volumechange'])window.gardee.addEventListener(nom,()=>window.coupures.push(nom))});
 await page.click('.filmPanel [data-a="trailer"]');
 await sansHabillage(page);
 await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>mode),'detail');
 assert.deepEqual(await page.evaluate(()=>[window.gardee===document.querySelector('#detailTrailer video'),window.coupures]),[true,[]]);
 await page.keyboard.press('Escape');
 await page.waitForSelector('#heroTrailer.visible video');
 assert.deepEqual(await page.evaluate(()=>[window.gardee===document.querySelector('#heroTrailer video'),window.demandes.length]),[true,1]);
 // Un film commence depuis l'accueil : plus aucune autre vidéo.
 await page.evaluate(()=>openView('video','<button>x</button>','button'));
 assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('.trailerLayer').length,window.gardee.getAttribute('src')]),[0,null])
});
