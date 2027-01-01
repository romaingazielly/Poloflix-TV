'use strict';
// Profils gardés sur la Freebox : le vrai service 0.9.4 face à une fausse Freebox, puis la fusion dans l'app.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('http'),crypto=require('crypto'),path=require('path');
const {demarrer,video,doc,etat,profil,idTV,box}=require('./outils');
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
