'use strict';
// Service MKV 0.9.9 face à une fausse Freebox : le flux survit aux pauses et aux coupures.
process.env.POLOFLIX_DELAI='400';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('http'),path=require('path'),crypto=require('crypto');
const {box}=require('./outils');
const port=18552,reel=http.get;
const el=(id,data)=>Buffer.concat([Buffer.from(id,'hex'),Buffer.from([0x80|data.length]),data]);
const piste=el('ae',Buffer.concat([el('d7',Buffer.from([1])),el('83',Buffer.from([2])),el('86',Buffer.from('A_AAC'))]));
const tete=Buffer.concat([el('1a45dfa3',Buffer.from([0x42,0x82,0x88,...Buffer.from('matroska')])),
 Buffer.from('18538067','hex'),Buffer.from([0x01,0xff,0xff,0xff,0xff,0xff,0xff,0xff]),el('1654ae6b',piste)]);
const film=Buffer.concat([tete,crypto.randomBytes(12*1024*1024-tete.length)]);
// Comportement de la fausse Freebox pour les prochaines lectures du film.
let fausse,cle='',lectures=[],prises=new Set(),coupeApres=0,muette=0,refus=0;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
test.before(async()=>{
 fausse=http.createServer((req,res)=>{
  if(req.url==='/api_version')return res.end(JSON.stringify({api_base_url:'/api/',api_version:'10.0'}));
  const m=String(req.headers.range).match(/^bytes=(\d+)-(\d*)$/);
  let a=+m[1];const b=m[2]?+m[2]:film.length-1,debut=a;
  if(req.url==='/film.mkv'&&refus){refus--;res.writeHead(503);res.end();return}
  res.writeHead(206,{'Content-Range':'bytes '+a+'-'+b+'/'+film.length,'Content-Length':b-a+1});
  if(req.url!=='/film.mkv'||b<65536){res.end(film.slice(a,b+1));return}
  lectures.push(a);prises.add(res.socket);res.on('close',()=>prises.delete(res.socket));
  const limite=coupeApres?a+coupeApres:0;coupeApres=0;
  const silence=muette?a+muette:0;muette=0;
  (function envoyer(){
   while(a<=b){
    if(limite&&a>=limite){res.socket.destroy();return}
    if(silence&&a>=silence)return;
    const c=film.slice(a,Math.min(a+65536,b+1));a+=c.length;
    if(!res.write(c)){res.once('drain',envoyer);return}
   }
   res.end()
  })()
 });
 await new Promise(ok=>fausse.listen(0,'127.0.0.1',ok));
 http.get=(o,...r)=>reel(o&&o.host===box?{...o,host:'127.0.0.1',port:fausse.address().port}:o,...r);
 // Port déjà pris, par exemple par l'aperçu resté ouvert : échec immédiat plutôt qu'une attente sans fin.
 const ecoute=new Promise((ok,ko)=>{const c=http.createServer;http.createServer=f=>{http.createServer=c;const s=c(f);s.on('listening',()=>ok(s));
  s.on('error',e=>ko(Error('port '+port+' indisponible ('+e.code+') : ferme l’aperçu et relance')));return test.serveur=s}});
 require(path.join(__dirname,'../mkv099.js'));await ecoute;
 const ouvert=await appel('ouvrir','http://'+box+':52424/film.mkv');
 assert.equal(ouvert.status,200);cle=ouvert.corps.key
});
test.after(()=>{http.get=reel;fausse.close();test.serveur.close();setImmediate(()=>process.exit())});
const appel=(route,corps)=>new Promise((ok,ko)=>{
 const q=http.request({host:'127.0.0.1',port,path:'/'+route,method:'POST',headers:{Host:'127.0.0.1:'+port,Origin:'http://127.0.0.1:8081'}},r=>{
  let t='';r.on('data',d=>t+=d);r.on('end',()=>ok({status:r.statusCode,corps:t?JSON.parse(t):null}))});
 q.on('error',ko);q.end(corps)
});
// Lit le film comme le lecteur de la TV. « avant » peut suspendre la lecture à un seuil.
function lire({range='',seuil=0,pendant=null}={}){
 lectures=[];
 return new Promise((ok,ko)=>{
  const q=http.request({host:'127.0.0.1',port,path:'/film/'+cle+'/1.mkv',headers:{Host:'127.0.0.1:'+port,...(range?{Range:range}:{})}},r=>{
   const morceaux=[];let recu=0,fait=false;
   r.on('data',d=>{
    morceaux.push(d);recu+=d.length;
    if(seuil&&!fait&&recu>=seuil){
     fait=true;r.pause();
     Promise.resolve(pendant()).then(()=>r.resume(),ko)
    }
   });
   r.on('aborted',()=>ko(Error('flux coupé à '+recu+' octets')));
   r.on('end',()=>ok({status:r.statusCode,corps:Buffer.concat(morceaux),lectures:lectures.slice()}))
  });
  q.on('error',ko);q.end()
 })
}
const identique=(recu,attendu=film)=>assert.equal(Buffer.compare(recu,attendu),0,'octets différents ('+recu.length+' reçus, '+attendu.length+' attendus)');

test('version et lecture entière du film',async()=>{
 assert.deepEqual((await appel('etat')).corps,{version:'0.9.9'});
 const r=await lire();
 assert.equal(r.status,200);identique(r.corps);
 assert.deepEqual(r.lectures,[0])
});
test('lecture partielle : la plage demandée, en-tête compris',async()=>{
 const r=await lire({range:'bytes=10-70000'});
 assert.equal(r.status,206);identique(r.corps,film.slice(10,70001))
});
test('pause plus longue que le délai : le flux reste ouvert',async()=>{
 const r=await lire({seuil:2e6,pendant:()=>pause(1500)});
 identique(r.corps);
 assert.deepEqual(r.lectures,[0],'aucune nouvelle connexion à la Freebox')
});
test('la Freebox coupe la connexion en cours de film : reprise à l’octet suivant',async()=>{
 coupeApres=3e6;
 const r=await lire();
 identique(r.corps);
 assert.equal(r.lectures.length,2);
 assert.ok(r.lectures[1]>0&&r.lectures[1]<=3e6+65536,'reprise à '+r.lectures[1])
});
test('la Freebox ne répond plus : reprise après le délai',async()=>{
 muette=2e6;
 const r=await lire();
 identique(r.corps);
 assert.equal(r.lectures.length,2)
});
test('la Freebox ferme la connexion pendant une pause : rouverte à la reprise seulement',async()=>{
 let pendantLaPause=-1;
 const r=await lire({seuil:2e6,pendant:async()=>{
  await pause(150);
  for(const prise of prises)prise.destroy();
  await pause(900);pendantLaPause=lectures.length
 }});
 identique(r.corps);
 assert.equal(pendantLaPause,1,'aucune reconnexion tant que le lecteur est en pause');
 assert.equal(r.lectures.length,2)
});
test('Freebox indisponible un instant : nouvel essai, puis arrêt après quatre échecs',async()=>{
 refus=2;
 identique((await lire()).corps);
 refus=9;
 const r=await lire();
 assert.equal(r.status,502);
 refus=0
});
