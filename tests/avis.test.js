'use strict';
// Avis sur un titre : « J’aime », « J’adore » (double pouce) et « Pas pour moi » (pouce vers le bas).
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,episode,doc,etat,idTV}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const fond='a'.repeat(64)+'.jpg';
const themes=['Drame','Action','Comédie','Horreur','Romance'];
// 100 films, 20 par genre principal, comme dans les tests des recommandations.
const films=Array.from({length:100},(_,i)=>{
 const t=Math.floor(i/20);
 return video('Film '+String(i).padStart(3,'0'),{backdrop:fond,genres:[themes[t],i%2?'Aventure':'Famille'],director:'Auteur '+t+'-'+i%4,rating:5+i%5})
});
const serie=[1,2,3].map(e=>episode('Ma Série',1,e,{genres:['Horreur','Aventure']}));
const id=i=>idTV(films[i]);
const theme=n=>Math.floor(films.findIndex(f=>idTV(f)===n)/20);
const cas=(nom,options,fn)=>test(nom,async()=>{
 const page=await app.ouvrir(doc([...films,...serie]),{etat:etat(options.profil)});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const profil=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('poloflix.08.tv')).users[0]);
const focus=page=>page.evaluate(()=>document.activeElement.dataset.a);
const touches=async(page,...liste)=>{for(const t of liste)await page.keyboard.press(t)};
const allumes=(page,zone)=>page.$$eval(zone+' .round.on',list=>list.map(b=>b.dataset.a));
const bulle=page=>page.evaluate(()=>{const b=document.querySelector('.opinionPop');return b&&[...b.children].map(x=>x.getAttribute('aria-label'))});
const rayons=page=>page.evaluate(()=>[...document.querySelectorAll('section')].map(s=>({
 titre:s.querySelector('h2').textContent,ids:[...s.querySelectorAll('.poster')].map(x=>Number(x.dataset.a.split('-')[1]))})));
const conseils=async page=>(await rayons(page)).filter(r=>/^(Sélection pour|À découvrir|Parce que)/.test(r.titre));
const poids=(page,n)=>page.evaluate(n=>{const s=tasteSignals().get(n);return s&&[s.value,s.reason]},n);

cas('fiche d’un film : un seul bouton ouvre la bulle des trois avis, un seul avis à la fois',{},async page=>{
 await page.evaluate(n=>details(by(n)),id(60));
 assert.deepEqual(await page.$$eval('.filmPanel .actions button',list=>list.map(b=>b.dataset.a.replace(/-\d+$/,''))),
  ['play','list','opinion','hide']);
 assert.equal(await page.getAttribute('[data-a="opinion"]','aria-label'),'Donner ton avis');
 // Lecture, Ma liste, puis le bouton des avis. La bulle s'ouvre sur le pouce simple, posé sur le bouton.
 const centre=s=>page.$eval(s,b=>{const r=b.getBoundingClientRect();return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]});
 const bouton=await centre('[data-a="opinion"]');
 await touches(page,'ArrowRight','ArrowRight','Enter');
 assert.deepEqual(await bulle(page),['Pas pour moi','J’aime','J’adore']);
 assert.equal(await focus(page),'like');
 await page.waitForTimeout(250);
 const pouce=await centre('.opinionPop [data-a="like"]');
 assert.ok(Math.abs(pouce[0]-bouton[0])<=2&&Math.abs(pouce[1]-bouton[1])<=2,pouce+' / '+bouton);
 // Les bords de la bulle retiennent la sélection.
 await touches(page,'ArrowLeft','ArrowLeft');assert.equal(await focus(page),'dislike');
 await touches(page,'ArrowRight','Enter');
 assert.equal(await bulle(page),null,'le choix referme la bulle');
 assert.equal(await focus(page),'opinion');
 assert.deepEqual(await allumes(page,'.filmPanel'),['opinion']);
 assert.equal(await page.getAttribute('[data-a="opinion"]','aria-label'),'Ton avis : J’aime');
 let u=await profil(page);
 assert.deepEqual([u.like,u.love,u.dislike],[[id(60)],[],[]]);
 // Le double pouce remplace le pouce, et le titre reste dans « J’aime ».
 await touches(page,'Enter','ArrowRight','ArrowRight');
 assert.equal(await focus(page),'love');
 await touches(page,'Enter');
 assert.equal(await page.getAttribute('[data-a="opinion"]','aria-label'),'Ton avis : J’adore');
 u=await profil(page);
 assert.deepEqual([u.like,u.love,u.dislike],[[id(60)],[id(60)],[]]);
 // La bulle se rouvre sur l'avis donné. Le pouce vers le bas efface les deux autres.
 await touches(page,'Enter');
 assert.equal(await focus(page),'love');
 assert.deepEqual(await bulle(page),['Pas pour moi','J’aime','Retirer l’avis « J’adore »']);
 await touches(page,'ArrowLeft','ArrowLeft','Enter');
 assert.equal(await page.getAttribute('[data-a="opinion"]','aria-label'),'Ton avis : Pas pour moi');
 u=await profil(page);
 assert.deepEqual([u.like,u.love,u.dislike],[[],[],[id(60)]]);
 // Le même avis une seconde fois le retire.
 await touches(page,'Enter','Enter');
 assert.deepEqual(await allumes(page,'.filmPanel'),[]);
 u=await profil(page);
 assert.deepEqual([u.like,u.love,u.dislike],[[],[],[]]);
 assert.equal(await page.innerText('#toast'),'Avis retiré')
});

cas('la bulle se referme sans rien changer : Retour, haut, bas et clic à côté',{profil:{like:[id(60)]}},async page=>{
 await page.evaluate(n=>details(by(n)),id(60));
 await page.focus('[data-a="opinion"]');
 for(const touche of ['Escape','ArrowUp','ArrowDown']){
  await touches(page,'Enter','ArrowRight');
  assert.equal(await focus(page),'love');
  await touches(page,touche);
  assert.equal(await bulle(page),null,touche);
  assert.equal(await focus(page),'opinion',touche)
 }
 assert.equal(await page.isVisible('.filmPanel'),true,'la fiche reste ouverte');
 await page.click('[data-a="opinion"]');
 assert.equal((await bulle(page)).length,3);
 await page.click('#filmTitle');
 assert.equal(await bulle(page),null);
 // À la souris, le choix se fait d'un clic.
 await page.click('[data-a="opinion"]');await page.click('.opinionPop [data-a="dislike"]');
 const u=await profil(page);
 assert.deepEqual([u.like,u.love,u.dislike],[[],[],[id(60)]]);
 await touches(page,'Escape');
 assert.equal(await page.isVisible('.filmPanel'),false)
});

cas('« J’adore » pèse plus que « J’aime » et donne son nom au rayon',{profil:{like:[id(60),id(20)],love:[id(60)]}},async page=>{
 assert.deepEqual(await poids(page,id(60)),[8,'like']);
 assert.deepEqual(await poids(page,id(20)),[5,'like']);
 const liste=await rayons(page);
 // En tête du classement, les voisins du titre adoré sont plus nombreux que ceux du titre aimé.
 const tete=await page.evaluate(()=>recommendations().rows.filter(x=>!x.known).slice(0,10).map(x=>x.f.id));
 assert.ok(tete.filter(x=>theme(x)===3).length>tete.filter(x=>theme(x)===1).length,tete.map(theme).join(''));
 assert.ok(liste.some(r=>r.titre==='Parce que tu adores Film 060'),liste.map(r=>r.titre).join(' | '));
 // Le titre adoré figure dans « J’aime » de « Ma liste ».
 assert.deepEqual(await page.evaluate(()=>myList(user.like).map(f=>f.id)),[id(20),id(60)])
});

cas('« Pas pour moi » : le titre n’est plus conseillé, ses voisins reculent, le catalogue le garde',{profil:{dislike:[id(60)]}},async page=>{
 assert.deepEqual(await poids(page,id(60)),[-3,'dislike']);
 for(const r of await conseils(page)){
  assert.equal(r.ids.includes(id(60)),false,r.titre);
  assert.doesNotMatch(r.titre,/Film 060/)
 }
 assert.equal((await page.evaluate(()=>features().map(f=>f.id))).includes(id(60)),false,'pas à la une');
 // Le classement complet : les films du même genre et du même auteur passent derrière les autres.
 const rangs=await page.evaluate(()=>recommendations().rows.map(x=>x.f.id));
 assert.equal(rangs.includes(id(60)),false);
 const proches=[64,68,72,76].map(id).map(n=>rangs.indexOf(n));
 assert.ok(proches.every(r=>r>=rangs.length/2),'même auteur et même genre : '+proches.join(', ')+' sur '+rangs.length);
 const tete=rangs.slice(0,20);
 assert.equal(tete.filter(x=>theme(x)===3).length,0,'aucun film du genre refusé en tête');
 // Le film reste dans le catalogue du profil et dans la recherche, avec son avis affiché sur la fiche.
 assert.equal(await page.evaluate(n=>visible().some(f=>f.id===n),id(60)),true);
 assert.equal((await rayons(page)).find(r=>r.titre.startsWith('Films sur la Freebox')).ids.length>0,true);
 await page.evaluate(n=>details(by(n)),id(60));
 assert.equal(await page.getAttribute('[data-a="opinion"]','aria-label'),'Ton avis : Pas pour moi')
});

cas('un « J’aime » sur le même titre l’emporte sur un ancien refus',{profil:{like:[id(60)],dislike:[id(60)]}},async page=>{
 assert.deepEqual(await poids(page,id(60)),[5,'like']);
 await page.evaluate(n=>details(by(n)),id(60));
 assert.equal(await page.getAttribute('[data-a="opinion"]','aria-label'),'Ton avis : J’aime')
});

cas('série : l’avis porte sur la série entière, un refus l’écarte des conseils et de « Prochainement »',{profil:{seen:{[idTV(serie[0])]:Date.now()}}},async page=>{
 const eps=serie.map(idTV);
 assert.equal(await page.evaluate(()=>followedSeries().length),1);
 await page.evaluate(n=>openSeries(by(n)),eps[0]);
 await page.waitForSelector('.epActions [data-a="seriesopinion"]');
 assert.deepEqual(await page.$$eval('.epActions .round',list=>list.map(b=>b.dataset.a)),['serieslist','seriesopinion']);
 await page.focus('.epActions [data-a="serieslist"]');
 await touches(page,'ArrowRight','Enter');
 assert.equal(await focus(page),'serieslike');
 // Un résumé ou un catalogue arrive pendant le choix : la bulle et la sélection tiennent, ou le bouton reprend la sélection.
 await touches(page,'ArrowRight');
 await page.evaluate(()=>showIntro());
 assert.equal((await bulle(page)).length,3);assert.equal(await focus(page),'serieslove');
 await page.evaluate(()=>refreshPage());
 assert.equal(await bulle(page),null);assert.equal(await focus(page),'seriesopinion');
 await touches(page,'Enter','ArrowRight','Enter');
 assert.equal(await focus(page),'seriesopinion');
 assert.equal(await page.getAttribute('[data-a="seriesopinion"]','aria-label'),'Ton avis : J’adore');
 let u=await profil(page);
 assert.equal(u.like.length,1);assert.deepEqual(u.love,u.like);assert.ok(eps.includes(u.like[0]));
 await touches(page,'Enter','ArrowLeft','ArrowLeft','Enter');
 assert.equal(await focus(page),'seriesopinion');
 assert.equal(await page.getAttribute('[data-a="seriesopinion"]','aria-label'),'Ton avis : Pas pour moi');
 u=await profil(page);
 assert.deepEqual([u.like,u.love],[[],[]]);assert.equal(u.dislike.length,1);
 assert.equal(await page.evaluate(()=>followedSeries().length),0,'plus d’annonce pour une série refusée');
 assert.equal(await page.evaluate(()=>recommendations().rows.some(x=>x.f.serial==='Ma Série')),false)
});

cas('un profil d’une ancienne version, sans ces avis, s’ouvre avec des listes vides',{profil:{like:[id(5)]}},async page=>{
 assert.deepEqual(await page.evaluate(()=>[user.like.length,user.love,user.dislike]),[1,[],[]]);
 // Des valeurs abîmées ne passent pas.
 await page.evaluate(()=>{
  const s=JSON.parse(localStorage.getItem('poloflix.08.tv'));
  s.users[0].love=['x',null,s.users[0].like[0]];s.users[0].dislike='non';
  localStorage.setItem('poloflix.08.tv',JSON.stringify(s))
 });
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#setup').hidden);
 await page.waitForFunction(()=>typeof user==='object'&&user&&Array.isArray(user.love));
 assert.deepEqual(await page.evaluate(()=>[user.love,user.dislike]),[[id(5)],[]])
});
