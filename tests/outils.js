'use strict';
// Ouvre la vraie application dans Chromium, avec un catalogue fictif placé
// dans IndexedDB. Ni TV, ni Freebox, ni Internet.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {chromium}=require('playwright');
const racine=path.join(__dirname,'..');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css'};
const box='192.168.1.254';
const hash=(s,n)=>crypto.createHash('sha256').update(s).digest('hex').slice(0,n);
// Même calcul que dans collection.js.
const idTV=video=>parseInt(video.id.slice(0,12),16)+1000;
const genres=['Action','Comédie','Drame','Thriller','Animation','Aventure','Horreur','Romance'];

function video(nom,extra={}){
 return Object.assign({id:hash('id'+nom,24),url:'http://'+box+':52424/library/'+hash(nom,12)+'.mkv',name:nom+'.mkv',
  size:1000,folder:'/Films',title:nom,serial:'',sn:0,en:0,genres:['Drame'],people:[],art:'',backdrop:'',
  story:'',director:'',cast:'',year:2000,min:100},extra)
}
const episode=(serie,sn,en,extra)=>video(serie+' S'+sn+'E'+en,{serial:serie,sn,en,title:serie+' · S'+sn+'E'+en,...extra});
const doc=(videos,extra)=>({format:4,freebox:box,profiles:['Ana','Bob','Chloé','Dan'],logo:'',videos,...extra});

function grandCatalogue(films=600,series=25,episodes=16){
 const videos=[];
 const fiche=i=>({
  art:hash('art'+i)+'.jpg',backdrop:hash('fond'+i)+'.jpg',story:'Un résumé assez long. '.repeat(12),
  genres:[genres[i%8],genres[(i*3+1)%8]],director:'Réalisateur '+i%90,
  cast:Array.from({length:10},(_,k)=>'Acteur Prénom-'+(i*7+k*13)%700).join(', '),year:1970+i%55,min:80+i%70,rating:5+i%5,
  people:Array.from({length:10},(_,k)=>({name:'Acteur Prénom-'+(i*7+k*13)%700,role:'Rôle '+k,category:'cast',photo:hash('tete'+(i*7+k*13)%700)+'.jpg'}))
 });
 for(let i=0;i<films;i++)videos.push(video('Film numéro '+i,fiche(i)));
 for(let s=0;s<series;s++)for(let e=0;e<episodes;e++)
  videos.push(episode('Série '+s,1+Math.floor(e/8),1+e%8,{...fiche(1000+s)}));
 return doc(videos)
}

function serveur(port=0){
 return new Promise((ok,ko)=>{
  const s=http.createServer((req,res)=>{
   const fichier=path.join(racine,decodeURIComponent(new URL(req.url,'http://x').pathname));
   if(!fichier.startsWith(path.join(racine,'app'))||!fs.existsSync(fichier)||fs.statSync(fichier).isDirectory()){res.writeHead(404);res.end();return}
   res.writeHead(200,{'Content-Type':types[path.extname(fichier)]||'application/octet-stream'});
   res.end(fs.readFileSync(fichier))
  });
  s.on('error',ko);s.listen(port,'127.0.0.1',()=>ok(s))
 })
}

// port et lancement servent à l'aperçu dans une fenêtre (apercu.js).
async function demarrer({port=0,lancement={}}={}){
 const web=await serveur(port),navigateur=await chromium.launch(lancement);
 const base='http://127.0.0.1:'+web.address().port+'/app/';
 return {
  base,navigateur,
  // etat : contenu de localStorage pour les profils. images : crée aussi les jaquettes.
  async ouvrir(catalogue,{etat=null,images=false,avant=null,ecran={width:1920,height:1080}}={}){
   const contexte=await navigateur.newContext({viewport:ecran});
   // Aucun test ne doit dépendre d’Internet. Un test peut répondre à la place d’un site.
   await contexte.route(/^https:/,route=>route.abort());
   // Réseau disponible par défaut, même si les services simulés sont en panne.
   await contexte.route('https://cdn.jsdelivr.net/gh/romaingazielly/Poloflix-TV@main/package.json',route=>route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*'}}));
   const page=await contexte.newPage();
   page.setDefaultTimeout(8000);
   page.erreurs=[];
   page.on('pageerror',e=>page.erreurs.push(e.message));
   await page.goto(base+'style.css');
   await page.evaluate(async([catalogue,etat,images])=>{
    if(etat)localStorage.setItem('poloflix.08.tv',JSON.stringify(etat));
    const db=await new Promise((ok,ko)=>{
     const q=indexedDB.open('poloflix-collection-4',1);
     q.onupgradeneeded=()=>q.result.createObjectStore('local');
     q.onsuccess=()=>ok(q.result);q.onerror=ko
    });
    const dessin=(l,h,teinte)=>new Promise(ok=>{
     const c=document.createElement('canvas');c.width=l;c.height=h;
     const x=c.getContext('2d'),g=x.createLinearGradient(0,0,l,h);
     g.addColorStop(0,'hsl('+teinte+',60%,55%)');g.addColorStop(1,'#111');
     x.fillStyle=g;x.fillRect(0,0,l,h);c.toBlob(ok,'image/jpeg',.8)
    });
    const fichiers=new Map();
    if(images){
     const art=await dessin(500,735,20),fond=await dessin(1280,720,200),tete=await dessin(185,278,90);
     for(const v of catalogue.videos){
      fichiers.set(v.art,art);fichiers.set(v.backdrop,fond);
      for(const p of v.people)fichiers.set(p.photo,tete)
     }
     fichiers.delete('')
    }
    await new Promise((ok,ko)=>{
     const tx=db.transaction('local','readwrite'),st=tx.objectStore('local');
     st.put(catalogue,'catalogue');
     for(const [nom,blob] of fichiers)st.put(blob,nom);
     tx.oncomplete=ok;tx.onerror=ko
    });
    db.close()
   },[catalogue,etat,images]);
   if(avant)await avant(page);
   await page.goto(base+'run.html');
   await page.waitForFunction(()=>document.querySelector('#setup').hidden||!document.querySelector('#pair').hidden);
   return page
  },
  async fermer(){await navigateur.close();web.close()}
 }
}
const profil=(name,extra)=>({name,genres:[],list:[],like:[],hide:[],resume:{},seen:{},pistes:{},...extra});
const etat=(premier={},who=0)=>({who,users:[profil('Ana',premier),profil('Bob'),profil('Chloé'),profil('Dan')]});
// L'adresse d'origine reste dans data-art quand la TV décode une copie locale.
async function imageChargee(locator){
 return locator.evaluate(async img=>{
  await img.decode();
  return img.dataset.art
 })
}
async function attendreImagesWeb(page,n){
 for(let i=0;i<200;i++){
  const count=await page.evaluate(async()=>((await PoloRecord('imagesWeb'))||[]).length);
  if(count>=n)return;
  await page.waitForTimeout(40)
 }
 throw Error('Les '+n+' images Web ne sont pas arrivées dans le cache')
}
module.exports={demarrer,video,episode,doc,etat,profil,idTV,grandCatalogue,racine,box,imageChargee,attendreImagesWeb};
