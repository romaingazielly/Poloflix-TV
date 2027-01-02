'use strict';
// Le service des bandes-annonces face à un faux AlloCiné et à une fausse Freebox : un seul téléchargement par vidéo.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('http'),fs=require('fs'),path=require('path'),vm=require('vm');
const {fausseFreebox}=require('./freebox'),{box}=require('./outils');
const octets=(n,graine)=>Buffer.from(Array.from({length:n},(_,i)=>(i*graine)%251));
const videos={11:octets(300000,7),12:octets(200000,11),13:octets(150000,13),21:octets(90000,17)};
const lien=(film,media,nom)=>'<a class="x" href="/video/player_gen_cmedia='+media+'&amp;cfilm='+film+'.html" >\n  '+nom+'</a>';
const listes={100:lien(100,10,'Un Film EXTRAIT VF &quot;La scène&quot;')+lien(100,13,'Un Film Teaser VF')+lien(100,12,'Un Film Bande-annonce VO STFR')+lien(100,11,'Un Film Bande-annonce VF')+lien(999,99,'Autre Bande-annonce VF'),
 200:lien(200,21,'Sans VF Bande-annonce VO STFR')};
let fbx,allo,service,vus=[],retenu=null,lourd=false,panne=false;
test.before(async()=>{
 fbx=await fausseFreebox();
 allo=http.createServer((q,r)=>{
  vus.push(q.url);
  if(panne){r.writeHead(503);return r.end()}
  let m=/^\/videos\/fichefilm-(\d+)\/toutes\/$/.exec(q.url);
  if(m){r.writeHead(listes[m[1]]?200:404);return r.end(listes[m[1]]||'')}
  m=/^\/video\/player_gen_cmedia=(\d+)&cfilm=\d+\.html$/.exec(q.url);
  if(m)return r.end('<script type="application/ld+json">{"contentUrl":"https:\\/\\/fr.vid.web.acsta.net\\/n\\/'+m[1]+'_hd_013.mp4?source=www&platform=graphql"}</script>');
  m=/^\/n\/(\d+)_(hd|sd)_013\.mp4/.exec(q.url);
  const v=videos[m[1]];
  r.writeHead(200,{'Content-Type':'video/mp4','Content-Length':lourd&&m[2]==='hd'?90000000:v.length});
  if(retenu){r.write(v.slice(0,50000));retenu.then(()=>r.end(v.slice(50000)))}else r.end(v)
 });
 await new Promise(ok=>allo.listen(0,'127.0.0.1',ok));
 const faux={...http,request:(o,f)=>http.request(o.host===box?{...o,host:'127.0.0.1',port:fbx.port}:o,f),createServer:f=>service=http.createServer(f)};
 const fauxHttps={request:(o,f)=>{assert.ok(['www.allocine.fr','fr.vid.web.acsta.net'].includes(o.host),o.host);return http.request({...o,host:'127.0.0.1',port:allo.address().port},f)}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../bandes01.js'),'utf8'),{require:n=>n==='http'?faux:n==='https'?fauxHttps:require(n),Buffer,setTimeout,clearTimeout,setImmediate});
 if(!service.listening)await new Promise(ok=>service.once('listening',ok))
});
test.after(()=>{service.close();service.closeAllConnections();allo.close();allo.closeAllConnections();fbx.fermer();setImmediate(()=>process.exit())});
test.beforeEach(()=>{vus=[];retenu=null;lourd=panne=false});
const demander=(url,{method='POST',corps='',headers={Origin:'http://127.0.0.1:8081'}}={})=>new Promise((ok,ko)=>{
 const q=http.request({host:'127.0.0.1',port:18562,path:url,method,headers,agent:false},r=>{
  const t=[];r.on('data',x=>t.push(x));r.on('end',()=>ok({code:r.statusCode,tete:r.headers,corps:Buffer.concat(t)}));r.on('aborted',()=>ok({coupe:true}))
 });
 q.on('error',ko);q.end(corps)
});
const film=async(allocine,versions=['vf','vost','vo'],extra={jeton:'jeton',ip:box})=>JSON.parse((await demander('/film',{corps:JSON.stringify({allocine:String(allocine),versions,...extra})})).corps);
const lire=(nom,range)=>demander('/lire/'+nom,{method:'GET',headers:range?{Range:range}:{}});
const attendre=async f=>{for(let i=0;i<200&&!f();i++)await new Promise(ok=>setTimeout(ok,20));assert.ok(f())};
const dossier='/Disque/Poloflix/Cache-Bandes-annonces/',vf='polo-v1-100-vf-11-300000.mp4',vost='polo-v1-100-vost-12-200000.mp4';
const fichiersVideo=()=>vus.filter(u=>u.startsWith('/n/')).length;

test('première fois : lecture pendant le téléchargement, puis copie entière sur la Freebox',async()=>{
 fbx.vider({'/Disque/Poloflix/catalogue.json':'intact'});
 let suite;retenu=new Promise(ok=>{suite=ok});
 assert.deepEqual(await film(100),{nom:vf,disque:false},'la VF, sans extrait ni teaser');
 // Le début se lit alors que la fin n'est pas arrivée.
 const debut=await lire(vf,'bytes=0-9999');
 assert.deepEqual([debut.code,debut.tete['content-range'],debut.tete['content-type']],[206,'bytes 0-9999/300000','video/mp4']);
 assert.ok(debut.corps.equals(videos[11].slice(0,10000)));
 const entier=lire(vf,'bytes=0-');suite();
 assert.ok((await entier).corps.equals(videos[11]));
 await attendre(()=>(fbx.fichiers[dossier+vf]||'').length===300000);
 assert.ok(videos[11].equals(fbx.fichiers[dossier+vf]));
 assert.equal(fbx.fichiers['/Disque/Poloflix/catalogue.json'],'intact');
 assert.equal(fichiersVideo(),1,'un seul téléchargement')
});
test('fois suivantes : rien n’est redemandé à AlloCiné, même en changeant de film',async()=>{
 assert.deepEqual(await film(100),{nom:vf,disque:false},'encore en mémoire');
 assert.equal(vus.length,0);
 assert.deepEqual(await film(200),{nom:'polo-v1-200-vost-21-90000.mp4',disque:false},'la VOSTFR à défaut de VF');
 await attendre(()=>fbx.fichiers[dossier+'polo-v1-200-vost-21-90000.mp4']);
 vus=[];
 assert.deepEqual(await film(100),{nom:vf,disque:true});
 assert.ok((await lire(vf)).corps.equals(videos[11]));
 assert.equal((await lire(vf,'bytes=-10')).corps.length,10);
 assert.equal((await lire(vf,'bytes=300000-')).code,416);
 assert.deepEqual(vus,[])
});
test('la version suit le profil, et le disque sert de secours quand AlloCiné est en panne',async()=>{
 assert.deepEqual(await film(100,['vost','vo','vf']),{nom:vost,disque:false});
 await attendre(()=>fbx.fichiers[dossier+vost]);
 panne=true;
 // Le film 200 n'a pas de VF : sa VOSTFR du disque suffit. Un film inconnu dit pourquoi.
 assert.deepEqual(await film(200),{nom:'polo-v1-200-vost-21-90000.mp4',disque:true});
 assert.deepEqual(await film(300),{erreur:'site'});
 panne=false;
 assert.deepEqual(await film(300),{erreur:'absente'})
});
test('fichier coupé ou ancien : il est refait ou effacé, sans toucher au reste',async()=>{
 fbx.fichiers[dossier+vf]=videos[11].slice(0,1000);
 fbx.fichiers[dossier+'polo-v1-7-vf-8-3.mp4']=Buffer.from('abc');fbx.dates[dossier+'polo-v1-7-vf-8-3.mp4']=1000;
 fbx.fichiers[dossier+'vacances.mp4']=Buffer.from('à moi');fbx.dates[dossier+'vacances.mp4']=1000;
 assert.deepEqual(await film(100),{nom:vf,disque:false});
 await attendre(()=>fbx.fichiers[dossier+vf]&&fbx.fichiers[dossier+vf].length===300000);
 assert.ok(!(dossier+'polo-v1-7-vf-8-3.mp4' in fbx.fichiers));
 assert.ok(dossier+'vacances.mp4' in fbx.fichiers)
});
test('film quitté aussitôt : le téléchargement s’arrête et rien n’est copié',async()=>{
 fbx.vider({'/Disque/Poloflix/catalogue.json':'x'});
 await film(200);await attendre(()=>fbx.fichiers[dossier+'polo-v1-200-vost-21-90000.mp4']);
 let suite;retenu=new Promise(ok=>{suite=ok});
 await film(100);
 const lecture=lire(vf);
 assert.equal((await demander('/arreter/'+vf)).code,200);
 assert.equal((await lecture).coupe,true);
 suite();await new Promise(ok=>setTimeout(ok,100));
 assert.ok(!(dossier+vf in fbx.fichiers))
});
test('vidéo trop lourde : sa version légère. Sans accès au disque : elle se lit quand même',async()=>{
 lourd=true;fbx.vider({'/Disque/Poloflix/catalogue.json':'x'});fbx.revoque=true;
 assert.deepEqual(await film(100,['vf'],{jeton:'autre',ip:box}),{nom:vf,disque:false});
 assert.ok(vus.some(u=>/_sd_013/.test(u)));
 assert.ok((await lire(vf)).corps.equals(videos[11]));
 await new Promise(ok=>setTimeout(ok,100));
 assert.ok(!(dossier+vf in fbx.fichiers));fbx.revoque=false
});
test('ne répond qu’à Poloflix, et ne lit que les vidéos de son cache',async()=>{
 const code=async(...a)=>(await demander(...a)).code;
 assert.equal(await code('/film',{headers:{Origin:'https://exemple.invalid'}}),403);
 assert.equal(await code('/lire/'+vf,{method:'GET',headers:{Origin:'https://exemple.invalid'}}),403);
 assert.equal(await code('/lire/catalogue.json',{method:'GET',headers:{}}),403);
 assert.equal(await code('/lire/polo-v1-1-vf-1-1.mp4',{method:'GET',headers:{}}),404);
 assert.deepEqual(await film('100/../x'),{erreur:'format'});
 assert.deepEqual(await film(100,['autre']),{erreur:'format'});
 assert.deepEqual(vus,[])
});

// La vraie page à l'adresse de TizenBrew : elle démarre le service, lit la vidéo, et la relit sur la Freebox.
test('dans TizenBrew : la fiche joue le fichier, gardé ensuite sur la Freebox',async()=>{
 const {demarrer,video,doc,etat}=require('./outils'),app=await demarrer({port:8081}),recus=[],ouvert={'Access-Control-Allow-Origin':'*'};
 fbx.vider({'/Disque/Poloflix/catalogue.json':'x'});
 try{
  const page=await app.ouvrir(doc([video('Le Titre',{year:2010})]),{etat:etat(),avant:async page=>{
   await page.evaluate(()=>new Promise((ok,ko)=>{
    localStorage.setItem('poloflix.tmdb','a'.repeat(32));
    const q=indexedDB.open('poloflix-collection-4',1);q.onerror=ko;
    q.onsuccess=()=>{const tx=q.result.transaction('local','readwrite');tx.objectStore('local').put('jeton','acces');tx.oncomplete=()=>{q.result.close();ok()}}
   }));
   await page.routeWebSocket('ws://127.0.0.1:8081/',ws=>ws.onMessage(brut=>{
    const {type,payload}=JSON.parse(brut);
    if(type===4)ws.send(JSON.stringify({type,payload:[{fullName:'gh/romaingazielly/Poloflix-TV',appName:'Poloflix',packageType:'app',moduleType:'gh'}]}));
    if(type===6)recus.push(payload);
    if(type===7)ws.send(JSON.stringify({type,payload:recus.map(m=>({name:m.fullName,hasCrashed:false}))}))
   }));
   // Le service n'existe pas tant que Poloflix ne l'a pas demandé à TizenBrew.
   await page.route('http://127.0.0.1:18562/**',r=>recus.some(m=>m.serviceFile==='bandes01.js')?r.continue():r.abort());
   await page.route('https://api.themoviedb.org/**',r=>r.fulfill({headers:ouvert,json:/search\/movie/.test(r.request().url())?{results:[{id:55,title:'Le Titre',original_title:'Le Titre',release_date:'2010-03-03'}]}:/movie\/55\?/.test(r.request().url())?{id:55,runtime:100,belongs_to_collection:null,credits:{cast:[],crew:[]}}:{results:[]}}));
   await page.route('https://query.wikidata.org/**',r=>r.fulfill({headers:ouvert,json:{results:{bindings:/P4947 "55"; wdt:P1265/.test(new URL(r.request().url()).searchParams.get('query'))?[{a:{type:'literal',value:'400'}}]:[]}}}))
  }});
  // Chromium ne lit pas le H.264 : AlloCiné donne ici une vidéo WebM enregistrée dans la page.
  videos[41]=Buffer.from(await page.evaluate(async()=>{
   const c=document.createElement('canvas');c.width=320;c.height=180;
   const x=c.getContext('2d'),e=new MediaRecorder(c.captureStream(25),{mimeType:'video/webm'}),t=[];
   e.ondataavailable=d=>t.push(d.data);e.start(100);
   const fin=new Promise(ok=>e.onstop=ok),b=setInterval(()=>{x.fillStyle='hsl('+Date.now()%360+',80%,50%)';x.fillRect(0,0,320,180)},40);
   await new Promise(ok=>setTimeout(ok,1500));clearInterval(b);e.stop();await fin;
   return [...new Uint8Array(await new Blob(t).arrayBuffer())]
  }));
  listes[400]=lien(400,41,'Le Titre Bande-annonce VF');
  const nom='polo-v1-400-vf-41-'+videos[41].length+'.mp4',jouer=()=>page.evaluate(()=>details(films[0]));
  await jouer();
  await page.waitForSelector('#detailTrailer.visible video',{timeout:15000});
  assert.equal(await page.getAttribute('#detailTrailer video','src'),'http://127.0.0.1:18562/lire/'+nom);
  const demande=recus.find(m=>m.serviceFile==='bandes01.js');
  assert.match(demande.fullName,/^gh\/romaingazielly\/Poloflix-TV@[a-f0-9]{40}$/);
  await attendre(()=>(fbx.fichiers[dossier+nom]||'').length===videos[41].length);
  assert.equal(fichiersVideo(),1);
  // Un autre film occupe la mémoire du service, puis celui-ci revient : AlloCiné n'est plus sollicité.
  await page.evaluate(()=>closeBox());
  await film(200);vus=[];
  await jouer();
  await page.waitForSelector('#detailTrailer.visible video');
  assert.deepEqual(vus,[]);
  await page.evaluate(()=>closeBox());
  assert.equal(await page.locator('video,iframe').count(),0);
  assert.deepEqual(page.erreurs,[])
 }finally{await app.fermer()}
});
