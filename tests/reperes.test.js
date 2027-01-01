'use strict';
// Chapitres, format du fichier, intro à passer, sous-titres forcés ou de rattrapage, choix gardé par série.
// La vidéo est un vrai MKV court fabriqué par Chromium ; le service MKV et TheIntroDB sont simulés.
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,episode,doc,etat,idTV,box}=require('./outils');
const {generer}=require('./apercu');
let app,film;
const duree=60;
test.before(async()=>{
 app=await demarrer({lancement:{args:['--autoplay-policy=no-user-gesture-required']}});
 const atelier=await app.navigateur.newPage(),blocs=[];
 await atelier.exposeFunction('poloEcrire',data=>{blocs.push(Buffer.from(data,'base64'))});
 await atelier.goto(app.base+'style.css');
 await atelier.evaluate(generer,{duree,largeur:320,hauteur:180,cadence:5});
 film=Buffer.concat(blocs);await atelier.close()
});
test.after(()=>app.fermer());

// En-tête MKV d'un fichier 4K HDR, son Dolby Digital+ 5.1, quatre chapitres dont l'intro et le générique de fin.
const taille=n=>n<127?Buffer.from([0x80|n]):Buffer.from([0x40|n>>8,n&255]);
const el=(id,...corps)=>{const c=Buffer.concat(corps.map(x=>Buffer.isBuffer(x)?x:Buffer.from(x)));return Buffer.concat([Buffer.from(id,'hex'),taille(c.length),c])};
const nombre=(n,l=1)=>{const b=Buffer.alloc(l);b.writeUIntBE(n,0,l);return b};
const chapitre=(s,nom)=>el('b6',el('91',nombre(s*1e9,6)),el('80',el('85',nom),el('437c','fre')));
const chapitres=[[0,'Avant-propos'],[4,'Intro'],[16,'Épisode'],[50,'Générique de fin']];
const entete=Buffer.concat([el('1a45dfa3',el('4282','matroska')),Buffer.from('18538067','hex'),Buffer.from([1,255,255,255,255,255,255,255]),
 el('1654ae6b',
  el('ae',el('d7',nombre(9)),el('83',nombre(1)),el('86','V_MPEGH/ISO/HEVC'),el('e0',el('b0',nombre(3840,2)),el('ba',nombre(2160,2)),el('55b0',el('55ba',nombre(16))))),
  el('ae',el('d7',nombre(1)),el('83',nombre(2)),el('86','A_EAC3'),el('e1',el('9f',nombre(6)))),
  el('ae',el('d7',nombre(2)),el('83',nombre(2)),el('86','A_AAC'),el('e1',el('9f',nombre(2))))),
 el('1043a770',el('45b9',...chapitres.map(c=>chapitre(...c)))),
 el('1f43b675',Buffer.alloc(24))]);

const serie=[1,2].map(n=>episode('Ma Série',1,n,{year:2020}));
const videos=[video('Premier film'),...serie];
const [a,e1,e2]=videos.map(idTV);
const cas=(name,options,run)=>test(name,async()=>{
 const p=await app.ouvrir(doc(videos),{etat:etat(options.profil),avant:async p=>{
  await p.route('http://'+box+':52424/**',r=>r.abort());
  if(options.avant)await options.avant(p)
 }});
 try{await run(p);assert.deepEqual(p.erreurs,[])}finally{await p.context().close()}
});
// Service MKV : pistes annoncées à l'ouverture, film servi par plages, texte des sous-titres par piste.
// vo : la piste anglaise est celle que le fichier désigne par défaut.
async function pont(p,{forces=true,vo=false}={}){
 const appels=[];
 await p.evaluate(()=>{window.poloMKV=async()=>{}});
 await p.route('http://127.0.0.1:18552/**',r=>{
  const chemin=new URL(r.request().url()).pathname.slice(1),ouvert={'Access-Control-Allow-Origin':'*'};
  appels.push(chemin);
  if(chemin==='ouvrir')return r.fulfill({contentType:'application/json',headers:ouvert,body:JSON.stringify({key:String(appels.filter(x=>x==='ouvrir').length).repeat(40),
   audio:[{number:1,codec:'A_EAC3',lang:'fre',name:'',forced:false,main:!vo},{number:2,codec:'A_AAC',lang:'eng',name:'',forced:false,main:vo}],
   subs:[...(forces?[{number:3,codec:'S_TEXT/UTF8',lang:'fre',name:'',forced:true}]:[]),{number:4,codec:'S_TEXT/UTF8',lang:'fre',name:'',forced:false},{number:5,codec:'S_TEXT/UTF8',lang:'eng',name:'',forced:false}],images:0})});
  if(chemin.startsWith('texte/')){const piste=Number(chemin.split('/')[2]);return r.fulfill({contentType:'application/json',headers:ouvert,body:JSON.stringify(piste?[[piste,0,duree*1000,'Réplique '+piste]]:[])})}
  if(chemin.startsWith('fermer/'))return r.fulfill({contentType:'application/json',headers:ouvert,body:'{}'});
  const m=chemin.match(/^film\/[0-9]{40}\/(\d+)\.mkv$/);
  if(!m)return r.fulfill({status:404});
  const corps=m[1]==='0'?entete:film,plage=String(r.request().headers().range||'').match(/^bytes=(\d+)-(\d*)$/);
  const debut=plage?Number(plage[1]):0,fin=plage&&plage[2]?Math.min(Number(plage[2]),corps.length-1):corps.length-1;
  return r.fulfill({status:plage?206:200,headers:{...ouvert,'Content-Type':'video/x-matroska','Accept-Ranges':'bytes',...(plage?{'Content-Range':'bytes '+debut+'-'+fin+'/'+corps.length}:{})},body:corps.subarray(debut,fin+1)})
 });
 return {appels,nombre:debut=>appels.filter(x=>x.startsWith(debut)).length}
}
const lire=async(p,id)=>{
 await p.evaluate(id=>play(by(id)),id);
 await p.waitForFunction(()=>{const v=document.querySelector('.player video');return v&&!v.paused&&v.currentTime>.3&&!document.querySelector('.languages').disabled},null,{timeout:20000})
};
const aller=(p,t)=>p.evaluate(t=>{document.querySelector('.player video').currentTime=t},t);
const temps=p=>p.evaluate(()=>document.querySelector('.player video').currentTime);
const sousTitre=(p,texte)=>p.waitForFunction(t=>document.querySelector('.player .subtitles').textContent===t,texte,{timeout:12000});

cas('chapitres du fichier : repères sur la barre, liste, saut, heure de fin',{},async p=>{
 const s=await pont(p,{forces:false});
 await lire(p,a);
 await p.waitForSelector('.timeline b',{state:'attached'});
 // Un repère par chapitre, sauf le premier qui commence avec le film.
 assert.deepEqual(await p.$$eval('.timeline b',list=>list.map(b=>b.style.left)),['6.67%','26.67%','83.33%']);
 assert.match(await p.textContent('.endsAt'),/^Fin à \d{1,2}h\d\d$/);
 assert.equal(await p.isVisible('.playerBtns .chapters'),true);
 await p.click('.playerBtns .chapters');
 assert.deepEqual(await p.$$eval('.tracks [data-a="chapitre"]',list=>list.map(b=>b.innerText.replace(/\s+/g,' ').trim())),['Avant-propos 00:00','Intro 00:04','Épisode 00:16','Générique de fin 00:50']);
 assert.equal(await p.getAttribute('.tracks [data-a="chapitre"][aria-checked="true"]','data-index'),'0');
 // Bas, bas, OK : le troisième chapitre.
 await p.keyboard.press('ArrowDown');await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');
 await p.waitForFunction(()=>document.querySelector('.player video').currentTime>=16);
 assert.ok(await temps(p)<22);
 assert.equal(await p.isHidden('.tracks'),true);
 // L'en-tête n'est lu qu'une fois, après le démarrage de la lecture.
 assert.equal(s.nombre('film/'+'1'.repeat(40)+'/0.mkv'),1);
 assert.ok(s.appels.indexOf('film/'+'1'.repeat(40)+'/1.mkv')<s.appels.indexOf('film/'+'1'.repeat(40)+'/0.mkv'))
});

cas('intro nommée par un chapitre : « Passer l’intro » mène à sa fin, jamais tout seul',{},async p=>{
 await pont(p,{forces:false});
 await lire(p,a);
 await p.waitForSelector('.timeline b',{state:'attached'});
 assert.equal(await p.isHidden('.skipHint'),true);
 await aller(p,5);
 await p.waitForSelector('.skipHint:not([hidden])');
 assert.equal((await p.innerText('.skipHint')).trim(),'Passer l’intro');
 // Rien ne saute sans appui : la lecture continue dans l'intro.
 await p.waitForTimeout(1200);
 const avant=await temps(p);
 assert.ok(avant>5&&avant<12,String(avant));
 await p.click('.skipHint');
 await p.waitForFunction(()=>document.querySelector('.player video').currentTime>=16);
 await p.waitForSelector('.skipHint',{state:'hidden'});
 // Quitté pendant le générique de fin : le film est vu, sans reprise.
 await aller(p,52);
 await p.waitForFunction(()=>document.querySelector('.timeNow').textContent>='00:52');
 await p.keyboard.press('Escape');
 const profil=await p.evaluate(()=>({vu:!!user.seen[active.id],reprise:!!user.resume[active.id]}));
 assert.deepEqual(profil,{vu:true,reprise:false})
});

cas('sous-titres forcés choisis seuls ; un retour en arrière affiche les sous-titres complets, puis les retire',{},async p=>{
 const s=await pont(p);
 await lire(p,a);
 // Audio français, sous-titres désactivés par défaut : la piste forcée française est prise.
 await sousTitre(p,'Réplique 3');
 await aller(p,30);
 await p.waitForFunction(()=>document.querySelector('.timeNow').textContent>='00:30');
 await p.waitForSelector('.player.sleep',{state:'attached',timeout:9000});
 await p.keyboard.press('ArrowLeft');
 await sousTitre(p,'Réplique 4');
 assert.ok(await temps(p)<25);
 // Revenu à l'endroit quitté : retour à la piste forcée.
 await aller(p,31.2);
 await sousTitre(p,'Réplique 3');
 assert.ok(s.nombre('texte/'+'1'.repeat(40)+'/4/')>0)
});

cas('son anglais, sous-titres désactivés dans le profil : les sous-titres français complets, qui suivent le son choisi',{},async p=>{
 const s=await pont(p,{vo:true});
 await lire(p,a);
 // La piste complète, pas la piste forcée qui ne traduit que quelques répliques.
 await sousTitre(p,'Réplique 4');
 await p.click('.languages');
 assert.deepEqual(await p.$$eval('.tracks [data-a="piste"][aria-checked="true"]',l=>l.map(b=>+b.dataset.index)),[2,4]);
 // Son français choisi dans le menu : il ne reste que la piste forcée française.
 await p.click('.tracks [data-col="0"][data-index="1"]');
 await sousTitre(p,'Réplique 3');
 // Retour au son anglais : les sous-titres complets reviennent.
 await p.click('.languages');
 await p.click('.tracks [data-col="0"][data-index="2"]');
 await sousTitre(p,'Réplique 4');
 // « Désactivés » choisi à la main : plus rien, même à la réouverture du film.
 await p.click('.languages');
 await p.click('.tracks [data-col="1"][data-index="-1"]');
 await sousTitre(p,'');
 await p.keyboard.press('Escape');
 await lire(p,a);
 await p.waitForTimeout(1500);
 assert.equal(await p.textContent('.player .subtitles'),'');
 assert.ok(s.nombre('texte/'+'1'.repeat(40)+'/4/')>0)
});

cas('sans la préférence, un retour en arrière ne touche pas aux sous-titres',{profil:{replaySubs:false}},async p=>{
 const s=await pont(p,{forces:false});
 await lire(p,a);
 await aller(p,30);
 await p.waitForFunction(()=>document.querySelector('.timeNow').textContent>='00:30');
 await p.waitForSelector('.player.sleep',{state:'attached',timeout:9000});
 await p.keyboard.press('ArrowLeft');
 await p.waitForFunction(()=>document.querySelector('.player video').currentTime<25);
 await p.waitForTimeout(1500);
 assert.equal(await p.textContent('.player .subtitles'),'');
 assert.equal(s.nombre('texte/'+'1'.repeat(40)+'/4/'),0)
});

cas('choix de sous-titres gardé pour la série : l’épisode suivant le reprend',{},async p=>{
 const s=await pont(p,{forces:false});
 await lire(p,e1);
 await p.click('.languages');
 await p.click('.tracks [data-col="1"][data-index="5"]');
 await sousTitre(p,'Réplique 5');
 assert.deepEqual(await p.evaluate(()=>user.pistes['serie:Ma Série']),[null,'Anglais||UTF8']);
 await p.keyboard.press('Escape');
 await lire(p,e2);
 await sousTitre(p,'Réplique 5');
 assert.ok(s.nombre('texte/'+'2'.repeat(40)+'/5/')>0);
 // Un film ne reprend pas le choix fait pour la série.
 await p.keyboard.press('Escape');
 await lire(p,a);
 await p.waitForTimeout(1500);
 assert.equal(await p.textContent('.player .subtitles'),'')
});

cas('fiche : définition, HDR et son lus dans le fichier',{},async p=>{
 const s=await pont(p);
 await p.evaluate(id=>details(by(id)),a);
 await p.waitForSelector('.filmMeta .tech');
 assert.deepEqual(await p.$$eval('.filmMeta .tech',list=>list.map(x=>x.textContent)),['4K','HDR10','Dolby Digital+ 5.1']);
 const lignes=await p.$$eval('.specRows p',list=>list.map(x=>x.textContent.trim()));
 assert.ok(lignes.includes('Image 4K · 3840 × 2160 · HDR10 · HEVC'),lignes.join(' | '));
 assert.ok(lignes.includes('Son Français Dolby Digital+ 5.1, Anglais AAC stéréo'),lignes.join(' | '));
 assert.equal(s.nombre('film/'),1);
 // Gardé par la TV : la fiche rouverte après un redémarrage l'affiche sans relire le fichier.
 await p.waitForTimeout(1800);
 await p.reload();await p.waitForSelector('header .nav');
 await p.evaluate(id=>details(by(id)),a);
 assert.deepEqual(await p.$$eval('.filmMeta .tech',list=>list.map(x=>x.textContent)),['4K','HDR10','Dolby Digital+ 5.1'])
});

// Lecteur Samsung simulé : la position se règle à la main, sur un épisode de plus d'une heure.
const samsung=p=>p.addInitScript(()=>{
 window.webapis={avplay:{
  open(){this.position=0},setDisplayRect(){},setListener(){},setDisplayMethod(){},setSilentSubtitle(){},
  prepareAsync(ok){ok()},play(){},pause(){},stop(){},close(){},
  getDuration(){return 4000000},getCurrentTime(){return this.position},getState(){return 'PLAYING'},
  getTotalTrackInfo(){return []},getCurrentStreamInfo(){return []},seekTo(ms,ok){this.position=ms;ok()}
 }}
});
// Fiche de la série déjà dans la TV, avec son identifiant IMDb.
const ficheSerie=p=>p.evaluate(async()=>{
 const db=await new Promise((ok,ko)=>{const q=indexedDB.open('poloflix-collection-4',1);q.onsuccess=()=>ok(q.result);q.onerror=ko});
 const entree=n=>({name:'Titre '+n,story:'Résumé '+n,date:'2020-02-0'+n,rating:8,image:'https://static.tvmaze.com/'+n+'.jpg'});
 await new Promise((ok,ko)=>{
  const tx=db.transaction('local','readwrite');
  tx.objectStore('local').put({stamp:Date.now(),entries:{'1-1':entree(1),'1-2':entree(2)},french:false,sheet:{imdb:'tt1234567',ended:true,story:'',art:'',backdrop:'',genres:[],people:[]}},'episodes:Ma Série');
  tx.oncomplete=ok;tx.onerror=ko
 });
 db.close()
});
const demandes=[];
cas('TheIntroDB : intro à passer et générique de fin d’un épisode, avec le seul identifiant IMDb',{avant:async p=>{
 await samsung(p);await ficheSerie(p);
 await p.route('https://api.theintrodb.org/**',r=>{
  demandes.push(r.request().url());
  return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{intro:[{start_ms:30000,end_ms:90000}],recap:[],credits:[{start_ms:3700000,end_ms:null}]}})
 })
}},async p=>{
 const position=ms=>p.evaluate(ms=>{webapis.avplay.position=ms},ms);
 await p.evaluate(id=>play(by(id)),e1);
 await p.waitForFunction(()=>!document.querySelector('.languages').disabled);
 await position(40000);
 await p.waitForSelector('.skipHint:not([hidden])');
 // Barre masquée : le bouton est sélectionné, OK passe l'intro.
 await p.waitForSelector('.player.sleep',{state:'attached',timeout:9000});
 await p.waitForFunction(()=>document.querySelector('.skipHint').classList.contains('sel'));
 await p.keyboard.press('Enter');
 assert.equal(await p.evaluate(()=>webapis.avplay.position),90000);
 await p.waitForSelector('.skipHint',{state:'hidden'});
 // Générique de fin, cinq minutes avant la fin du fichier : l'épisode suivant est proposé.
 assert.equal(await p.isHidden('.nextHint[data-a="suivant"]'),true);
 await position(3710000);
 await p.waitForSelector('.nextHint[data-a="suivant"]:not([hidden])');
 assert.deepEqual(demandes,['https://api.theintrodb.org/v4/media?imdb_id=tt1234567&season=1&episode=1']);
 // Gardé par la TV : pas de nouvelle demande pour le même épisode.
 await p.keyboard.press('Escape');
 await p.evaluate(id=>play(by(id)),e1);
 await p.waitForFunction(()=>!document.querySelector('.languages').disabled);
 await p.waitForTimeout(600);
 assert.equal(demandes.length,1)
});

cas('préférences : la case des sous-titres de rattrapage se décoche et reste décochée',{},async p=>{
 await p.click('[data-a="profiles"]');await p.click('#overlay [data-a="prefs"]');
 assert.equal(await p.getAttribute('[data-a="replaySubs"]','aria-checked'),'true');
 // Depuis « Audio par défaut » : bas, bas mène à la troisième case, sous « Masquer les films vus ».
 await p.keyboard.press('ArrowDown');
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.a),'hideSeen');
 await p.keyboard.press('ArrowDown');
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.a),'replaySubs');
 await p.keyboard.press('ArrowUp');await p.keyboard.press('ArrowRight');await p.keyboard.press('ArrowDown');
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.a),'replaySubs');
 await p.keyboard.press('Enter');
 assert.equal(await p.getAttribute('[data-a="replaySubs"]','aria-checked'),'false');
 await p.keyboard.press('ArrowDown');
 assert.ok(await p.evaluate(()=>document.activeElement.classList.contains('chip')));
 await p.click('[data-a="save"]');await p.reload();await p.waitForSelector('header .nav');
 assert.equal(await p.evaluate(()=>user.replaySubs),false)
});

cas('réglage des sous-titres : taille et fond gardés par le profil, décalage gardé pour le fichier',{},async p=>{
 await pont(p,{forces:false});
 // Deux répliques qui se suivent : le décalage décide laquelle est à l'écran.
 await p.route('http://127.0.0.1:18552/texte/**',r=>{
  const piste=Number(new URL(r.request().url()).pathname.split('/')[3]);
  return r.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(piste===4?[[4,10000,20000,'Avant'],[4,20000,40000,'Après']]:[])})
 });
 const valeurs=()=>p.$$eval('.tracks [data-a="reglage"] b',l=>l.map(x=>x.textContent));
 const choisi=()=>p.evaluate(()=>{const b=document.querySelector('.tracks .sel');return b.dataset.kind||b.dataset.a});
 const figer=t=>p.evaluate(t=>{const v=document.querySelector('.player video');v.pause();v.currentTime=t},t);
 const corps=()=>p.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('.player .subtitles')).fontSize));
 await lire(p,a);
 const normal=await corps();
 // En bas de la colonne des sous-titres : Désactivés, Français, Anglais, puis le réglage.
 await p.click('.languages');
 await p.keyboard.press('ArrowRight');
 for(let i=0;i<3;i++)await p.keyboard.press('ArrowDown');
 assert.equal(await choisi(),'reglages');
 await p.keyboard.press('Enter');
 assert.deepEqual(await valeurs(),['Normale','Contour seul','Aucun']);
 // Sans sous-titre à l'écran, un exemple montre le résultat.
 assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.subSample')).display),'block');
 // Droite agrandit, OK passe au fond suivant.
 await p.keyboard.press('ArrowRight');
 await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');
 assert.deepEqual(await valeurs(),['Grande','Bandeau sombre','Aucun']);
 assert.ok(await corps()>normal*1.15);
 assert.notEqual(await p.evaluate(()=>getComputedStyle(document.querySelector('.subSample')).backgroundColor),'rgba(0, 0, 0, 0)');
 // Retour revient au menu des pistes, sur l'entrée du réglage.
 await p.keyboard.press('Escape');
 assert.equal(await choisi(),'reglages');
 assert.equal(await p.innerText('.tracks .subTune small'),'Grande · Bandeau sombre');
 await p.click('.tracks [data-col="1"][data-index="4"]');
 await figer(21);
 await sousTitre(p,'Après');
 // Dix crans vers la droite : les sous-titres arrivent 2,5 s plus tard, la réplique précédente est encore là.
 await p.click('.languages');
 await p.keyboard.press('ArrowRight');
 for(let i=0;i<2;i++)await p.keyboard.press('ArrowDown');
 await p.keyboard.press('Enter');
 assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.subSample')).display),'none');
 for(let i=0;i<2;i++)await p.keyboard.press('ArrowDown');
 assert.equal(await choisi(),'shift');
 for(let i=0;i<10;i++)await p.keyboard.press('ArrowRight');
 assert.equal((await valeurs())[2],'Plus tard de 2,5 s');
 await sousTitre(p,'Avant');
 await p.keyboard.press('Escape');await p.keyboard.press('Escape');
 assert.ok(await p.evaluate(()=>document.querySelector('.tracks').hidden));
 // Après un redémarrage : même taille, même fond, même décalage pour ce fichier.
 await p.keyboard.press('Escape');
 await p.waitForFunction(async()=>{const r=await window.PoloRecord('decalages');return !!r&&Object.values(r)[0]===2500});
 await p.reload();await p.waitForSelector('header .nav');
 assert.deepEqual(await p.evaluate(()=>user.subs),{size:2,back:1});
 await p.evaluate(()=>{window.poloMKV=async()=>{}});
 await lire(p,a);
 assert.match(await p.evaluate(()=>document.querySelector('.player').className),/subSize2.*subBack1/);
 await figer(21);
 await sousTitre(p,'Avant');
 // OK sur « Décalage » le remet à zéro.
 await p.click('.languages');
 await p.keyboard.press('ArrowRight');
 for(let i=0;i<2;i++)await p.keyboard.press('ArrowDown');
 await p.keyboard.press('Enter');
 for(let i=0;i<2;i++)await p.keyboard.press('ArrowDown');
 await p.keyboard.press('Enter');
 assert.equal((await valeurs())[2],'Aucun');
 await sousTitre(p,'Après')
});
