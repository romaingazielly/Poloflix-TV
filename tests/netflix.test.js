'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,episode,doc,etat,idTV}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());
const themes=['Drame','Horreur','Comédie'];
const films=Array.from({length:60},(_,i)=>video('Film '+i,{genres:[themes[Math.floor(i/20)],i%2?'Aventure':'Famille'],director:'Auteur '+Math.floor(i/20)}));
const amelie=video('Le Fabuleux Destin d’Amélie Poulain',{original:'Amélie',year:2001});
const mission=video('Mission : Impossible',{year:1996});
const remake=[video('Le Cercle (A)',{title:'Le Cercle',year:1998}),video('Le Cercle (B)',{title:'Le Cercle',year:2002})];
const copies=[video('Heat 1080p',{title:'Heat',year:1995}),video('Heat 4K',{title:'Heat',year:1995})];
const serie=[1,2].map(e=>episode('Mirage',1,e,{genres:['Mystère']}));
const catalogue=doc([...films,amelie,mission,...remake,...copies,...serie]);
// Place les fichiers dans la mémoire de la TV, comme après un import.
const poser=fichiers=>page=>page.evaluate(f=>new Promise((ok,ko)=>{
 const q=indexedDB.open('poloflix-collection-4',1);
 q.onsuccess=()=>{const tx=q.result.transaction('local','readwrite');tx.objectStore('local').put(f,'netflix');tx.oncomplete=()=>{q.result.close();ok()};tx.onerror=ko}
}),fichiers);
const cas=(nom,options,fn)=>test(nom,async()=>{
 const page=await app.ouvrir(catalogue,{etat:etat(),...options});
 try{await fn(page);assert.deepEqual(page.erreurs,[])}finally{await page.context().close()}
});
const bilan=page=>page.evaluate(()=>{const h=netflixHistory();return {ids:[...h.seen.values()].map(x=>x.f.id),total:h.total,matched:h.matched,unclear:h.unclear}});
const csv=[
 'Title,Date','"Amelie","12/28/26"','"Mission: Impossible","12/01/26"','"Le Cercle","11/30/26"','"HEAT","11/02/26"',
 ...[1,2,3,4,5].map(n=>'"Mirage: Saison 1: Épisode ""'+n+'""","10/0'+n+'/26"'),
 '"Inconnu: Un film, avec virgule","01/02/26"','"Mirage Waters","01/02/26"'
].join('\r\n');

cas('rapproche films et séries, écarte les homonymes',{avant:poser([{nom:'NetflixViewingHistory_ana.csv',texte:csv}])},async page=>{
 const b=await bilan(page);
 assert.deepEqual(b.ids.sort(),[amelie,mission,...copies,serie[0]].map(idTV).sort());
 assert.deepEqual([b.total,b.matched,b.unclear],[7,4,1]);
 assert.equal(await page.evaluate(()=>[...netflixHistory().seen.values()].find(x=>x.f.serial).value),1.5);
 await page.evaluate(()=>prefs('netflix'));
 assert.match(await page.textContent('.netflixNote'),/7 titres\. 4 dans ta collection, 0 avec une fiche, 1 ambigu, 2 sans information/);
 const vus=await page.evaluate(()=>JSON.parse(localStorage.getItem('poloflix.08.tv')).users.map(u=>Object.keys(u.seen).map(Number).sort()));
 assert.deepEqual(vus[0],[amelie,mission,...copies].map(idTV).sort(),'films marqués vus');
 assert.deepEqual(vus[1],[]);
 await page.evaluate(()=>{user=state.users[1]});
 assert.equal((await bilan(page)).total,0,'un autre profil n’en hérite pas')
});
cas('titres français : « : » dans le nom, épisodes numérotés, version longue',{},async page=>{
 const g=await page.evaluate(()=>netflixGroups(['Vallée : Brumes: Saison 2: Épisode 3','Vallée : Brumes: Saison 2: Ép. 4','Solo : Le film','Vice: Un épisode','Médecin: Médecin 2: Épisode 7'].map(title=>({title,stamp:1}))).map(x=>[x.key,x.episodes.map(e=>e.sn+'-'+e.en).join()]));
 assert.deepEqual(g,[['s:valleebrumes','2-3,2-4'],['f:sololefilm',''],['f:viceunepisode',''],['s:medecinmedecin2','1-7']])
});
const episodes='Title,Date\n"Mirage: Saison 1: Épisode 2","12/28/26"\n"Film 3 (version longue)","12/27/26"';
cas('épisode numéroté marqué vu, sans remplir « Reprendre », puis oublié avec le fichier',{avant:poser([{nom:'Ana.csv',texte:episodes}])},async page=>{
 const vus=()=>page.evaluate(()=>Object.keys(user.seen).map(Number).sort());
 assert.deepEqual(await vus(),[serie[1],films[3]].map(idTV).sort());
 assert.equal(await page.evaluate(()=>continueWatching().length),0);
 await page.evaluate(()=>{netflixCache.clear();netflixFiles.length=0;applyNetflix()});
 assert.deepEqual(await vus(),[])
});
const beaucoup='Title,Date\n'+Array.from({length:300},(_,i)=>'"Ailleurs '+i+'","12/2'+(i%8)+'/26"').join('\n');
const fiches=JSON.stringify(Object.fromEntries(Array.from({length:300},(_,i)=>['f:ailleurs'+i,{title:'Ailleurs '+i,genres:['Horror','Adventure'],director:'Auteur 1'}])));
cas('titres absents de la Freebox : orientent la sélection sans jamais s’afficher, et sans écraser un J’aime',{etat:etat({like:[idTV(films[0])],}),avant:poser([{nom:'Ana.csv',texte:beaucoup},{nom:'fiches.json',texte:fiches}])},async page=>{
 const b=await page.evaluate(()=>({d:netflixHistory().described,films:films.length,titres:[...document.querySelectorAll('section h2')].map(x=>x.textContent),
  cartes:[...document.querySelectorAll('.poster')].map(x=>x.getAttribute('aria-label')),rangs:recommendations().rows.map(x=>x.f.genres[0])}));
 assert.equal(b.d,300);assert.equal(b.films,catalogue.videos.length);
 assert.equal(b.cartes.some(x=>/Ailleurs/.test(x)),false);
 assert.ok(b.titres.some(t=>t.startsWith('Parce que tu as regardé Ailleurs')));
 assert.ok(b.rangs.slice(0,30).includes('Horreur')&&b.rangs.slice(0,30).includes('Drame'))
});
const ages='Title,Date\n"Ailleurs 0","12/20/26"\n"Ailleurs 1","1/15/16"';
cas('un long historique pèse au plus dix « J’aime », et ses vieux titres 15 % d’un titre récent',{etat:etat({like:[idTV(films[0])]}),avant:poser([{nom:'Ana.csv',texte:beaucoup},{nom:'fiches.json',texte:fiches}])},async page=>{
 const r=await page.evaluate(texte=>{
  const {taste,signals}=recommendations(),avant=['horreur','drame'].map(taste.genre);
  // Deux fois plus de titres dans l'historique : le poids de l'ensemble ne change pas.
  const double=new Map(signals);
  for(const [k,x] of signals)if(x.reason==='netflix')double.set('bis'+k,x);
  const apres=['horreur','drame'].map(tasteProfile(double).genre);
  netflixFiles.find(f=>f.nom==='Ana.csv').texte=texte;netflixCache.clear();
  const valeurs=[...tasteSignals().values()].filter(x=>x.reason==='netflix').map(x=>Math.round(x.value*100)/100);
  return {avant,apres,valeurs}
 },ages);
 assert.deepEqual(r.apres.map(n=>n.toFixed(6)),r.avant.map(n=>n.toFixed(6)));
 assert.ok(r.avant[0]>1,'300 titres d’horreur : un goût net');
 assert.equal(r.valeurs.length,2);
 assert.ok(r.valeurs[0]>.9&&r.valeurs[0]<=1,JSON.stringify(r.valeurs));
 assert.equal(r.valeurs[1],.15)
});
cas('ordre jour et mois déduit du fichier',{},async page=>{
 const jour=t=>page.evaluate(x=>netflixRows(x).map(r=>new Date(r.stamp).toISOString().slice(0,10)),t);
 assert.deepEqual(await jour('Title,Date\n"A","25/03/24"\n"B","02/03/24"'),['2024-03-25','2024-03-02']);
 assert.deepEqual(await jour('Title,Date\n"A","3/25/24"\n"B","2/3/24"'),['2024-03-25','2024-02-03']);
 assert.deepEqual(await jour('Titre;Date\n"A";"2024-03-25"'),['2024-03-25'])
});
cas('oriente la sélection, sans reproposer ces films',{avant:poser([{nom:'Ana.csv',texte:'Title,Date\n'+[20,22,24].map(i=>'"Film '+i+'","25/12/26"').join('\n')}])},async page=>{
 const r=await page.evaluate(()=>[...document.querySelectorAll('section')].map(s=>({t:s.querySelector('h2').textContent,ids:[...s.querySelectorAll('.poster')].map(x=>Number(x.dataset.a.split('-')[1]))})));
 const conseils=r.filter(x=>/^(Sélection|Parce)/.test(x.t)).flatMap(x=>x.ids),horreur=films.slice(20,40).map(idTV);
 assert.ok(r.some(x=>x.t.startsWith('Parce que tu as regardé Film 2')));
 assert.ok(conseils.filter(x=>horreur.includes(x)).length>=8);
 for(const i of [20,22,24])assert.equal(conseils.includes(idTV(films[i])),false)
});
cas('fichier sans profil reconnu : signalé, jamais attribué',{avant:poser([{nom:'Anatole.csv',texte:csv}])},async page=>{
 assert.equal((await bilan(page)).total,0);
 await page.evaluate(()=>prefs('netflix'));
 assert.match(await page.textContent('#prefNote'),/Anatole\.csv/)
});
async function importer(page,ports){
 await page.route(/^http:\/\/127\.0\.0\.1:1855[03]\//,r=>{
  const u=new URL(r.request().url()),service=ports[u.port];
  if(!service)return r.abort();
  const p=u.pathname;(page.appels=page.appels||[]).push(p);
  const corps=p==='/etat'?{version:service.version}:p.startsWith('/autoriser')?{ok:true,jeton:'a/b'}:p==='/catalogue'?catalogue:p==='/historique'?service.historique:{};
  return r.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(corps)})
 });
 await page.evaluate(()=>PoloSync());
 await Promise.all([page.waitForNavigation({timeout:20000}),page.click('#importer')]);
 await page.waitForFunction(()=>window.POLOFLIX_MEDIA&&document.querySelector('#toast')&&document.querySelector('#toast').textContent);
 return page.textContent('#toast')
}
const temoin=async page=>{
 await page.evaluate(()=>prefs('netflix'));
 const r=await page.evaluate(()=>({coche:document.querySelector('.netflixCheck').getAttribute('aria-checked'),texte:document.querySelector('.netflixCheck small').textContent,
  onglet:document.querySelector('.prefTab:last-child small').textContent,marque:!!document.querySelector('.prefTab:last-child .checkMark.on'),note:document.querySelector('.netflixNote').textContent}));
 await page.keyboard.press('Escape');return r
};
cas('import depuis la Freebox avec l’historique : la case du profil se coche, avec la date du fichier sur le disque',{},async page=>{
 const avant=await temoin(page);
 assert.deepEqual([avant.coche,avant.texte,avant.marque],['false','Non importées',false]);assert.match(avant.note,/Ana\.csv/);
 const t=await importer(page,{18553:{version:'0.9.3',historique:{fichiers:[{nom:'Ana.csv',date:Date.UTC(2026,11,24,12),texte:csv}]}}});
 assert.match(t,/Netflix : 1 fichier/);assert.equal((await bilan(page)).matched,4);
 const apres=await temoin(page);
 assert.deepEqual([apres.coche,apres.texte,apres.onglet,apres.marque],['true','Importées le 24 décembre 2026','Importées le 24 décembre 2026',true]);
 // Un témoin : ni OK, ni clic, ni flèche ne le changent.
 await page.evaluate(()=>prefs('netflix'));
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.evaluate(()=>document.activeElement.textContent.startsWith('Préférences Netflix')),true);
 await page.keyboard.press('Enter');await page.click('.netflixCheck',{force:true});
 assert.equal(await page.getAttribute('.netflixCheck','aria-checked'),'true');
 await page.evaluate(()=>{user=state.users[1];prefs('netflix')});
 assert.equal(await page.getAttribute('.netflixCheck','aria-checked'),'false','propre à chaque profil')
});
cas('ancien service sans date : le jour de l’import, gardé tant que le fichier ne change pas',{avant:poser([{nom:'Ana.csv',texte:csv,date:Date.UTC(2026,0,1,12)}])},async page=>{
 assert.equal((await temoin(page)).texte,'Importées le 1er janvier 2026');
 await importer(page,{18553:{version:'0.9.3',historique:{fichiers:[{nom:'Ana.csv',texte:csv}]}}});
 assert.equal((await temoin(page)).texte,'Importées le 1er janvier 2026');
 await page.unroute(/^http:\/\/127\.0\.0\.1:1855[03]\//);
 await importer(page,{18553:{version:'0.9.3',historique:{fichiers:[{nom:'Ana.csv',texte:csv+'\n"Film 7","12/30/26"'}]}}});
 assert.equal(await page.evaluate(()=>new Date(netflixDate()).toDateString()===new Date().toDateString()),true)
});
cas('historique importé par une version sans date : coché, et la marche à suivre pour la noter',{avant:poser([{nom:'Ana.csv',texte:csv}])},async page=>{
 const r=await temoin(page);assert.deepEqual([r.coche,r.texte],['true','Importées, date inconnue']);
 await page.evaluate(()=>prefs('netflix'));assert.match(await page.innerText('#prefNote'),/Importer depuis la Freebox/)
});
cas('service Netflix indisponible : le catalogue s’importe et l’ancien historique reste',{avant:poser([{nom:'Ana.csv',texte:csv}])},async page=>{
 const t=await importer(page,{18550:{version:'0.9.1'}});
 assert.match(t,/68 vidéos.*non lu/);assert.equal((await bilan(page)).matched,4)
});
cas('fichiers retirés du disque : historique oublié',{avant:poser([{nom:'Ana.csv',texte:csv}])},async page=>{
 await importer(page,{18553:{version:'0.9.3',historique:{fichiers:[]}}});
 assert.equal((await bilan(page)).total,0)
});
cas('autorisation Freebox : gardée après le premier import, renvoyée au suivant',{},async page=>{
 const ports={18553:{version:'0.9.3',historique:{fichiers:[]}}},envoye=()=>page.appels.includes('/jeton/a%2Fb');
 await importer(page,ports);assert.equal(envoye(),false);
 await page.unroute(/^http:\/\/127\.0\.0\.1:1855[03]\//);
 await importer(page,ports);assert.equal(envoye(),true)
});
