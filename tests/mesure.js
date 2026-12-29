'use strict';
// Temps de l'interface avec 1 000 vidéos et un processeur ralenti.
// À comparer avant et après un changement, sur la même machine.
const {demarrer,grandCatalogue,etat,idTV}=require('./outils');
const ralenti=Number(process.env.RALENTI||6),tours=Number(process.env.TOURS||7);
const mediane=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
(async()=>{
 const app=await demarrer(),catalogue=grandCatalogue(),v=catalogue.videos,id=i=>idTV(v[i]);
 const reprise={};for(const i of [3,9,40,601,640])reprise[id(i)]={t:900,d:6000,stamp:i};
 const vus={};for(let i=100;i<160;i++)vus[id(i)]=true;
 const page=await app.ouvrir(catalogue,{images:true,etat:etat({genres:['Drame'],list:[10,20,30,601].map(id),like:[50,60].map(id),resume:reprise,seen:vus})});
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:ralenti});
 // Durée du JavaScript, du style et de la mise en page, jusqu'à l'image suivante.
 const mesurer=(nom,avant,action)=>page.evaluate(async([avant,action,tours])=>{
  const pause=ms=>new Promise(r=>setTimeout(r,ms)),image=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
  const lance=code=>(0,eval)(code),out=[];
  for(let i=0;i<tours;i++){
   lance(avant);await pause(350);await image();
   const t=performance.now();lance(action);await image();out.push(performance.now()-t)
  }
  return out
 },[avant,action,tours]).then(t=>[nom,Math.round(mediane(t))]);
 const touche=k=>"document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{keyCode:"+k+",bubbles:true,cancelable:true}))";
 const lettre="{const q=document.querySelector('#query');q.value='f';q.dispatchEvent(new Event('input',{bubbles:true}))}";
 const rechercheNeuve="navigate('home');searchText.clear();searchNames.clear()";
 const lignes=[
  await mesurer('Ouvrir l’accueil',"navigate('list')","navigate('home')"),
  await mesurer('Ouvrir Films',"navigate('home')","navigate('films')"),
  await mesurer('Ouvrir Séries',"navigate('home')","navigate('series')"),
  await mesurer('Ouvrir la recherche',"navigate('home')","navigate('search')"),
  await mesurer('Recherche et saisie immédiate sans cache',rechercheNeuve,"navigate('search');"+lettre),
  await mesurer('Première lettre après 350 ms',rechercheNeuve+";navigate('search')",lettre),
  await mesurer('Taper une lettre',"navigate('search')",lettre),
  await mesurer('Flèche bas dans Films',"navigate('films');focusOn(document.querySelectorAll('.grid .poster')[60])",touche(40)),
  await mesurer('Flèche droite dans Films',"navigate('films');focusOn(document.querySelectorAll('.grid .poster')[60])",touche(39)),
  await mesurer('Flèche bas à l’accueil',"navigate('home');focusOn(document.querySelector('.rail .poster'))",touche(40)),
  await mesurer('Ajouter à la liste (fiche)',"if(mode)closeBox();navigate('films');details(by("+id(70)+"))","document.querySelector('.filmPanel [data-a^=\"list-\"]').click()"),
  await mesurer('Ouvrir un acteur',"if(mode)closeBox();details(by("+id(70)+"))","personView(2)")
 ];
 const demarrage=[];
 for(let i=0;i<tours;i++){
  await page.goto(app.base+'style.css');
  await page.goto(app.base+'run.html',{waitUntil:'commit'});
  await page.waitForFunction(()=>document.querySelector('#setup')&&document.querySelector('#setup').hidden&&document.querySelector('.hero'));
  demarrage.push(await page.evaluate(()=>performance.now()))
 }
 lignes.unshift(['Démarrage jusqu’à l’accueil',Math.round(mediane(demarrage))]);
 console.log('1 000 vidéos · processeur ralenti '+ralenti+' fois · médiane de '+tours+' essais');
 for(const [nom,ms] of lignes)console.log(String(ms).padStart(6)+' ms  '+nom);
 if(page.erreurs.length){console.error(page.erreurs);process.exitCode=1}
 await app.fermer()
})();
