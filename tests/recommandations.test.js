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
cas('masquer un film jamais vu fait reculer ses voisins',{etat:etat({hide:[id(60),id(64),id(68)]})},async page=>{
 assert.equal((await rayon(page,'Sélection pour Ana')).ids.some(x=>theme(x)===3),false)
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
