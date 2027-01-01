'use strict';
// Aperçu sur l'ordinateur : la vraie application dans une fenêtre, avec un catalogue fictif,
// une fausse Freebox et le service MKV du dépôt. Ni TV, ni Freebox. Internet reste coupé, sauf TMDB, les bandes-annonces
// et les adresses des films chez Netflix et Canal+ :
// avec une clé saisie dans « Réglages PoloFlix », le rayon « Nouveautés » et les sagas s'affichent.
// « Voir sur … » ouvre la page du film dans un nouvel onglet, qui a tout Internet.
// La clé est gardée dans tests/.apercu/cle-tmdb, hors du dépôt, pour le lancement suivant.
//   npm run apercu               fenêtre à piloter au clavier
//   npm run apercu -- --controle sans fenêtre : lance une lecture et enregistre des captures
//   npm run apercu -- --hors-ligne pour simuler une coupure Internet, Freebox accessible
const http=require('http'),fs=require('fs'),path=require('path');
const {chromium}=require('playwright');
const {demarrer,grandCatalogue,etat,idTV,box,racine}=require('./outils');
const dossier=path.join(__dirname,'.apercu'),film=path.join(dossier,'essai.mkv'),fichierCle=path.join(dossier,'cle-tmdb');
const cleGardee=()=>{try{const k=fs.readFileSync(fichierCle,'utf8').trim();return /^[\w.-]{16,400}$/.test(k)?k:''}catch(e){return ''}};
const controle=process.argv.includes('--controle');
const horsLigne=process.argv.includes('--hors-ligne');
const pause=ms=>new Promise(r=>setTimeout(r,ms));

// Vidéo d'essai fabriquée par Chromium : image VP8, deux pistes audio (français grave,
// anglais aigu) et deux pistes de sous-titres, dans un MKV avec ses repères.
async function generer({duree,largeur,hauteur,cadence}){
 const cat=parts=>{let n=0;for(const p of parts)n+=p.length;const o=new Uint8Array(n);let i=0;for(const p of parts){o.set(p,i);i+=p.length}return o};
 const hex=s=>Uint8Array.from(s.match(/../g).map(x=>parseInt(x,16)));
 const uint=(n,l=0)=>{const b=[];do{b.unshift(n%256);n=Math.floor(n/256)}while(n>0);while(b.length<l)b.unshift(0);return Uint8Array.from(b)};
 const taille=(n,l=1)=>{while(n>=Math.pow(2,7*l)-1)l++;const o=uint(n,l);o[0]|=1<<(8-l);return o};
 const el=(id,...corps)=>{const c=cat(corps);return cat([hex(id),taille(c.length),c])};
 const texte=s=>new TextEncoder().encode(s);
 const reel=x=>{const b=new Uint8Array(8);new DataView(b.buffer).setFloat64(0,x);return b};
 const heure=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s)%60).padStart(2,'0');
 const attendre=()=>new Promise(r=>setTimeout(r,2));
 let erreur=null;

 const canvas=new OffscreenCanvas(largeur,hauteur),g=canvas.getContext('2d');
 function dessiner(s){
  const fond=g.createLinearGradient(0,0,largeur,hauteur),teinte=(s*3)%360;
  fond.addColorStop(0,'hsl('+teinte+',45%,22%)');fond.addColorStop(1,'#08090d');
  g.fillStyle=fond;g.fillRect(0,0,largeur,hauteur);
  g.fillStyle='#ffffff22';
  g.beginPath();g.arc(largeur*(.5+.38*Math.sin(s*1.3)),hauteur*(.5+.3*Math.cos(s*.9)),hauteur*.09,0,7);g.fill();
  g.fillStyle='#fff';g.textAlign='center';
  g.font='700 '+hauteur*.075+'px Helvetica,Arial,sans-serif';g.fillText('POLOFLIX · vidéo d’essai',largeur/2,hauteur*.2);
  g.font='700 '+hauteur*.3+'px Helvetica,Arial,sans-serif';g.fillText(heure(s),largeur/2,hauteur*.6);
  g.font=hauteur*.045+'px Helvetica,Arial,sans-serif';g.fillStyle='#ffffffb0';
  g.fillText('Piste française : bip grave · piste anglaise : bip aigu',largeur/2,hauteur*.74);
  g.fillStyle='#ffffff30';g.fillRect(largeur*.1,hauteur*.82,largeur*.8,hauteur*.012);
  g.fillStyle='#ff3842';g.fillRect(largeur*.1,hauteur*.82,largeur*.8*s/duree,hauteur*.012)
 }
 const copie=c=>{const d=new Uint8Array(c.byteLength);c.copyTo(d);return d};
 const blocs=[];
 const image=new VideoEncoder({output:c=>blocs.push({t:Math.round(c.timestamp/1000),p:1,cle:c.type==='key',d:copie(c)}),error:e=>{erreur=e}});
 image.configure({codec:'vp8',width:largeur,height:hauteur,bitrate:900000,framerate:cadence,latencyMode:'realtime'});
 for(let i=0;i<duree*cadence;i++){
  const s=i/cadence;dessiner(s);
  const vue=new VideoFrame(canvas,{timestamp:Math.round(s*1e6),duration:Math.round(1e6/cadence)});
  image.encode(vue,{keyFrame:i%(cadence*2)===0});vue.close();
  while(image.encodeQueueSize>8)await attendre();
  if(erreur)throw erreur
 }
 await image.flush();image.close();

 async function son(p,frequence){
  let tete=null;
  const enc=new AudioEncoder({output:(c,meta)=>{
   blocs.push({t:Math.max(0,Math.round(c.timestamp/1000)),p,cle:true,d:copie(c)});
   const d=meta&&meta.decoderConfig&&meta.decoderConfig.description;
   if(d&&!tete)tete=new Uint8Array(d.buffer?d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength):d)
  },error:e=>{erreur=e}});
  enc.configure({codec:'opus',sampleRate:48000,numberOfChannels:2,bitrate:64000});
  for(let s=0;s<duree;s++){
   const data=new Float32Array(96000);
   for(let i=0;i<5760;i++){
    const v=.2*Math.min(1,i/240,(5760-i)/240)*Math.sin(2*Math.PI*frequence*i/48000);
    data[i]=data[48000+i]=v
   }
   const a=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:48000,numberOfChannels:2,timestamp:s*1e6,data});
   enc.encode(a);a.close();
   while(enc.encodeQueueSize>4)await attendre();
   if(erreur)throw erreur
  }
  await enc.flush();enc.close();
  // En-tête Opus : celui de l'encodeur, sinon l'en-tête habituel (312 échantillons d'avance).
  if(!tete||new TextDecoder().decode(tete.slice(0,8))!=='OpusHead')tete=cat([texte('OpusHead'),Uint8Array.of(1,2,0x38,1,0x80,0xbb,0,0,0,0,0)]);
  return tete
 }
 const fr=await son(2,220),en=await son(3,660);
 for(let s=3;s<duree-5;s+=6){
  blocs.push({t:s*1000,p:4,d:texte('Sous-titre français · '+heure(s)),duree:4000});
  blocs.push({t:s*1000,p:5,d:texte('English subtitle · '+heure(s)),duree:4000})
 }
 blocs.sort((a,b)=>a.t-b.t||a.p-b.p);

 const piste=(n,type,codec,langue,nom,defaut,...extra)=>el('ae',el('d7',uint(n)),el('73c5',uint(n)),el('83',uint(type)),el('9c',uint(0)),
  el('88',uint(defaut)),el('22b59c',texte(langue)),el('536e',texte(nom)),el('86',texte(codec)),...extra);
 const audio=(n,langue,nom,defaut,tete)=>piste(n,2,'A_OPUS',langue,nom,defaut,el('56aa',uint(Math.round((tete[10]|tete[11]<<8)*1e9/48000))),
  el('56bb',uint(80000000)),el('63a2',tete),el('e1',el('b5',reel(48000)),el('9f',uint(2))));
 const pistes=el('1654ae6b',piste(1,1,'V_VP8','und','Image',1,el('e0',el('b0',uint(largeur)),el('ba',uint(hauteur)))),
  audio(2,'fre','Bip grave',1,fr),audio(3,'eng','Bip aigu',0,en),
  piste(4,17,'S_TEXT/UTF8','fre','',0),piste(5,17,'S_TEXT/UTF8','eng','',0));
 const infos=el('1549a966',el('2ad7b1',uint(1000000)),el('4489',reel(duree*1000)),el('4d80',texte('Poloflix')),el('5741',texte('Poloflix')));
 // Un groupe de blocs toutes les deux secondes, ouvert par une image clé.
 const pas=2000,groupes=[];
 for(const b of blocs){const k=Math.min(Math.floor(b.t/pas),duree*1000/pas-1);(groupes[k]=groupes[k]||[]).push(b)}
 const amas=groupes.map((liste,k)=>el('1f43b675',el('e7',uint(k*pas)),...liste.map(b=>{
  const rel=b.t-k*pas,corps=cat([Uint8Array.of(0x80|b.p,rel>>8&255,rel&255,b.duree?0:b.cle?0x80:0),b.d]);
  return b.duree?el('a0',el('a1',corps),el('9b',uint(b.duree))):el('a3',corps)
 })));
 const reperes=positions=>el('1c53bb6b',...amas.map((a,k)=>el('bb',el('b3',uint(k*pas,4)),el('b7',el('f7',uint(1)),el('f1',uint(positions[k],8))))));
 let position=infos.length+pistes.length+reperes(amas.map(()=>0)).length;
 const positions=amas.map(a=>{const p=position;position+=a.length;return p});
 const fichier=[el('1a45dfa3',el('4286',uint(1)),el('42f7',uint(1)),el('42f2',uint(4)),el('42f3',uint(8)),el('4282',texte('matroska')),el('4287',uint(4)),el('4285',uint(2))),
  hex('18538067'),taille(position,8),infos,pistes,reperes(positions),...amas];
 let octets=0;
 for(const part of fichier)for(let i=0;i<part.length;i+=393216){
  const bout=part.subarray(i,i+393216);let binaire='';
  for(let j=0;j<bout.length;j+=32768)binaire+=String.fromCharCode.apply(null,bout.subarray(j,j+32768));
  await window.poloEcrire(btoa(binaire));octets+=bout.length
 }
 return octets
}
async function fabriquer(base){
 const atelier=await chromium.launch(),page=await atelier.newPage();
 try{
  fs.mkdirSync(dossier,{recursive:true});
  const flux=fs.createWriteStream(film+'.partiel');
  await page.exposeFunction('poloEcrire',b64=>new Promise(ok=>flux.write(Buffer.from(b64,'base64'),ok)));
  await page.goto(base+'style.css');
  await page.evaluate(generer,{duree:330,largeur:960,hauteur:540,cadence:12});
  await new Promise(ok=>flux.end(ok));
  fs.renameSync(film+'.partiel',film)
 }finally{await atelier.close()}
}

// Fausse Freebox : un seul fichier pour toutes les vidéos du catalogue, lectures partielles comprises.
function freebox(){
 return new Promise(ok=>{
  const s=http.createServer((req,res)=>{
   if(req.url==='/api_version'){res.end(JSON.stringify({api_base_url:'/api/',api_version:'10.0'}));return}
   const total=fs.statSync(film).size,m=String(req.headers.range||'').match(/^bytes=(\d+)-(\d*)$/);
   const debut=m?+m[1]:0,fin=m&&m[2]?Math.min(+m[2],total-1):total-1;
   if(debut>fin){res.writeHead(416,{'Content-Range':'bytes */'+total});res.end();return}
   res.writeHead(m?206:200,{'Content-Type':'video/x-matroska','Accept-Ranges':'bytes','Content-Length':fin-debut+1,
    ...(m?{'Content-Range':'bytes '+debut+'-'+fin+'/'+total}:{})});
   fs.createReadStream(film,{start:debut,end:fin}).pipe(res)
  });
  s.listen(0,'127.0.0.1',()=>ok(s))
 })
}

module.exports={generer};
if(require.main===module)(async()=>{
 let app;
 try{
  // Sans le Chromium complet de Playwright, la fenêtre est celle de Google Chrome, avec un profil provisoire.
  const canal=controle||fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'};
  // Échelle d'affichage à 1 : sur un écran Retina, une vidéo YouTube ou Vimeo intégrée serait sinon dessinée deux fois trop grande.
  app=await demarrer({port:8081,lancement:{headless:controle,...canal,args:['--autoplay-policy=no-user-gesture-required','--window-size=1296,820','--force-device-scale-factor=1']}})
 }catch(e){
  console.error(e.code==='EADDRINUSE'?'Le port 8081 est déjà utilisé : ferme l’autre aperçu, puis relance.':
   'Aucun navigateur pour la fenêtre. Installe Google Chrome ou lance : npx playwright install chromium\n'+e.message);process.exit(1)
 }
 if(!fs.existsSync(film)){
  console.log('Fabrication de la vidéo d’essai (une seule fois, moins d’une minute)…');
  await fabriquer(app.base)
 }
 // Les services du dépôt tournent ici comme sur la TV. Leurs demandes à la Freebox arrivent à la fausse.
 const fausse=await freebox(),local={host:'127.0.0.1',hostname:'127.0.0.1',port:fausse.address().port},reel=http.get;
 http.get=(o,...reste)=>reel(o&&(o.host===box||o.hostname===box)?{...o,...local}:o,...reste);
 for(const nom of ['mkv098.js','mkv099.js'])if(fs.existsSync(path.join(racine,nom)))require(path.join(racine,nom));

 const catalogue=grandCatalogue(60,3,8),id=i=>idTV(catalogue.videos[i]);
 // De vrais titres pour les films : TMDB leur trouve une bande-annonce, qui joue sur la fiche. À la une joue celle du film
 // sélectionné dans le rayon « Nouveautés », ou celle d'un de ces films quand le rayon est absent.
 // Avec la clé TMDB, ils prennent aussi leur vraie affiche, leur vrai fond et leur résumé. Le reste des fiches est fictif.
 const titres=[['Inception',2010],['Interstellar',2014],['Gladiator',2000],['Avatar',2009],['Titanic',1997],['Matrix',1999],['Le Parrain',1972],['Pulp Fiction',1994],['Forrest Gump',1994],['Fight Club',1999],
  ['Jurassic Park',1993],['Le Roi lion',1994],['Shrek',2001],['Ratatouille',2007],['Là-haut',2009],['WALL·E',2008],['Coco',2017],['Vice-versa',2015],['Le Monde de Nemo',2003],['Toy Story',1995],
  ['Les Indestructibles',2004],['Joker',2019],['Parasite',2019],['Dune',2021],['Oppenheimer',2023],['Barbie',2023],['Top Gun : Maverick',2022],['Skyfall',2012],['Casino Royale',2006],['Mad Max : Fury Road',2015],
  ['Blade Runner 2049',2017],['Drive',2011],['La La Land',2016],['Whiplash',2014],['Intouchables',2011],['Le Fabuleux Destin d’Amélie Poulain',2001],['Le Dîner de cons',1998],['Les Visiteurs',1993],['Le Cinquième Élément',1997],['Léon',1994],
  ['Seven',1995],['Le Silence des agneaux',1991],['Les Évadés',1994],['La Ligne verte',1999],['Il faut sauver le soldat Ryan',1998],['Le Loup de Wall Street',2013],['Django Unchained',2012],['Inglourious Basterds',2009],['Kill Bill : Volume 1',2003],['Batman Begins',2005],
  ['Iron Man',2008],['Avengers',2012],['Les Gardiens de la Galaxie',2014],['Le Voyage de Chihiro',2001],['Princesse Mononoké',1997],['Mon voisin Totoro',1988],['Retour vers le futur',1985],['Les Dents de la mer',1975],['Shining',1980],['Alien, le huitième passager',1979]];
 catalogue.videos.filter(v=>!v.serial).forEach((v,i)=>{if(titres[i])[v.title,v.year]=titres[i]});
 // Ce que TMDB sait de chaque film est gardé dans tests/.apercu/films.json : une seule recherche par film.
 const vrais=[];
 if(!controle&&!horsLigne&&cleGardee()){
  const fichier=path.join(dossier,'films.json'),cle=cleGardee();
  let connus={};
  try{connus=JSON.parse(fs.readFileSync(fichier,'utf8'))}catch(e){}
  await Promise.all(catalogue.videos.filter(v=>!v.serial).map(async v=>{
   const nom=v.title+'|'+v.year;
   if(!connus[nom])try{
    const r=await fetch('https://api.themoviedb.org/3/search/movie?language=fr-FR&query='+encodeURIComponent(v.title)+'&year='+v.year+'&api_key='+encodeURIComponent(cle),{signal:AbortSignal.timeout(8000)});
    const x=r.ok&&((await r.json()).results||[])[0];
    if(x)connus[nom]={affiche:String(x.poster_path||''),fond:String(x.backdrop_path||''),resume:String(x.overview||'')}
   }catch(e){}
   const vu=connus[nom];
   if(!vu)return;
   if(vu.resume)v.story=vu.resume;
   if(/^\/[\w.-]+$/.test(vu.affiche))vrais.push([v.art,'https://image.tmdb.org/t/p/w500'+vu.affiche]);
   if(/^\/[\w.-]+$/.test(vu.fond))vrais.push([v.backdrop,'https://image.tmdb.org/t/p/w1280'+vu.fond])
  }));
  try{fs.writeFileSync(fichier,JSON.stringify(connus))}catch(e){}
 }
 const ouvrir=()=>app.ouvrir(catalogue,{images:true,ecran:{width:1280,height:720},
  etat:etat({genres:['Aventure'],list:[5,12].map(id),resume:{[id(2)]:{t:95,d:330,stamp:Date.now()}}}),
  avant:async p=>{
   await p.route('http://'+box+':52424/**',r=>r.continue({url:'http://127.0.0.1:'+local.port+'/film.mkv'}));
   if(horsLigne){
    await p.addInitScript(()=>Object.defineProperty(navigator,'onLine',{value:false}));
    return
   }
   if(controle)return;
   await p.route(/^https:\/\/(api\.themoviedb\.org|image\.tmdb\.org|apis\.justwatch\.com)\//,r=>r.continue());
   // L'onglet ouvert par « Voir sur … » n'est pas la page de Poloflix : lui seul a tout Internet.
   await p.context().route(/^https:/,route=>{
    // La première demande d'un nouvel onglet n'a pas encore de page.
    let ailleurs=false;
    try{ailleurs=route.request().frame().page()!==p}catch(e){ailleurs=route.request().isNavigationRequest()}
    return ailleurs?route.continue():route.fallback()
   });
   // Les bandes-annonces en fond de fiche viennent de YouTube ou de Vimeo.
   await p.route(/^https:\/\/([\w-]+\.)*(youtube-nocookie\.com|youtube\.com|ytimg\.com|googlevideo\.com|ggpht\.com|vimeo\.com|vimeocdn\.com)\//,r=>r.continue());
   const cle=cleGardee();
   if(cle)await p.evaluate(k=>localStorage.setItem('poloflix.tmdb',k),cle);
   // Les vraies images remplacent les images fictives dans la mémoire de la page, avant son ouverture.
   if(vrais.length)await p.evaluate(async liste=>{
    const images=await Promise.all(liste.map(([nom,adresse])=>fetch(adresse).then(r=>r.ok?r.blob():null,()=>null).then(image=>[nom,image])));
    const db=await new Promise((ok,ko)=>{const q=indexedDB.open('poloflix-collection-4',1);q.onsuccess=()=>ok(q.result);q.onerror=ko});
    await new Promise((ok,ko)=>{
     const tx=db.transaction('local','readwrite'),st=tx.objectStore('local');
     for(const [nom,image] of images)if(image&&/^image\//.test(image.type))st.put(image,nom);
     tx.oncomplete=ok;tx.onerror=ko
    });
    db.close()
   },vrais).catch(()=>{})
  }});
 // Au lancement, Google Chrome recharge parfois l'onglet pendant la préparation du catalogue : nouvel essai.
 const page=await ouvrir().catch(e=>{if(!/context was destroyed/.test(e.message))throw e;return ouvrir()});
 if(controle){
  const capture=nom=>page.screenshot({path:path.join(dossier,horsLigne?'hors-ligne':'',nom+'.png')});
  const etatLecteur=()=>page.evaluate(()=>{const v=document.querySelector('.player video');return {temps:Math.round(v.currentTime),duree:Math.round(v.duration),source:v.currentSrc.replace(/[a-f0-9]{40}/,'CLE'),texte:document.querySelector('.player .subtitles').textContent,statut:document.querySelector('.playStatus').textContent}});
  const lecture=apres=>page.waitForFunction(t=>{const v=document.querySelector('.player video');return v&&!v.paused&&v.videoWidth>0&&v.currentTime>t},apres,{timeout:20000});
  if(horsLigne)await page.waitForSelector('header .offlineNote');
  await capture('1-accueil');
  await page.evaluate(n=>details(by(n)),id(7));await pause(600);await capture('2-fiche');
  await page.evaluate(()=>play(active));await lecture(2);
  console.log('lecture',await etatLecteur());await capture('3-lecture');
  await page.click('.languages');await pause(300);await capture('4-pistes');
  console.log('pistes',await page.locator('.tracks button').allInnerTexts(),'·',await page.innerText('.trackFoot'));
  await page.click('.tracks [data-col="0"]:not([aria-checked="true"])');
  await page.waitForFunction(()=>!document.querySelector('.playStatus').textContent,null,{timeout:20000});
  console.log('après changement audio',await etatLecteur());
  // Son anglais, profil sans réglage de langue : les sous-titres français arrivent seuls.
  await page.waitForFunction(()=>/^Sous-titre français/.test(document.querySelector('.player .subtitles').textContent),null,{timeout:20000});
  console.log('sous-titres automatiques',await etatLecteur());
  await page.click('.languages');await page.click('.tracks [data-col="1"][data-index="4"]');
  await page.evaluate(()=>{document.querySelector('.player video').currentTime=62});
  await page.waitForFunction(()=>document.querySelector('.player .subtitles').textContent,null,{timeout:20000});
  console.log('sous-titres',await etatLecteur());await capture('5-sous-titres');
  console.log('erreurs de page',page.erreurs,'· captures dans',dossier);
  await app.fermer();process.exit(0)
 }
 console.log(['','Poloflix est ouvert dans une fenêtre du navigateur.',
  'Flèches : se déplacer · Entrée : OK · Échap : Retour · Espace : lecture ou pause.',
  'Toutes les vidéos sont la même vidéo d’essai de 5 min 30, lue par le service MKV comme sur la TV.',
  horsLigne?'Internet coupé, Freebox accessible.':cleGardee()?'Clé TMDB reprise du dernier aperçu : le rayon « Nouveautés » arrive quelques secondes après l’accueil.':
   'Pour le rayon « Nouveautés » : profil en haut à droite, « Réglages PoloFlix », puis saisis ta clé TMDB (gardée pour la prochaine fois).',
  'Ferme la fenêtre pour arrêter.',''].join('\n'));
 // La clé TMDB saisie ou retirée dans la fenêtre est reportée dans le fichier.
 let connue=horsLigne?'':cleGardee();
 const veille=horsLigne?null:setInterval(async()=>{
  try{
   const cle=await page.evaluate(()=>localStorage.getItem('poloflix.tmdb')||'');
   if(cle===connue)return;
   connue=cle;
   if(cle)fs.writeFileSync(fichierCle,cle,{mode:0o600});else fs.rmSync(fichierCle,{force:true})
  }catch(e){}
 },2000);
 await new Promise(ok=>{page.on('close',ok);app.navigateur.on('disconnected',ok)});
 clearInterval(veille);
 await app.fermer().catch(()=>{});process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)});
