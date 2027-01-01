'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,episode,doc,etat,idTV}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const fond='a'.repeat(64)+'.jpg';
const themes=['Drame','Action','Comédie','Horreur','Romance'];
// 100 films, 20 par genre principal, rangés par genre comme dans un dossier.
const films=Array.from({length:100},(_,i)=>{
 const t=Math.floor(i/20);
 return video('Film '+String(i).padStart(3,'0'),{backdrop:fond,genres:[themes[t],i%2?'Aventure':'Famille'],director:'Auteur '+t+'-'+i%4,rating:5+i%5})
});
const serie=[1,2,3].map(e=>episode('Ma Série',1,e,{genres:['Horreur','Aventure']}));
const id=i=>idTV(films[i]);
const cas=(nom,options,fn)=>test(nom,async()=>{
 const page=await app.ouvrir(options.catalogue||doc([...films,...serie]),{etat:options.etat||etat()});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const rayons=page=>page.evaluate(()=>[...document.querySelectorAll('section')].map(s=>({
 titre:s.querySelector('h2').textContent,ids:[...s.querySelectorAll('.poster')].map(x=>Number(x.dataset.a.split('-')[1]))})));
const rayon=async(page,debut)=>(await rayons(page)).find(r=>r.titre.startsWith(debut));
const theme=n=>Math.floor(films.findIndex(f=>idTV(f)===n)/20);
const une=page=>page.evaluate(()=>features().map(f=>f.id));

cas('sans historique : une sélection variée, différente du rayon Films',{},async page=>{
 const conseils=await rayon(page,'À découvrir'),tous=await rayon(page,'Films sur la Freebox');
 assert.equal(conseils.ids.length,12);
 assert.notDeepEqual(conseils.ids,tous.ids.slice(0,12));
 assert.ok(conseils.ids.filter(x=>tous.ids.slice(0,12).includes(x)).length<=4);
 assert.ok(new Set(conseils.ids.map(theme)).size>=4);
 const haut=await une(page);
 assert.equal(conseils.ids.some(x=>haut.includes(x)),false,'la une n’est pas répétée')
});
cas('sans aucune fiche, la sélection ne suit pas l’ordre du catalogue',{catalogue:doc(films.map(f=>({...f,genres:[],director:'',rating:0})))},async page=>{
 const conseils=await rayon(page,'À découvrir');
 assert.ok(conseils.ids.filter(x=>films.slice(0,12).map(idTV).includes(x)).length<=6)
});
cas('un film aimé oriente la sélection et crée un rayon expliqué',{etat:etat({like:[id(60)]})},async page=>{
 const conseils=await rayon(page,'Sélection pour Ana'),proches=await rayon(page,'Parce que tu aimes Film 060');
 assert.ok(conseils.ids.filter(x=>theme(x)===3).length>=4);
 assert.ok(proches.ids.length>=4);
 for(const r of [conseils,proches])assert.equal(r.ids.includes(id(60)),false);
 assert.equal(proches.ids.some(x=>conseils.ids.includes(x)),false)
});
cas('un visionnage récent donne « Parce que tu as regardé »',{etat:etat({seen:{[id(25)]:Date.now()-1000,[id(85)]:Date.now()-4e10}})},async page=>{
 assert.ok(await rayon(page,'Parce que tu as regardé Film 025'));
 assert.equal(await rayon(page,'Parce que tu as regardé Film 085'),undefined)
});
cas('un film masqué compte comme déjà vu : ses voisins remontent, sans rayon à son nom',{etat:etat({hide:[id(60),id(64),id(68)]})},async page=>{
 const conseils=await rayon(page,'Sélection pour Ana'),masques=[60,64,68].map(id);
 assert.ok(conseils.ids.filter(x=>theme(x)===3).length>=4);
 for(const r of await rayons(page)){
  assert.equal(r.ids.some(x=>masques.includes(x)),false,r.titre);
  assert.doesNotMatch(r.titre,/Film 06[048]/)
 }
});
// 12 drames, 12 films de guerre, 12 dessins animés, chacun avec son réalisateur.
const gouts=['Drame','Guerre','Animation'].flatMap(g=>Array.from({length:12},(_,i)=>video(g+' '+i,{genres:[g],director:g+' '+i,rating:6})));
const vus=Object.fromEntries([...gouts.slice(0,6),...gouts.slice(12,15)].map(f=>[idTV(f),Date.now()-1000]));
cas('le goût se lit dans l’écart à la moyenne : un genre rare très regardé passe devant, un genre boudé recule',{catalogue:doc(gouts),etat:etat({seen:vus})},async page=>{
 const r=await page.evaluate(()=>{
  const {taste,rows}=recommendations();
  return {ecarts:['guerre','drame','animation','sport'].map(taste.genre),rangs:rows.filter(x=>!x.known).map(x=>x.f.genres[0])}
 });
 // Six drames contre trois films de guerre : le drame est partout, la guerre est un vrai goût.
 const [guerre,drame,animation,inconnu]=r.ecarts;
 assert.ok(guerre>drame&&drame>0&&animation<0,JSON.stringify(r.ecarts));
 assert.equal(inconnu,0,'un genre sans part connue ne fait pas reculer');
 assert.deepEqual(r.rangs.slice(0,9),Array(9).fill('Guerre'));
 assert.deepEqual(r.rangs.slice(-12),Array(12).fill('Animation'))
});
cas('sans historique, aucun genre n’est avantagé',{catalogue:doc(gouts)},async page=>{
 assert.deepEqual(await page.evaluate(()=>['guerre','drame','animation'].map(recommendations().taste.genre)),[0,0,0])
});
cas('une série commencée n’est plus recommandée',{etat:etat({genres:['Horreur'],seen:{[idTV(serie[0])]:Date.now()}})},async page=>{
 const eps=serie.map(idTV);
 for(const r of await rayons(page))if(/^(Sélection|Parce)/.test(r.titre))assert.equal(r.ids.some(x=>eps.includes(x)),false,r.titre)
});
cas('ajouter le film à la une à sa liste garde la sélection sur ce film',{},async page=>{
 const avant=await une(page);
 await page.focus('.hero [data-a="list-'+avant[0]+'"]');
 await page.keyboard.press('Enter');
 assert.deepEqual(await une(page),avant);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.a),'list-'+avant[0])
});

// Acteur au-delà des cinq premiers rôles, dans des films sans autre point commun.
const roles=['Un','Deux','Trois','Quatre','Cinq'].join(', ');
const avecActeur=films.map((f,i)=>({...f,cast:i%25===10?roles+', Zoé Rare':''}));
cas('aimer un acteur : ses films remontent, le rayon apparaît, le profil le retient',{catalogue:doc(avecActeur)},async page=>{
 await page.click('[data-a="films"]');
 await page.click('.grid [data-a="open-'+id(10)+'"]');
 await page.click('.personTile:has-text("Zoé Rare")');
 await page.focus('[data-a="returnfilm"]');
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.a),'likeperson');
 await page.keyboard.press('Enter');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.a),'likeperson');
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('poloflix.08.tv')).users[0].people),['Zoé Rare']);
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('.personTile .likedPerson').count(),1);
 await page.reload();await page.waitForSelector('.hero');
 const conseils=[...await une(page),...(await rayons(page)).filter(r=>/^(Sélection|Parce)/.test(r.titre)).flatMap(r=>r.ids)];
 for(const i of [10,35,60,85])assert.ok(conseils.includes(id(i)),'film '+i);
 await page.evaluate(()=>{details(POLOFLIX_MEDIA[10]);personView(credits(active).findIndex(p=>p.name==='Zoé Rare'))});
 await page.click('[data-a="likeperson"]');
 assert.deepEqual(await page.evaluate(()=>user.people),[])
});
const sansImage=avecActeur.map(f=>({...f,backdrop:''}));
cas('rayon d’une personne aimée',{catalogue:doc(sansImage),etat:etat({people:['zoe rare']})},async page=>{
 const r=await rayon(page,'Parce que tu aimes zoe rare');
 assert.deepEqual(r.ids.slice().sort(),[10,35,60,85].map(id).sort())
});
const origines=[
 ['France seule',{country:'France'},true],['France, français',{country:'Belgique, France',language:'French, English'},true],
 ['Coproduction US',{country:'United States, France',language:'English'},false],['Coproduction sans langue',{country:'USA, France'},false],
 ['Québec',{country:'Canada',language:'fr'},false],['Langue seule',{language:'fr'},true],['Rien',{},false]
].map(([nom,extra,attendu])=>({v:video(nom,extra),attendu}));
cas('« Français » suit l’origine ; « Western » est toujours proposé',{catalogue:doc([...origines.map(x=>x.v),video('Duel',{genres:['Westerns'],country:'USA'})])},async page=>{
 for(const {v,attendu} of origines)assert.equal(await page.evaluate(i=>by(i).genres.includes('Français'),idTV(v)),attendu,v.title);
 await page.click('[data-a="films"]');
 const filtres=await page.locator('.chips .chip').allTextContents();
 assert.ok(filtres.includes('Français')&&filtres.includes('Western'));
 await page.click('[data-a="profiles"]');await page.click('[data-a="prefs"]');
 assert.match(await page.textContent('.originNote'),/pour 1 titre sur 8/)
});
cas('sans western dans le catalogue : proposé en préférence, pas en filtre',{},async page=>{
 await page.click('[data-a="films"]');
 assert.equal(await page.locator('.chip:has-text("Western")').count(),0);
 await page.click('[data-a="profiles"]');await page.click('[data-a="prefs"]');
 assert.equal(await page.locator('.tastePanel .chip:has-text("Western")').count(),1);
 assert.equal(await page.locator('.tastePanel .chip:has-text("Français")').count(),1)
});
