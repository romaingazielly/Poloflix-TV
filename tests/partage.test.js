'use strict';
// Profils gardés sur la Freebox : le vrai service 0.9.4 face à une fausse Freebox, puis la fusion dans l'app.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('http'),crypto=require('crypto'),path=require('path');
const {demarrer,video,doc,etat,profil,idTV,box,attendreImagesWeb}=require('./outils');
const {fausseFreebox}=require('./freebox');
const reel=http.request;
let app,fbx,service;
test.before(async()=>{
 app=await demarrer();fbx=await fausseFreebox();
 http.request=(o,...reste)=>reel(o&&o.host===box?{...o,host:'127.0.0.1',port:fbx.port}:o,...reste);
 const ecoute=new Promise(ok=>{const c=http.createServer;http.createServer=f=>{http.createServer=c;service=c(f);service.on('listening',ok);return service}});
 require(path.join(__dirname,'../service094.js'));await ecoute
});
test.after(async()=>{http.request=reel;fbx.fermer();service.close();await app.fermer();setImmediate(()=>process.exit())});
const appel=(route,corps)=>new Promise((ok,ko)=>{
 const q=reel({host:'127.0.0.1',port:18556,path:'/'+route,method:'POST',headers:{Host:'127.0.0.1:18556',Origin:'http://127.0.0.1:8081'}},r=>{
  let t='';r.on('data',d=>t+=d);r.on('end',()=>ok(JSON.parse(t)))});
 q.on('error',ko);q.end(corps)
});
const ouvrir=async()=>{await appel('jeton/jeton');return appel('reprendre/'+box)};
const donnees=(n,extra)=>JSON.stringify({format:1,n,users:[{name:'Été'}],...extra});
const A='/Disque/Poloflix/Profils/profils-a.json',B='/Disque/Poloflix/Profils/profils-b.json';

test('service : crée le dossier dédié, écrit à tour de rôle et relit',async()=>{
 fbx.vider({'/Disque/Poloflix/catalogue.json':'intact'});
 assert.equal((await appel('profils')).erreur,'expire');
 assert.equal((await ouvrir()).ok,true);
 assert.deepEqual(await appel('profils'),{donnees:null,disque:true});
 // Tailles autour des trois en-têtes de trame WebSocket.
 assert.deepEqual(await appel('profils/ecrire',donnees(1)),{ok:true});
 assert.deepEqual(await appel('profils/ecrire',donnees(2,{x:'é'.repeat(300)})),{ok:true});
 assert.deepEqual(await appel('profils/ecrire',donnees(3,{x:'z'.repeat(400000)})),{ok:true});
 assert.equal((await appel('profils')).donnees.n,3);
 assert.equal(JSON.parse(fbx.fichiers[A]).n,2);assert.equal(JSON.parse(fbx.fichiers[B]).n,3);
 assert.equal(fbx.fichiers['/Disque/Poloflix/catalogue.json'],'intact');
 assert.deepEqual(Object.keys(fbx.fichiers).sort(),[A,B,'/Disque/Poloflix/catalogue.json'].sort())
});
test('service : l’historique Netflix arrive avec la date de chaque fichier sur le disque',async()=>{
 const C='/Disque/Poloflix/catalogue.json',N='/Disque/Poloflix/Netflix/';
 fbx.fichiers[C]=JSON.stringify(doc([video('Un')]));fbx.fichiers[N+'Ana.csv']='Title,Date';fbx.fichiers[N+'fiches.json']='{}';
 fbx.dossiers.add('/Disque/Poloflix/Netflix');fbx.dates[N+'Ana.csv']=1798822056;fbx.dates[N+'fiches.json']=1798822296;
 try{
  await appel('catalogue');
  assert.deepEqual(await appel('historique'),{fichiers:[{nom:'Ana.csv',date:1798822056000,texte:'Title,Date'},{nom:'fiches.json',date:1798822296000,texte:'{}'}]})
 }finally{fbx.fichiers[C]='intact';delete fbx.fichiers[N+'Ana.csv'];delete fbx.fichiers[N+'fiches.json'];fbx.dossiers.delete('/Disque/Poloflix/Netflix')}
});
test('service : refuse d’écraser une version inconnue ou un contenu invalide',async()=>{
 assert.equal((await appel('profils/ecrire',donnees(3))).erreur,'conflit');
 assert.equal((await appel('profils/ecrire',donnees(9))).erreur,'conflit');
 assert.equal((await appel('profils/ecrire','{"format":1')).erreur,'profils');
 assert.equal((await appel('profils')).donnees.n,3)
});
test('service : un fichier abîmé laisse la version précédente',async()=>{
 fbx.fichiers[B]='{"format":1,"n":3,"us';
 assert.equal((await appel('profils')).donnees.n,2);
 fbx.fichiers[A]='';
 assert.equal((await appel('profils')).erreur,'profils');
 assert.equal((await appel('profils/ecrire',donnees(1))).erreur,'profils')
});
test('service : droits refusés, écriture tronquée et disque absent',async()=>{
 fbx.vider({'/Disque/Poloflix/catalogue.json':'x'});
 fbx.refus='access_denied';assert.equal((await appel('profils/ecrire',donnees(1))).erreur,'droits');fbx.refus='';
 fbx.tronque=true;assert.equal((await appel('profils/ecrire',donnees(1))).erreur,'ecriture');fbx.tronque=false;
 assert.deepEqual(await appel('profils/ecrire',donnees(1)),{ok:true},'une première écriture coupée peut être refaite');
 fbx.vider({'/Disque/Films/a.mkv':'x'});
 assert.deepEqual(await appel('profils'),{donnees:null,disque:false})
});
test('service : autorisation révoquée, aucune demande sur le boîtier',async()=>{
 fbx.demandes=0;fbx.revoque=true;
 assert.equal((await ouvrir()).erreur,'expire');assert.equal(fbx.demandes,0);
 fbx.revoque=false;await appel('quitter');
 assert.equal((await appel('reprendre/'+box)).erreur,'expire','le jeton n’est pas gardé par le service')
});

// L'app, avec un disque simulé derrière PoloBox.
const film=(n,extra)=>video('Film '+n,{size:1000+n,...extra}),films=[1,2,3,4,5].map(n=>film(n));
async function tele(catalogue,e){
 const page=await app.ouvrir(doc(catalogue),{etat:e});
 await page.waitForFunction(()=>window.PoloPartage);
 await page.evaluate(()=>{window.disque=null;window.present=true;window.ecrits=0;window.PoloBox=job=>job({
  read:async()=>({donnees:JSON.parse(JSON.stringify(window.disque)),disque:window.present}),
  write:async d=>{window.disque=JSON.parse(JSON.stringify(d));window.ecrits++}})});
 return page
}
const sync=async(page,disque)=>{
 if(disque!==undefined)await page.evaluate(d=>{window.disque=d},disque);
 await page.evaluate(()=>PoloPartage.sync());
 return page.evaluate(()=>window.disque)
};
const ana=page=>page.evaluate(()=>state.users[0]);
const id=n=>idTV(films[n-1]);
const fin=async(...pages)=>{for(const p of pages){assert.deepEqual(p.erreurs,[]);await p.context().close()}};

test('une nouvelle installation retrouve tout, puis les deux apps restent d’accord',async()=>{
 const clef='a'.repeat(32);
 const ancienne=await tele(films,etat({like:[id(1)],list:[id(2)],hide:[id(3)],autoNext:false,seen:{[id(4)]:5000},resume:{[id(2)]:{t:60,d:6000,stamp:4000}}}));
 await ancienne.evaluate(k=>{localStorage.setItem('poloflix.tmdb',k);keepSubShift(films[0],500);keepFix(films[4],{art:'https://image.tmdb.org/t/p/x.jpg'})},clef);
 let d=await sync(ancienne);
 assert.equal(d.n,1);assert.deepEqual(d.fichiers[id(1)],['Film 1.mkv',1001]);
 const neuve=await tele(films,null);
 d=await sync(neuve,d);
 assert.equal(d.n,1,'rien à réécrire');
 let u=await ana(neuve);
 assert.deepEqual([u.like,u.list,u.hide,u.autoNext,u.seen[id(4)],u.resume[id(2)].t],[[id(1)],[id(2)],[id(3)],false,5000,60]);
 assert.deepEqual(await neuve.evaluate(()=>[tmdbKey(),subShift(films[0]),films[4].art]),[clef,500,'https://image.tmdb.org/t/p/x.jpg']);
 // Un retrait et un ajout faits chacun de leur côté se combinent.
 await neuve.evaluate(i=>{state.users[0].like=[];state.users[0].list.push(i);save()},id(5));
 await ancienne.evaluate(i=>{state.users[0].seen[i]=9000;delete state.users[0].resume[i];save()},id(2));
 d=await sync(neuve);d=await sync(ancienne,d);d=await sync(neuve,d);
 for(const p of [ancienne,neuve]){u=await ana(p);assert.deepEqual([u.like,u.list.sort(),u.seen[id(2)],u.resume],[[],[id(2),id(5)].sort(),9000,{}])}
 const n=d.n;d=await sync(ancienne,d);d=await sync(neuve,d);assert.equal(d.n,n,'pas d’écriture sans changement');
 await fin(ancienne,neuve)
});
test('même fichier sous un autre identifiant : l’historique suit le fichier, jamais un autre film',async()=>{
 const a=await tele(films,etat({like:[id(1)],seen:{[id(2)]:7000},list:[id(3)]}));
 let d=await sync(a);
 // Film 1 a changé d'identifiant ; celui du film 2 désigne ici un tout autre fichier ; le film 3 manque.
 const autre=film(1,{id:'f'.repeat(24)}),intrus=film(9,{id:films[1].id});
 const b=await tele([autre,intrus],null);
 d=await sync(b,d);
 let u=await ana(b);
 assert.deepEqual(u.like,[idTV(autre)]);assert.equal(u.seen[id(2)],undefined);assert.deepEqual(u.list,[id(3)]);
 await b.evaluate(()=>{state.users[1].autoNext=false;save()});
 d=await sync(b,d);d=await sync(a,d);u=await ana(a);
 assert.deepEqual([u.like,u.seen[id(2)],u.list],[[id(1)],7000,[id(3)]]);
 assert.equal(await a.evaluate(()=>state.users[1].autoNext),false);
 await fin(a,b)
});
test('disque absent, version ancienne ou lecture en cours : rien n’est perdu',async()=>{
 const p=await tele(films,etat({like:[id(1)]}));
 const vieux=await sync(p);
 await p.evaluate(i=>{state.users[0].like.push(i);save()},id(2));
 await sync(p);
 await sync(p,vieux);
 assert.deepEqual((await ana(p)).like.sort(),[id(1),id(2)].sort(),'l’ancienne version ne retire rien');
 await p.evaluate(()=>{disque=null;present=false;ecrits=0});await sync(p);
 assert.equal(await p.evaluate(()=>ecrits),0);assert.match(await p.evaluate(()=>PoloPartage.status()),/disque.*absent/);
 await p.evaluate(()=>{present=true;mode='video'});await sync(p);
 assert.equal(await p.evaluate(()=>ecrits),0);
 await p.evaluate(()=>{mode=''});await sync(p);
 assert.equal(await p.evaluate(()=>ecrits),1);
 await fin(p)
});
test('profil par défaut d’une installation sans import : remplacé par ceux de la Freebox',async()=>{
 const a=await tele(films,etat({like:[id(1)]})),d=await sync(a);
 const b=await tele(films,null);
 await b.evaluate(()=>{window.POLO_PROFILES=undefined;localStorage.clear();state=loadProfiles();state.who=0;user=state.users[0]});
 assert.deepEqual(await b.evaluate(()=>state.users.map(u=>u.name)),['Maison']);
 await sync(b,d);
 assert.deepEqual(await b.evaluate(()=>state.users.map(u=>u.name)),['Ana','Bob','Chloé','Dan']);
 assert.equal(await b.isVisible('.chooseUser'),true);
 await fin(a,b)
});

const cacheDir='/Disque/Poloflix/Cache-Nouveautes/';
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
test('cache des sorties : accès limité aux images annoncées, nettoyage sur liste complète seulement',async()=>{
 const ancien='polo-v1-w1280-ancien.jpg',nom='polo-v1-w342-affiche.jpg';
 fbx.vider({[cacheDir+ancien]:pixel,[cacheDir+'souvenir.jpg']:'privé',[A]:'intact'});
 const ouvrirCache=(names,complete)=>appel('nouveautes',JSON.stringify({names,complete}));
 await appel('quitter');
 assert.equal((await ouvrirCache([nom],true)).erreur,'expire');
 await ouvrir();
 for(const noms of [[],['../Profils/profils-a.json'],['polo-v1-w342-a.jpg/../b.jpg'],['souvenir.jpg'],Array(121).fill(nom)])
  assert.equal((await ouvrirCache(noms,true)).erreur,'format');
 assert.deepEqual(await ouvrirCache([nom],false),{names:[]});
 assert.ok(fbx.fichiers[cacheDir+ancien]);
 assert.equal((await appel('nouveautes/lire/'+ancien)).erreur,'lecture');
 assert.equal((await appel('nouveautes/ecrire/'+ancien,pixel)).erreur,'lecture');
 assert.equal((await appel('nouveautes/ecrire/'+nom,'ceci est du texte')).erreur,'format');
 assert.equal((await appel('nouveautes/ecrire/'+nom,pixel.subarray(0,-12))).erreur,'format');
 assert.equal((await appel('nouveautes/ecrire/'+nom,Buffer.alloc(3000001))).erreur,'volume');
 assert.deepEqual(await appel('nouveautes/ecrire/'+nom,pixel),{ok:true});
 assert.deepEqual(fbx.fichiers[cacheDir+nom],pixel);
 assert.deepEqual(await ouvrirCache([nom],true),{names:[nom]});
 assert.equal(fbx.fichiers[cacheDir+ancien],undefined);
 assert.equal(fbx.fichiers[cacheDir+'souvenir.jpg'],'privé');
 assert.equal(fbx.fichiers[A],'intact');
 await appel('quitter');
 assert.equal((await appel('nouveautes/lire/'+nom)).erreur,'lecture')
});

test('app et service : toutes les images sur le disque, la seconde TV ne contacte pas le serveur d’images',async t=>{
 fbx.vider({'/Disque/Poloflix/catalogue.json':'intact'});
 const reseau=[],transferts=[];
 const images=()=>Object.keys(fbx.fichiers).filter(k=>k.startsWith(cacheDir));
 async function teleAvecCache(){
  const p=await app.ouvrir(doc(films),{etat:etat(),avant:async p=>{
   await p.evaluate(()=>new Promise(ok=>{
    localStorage.setItem('poloflix.tmdb','a'.repeat(32));
    const q=indexedDB.open('poloflix-collection-4',1);
    q.onsuccess=()=>{
     const tx=q.result.transaction('local','readwrite');
     tx.objectStore('local').put('jeton','acces');
     tx.oncomplete=()=>{q.result.close();ok()}
    }
   }));
   // Le service réel n'accepte que l'origine de TizenBrew. Simuler son adresse de module.
   await p.addInitScript(()=>{
    const old=location.href;
    if(old.endsWith('/app/run.html'))history.replaceState(null,'','/module/gh%2Fromaingazielly%2FPoloflix-TV%40'+'b'.repeat(40)+'/app/run.html')
   });
   await p.route('**/module/**/app/*',r=>r.continue({url:app.base+r.request().url().split('/').pop()}));
   await p.route('http://127.0.0.1:18556/**',async r=>{
    const route=new URL(r.request().url()).pathname;
    if(route.startsWith('/serveur'))return r.fulfill({status:400,headers:{'access-control-allow-origin':'*'},json:{erreur:'upnp'}});
    if(route.startsWith('/nouveautes/'))transferts.push(route);
    const response=await r.fetch({headers:{...r.request().headers(),origin:'http://127.0.0.1:8081'}});
    await r.fulfill({response,headers:{...response.headers(),'access-control-allow-origin':'*'}})
   });
   await p.route('https://api.themoviedb.org/**',r=>{
    const u=new URL(r.request().url()),id=Number(u.searchParams.get('page')||1),headers={'access-control-allow-origin':'*'};
    if(u.pathname.endsWith('/discover/movie'))return r.fulfill({headers,json:{total_pages:3,results:[{id,title:'Sortie '+id,original_language:'fr',poster_path:'/p'+id+'.jpg',backdrop_path:'/b'+id+'.jpg'}]}});
    return r.fulfill({headers,status:404,json:{}})
   });
   await p.route('https://image.tmdb.org/**',r=>{
    reseau.push(new URL(r.request().url()).pathname);
    return r.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/png',body:pixel})
   })
  }});
  t.after(()=>p.context().close());
  await p.waitForFunction(()=>document.querySelector('.hero .cover img[src^="blob:"]')&&document.querySelectorAll('.releasePoster img[src^="blob:"]').length===3);
  // Laisser finir la session en cours, y compris la déconnexion du service.
  await p.evaluate(()=>PoloBox(()=>{}));
  return p
 }
 const a=await teleAvecCache();
 assert.equal(images().length,6);
 for(const k of images())assert.deepEqual(fbx.fichiers[k],pixel);
 assert.equal(new Set(reseau).size,6);
 assert.equal(reseau.length,6);
 assert.equal(transferts.filter(k=>k.includes('/ecrire/')).length,6);
 await a.context().close();
 const b=await teleAvecCache();
 await attendreImagesWeb(b,6);
 assert.equal(reseau.length,6);
 assert.equal(transferts.filter(k=>k.includes('/lire/')).length,6);
 assert.equal(transferts.filter(k=>k.includes('/ecrire/')).length,6);
 // La copie locale de la bannière disparaît après la fermeture de la session de préchargement.
 await b.evaluate(()=>{
  document.querySelector('.hero .cover img').dispatchEvent(new Event('error'));
  navigate('home')
 });
 await b.waitForSelector('.hero .cover img[src^="blob:"]');
 assert.equal(transferts.filter(k=>k.includes('/lire/')).length,7);
 assert.equal(reseau.length,6);
 assert.equal(images().length,6,'la relecture d’une seule image ne purge pas les autres');
 // Une interruption sur le disque doit faire recharger uniquement le fichier endommagé.
 await b.context().close();
 const cassee=cacheDir+'polo-v1-w1280-b3.jpg';
 fbx.fichiers[cassee]=pixel.subarray(0,-12);
 const c=await teleAvecCache();
 await attendreImagesWeb(c,6);
 assert.deepEqual(fbx.fichiers[cassee],pixel);
 assert.deepEqual(reseau.slice(6),['/t/p/w1280/b3.jpg']);
 assert.equal(fbx.demandes,0);
 assert.equal(fbx.fichiers['/Disque/Poloflix/catalogue.json'],'intact');
 assert.deepEqual(a.erreurs.concat(b.erreurs,c.erreurs),[])
});
