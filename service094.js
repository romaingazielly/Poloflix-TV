// Service Poloflix 0.9.4. Aucun serveur sur le réseau de la maison.
// Reprend le service 0.9.3 et garde les données des profils sur le disque de la Freebox,
// dans Poloflix/Profils. Les images des sorties ont leur propre cache dans Poloflix/Cache-Nouveautes.
'use strict';
(function(){
const http=require('http'), crypto=require('crypto'), urls=require('url');
// acceptLocal est fourni uniquement par le paquet autonome, sur un port distinct.
const embedded=typeof acceptLocal==='function';
const origin='http://127.0.0.1:8081', port=embedded?18558:18556, prefix='/api/v4/';
const picture=/^[a-f0-9]{64}\.(jpg|webp|png)$/;
const identity={app_id:'fr.poloflix.tv',app_name:'Poloflix TV',app_version:'0.9.1',device_name:'TV Samsung'};
let box='', root='', token='', kept='', session='', ticket=null, refs=new Set(), control=null, idle, lock=false;
function error(code){const e=new Error(code);e.reason=code;return e}
function privateIP(ip){
 if(typeof ip!=='string')return false;
 const n=ip.split('.');
 return n.length===4&&n.every(x=>/^(0|[1-9]\d{0,2})$/.test(x)&&+x<=255)&&(+n[0]===10||(+n[0]===192&&+n[1]===168)||(+n[0]===172&&+n[1]>=16&&+n[1]<=31));
}
function read(options,body,max,timeout){
 return new Promise((ok,fail)=>{
  let alarm;
  const req=http.request(options,res=>{
   const parts=[];let size=0;
   res.on('data',part=>{
    size+=part.length;
    if(size>max){fail(error('volume'));res.destroy();return}
    parts.push(part);
   });
   res.on('aborted',()=>fail(error('reseau')));
   res.on('error',()=>fail(error('reseau')));
   res.on('end',()=>{clearTimeout(alarm);ok({status:res.statusCode,data:Buffer.concat(parts)})});
  });
  req.on('error',()=>{clearTimeout(alarm);fail(error('reseau'))});
  req.on('close',()=>clearTimeout(alarm));
  alarm=setTimeout(()=>{fail(error('delai'));req.abort()},timeout||12000);
  req.end(body);
 })
}
function parse(b){try{return JSON.parse(b.toString('utf8'))}catch(e){throw error('format')}}
async function api(path,body,max){
 const data=body?JSON.stringify(body):null;
 const headers={Host:'mafreebox.freebox.fr'};
 if(data){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(data)}
 if(session)headers['X-Fbx-App-Auth']=session;
 const r=await read({host:box,port:80,path:prefix+path,method:data?'POST':'GET',headers},data,max||6000000);
 if(max&&r.status===200)return r.data;
 let doc;
 try{doc=parse(r.data)}catch(e){throw error(r.status===403?'droits':'lecture')}
 if(!doc.success||r.status!==200){
  const code=doc.error_code;
  if(['insufficient_rights','access_denied','eacces','permission_denied'].indexOf(code)>=0)throw error('droits');
  if(['auth_required','invalid_token'].indexOf(code)>=0)throw error('expire');
  if(['new_apps_denied','apps_denied'].indexOf(code)>=0)throw error('applications');
  if(r.status===403)throw error('droits');
  throw error('lecture');
 }
 return doc.result;
}
function close(){
 if(session)api('login/logout/',{}).catch(()=>{});
 session='';ticket=null;root='';refs.clear();releaseCache=null;
}
function forget(){close();token='';box='';control=null}
function touch(){clearTimeout(idle);idle=setTimeout(forget,180000)}
// Première réussite. Échoue quand tout a échoué.
function first(list){
 return new Promise((ok,fail)=>{
  let left=list.length;
  if(!left)fail(error('upnp'));
  list.forEach(p=>p.then(ok,()=>{if(!--left)fail(error('upnp'))}));
 })
}
// Annonces du réseau. Une réponse inutilisable n’arrête pas la recherche.
function discover(known){
 return new Promise((ok,fail)=>{
  const socket=require('dgram').createSocket('udp4');
  const queries=['urn:schemas-upnp-org:device:MediaServer:1','urn:schemas-upnp-org:service:ContentDirectory:1'].map(st=>Buffer.from(['M-SEARCH * HTTP/1.1','HOST: 239.255.255.250:1900','MAN: "ssdp:discover"','MX: 2','ST: '+st,'',''].join('\r\n')));
  const tried=new Set();
  let done=false;
  function end(val){if(done)return;done=true;clearTimeout(timer);try{socket.close()}catch(e){}if(val)ok(val);else fail(error('upnp'))}
  const timer=setTimeout(()=>end(),5000);
  socket.on('error',()=>end());
  socket.on('message',(data,peer)=>{
   const raw=data.toString('latin1'),m=raw.match(/^location:\s*(http:\/\/[^\s]+)/im);
   if(!m||tried.has(m[1])||tried.size>=12||!privateIP(peer.address)||(!/freebox/i.test(raw)&&!known.has(peer.address)))return;
   let u;try{u=urls.parse(m[1])}catch(e){return}
   if(u.hostname!==peer.address||u.auth)return;
   tried.add(m[1]);describe(u,true).then(end,()=>{});
  });
  socket.bind(0,()=>{if(!done)try{socket.setMulticastTTL(1);for(const query of queries)if(!done)socket.send(query,0,query.length,1900,'239.255.255.250')}catch(e){end()}});
 });
}
// Ne jamais envoyer de jeton ou de demande d’association avant d’avoir
// vérifié Freebox OS. Seules les adresses IPv4 privées sont acceptées.
function lookup(){
 return new Promise(ok=>{
  const timer=setTimeout(()=>ok(''),1400);
  try{require('dns').lookup('mafreebox.freebox.fr',4,(err,ip)=>{
   clearTimeout(timer);ok(!err&&privateIP(ip)?ip:'');
  })}catch(e){clearTimeout(timer);ok('')}
 })
}
function gateway(type){
 return new Promise(ok=>{
  const timer=setTimeout(()=>ok(''),900);
  function finish(info){clearTimeout(timer);ok(info&&privateIP(info.gateway)?info.gateway:'')}
  try{tizen.systeminfo.getPropertyValue(type,finish,()=>finish())}catch(e){finish()}
 })
}
async function identify(host){
 if(!privateIP(host))throw error('adresse');
 let r;
 try{r=await read({host,port:80,path:'/api_version',headers:{Host:'mafreebox.freebox.fr'}},null,50000,3200)}
 catch(e){throw error('injoignable')}
 let v;
 try{v=parse(r.data)}catch(e){throw error('autre')}
 if(r.status!==200||!v||v.api_base_url!=='/api/'||!(parseInt(v.api_version,10)>=4))throw error('autre');
 return host;
}
async function locate(manual,hint){
 if(manual){
  if(!privateIP(hint))throw error('adresse');
  if(hint!==box)forget();
  box=await identify(hint);return
 }
 const addresses=new Set([box,hint]);
 const extra=await Promise.all([gateway('WIFI_NETWORK'),gateway('ETHERNET_NETWORK'),lookup()]);
 extra.forEach(ip=>addresses.add(ip));
 let reason='box';
 for(const ip of addresses){
  if(!privateIP(ip))continue;
  try{
   await identify(ip);
   if(ip!==box)forget();
   box=ip;return
  }catch(e){reason=e.reason||'box'}
 }
 throw error(reason)
}
async function login(){
 const c=await api('login/');
 const password=crypto.createHmac('sha1',token).update(c.challenge).digest('hex');
 const s=await api('login/session/',{app_id:identity.app_id,app_version:identity.app_version,password});
 if(!s.session_token)throw error('expire');
 session=s.session_token;
 if(s.permissions&&s.permissions.explorer===false)throw error('droits');
 return {ok:true,ip:box,jeton:token};
}
async function pair(manual,hint){
 close();await locate(manual,hint);
 if(!token)token=kept;
 kept='';
 if(token){
  try{return await login()}catch(e){if(e.reason!=='expire')throw e;token=''}
 }
 const t=await api('login/authorize/',identity);
 if(!t.app_token||!Number.isInteger(t.track_id))throw error('refus');
 ticket=t;return {pending:true};
}
// Connexion en arrière-plan : seulement avec l’autorisation gardée. Une autorisation
// révoquée ne fait jamais apparaître de demande sur le boîtier.
async function resume(hint){
 close();await locate(false,hint);
 if(!token)token=kept;
 kept='';
 if(!token)throw error('expire');
 try{return await login()}catch(e){if(e.reason==='expire')token='';throw e}
}
async function poll(){
 if(!ticket)throw error('expire');
 const t=await api('login/authorize/'+ticket.track_id);
 if(t.status==='pending')return {pending:true};
 if(t.status!=='granted'){ticket=null;throw error(t.status==='denied'?'refus':'expire')}
 token=ticket.app_token;ticket=null;return login();
}
function encoded(path){return Buffer.from(path,'utf8').toString('base64')}
async function catalogue(){
 if(!session)throw error('expire');
 const disks=await api('fs/ls/'+encoded('/'));
 if(!Array.isArray(disks))throw error('disque');
 let doc;
 for(const disk of disks){
  if(disk.type!=='dir'||disk.link||!disk.path)continue;
  const dir=Buffer.from(disk.path,'base64').toString('utf8');
  if(!/^\/[^/\0]+$/.test(dir)||/^\/\.{1,2}$/.test(dir))continue;
  const folder=dir+'/Poloflix/';
  for(const name of ['catalogue-tv.json','catalogue.json']){
   let raw;
   try{raw=await api('dl/'+encoded(folder+name),null,32000000)}
   catch(e){if(e.reason==='lecture')continue;throw e}
   doc=parse(raw);
   if(doc.format!==4||!Array.isArray(doc.videos)||!doc.videos.length||!privateIP(doc.freebox))throw error('format');
   root=folder;break;
  }
  if(doc)break;
 }
 if(!doc)throw error('disque');
 // Un catalogue ne peut référencer que des liens locaux de sa Freebox.
 refs.clear();
 function allow(key){if(typeof key==='string'&&picture.test(key))refs.add(key)}
 allow(doc.logo);
 for(const x of doc.videos){
  const u=urls.parse(x.url);
  if(u.protocol!=='http:'||u.hostname!==doc.freebox||u.auth)throw error('format');
  allow(x.art);allow(x.backdrop);(x.people||[]).forEach(p=>allow(p.photo));
 }
 delete doc.imageKeys;return doc;
}
async function image(name){
 if(!session||!root||!refs.has(name))throw error('lecture');
 const b=await api('dl/'+encoded(root+'Images/'+name),null,6000000);
 if(!(b[0]===255&&b[1]===216||b.slice(1,4).toString()==='PNG'||b.slice(8,12).toString()==='WEBP'))throw error('lecture');
 return b;
}
// Historiques (CSV) et fiches (JSON) du sous-dossier Netflix, à côté du catalogue. Rien d'autre n'est lisible.
async function history(){
 if(!session||!root)throw error('expire');
 const list=async path=>{const r=await api('fs/ls/'+encoded(path));if(!Array.isArray(r))throw error('lecture');return r};
 const plain=x=>x&&!x.link&&typeof x.name==='string'&&x.name[0]!=='.'&&!/[\/\0]/.test(x.name);
 const dir=(await list(root.slice(0,-1))).find(x=>plain(x)&&x.type==='dir'&&x.name.toLowerCase()==='netflix');
 if(!dir)return {fichiers:[]};
 const files=(await list(root+dir.name)).filter(x=>plain(x)&&x.type==='file'&&/\.(csv|json)$/i.test(x.name)).slice(0,12);
 const out=[];
 // La date de dépôt dans la Freebox, en secondes dans sa réponse, s'affiche dans les préférences du profil.
 for(const f of files)out.push({nom:f.name,date:f.modification>0?f.modification*1000:0,texte:(await api('dl/'+encoded(root+dir.name+'/'+f.name),null,3000000)).toString('utf8')});
 return {fichiers:out};
}
// Données des profils. Deux fichiers écrits à tour de rôle : une coupure pendant
// l’écriture laisse toujours la version précédente intacte.
const profileFolder='Profils',slots=['profils-a.json','profils-b.json'],profileMax=4000000;
const folderEntry=(list,name)=>list.find(x=>x&&x.type==='dir'&&!x.link&&x.name===name);
async function listing(path){
 const r=await api('fs/ls/'+encoded(path));
 // Un dossier vide n’a pas toujours de résultat.
 return Array.isArray(r)?r:[]
}
async function diskPlace(create,subfolder=profileFolder){
 if(!session)throw error('expire');
 const disks=[];
 for(const disk of await listing('/')){
  if(!disk||disk.type!=='dir'||disk.link||!disk.path)continue;
  const dir=Buffer.from(disk.path,'base64').toString('utf8');
  if(!/^\/[^/\0]+$/.test(dir)||/^\/\.{1,2}$/.test(dir))continue;
  let content;
  try{content=await listing(dir)}catch(e){if(e.reason==='lecture')continue;throw e}
  disks.push({dir,found:!!folderEntry(content,'Poloflix')})
 }
 const disk=disks.find(d=>d.found)||disks[0];
 if(!disk)throw error('disque');
 const home=disk.dir+'/Poloflix',folder=home+'/'+subfolder;
 const mkdir=(parent,dirname)=>api('fs/mkdir/',{parent:encoded(parent),dirname});
 if(!disk.found){if(!create||subfolder!==profileFolder)return {folder:'',found:false};await mkdir(disk.dir,'Poloflix')}
 if(!disk.found||!folderEntry(await listing(home),subfolder)){if(!create)return {folder:'',found:true};await mkdir(home,subfolder)}
 return {folder,found:true}
}
const validProfiles=doc=>!!doc&&doc.format===1&&Number.isSafeInteger(doc.n)&&doc.n>0&&Array.isArray(doc.users);
// Un fichier abîmé est ignoré si l’autre est lisible, ou s’il est seul : c’est alors une première
// écriture interrompue. Si les deux sont abîmés, ne rien remplacer.
async function readProfiles(folder){
 if(!folder)return null;
 const names=(await listing(folder)).filter(x=>x&&x.type==='file').map(x=>x.name);
 let best=null,damaged=0;
 for(const name of slots){
  if(names.indexOf(name)<0)continue;
  const raw=await api('dl/'+encoded(folder+'/'+name),null,profileMax);
  let doc=null;try{doc=JSON.parse(raw.toString('utf8'))}catch(e){}
  if(!validProfiles(doc))damaged++;
  else if(!best||doc.n>best.n)best=doc
 }
 if(!best&&damaged===2)throw error('profils');
 return best
}
async function writeProfiles(body){
 let doc;try{doc=JSON.parse(body.toString('utf8'))}catch(e){throw error('profils')}
 if(!validProfiles(doc))throw error('profils');
 const {folder}=await diskPlace(true),last=await readProfiles(folder);
 // Une autre application a écrit entre-temps : la page doit d’abord fusionner.
 if(doc.n!==(last?last.n:0)+1)throw error('conflit');
 const name=slots[doc.n%2];
 await upload(folder,name,body);
 const copy=await api('dl/'+encoded(folder+'/'+name),null,profileMax);
 if(!copy.equals(body))throw error('ecriture');
 return {ok:true}
}
// Une session ne peut lire et écrire que les noms TMDB annoncés, jamais un chemin libre.
// Le nettoyage ne concerne que nos fichiers ordinaires et une liste complète et non vide.
const releaseName=/^polo-v1-w(?:342|1280)-[\w-]{1,120}\.(?:jpg|png)$/;
let releaseCache=null;
async function openCache(body){
 releaseCache=null;
 const {names,complete}=parse(body);
 if(!Array.isArray(names)||!names.length||names.length>120||names.some(n=>typeof n!=='string'||!releaseName.test(n)))throw error('format');
 const {folder}=await diskPlace(true,'Cache-Nouveautes');
 if(!folder)throw error('disque');
 const allowed=new Set(names),present=new Set(),obsolete=[];
 for(const item of await listing(folder)){
  if(!item||typeof item.name!=='string'||!releaseName.test(item.name))continue;
  if(item.link||item.type!=='file'){allowed.delete(item.name);continue}
  if(allowed.has(item.name))present.add(item.name);
  else obsolete.push(encoded(folder+'/'+item.name))
 }
 if(complete===true&&obsolete.length)await api('fs/rm/',{files:obsolete}).catch(()=>{});
 releaseCache={folder,allowed,present};
 return {names:Array.from(present)}
}
function imageType(data){
 // Une écriture interrompue peut aussi laisser un fichier avec un en-tête valide.
 if(data.length<24)throw error('format');
 if(data[0]===255&&data[1]===216&&data[2]===255&&data.readUInt16BE(data.length-2)===0xffd9)return 'jpeg';
 if(data.slice(0,8).toString('hex')==='89504e470d0a1a0a'&&data.slice(-8,-4).toString()==='IEND')return 'png';
 if(data.slice(0,4).toString()==='RIFF'&&data.slice(8,12).toString()==='WEBP'&&data.readUInt32LE(4)===data.length-8)return 'webp';
 throw error('format')
}
async function cachedPicture(name,body){
 const cache=releaseCache;
 if(!session||!cache||!cache.allowed.has(name))throw error('lecture');
 if(body){
  const data=await body;
  if(cache!==releaseCache)throw error('expire');
  imageType(data);
  await upload(cache.folder,name,data);
  cache.present.add(name);
  return {ok:true}
 }
 if(!cache.present.has(name))throw error('lecture');
 return api('dl/'+encoded(cache.folder+'/'+name),null,3000000)
}
// Envoi d’un fichier par le WebSocket de Freebox OS, seule méthode maintenue depuis l’API 4.
function frame(op,data){
 const n=data.length,head=Buffer.alloc(n<126?2:n<65536?4:10),mask=crypto.randomBytes(4),out=Buffer.from(data);
 head[0]=128|op;
 if(n<126)head[1]=128|n;
 else if(n<65536){head[1]=254;head.writeUInt16BE(n,2)}
 else{head[1]=255;head.writeUInt32BE(0,2);head.writeUInt32BE(n,6)}
 for(let i=0;i<n;i++)out[i]^=mask[i&3];
 return Buffer.concat([head,mask,out])
}
function upload(folder,name,data){
 return new Promise((ok,fail)=>{
  let socket=null,step='debut',buffer=Buffer.alloc(0),text=[],done=false;
  const key=crypto.randomBytes(16).toString('base64');
  const alarm=setTimeout(()=>end(error('delai')),20000);
  function end(err){
   if(done)return;
   done=true;clearTimeout(alarm);
   if(socket)socket.destroy();else req.abort();
   if(err)fail(err);else ok()
  }
  const send=(op,value)=>{if(!done)socket.write(frame(op,value))};
  const say=value=>send(1,Buffer.from(JSON.stringify(value)));
  function message(raw){
   let m;try{m=JSON.parse(raw.toString('utf8'))}catch(e){end(error('ecriture'));return}
   if(!m.success){
    const code=m.error_code;
    end(error(['auth_required','invalid_token'].indexOf(code)>=0?'expire':['access_denied','insufficient_rights'].indexOf(code)>=0?'droits':'ecriture'));return
   }
   const result=m.result||{};
   if(step==='debut'){
    step='envoi';
    for(let i=0;i<data.length;i+=65536)send(2,data.slice(i,i+65536))
   }else if(step==='envoi'){
    if(result.total_len>=data.length){step='fin';say({request_id:2,action:'upload_finalize'})}
   }else if(result.complete)end()
  }
  function receive(part){
   buffer=Buffer.concat([buffer,part]);
   while(!done&&buffer.length>=2){
    const op=buffer[0]&15,last=buffer[0]&128;let n=buffer[1]&127,at=2;
    if(n===126){if(buffer.length<4)return;n=buffer.readUInt16BE(2);at=4}
    else if(n===127){if(buffer.length<10)return;if(buffer.readUInt32BE(2)){end(error('ecriture'));return}n=buffer.readUInt32BE(6);at=10}
    if(n>1000000||buffer[1]&128){end(error('ecriture'));return}
    if(buffer.length<at+n)return;
    const value=buffer.slice(at,at+n);buffer=buffer.slice(at+n);
    if(op===8)end(error('ecriture'));
    else if(op===9)send(10,value);
    else if(op<=2){text.push(value);if(last){const all=Buffer.concat(text);text=[];message(all)}}
   }
  }
  const req=http.request({host:box,port:80,path:prefix+'ws/upload',method:'GET',headers:{Host:'mafreebox.freebox.fr',Connection:'Upgrade',Upgrade:'websocket',
   'Sec-WebSocket-Version':'13','Sec-WebSocket-Key':key,'X-Fbx-App-Auth':session}});
  req.on('error',()=>end(error('reseau')));
  req.on('response',res=>{res.resume();end(error(res.statusCode===403?'droits':'ecriture'))});
  req.on('upgrade',(res,s,head)=>{
   socket=s;
   s.on('error',()=>end(error('reseau')));s.on('close',()=>end(error('reseau')));
   if(done){s.destroy();return}
   const proof=crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
   if(res.headers['sec-websocket-accept']!==proof){end(error('ecriture'));return}
   s.on('data',receive);
   say({request_id:1,action:'upload_start',size:data.length,dirname:encoded(folder),filename:name,force:'overwrite'});
   if(head&&head.length)receive(head)
  });
  req.end()
 })
}
function received(req,max=profileMax){
 return new Promise((ok,fail)=>{
  const parts=[];let size=0;
  req.on('data',part=>{size+=part.length;if(size<=max)parts.push(part)});
  req.on('aborted',()=>fail(error('reseau')));req.on('error',()=>fail(error('reseau')));
  req.on('end',()=>size>max?fail(error('volume')):ok(Buffer.concat(parts)))
 })
}
function xmlField(xml,tag){
 const m=xml.match(new RegExp('<(?:[\\w.-]+:)?'+tag+'(?:\\s[^>]*)?>([^<]*)<\\/','i'));
 return m?m[1].trim().replace(/&amp;/g,'&'):'';
}
// Lit la description d’un appareil et y cherche la liste des dossiers.
async function describe(u,named){
 const r=await read({host:u.hostname,port:u.port||80,path:u.path},null,1000000,4000);
 const desc=r.data.toString();
 if(r.status!==200||(named&&!/freebox/i.test(desc)))throw error('upnp');
 const services=desc.match(/<(?:[\w.-]+:)?service\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?service>/ig)||[];
 for(const service of services){
  const urn=xmlField(service,'serviceType'),url=xmlField(service,'controlURL');
  if(!/^urn:schemas-upnp-org:service:ContentDirectory:\d+$/.test(urn)||!url)continue;
  const target=urls.parse(urls.resolve(xmlField(desc,'URLBase')||u.href,url));
  if(target.protocol!=='http:'||target.hostname!==u.hostname||target.auth)continue;
  return {host:u.hostname,port:target.port||80,path:target.path,urn};
 }
 throw error('upnp');
}
// « hints » : adresses connues de la page, avec le port des vidéos du catalogue. Beaucoup de
// réseaux perdent les annonces ; la Freebox publie sa description sur le port 52424.
async function mediaServer(hints){
 control=null;
 const known=new Set([box].concat(hints.map(h=>h.split(':')[0]),await Promise.all([lookup(),gateway('WIFI_NETWORK'),gateway('ETHERNET_NETWORK')])).filter(privateIP));
 const places=new Set(hints.filter(h=>h.indexOf(':')>0));
 known.forEach(ip=>places.add(ip+':52424'));
 const direct=Array.from(places).map(p=>describe(urls.parse('http://'+p+'/device.xml')));
 try{control=await first(direct.concat(discover(known)))}
 catch(e){
  // Freebox présente mais serveur multimédia muet : le conseil n’est pas le même.
  await first(Array.from(known).map(identify));
  throw error('mediacoupe');
 }
 return {ip:control.host};
}
async function browse(id,start){
 if(!control||!id||id.length>1024||/[\x00-\x1f]/.test(id)||!Number.isInteger(start)||start<0||start>100000)throw error('upnp');
 const oid=id.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const {host,port,path,urn}=control;
 const msg='<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:Browse xmlns:u="'+urn+'"><ObjectID>'+oid+'</ObjectID><BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>*</Filter><StartingIndex>'+start+'</StartingIndex><RequestedCount>128</RequestedCount><SortCriteria></SortCriteria></u:Browse></s:Body></s:Envelope>';
 const res=await read({host,port,path,method:'POST',headers:{'Content-Type':'text/xml; charset="utf-8"',SOAPAction:'"'+urn+'#Browse"','Content-Length':Buffer.byteLength(msg)}},msg,12000000,22000);
 if(res.status!==200)throw error('dossier');
 return {xml:res.data.toString()};
}
async function route(path,body){
 if(path==='/etat')return {version:'0.9.4'};
 if(path==='/autoriser')return pair(false,'');
 const addr=path.match(/^\/autoriser\/(auto|manuel)\/([0-9.]{7,15})$/);
 if(addr){if(!privateIP(addr[2]))throw error('adresse');return pair(addr[1]==='manuel',addr[2])}
 const back=path.match(/^\/reprendre\/([0-9.]{7,15})$/);
 if(back){if(!privateIP(back[1]))throw error('adresse');return resume(back[1])}
 if(path==='/profils'){const p=await diskPlace(false);return {donnees:await readProfiles(p.folder),disque:p.found}}
 if(path==='/nouveautes')return openCache(await body);
 if(path==='/profils/ecrire')return writeProfiles(await body);
 if(path==='/attendre')return poll();
 if(path==='/catalogue')return catalogue();
 if(path==='/historique')return history();
 if(path==='/fermer'){if(root)token='';close();return {ok:true}}
 // Après une synchronisation, la page garde seule l’autorisation.
 if(path==='/quitter'){forget();return {ok:true}}
 const saved=path.match(/^\/jeton\/([^\/]{1,1024})$/);
 if(saved){kept=decodeURIComponent(saved[1]);return {ok:true}}
 const near=path.match(/^\/serveur(?:\/([0-9.:,]{7,120}))?$/);
 if(near)return mediaServer((near[1]||'').split(',').filter(h=>/^[0-9.]+(:\d{1,5})?$/.test(h)&&privateIP(h.split(':')[0])).slice(0,5));
 const m=path.match(/^\/dossier\/(\d{1,6})\/([^/]+)$/);
 if(m)return browse(decodeURIComponent(m[2]),Number(m[1]));
 throw error('inconnu');
}
const service=http.createServer(async(req,res)=>{
 if(req.headers.host!=='127.0.0.1:'+port||(embedded?!acceptLocal(req):req.headers.origin!==origin)){res.writeHead(403);res.end();return}
 res.setHeader('Access-Control-Allow-Origin',embedded?req.headers.origin||'null':origin);
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST'||req.url.length>4096){res.writeHead(405);res.end();return}
 const cache=req.url.match(/^\/nouveautes\/(lire|ecrire)\/([^/]+)$/);
 const writing=cache&&cache[1]==='ecrire';
 let body=null;
 if(req.url==='/profils/ecrire'||req.url==='/nouveautes'||writing){
  body=received(req,writing?3000000:req.url==='/nouveautes'?20000:profileMax);body.catch(()=>{})
 }else req.resume();
 const name=req.url.slice(7),art=req.url.indexOf('/image/')===0&&picture.test(name);
 const exclusive=!art&&!cache&&req.url!=='/etat';
 if(exclusive&&lock){res.writeHead(409);res.end('{"erreur":"occupe"}');return}
 if(exclusive)lock=true;
 touch();
 try{
  if(art||cache&&!writing){
   const b=art?await image(name):await cachedPicture(cache[2]);
   res.setHeader('Content-Type','image/'+(art?(name.endsWith('.jpg')?'jpeg':name.split('.')[1]):imageType(b)));
   res.end(b);
  }else{
   const value=writing?await cachedPicture(cache[2],body):await route(req.url,body);
   res.setHeader('Content-Type','application/json; charset=utf-8');
   res.end(JSON.stringify(value));
  }
 }catch(e){
  res.writeHead(400,{'Content-Type':'application/json'});
  res.end(JSON.stringify({erreur:e.reason||'reseau'}));
 }finally{if(exclusive)lock=false}
});
service.on('error',()=>forget());
service.listen(port,'127.0.0.1');
})();
