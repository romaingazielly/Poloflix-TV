'use strict';
// Parcours TV, sans accès à une Freebox ni à des services externes.
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,episode,doc,etat,idTV,box}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const affiche='a'.repeat(64)+'.jpg',fond='b'.repeat(64)+'.jpg';
const film=video('Les Étoiles',{original:'Stars',backdrop:fond,art:affiche,genres:['Aventure'],year:2024,people:[{name:'Anaïs Noël',category:'cast',photo:''}]});
const court=video('Été sur l’île',{genres:['Comédie'],min:90});
const autre=video('Au bord de l’eau',{genres:['Drame'],min:99});
const episodes=[episode('La Forêt',1,1,{genres:['Mystère']}),episode('La Forêt',1,2,{genres:['Mystère']}),episode('La Forêt',2,1,{genres:['Mystère']})];
const videos=[film,court,autre,...episodes];
const [a,b,c,e1,e2,e3]=videos.map(idTV);
const reprise=(stamp,t=1000,d=4000)=>({t,d,stamp});
const touches=async(p,...keys)=>{for(const key of keys)await p.keyboard.press(key)};
const telecommande=(p,code)=>p.evaluate(keyCode=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{keyCode,bubbles:true,cancelable:true})),code);
const focus=p=>p.evaluate(()=>document.activeElement.dataset.a||document.activeElement.id);
const ids=(p,root='.grid')=>p.locator(root+' .poster').evaluateAll(nodes=>nodes.map(el=>Number(el.dataset.a.split('-')[1])));
const profil=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('poloflix.08.tv')).users[0]);
const cas=(name,options,run)=>test(name,async()=>{
 const p=await app.ouvrir(doc(options.videos||videos),{etat:options.etat||etat(options.profil),images:options.images,
  avant:async p=>{
   await p.route('http://'+box+':52424/**',r=>r.abort());
   if(options.avant)await options.avant(p)
  }});
 try{await run(p);assert.deepEqual(p.erreurs,[])}finally{await p.context().close()}
});

cas('accueil TV : quatre reprises complètes, progression et prochain épisode',{
 images:true,profil:{resume:{[b]:reprise(5,3661,7200),[a]:reprise(3),[c]:reprise(1)},seen:{[e2]:4}}
},async p=>{
 assert.deepEqual(await ids(p,'.watchRow'),[b,e3,a,c]);
 const cards=p.locator('.watchRow .poster');
 assert.match(await cards.nth(0).innerText(),/Encore 59 min/);
 assert.match(await cards.nth(1).innerText(),/S2 E1 · Épisode suivant/);
 assert.equal(await cards.nth(1).locator('.bar').count(),0);
 assert.equal(await cards.nth(2).locator('.bar span').getAttribute('style'),'width:25%');
 for(const width of [1920,1280,3840]){
  await p.setViewportSize({width,height:width*9/16});
  assert.equal(await cards.evaluateAll(nodes=>nodes.every(el=>{
   const r=el.getBoundingClientRect();
   return r.top>0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth
  })),true,'écran de '+width+' px')
 }
 await touches(p,'ArrowDown');
 assert.equal(await focus(p),'open-'+b);
 assert.equal(await p.evaluate(()=>scrollY),0)
});

cas('retirer une reprise, la retrouver sur la fiche et la remettre après redémarrage',{
 profil:{list:[a],like:[a],resume:{[a]:reprise(2,3661,7200),[b]:reprise(1)}}
},async p=>{
 await touches(p,'ArrowDown','Enter');
 assert.match(await p.innerText('.filmPanel [data-a="play"]'),/1:01:01/);
 await touches(p,'ArrowDown','ArrowRight','Enter');
 assert.equal(await focus(p),'dismiss-'+a);
 assert.deepEqual(await ids(p,'.watchRow'),[b]);
 const u=await profil(p);
 assert.deepEqual(u.list,[a]);assert.deepEqual(u.like,[a]);assert.deepEqual(u.hide,[]);
 assert.deepEqual(u.resume[a],reprise(2,3661,7200));
 await touches(p,'Escape');
 assert.equal(await focus(p),'open-'+b,'la reprise suivante prend la place libérée');
 await p.reload();await p.waitForSelector('.watchRow');
 assert.deepEqual(await ids(p,'.watchRow'),[b]);
 await p.click('.hero [data-a="open-'+a+'"]');
 assert.match(await p.innerText('.watchTools'),/Remettre/);
 await p.click('[data-a="dismiss-'+a+'"]');
 assert.deepEqual(await ids(p,'.watchRow'),[a,b]);
 await touches(p,'Escape');
 assert.equal(await p.evaluate(()=>!!document.activeElement.closest('.hero')),true)
});

cas('une série retirée des reprises garde son prochain épisode, indépendamment du profil',{
 etat:(()=>{const x=etat({seen:{[e1]:1}});x.users[1].seen={[e1]:1};return x})()
},async p=>{
 await p.click('.watchRow .poster');
 assert.equal(await focus(p),'start-'+e2);
 await touches(p,'ArrowDown','Enter','Escape');
 assert.deepEqual(await ids(p,'.watchRow'),[]);
 assert.deepEqual((await profil(p)).seen,{[e1]:1});
 await p.click('[data-a="profiles"]');await p.click('[data-a="user-1"]');
 assert.deepEqual(await ids(p,'.watchRow'),[e2]);
 await p.click('[data-a="profiles"]');await p.click('[data-a="user-0"]');
 await p.click('header [data-a="series"]');await touches(p,'Enter');
 assert.equal(await focus(p),'start-'+e2);
 assert.match(await p.innerText('.watchTools'),/Remettre/);
 await p.evaluate(()=>{active=by(seriesTarget);remember({currentTime:120,duration:2800})});
 await touches(p,'Escape');await p.click('.nav[data-a="home"]');
 assert.deepEqual(await ids(p,'.watchRow'),[e2]);
 assert.deepEqual((await profil(p)).dismissed,[])
});

cas('touche Lecture sur une série, puis Retour sur le même rayon',{
 profil:{resume:{[e2]:reprise(7)},list:[e1]}
},async p=>{
 await touches(p,'ArrowDown');
 assert.equal(await focus(p),'show-'+e2);
 await telecommande(p,415);
 assert.equal(await p.evaluate(()=>mode+' '+active.id),'video '+e2);
 await telecommande(p,10009);
 assert.equal(await p.evaluate(()=>!!document.activeElement.closest('.watchRow')),true);
 await touches(p,'ArrowDown');
 assert.equal(await focus(p),'show-'+e1);
 await telecommande(p,10252);
 assert.equal(await p.evaluate(()=>mode+' '+active.id),'video '+e2);
 await touches(p,'Escape');
 assert.equal(await focus(p),'show-'+e1);
 assert.equal(await p.evaluate(()=>document.activeElement.closest('.rail').getAttribute('aria-label')),'Ma liste')
});

// Simule seulement les commandes de démarrage et de déplacement d'AVPlay.
const lecteurSimule=p=>p.addInitScript(()=>{
 window.deplacements=[];
 window.webapis={avplay:{
  open(){this.position=0},setDisplayRect(){},setListener(listener){this.listener=listener},setDisplayMethod(){},setSilentSubtitle(){},
  prepareAsync(ok){ok()},play(){},pause(){},stop(){},close(){},
  getDuration(){return 4000000},getCurrentTime(){return this.position},getState(){return 'PLAYING'},
  getTotalTrackInfo(){return []},getCurrentStreamInfo(){return []},
  seekTo(ms,ok){window.deplacements.push(ms);this.position=ms;ok()}
 }}
});
cas('depuis le début : pas de déplacement, ni de perte si on quitte avant la lecture',{
 avant:lecteurSimule,profil:{resume:{[a]:reprise(42)}}
},async p=>{
 await touches(p,'ArrowDown','Enter','ArrowDown');
 assert.equal(await focus(p),'restart-'+a);
 await touches(p,'Enter');
 assert.equal(await p.evaluate(()=>mode),'video');
 assert.deepEqual(await p.evaluate(()=>window.deplacements),[]);
 await touches(p,'Escape');
 assert.deepEqual((await profil(p)).resume[a],reprise(42));
 await telecommande(p,415);
 assert.deepEqual(await p.evaluate(()=>window.deplacements),[1000000]);
 await touches(p,'Escape')
});

cas('à la une : les points du carrousel sont accessibles à la télécommande',{
 videos:[film,{...court,backdrop:fond}],images:true
},async p=>{
 const titre=await p.innerText('.hero h1');
 await touches(p,'ArrowRight','ArrowRight','ArrowRight');
 assert.equal(await focus(p),'slide-0');
 await touches(p,'ArrowRight','Enter');
 assert.equal(await focus(p),'slide-1');
 assert.notEqual(await p.innerText('.hero h1'),titre);
 await touches(p,'ArrowUp');
 assert.match(await focus(p),/^start-/)
});

cas('saisons : la coche suit la saison active quand on revient aux épisodes',{},async p=>{
 await p.click('header [data-a="series"]');
 await touches(p,'Enter','ArrowDown');
 const saison=async n=>{
  const active=p.locator('.seasonChoice[aria-pressed="true"]');
  assert.equal(await active.getAttribute('data-a'),'season-'+n);
  assert.equal(await active.locator('svg').isVisible(),true);
  assert.equal(await p.locator('.seasonChoice svg').count(),1)
 };
 await saison(1);
 await touches(p,'ArrowLeft','ArrowDown','ArrowRight');
 assert.equal(await focus(p),'episode-'+e3);
 await saison(2)
});

cas('à la une : une série avec la bonne saison, sans révéler un épisode masqué',{
 videos:episodes.slice().reverse().map(f=>({...f,backdrop:fond,rating:8.1})),images:true,
 profil:{seen:{[e1]:1},hide:[e2]}
},async p=>{
 assert.equal(await p.textContent('.hero h1'),'La Forêt');
 assert.equal(await focus(p),'start-'+e3);
 assert.match(await p.innerText('.hero .meta'),/8,1/);
 await touches(p,'ArrowRight','ArrowRight','Enter');
 assert.equal((await profil(p)).list.length,1);
 await touches(p,'ArrowLeft','Enter');
 assert.equal(await focus(p),'start-'+e3);
 await touches(p,'Escape');
 assert.equal(await p.evaluate(()=>!!document.activeElement.closest('.hero')),true)
});

cas('Ma liste : favoris, vus et reprises par profil, un titre par série, sans les masqués',{
 profil:{list:[a,b,e1,e2],like:[c,e2,b],seen:{[a]:4,[b]:1,[e1]:7,[e2]:9},hide:[b],resume:{[c]:reprise(12)}}
},async p=>{
 await p.click('header [data-a="list"]');
 assert.deepEqual(await ids(p),[e2,a]);
 await touches(p,'ArrowRight','Enter');
 assert.deepEqual(await ids(p),[c,e3]);
 assert.equal(await p.locator('.watchGrid .resumeCard').count(),2);
 await touches(p,'ArrowRight','Enter');
 assert.deepEqual(await ids(p),[e2,c]);
 await touches(p,'ArrowRight','Enter');
 assert.deepEqual(await ids(p),[e2,a]);
 await p.click('.grid .serie');await touches(p,'Escape');
 assert.equal(await focus(p),'show-'+e2);
 assert.equal(await p.getAttribute('.libraryTabs .on','data-a'),'shelf-3');
 await p.click('[data-a="profiles"]');await p.click('[data-a="user-1"]');
 await p.click('header [data-a="list"]');
 assert.deepEqual(await ids(p),[]);
 assert.deepEqual(await p.locator('.libraryTabs span').allTextContents(),['0','0','0','0'])
});

cas('recherche locale : titre exact avant les fichiers, mots dans le désordre, accents et écritures non latines',{
 videos:[video('Un autre film',{name:'Les Etoiles.mkv'}),video('Les Étoiles filantes'),...videos,video('Cœur lourd'),video('空の旅')]
},async p=>{
 await p.click('[data-a="search"]');
 await p.fill('#query','Les etoiles');
 assert.equal((await ids(p))[0],a);
 assert.match(await p.innerText('.resultCount'),/^3 résultats$/);
 for(const q of ['Stars','noel 2024 etoiles','ANAIS aventure','etoiles les']){
  await p.fill('#query',q);assert.equal((await ids(p))[0],a,q)
 }
 await p.fill('#query','coeur');
 assert.equal(await p.getAttribute('.grid .poster','aria-label'),'Cœur lourd');
 await p.fill('#query','空');
 assert.equal(await p.getAttribute('.grid .poster','aria-label'),'空の旅');
 await p.fill('#query','foret s2e1');await touches(p,'Enter','Enter','Escape');
 assert.equal(await focus(p),'show-'+e3);
 assert.equal(await p.inputValue('#query'),'foret s2e1')
});

cas('recherche sur une TV sans requestIdleCallback : saisie immédiate et changement de page',{
 avant:p=>p.addInitScript(()=>{window.requestIdleCallback=undefined})
},async p=>{
 await p.evaluate(()=>{
  navigate('search');
  const q=document.querySelector('#query');
  q.value='noel aventure';q.dispatchEvent(new Event('input',{bubbles:true}))
 });
 assert.deepEqual(await ids(p),[a]);
 await p.evaluate(async()=>{
  searchText.clear();navigate('search');navigate('films');
  await new Promise(resolve=>setTimeout(resolve,35))
 });
 assert.deepEqual(await ids(p),[a,b,c]);
 assert.equal(await p.evaluate(()=>searchText.size),0);
 await p.click('[data-a="search"]');
 await p.waitForFunction(()=>searchText.size===films.length);
 await p.fill('#query','aventure noël');
 assert.deepEqual(await ids(p),[a])
});

cas('recherche sans saisie : durée connue, genre, compte, retour et remise à zéro',{
 videos:[...videos,video('Durée inconnue',{min:0}),video('Vrai court',{min:0,mediaSeconds:1200}),
  video('Trop long',{min:90,mediaSeconds:5401})]
},async p=>{
 await p.click('[data-a="search"]');
 await touches(p,'ArrowDown','ArrowRight','ArrowRight','ArrowRight','Enter');
 assert.deepEqual(await p.locator('.grid .poster').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),['Été sur l’île','Vrai court']);
 await touches(p,'ArrowRight','Enter');
 assert.equal(await focus(p),'genre-0');
 await touches(p,'Escape');
 assert.equal(await focus(p),'genres');
 await touches(p,'Enter','ArrowRight','Enter');
 assert.equal(await focus(p),'genres');
 assert.deepEqual(await ids(p),[]);
 assert.match(await p.innerText('.empty'),/Aucun titre/);
 await touches(p,'ArrowDown','Enter');
 assert.equal(await focus(p),'query');
 assert.equal((await ids(p)).length,7);
 await p.click('[data-a="type-2"]');
 assert.deepEqual(await ids(p),[e1]);
 await p.fill('#query','forêt');await touches(p,'Enter','Enter','Escape');
 assert.equal(await p.getAttribute('.searchFilters .on','data-a'),'type-2');
 assert.equal(await p.inputValue('#query'),'forêt')
});

cas('le masquage dans les résultats garde la sélection dans la recherche',{
 videos:[film,court]
},async p=>{
 await p.click('[data-a="search"]');
 await touches(p,'Enter','Enter');
 await p.click('[data-a="hide"]');
 assert.equal(await focus(p),'open-'+b);
 await touches(p,'Enter');
 await p.click('[data-a="hide"]');
 assert.equal(await focus(p),'type-0');
 await touches(p,'ArrowUp');
 assert.equal(await focus(p),'query')
});

cas('titres sans jaquette et grande liste de reprises : la grille conserve son format',{
 videos:Array.from({length:83},(_,i)=>video('Vidéo '+i,{art:affiche}))
},async p=>{
 await p.evaluate(()=>{
  films.forEach((f,i)=>{user.resume[f.id]={t:42,d:1000,stamp:i}});save();navigate('list')
 });
 await touches(p,'ArrowRight','Enter','ArrowDown');
 for(let i=0;i<20;i++)await touches(p,'ArrowDown');
 assert.equal(await p.locator('.grid .resumeCard').count(),83);
 assert.equal(await p.evaluate(()=>document.activeElement.classList.contains('resumeCard')),true);
 await p.waitForFunction(()=>!document.activeElement.querySelector('img'));
 assert.match(await p.evaluate(()=>document.activeElement.innerText),/0:42/);
 assert.equal(await p.evaluate(()=>document.activeElement.getBoundingClientRect().bottom<=innerHeight),true)
});

cas('lecture automatique par profil : choix enregistré, compte à rebours facultatif, lecture manuelle',{
 avant:lecteurSimule
},async p=>{
 const terminer=()=>p.evaluate(()=>webapis.avplay.listener.onstreamcompleted());
 await p.click('[data-a="profiles"]');await p.click('[data-a="prefs"]');
 await p.click('.prefTab:has-text("Affichage et lecture")');
 const suite='.prefChoice:has-text("épisode suivant")';
 assert.equal(await p.getAttribute(suite,'aria-pressed'),'true');
 assert.equal(await p.evaluate(s=>document.activeElement.textContent.includes(s),'épisode suivant'),true);
 await touches(p,'Enter');
 assert.equal(await p.getAttribute(suite,'aria-pressed'),'false');
 await p.click('[data-a="save"]');await p.reload();await p.waitForSelector('header .nav');
 await p.click('header [data-a="series"]');await touches(p,'Enter','Enter');await terminer();
 assert.equal(await p.evaluate(()=>countdown),null);
 assert.match(await p.innerText('#countdown'),/OK/);
 await touches(p,'Enter');
 assert.equal(await p.evaluate(()=>mode+' '+active.id),'video '+e2);
 await touches(p,'Escape');await p.click('[data-a="profiles"]');await p.click('[data-a="user-1"]');
 await p.click('header [data-a="series"]');await touches(p,'Enter','Enter');await terminer();
 assert.equal(await p.evaluate(()=>countdown!==null),true);
 assert.match(await p.innerText('#countdown'),/Lecture dans/);
 await touches(p,'Escape');
 assert.equal(await p.evaluate(()=>countdown),null)
});

cas('ajouts récents : uniquement les nouvelles vidéos, une entrée par série, pas de doublon après import',{
 videos:[court],profil:{hide:[c]}
},async p=>{
 const nouveau=video('Un nouveau film'),nouveaux=[nouveau,...episodes,autre];
 // Un catalogue préparé peut donner un autre identifiant au même fichier.
 const donnees=doc([{...court,id:'f'.repeat(24)},...nouveaux]);
 await p.route('http://127.0.0.1:18553/**',r=>{
  const path=new URL(r.request().url()).pathname;
  const json=path==='/etat'?{version:'0.9.3'}:path==='/catalogue'?donnees:path==='/historique'?{fichiers:[]}:{ok:true};
  return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json})
 });
 const initialiser=async()=>{
  await p.evaluate(()=>PoloSync());
  await Promise.all([p.waitForNavigation(),p.click('#importer')]);
  await p.waitForSelector('header .nav')
 };
 const rayon='.rail[aria-label="Ajouts récents"]';
 assert.equal(await p.locator(rayon).count(),0);
 await initialiser();
 assert.deepEqual(await ids(p,rayon),[idTV(nouveau),e1]);
 assert.match(await p.innerText(rayon+' .serie'),/3 épisodes ajoutés/);
 const date=()=>p.evaluate(i=>by(i).addedOnTV,idTV(nouveau));
 const debut=await date();
 assert.ok(debut>0);
 await initialiser();
 assert.equal(await date(),debut);
 await p.evaluate(()=>{for(const f of films)if(f.addedOnTV)f.addedOnTV-=31*864e5;render()});
 assert.equal(await p.locator(rayon).count(),0)
});

cas('défilement horizontal puis retour après modification dans un rayon dupliqué',{
 videos:filmsEnCours(),profil:{resume:Object.fromEntries(filmsEnCours().map((f,i)=>[idTV(f),reprise(20-i)]))}
},async p=>{
 await touches(p,'ArrowDown',...Array(6).fill('ArrowRight'));
 const avant=await focus(p);
 assert.equal(avant,'open-'+idTV(filmsEnCours()[6]));
 assert.equal(await p.evaluate(()=>scrollY),0);
 await touches(p,'Enter','ArrowRight','Enter','Escape');
 assert.equal(await focus(p),avant);
 assert.equal(await p.evaluate(()=>!!document.activeElement.closest('.watchRow')),true);
 assert.equal(await p.evaluate(()=>scrollY),0);
 await touches(p,'ArrowDown','Enter','ArrowRight','Enter','Escape');
 assert.equal(await p.evaluate(()=>document.activeElement.closest('.rail').getAttribute('aria-label')),'Reprendre la lecture')
});
function filmsEnCours(){
 return Array.from({length:10},(_,i)=>video('Séance '+i,{backdrop:fond}))
}
