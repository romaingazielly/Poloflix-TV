'use strict';
// Service local de la TV face à une fausse Freebox.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('http'),path=require('path');
const {doc,video,box}=require('./outils');
const reel=http.request,b64=s=>Buffer.from(s).toString('base64');
let fausse,dossier=[],fichiers={},upnp=true,demandes=0,revoque=false;
const description='<root><device><friendlyName>Freebox Server</friendlyName><serviceList><service><serviceType>urn:schemas-upnp-org:service:ContentDirectory:1</serviceType><controlURL>/service/ContentDirectory/control</controlURL></service></serviceList></device></root>';
const dir=(name,extra)=>({type:'dir',name,...extra}),file=name=>({type:'file',name});
test.before(async()=>{
 fausse=http.createServer((req,res)=>{
  const u=req.url,json=result=>res.end(JSON.stringify({success:true,result}));
  if(u==='/api_version')return res.end(JSON.stringify({api_base_url:'/api/',api_version:'10.0'}));
  if(upnp&&u==='/device.xml')return res.end(description);
  if(upnp&&u==='/service/ContentDirectory/control')return res.end('<Result>dossiers</Result>');
  const p=u.replace('/api/v4/','');
  if(p==='login/authorize/'&&++demandes)return json({app_token:'jeton',track_id:1});
  if(p==='login/authorize/1')return json({status:'granted'});
  if(p==='login/')return json({challenge:'x'});
  if(p==='login/session/'&&revoque){res.statusCode=403;return res.end(JSON.stringify({success:false,error_code:'invalid_token'}))}
  if(p==='login/session/')return json({session_token:'s',permissions:{explorer:true}});
  const m=p.match(/^(fs\/ls|dl)\/(.+)$/),chemin=m&&Buffer.from(m[2],'base64').toString();
  if(m&&m[1]==='fs/ls'){
   if(chemin==='/')return json([dir('Disque',{path:b64('/Disque')})]);
   if(chemin==='/Disque/Poloflix')return json(dossier);
   if(chemin==='/Disque/Poloflix/NETFLIX')return json(Object.keys(fichiers).map(file))
  }
  if(m&&chemin==='/Disque/Poloflix/catalogue-tv.json')return res.end(JSON.stringify(doc([video('A')])));
  const nom=m&&chemin.replace('/Disque/Poloflix/NETFLIX/','');
  if(m&&m[1]==='dl'&&nom in fichiers)return res.end(fichiers[nom]);
  res.statusCode=404;res.end(JSON.stringify({success:false,error_code:'path_not_found'}))
 });
 await new Promise(ok=>fausse.listen(0,'127.0.0.1',ok));
 http.request=(o,...reste)=>reel(o&&o.host===box?{...o,host:'127.0.0.1',port:fausse.address().port}:o,...reste);
 const ecoute=new Promise(ok=>{const c=http.createServer;http.createServer=f=>{http.createServer=c;const s=c(f);s.on('listening',()=>ok(s));return test.serveur=s}});
 require(path.join(__dirname,'../service093.js'));await ecoute
});
test.after(()=>{http.request=reel;fausse.close();test.serveur.close();setImmediate(()=>process.exit())});
const appel=(route,origin='http://127.0.0.1:8081')=>new Promise((ok,ko)=>{
 const q=reel({host:'127.0.0.1',port:18553,path:'/'+route,method:'POST',headers:{Host:'127.0.0.1:18553',Origin:origin}},r=>{
  let t='';r.on('data',d=>t+=d);r.on('end',()=>ok({status:r.statusCode,corps:t?JSON.parse(t):null}))});
 q.on('error',ko);q.end()
});
test('historique Netflix : lu dans le dossier du catalogue, après autorisation',async()=>{
 assert.equal((await appel('historique')).corps.erreur,'expire');
 assert.equal((await appel('etat','http://ailleurs')).status,403);
 await appel('autoriser/manuel/'+box);
 assert.equal((await appel('attendre')).corps.ok,true);
 assert.equal((await appel('catalogue')).corps.videos.length,1);
 assert.deepEqual((await appel('historique')).corps,{fichiers:[]},'pas de dossier Netflix');
 dossier=[file('catalogue-tv.json'),dir('NETFLIX')];
 fichiers={'Ana.csv':'Title,Date\n"Été","1/2/24"','fiches.json':'{}','._Ana.csv':'x','note.txt':'x'};
 assert.deepEqual((await appel('historique')).corps,{fichiers:[{nom:'Ana.csv',texte:fichiers['Ana.csv']},{nom:'fiches.json',texte:'{}'}]})
});
test('serveur multimédia : joint directement, sans annonce réseau',async()=>{
 assert.deepEqual((await appel('serveur/'+box+':52424,'+box)).corps,{ip:box});
 assert.equal((await appel('dossier/0/0')).corps.xml,'<Result>dossiers</Result>');
 upnp=false;
 assert.equal((await appel('serveur/'+box)).corps.erreur,'mediacoupe','la Freebox répond sans son serveur multimédia');
 assert.equal((await appel('serveur/8.8.8.8:80')).corps.erreur,'mediacoupe','adresse publique ignorée');
 upnp=true
});
test('autorisation gardée : pas de nouvelle demande sur la box, sauf si elle est révoquée',async()=>{
 await appel('fermer');demandes=0;
 const jeton='a/b+c=';
 await appel('jeton/'+encodeURIComponent(jeton));
 assert.deepEqual((await appel('autoriser/auto/'+box)).corps,{ok:true,ip:box,jeton});
 assert.equal(demandes,0);
 await appel('catalogue');await appel('fermer');
 revoque=true;
 await appel('jeton/'+encodeURIComponent(jeton));
 assert.deepEqual((await appel('autoriser/auto/'+box)).corps,{pending:true});
 assert.equal(demandes,1);
 revoque=false;
 assert.equal((await appel('attendre')).corps.jeton,'jeton')
});
