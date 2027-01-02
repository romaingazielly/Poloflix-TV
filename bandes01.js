// Service Poloflix : la bande-annonce d'un film en fichier, prise chez AlloCiné avec son accord puis gardée un temps
// sur le disque de la Freebox, dans Poloflix/Cache-Bandes-annonces.
// Le fichier est téléchargé une fois. La TV le lit pendant qu'il arrive, puis il est copié sur le disque : la lecture
// suivante n'utilise plus Internet. Une seule vidéo est en mémoire à la fois, et elle est libérée après la lecture.
'use strict';
(function(){
const http=require('http'),https=require('https'),crypto=require('crypto'),urls=require('url');
const origin='http://127.0.0.1:8081',port=18562,prefix='/api/v4/';
const folderName='Cache-Bandes-annonces',keepDays=30,keepFiles=40,keepBytes=1500000000,maxBytes=60000000;
const site='https://www.allocine.fr',versionNames={'VF':'vf','VO STFR':'vost','VOSTFR':'vost','VO':'vo'};
// Le nom porte le film, la version, la vidéo et sa taille : un fichier coupé pendant sa copie se reconnaît.
const fileName=/^polo-v1-(\d{1,12})-(vf|vost|vo)-(\d{1,12})-(\d{1,9})\.mp4$/;
const browser={'User-Agent':'Mozilla/5.0 (compatible)','Accept-Language':'fr'};
let box='',token='',session='',folder='',current=null,turn=0,release=null;
const lists=new Map();
function error(code){const e=new Error(code);e.reason=code;return e}
function privateIP(ip){
 if(typeof ip!=='string')return false;
 const n=ip.split('.');
 return n.length===4&&n.every(x=>/^(0|[1-9]\d{0,2})$/.test(x)&&+x<=255)&&(+n[0]===10||(+n[0]===192&&+n[1]===168)||(+n[0]===172&&+n[1]>=16&&+n[1]<=31));
}
// Ouvre une réponse sans lire son contenu. L'attente porte sur le silence, pas sur la durée totale.
function open(client,options,body,silence){
 return new Promise((ok,fail)=>{
  const req=client.request(options,res=>{res.on('error',()=>{});ok({req,res})});
  req.setTimeout(silence||12000,()=>req.abort());
  req.on('error',()=>fail(error('reseau')));
  req.end(body)
 })
}
function collect(res,max){
 return new Promise((ok,fail)=>{
  const parts=[];let size=0;
  res.on('data',part=>{size+=part.length;if(size>max){fail(error('volume'));res.destroy();return}parts.push(part)});
  res.on('aborted',()=>fail(error('reseau')));
  res.on('end',()=>ok(Buffer.concat(parts)))
 })
}

// ——— Freebox ———
async function api(path,body,again){
 const data=body?JSON.stringify(body):null,headers={Host:'mafreebox.freebox.fr'};
 if(data){headers['Content-Type']='application/json';headers['Content-Length']=Buffer.byteLength(data)}
 if(session)headers['X-Fbx-App-Auth']=session;
 const {res}=await open(http,{host:box,port:80,path:prefix+path,method:data?'POST':'GET',headers},data);
 let doc;try{doc=JSON.parse((await collect(res,6000000)).toString('utf8'))}catch(e){throw error('lecture')}
 if(doc.success)return doc.result;
 // Une session périmée est rouverte une fois, avec l'autorisation gardée par Poloflix. Rien ne s'affiche sur le boîtier.
 if(doc.error_code==='auth_required'&&session&&!again){session='';await login();return api(path,body,true)}
 throw error(['auth_required','invalid_token'].indexOf(doc.error_code)>=0?'expire':'lecture')
}
async function login(){
 if(session)return;
 if(!token||!privateIP(box))throw error('expire');
 const c=await api('login/'),password=crypto.createHmac('sha1',token).update(c.challenge).digest('hex');
 const s=await api('login/session/',{app_id:'fr.poloflix.tv',app_version:'0.9.1',password},true);
 if(!s.session_token)throw error('expire');
 session=s.session_token
}
const encoded=path=>Buffer.from(path,'utf8').toString('base64');
const listing=async path=>{const r=await api('fs/ls/'+encoded(path));return Array.isArray(r)?r:[]};
const child=(list,name)=>list.some(x=>x&&x.type==='dir'&&!x.link&&x.name===name);
// Seulement à côté d'un dossier Poloflix existant. Le dossier du cache est créé à la première copie.
async function place(create){
 await login();
 if(folder)return folder;
 for(const disk of await listing('/')){
  if(!disk||disk.type!=='dir'||disk.link||!disk.path)continue;
  const dir=Buffer.from(disk.path,'base64').toString('utf8');
  if(!/^\/[^/\0]+$/.test(dir)||/^\/\.{1,2}$/.test(dir))continue;
  let content;try{content=await listing(dir)}catch(e){if(e.reason==='lecture')continue;throw e}
  if(!child(content,'Poloflix'))continue;
  const home=dir+'/Poloflix';
  if(!child(await listing(home),folderName)){
   if(!create)return '';
   await api('fs/mkdir/',{parent:encoded(home),dirname:folderName})
  }
  return folder=home+'/'+folderName
 }
 return ''
}
// Les vidéos entières du cache. Tout autre fichier est ignoré, et jamais effacé.
async function kept(){
 const dir=await place(false),files=[];
 if(!dir)return files;
 let list;try{list=await listing(dir)}catch(e){folder='';throw e}
 for(const x of list){
  const m=x&&x.type==='file'&&!x.link&&fileName.exec(x.name||'');
  if(m)files.push({name:x.name,film:m[1],version:m[2],media:m[3],size:+m[4],whole:x.size===undefined||+x.size===+m[4],date:+x.modification||0})
 }
 return files
}
// Le cache est temporaire : trente jours, quarante vidéos et 1,5 Go au plus. Les plus anciennes partent d'abord.
async function tidy(room){
 const files=(await kept()).sort((a,b)=>b.date-a.date),old=Date.now()/1000-keepDays*86400,gone=[];
 let count=0,bytes=room;
 for(const f of files){
  if(f.whole&&(!f.date||f.date>old)&&count+1<keepFiles&&bytes+f.size<=keepBytes){count++;bytes+=f.size}
  else gone.push(encoded(folder+'/'+f.name))
 }
 if(gone.length)await api('fs/rm/',{files:gone})
}
function frame(op,data){
 const n=data.length,head=Buffer.alloc(n<126?2:n<65536?4:10),mask=crypto.randomBytes(4),out=Buffer.from(data);
 head[0]=128|op;
 if(n<126)head[1]=128|n;
 else if(n<65536){head[1]=254;head.writeUInt16BE(n,2)}
 else{head[1]=255;head.writeUInt32BE(0,2);head.writeUInt32BE(n,6)}
 for(let i=0;i<n;i++)out[i]^=mask[i&3];
 return Buffer.concat([head,mask,out])
}
// Envoi par le WebSocket de Freebox OS, morceau par morceau : la TV ne prépare jamais toute la vidéo d'un coup.
function upload(dir,name,data){
 return new Promise((ok,fail)=>{
  let socket=null,step='debut',buffer=Buffer.alloc(0),text=[],done=false,alarm,at=0;
  const key=crypto.randomBytes(16).toString('base64');
  const end=err=>{
   if(done)return;
   done=true;clearTimeout(alarm);
   if(socket)socket.destroy();else req.abort();
   if(err)fail(err);else ok()
  };
  const alive=()=>{clearTimeout(alarm);alarm=setTimeout(()=>end(error('delai')),30000)};
  const say=value=>socket.write(frame(1,Buffer.from(JSON.stringify(value))));
  function more(){
   if(done||step!=='envoi'||at>=data.length)return;
   alive();
   const part=data.slice(at,at+65536);at+=part.length;
   if(socket.write(frame(2,part)))setImmediate(more);else socket.once('drain',more)
  }
  function message(raw){
   let m;try{m=JSON.parse(raw.toString('utf8'))}catch(e){end(error('ecriture'));return}
   if(!m.success){end(error('ecriture'));return}
   alive();
   const result=m.result||{};
   if(step==='debut'){step='envoi';more()}
   else if(step==='envoi'){if(result.total_len>=data.length){step='fin';say({request_id:2,action:'upload_finalize'})}}
   else if(result.complete)end()
  }
  function receive(part){
   buffer=Buffer.concat([buffer,part]);
   while(!done&&buffer.length>=2){
    const op=buffer[0]&15,last=buffer[0]&128;let n=buffer[1]&127,i=2;
    if(n===126){if(buffer.length<4)return;n=buffer.readUInt16BE(2);i=4}
    if(n===127||buffer[1]&128){end(error('ecriture'));return}
    if(buffer.length<i+n)return;
    const value=buffer.slice(i,i+n);buffer=buffer.slice(i+n);
    if(op===8)end(error('ecriture'));
    else if(op===9)socket.write(frame(10,value));
    else if(op<=2){text.push(value);if(last){const all=Buffer.concat(text);text=[];message(all)}}
   }
  }
  const req=http.request({host:box,port:80,path:prefix+'ws/upload',method:'GET',headers:{Host:'mafreebox.freebox.fr',Connection:'Upgrade',Upgrade:'websocket',
   'Sec-WebSocket-Version':'13','Sec-WebSocket-Key':key,'X-Fbx-App-Auth':session}});
  alive();
  req.on('error',()=>end(error('reseau')));
  req.on('response',res=>{res.resume();end(error('ecriture'))});
  req.on('upgrade',(res,s,head)=>{
   socket=s;
   s.on('error',()=>end(error('reseau')));s.on('close',()=>end(error('reseau')));
   if(done){s.destroy();return}
   s.on('data',receive);
   say({request_id:1,action:'upload_start',size:data.length,dirname:encoded(dir),filename:name,force:'overwrite'});
   if(head&&head.length)receive(head)
  });
  req.end()
 })
}

// ——— AlloCiné ———
// Seules les pages d'AlloCiné et son serveur de vidéos sont joints, et rien d'autre que le numéro du film n'est envoyé.
const allowed=u=>u.protocol==='https:'&&!u.auth&&!u.port&&(u.hostname==='www.allocine.fr'||/^[\w.-]+\.acsta\.net$/.test(u.hostname||''));
async function web(address,hops){
 const u=urls.parse(address);
 if(!allowed(u))throw error('adresse');
 const answer=await open(https,{host:u.hostname,port:443,path:u.path,method:'GET',headers:browser},null,15000),res=answer.res;
 if([301,302,307,308].indexOf(res.statusCode)>=0&&res.headers.location&&(hops||0)<3){
  res.resume();return web(urls.resolve(address,res.headers.location),(hops||0)+1)
 }
 if(res.statusCode!==200){answer.req.abort();throw error(res.statusCode===404?'absente':'site')}
 return answer
}
const page=async address=>(await collect((await web(address)).res,3000000)).toString('utf8');
const plain=s=>s.replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').trim();
// Les bandes-annonces du film, puis ses teasers. Ni extrait, ni interview, ni vidéo d'un autre film.
async function videosOf(film){
 const known=lists.get(film);
 if(known&&Date.now()-known.stamp<43200000)return known.list;
 const html=await page(site+'/videos/fichefilm-'+film+'/toutes/'),find=new RegExp('cmedia=(\\d{1,12})&(?:amp;)?cfilm='+film+'\\.html[^>]*>\\s*([^<]{3,200})','g');
 const list=[],seen=new Set();
 for(let m;(m=find.exec(html));){
  const label=plain(m[2]),version=/(?:^|\s)(VF|VO ?STFR|VO)$/.exec(label),kind=/\b(bande-annonce|teaser)\b/i.exec(label);
  if(!version||!kind||seen.has(m[1]))continue;
  seen.add(m[1]);list.push({media:m[1],version:versionNames[version[1]],teaser:/teaser/i.test(kind[1])})
 }
 lists.set(film,{stamp:Date.now(),list});
 return list
}
// La version voulue d'abord, et une bande-annonce avant un teaser dans la même version.
function choose(list,versions){
 const rank=x=>versions.indexOf(x.version)*2+(x.teaser?1:0);
 return list.filter(x=>versions.indexOf(x.version)>=0).map((x,i)=>({x,i})).sort((a,b)=>rank(a.x)-rank(b.x)||a.i-b.i).map(o=>o.x)[0]
}
// La vidéo en 720p, ou sa version plus légère quand elle dépasse la limite.
async function videoFile(film,media){
 const html=await page(site+'/video/player_gen_cmedia='+media+'&cfilm='+film+'.html'),m=/"contentUrl"\s*:\s*"([^"]{10,400})"/.exec(html);
 if(!m)throw error('absente');
 const address=plain(m[1].replace(/\\\//g,'/'));
 for(const a of new Set([address,address.replace('_hd_','_sd_')])){
  const answer=await web(a),size=Number(answer.res.headers['content-length']);
  if(/^video\/mp4/.test(answer.res.headers['content-type']||'')&&size>0&&size<=maxBytes)return {answer,size};
  answer.req.abort()
 }
 throw error('volume')
}

// ——— La vidéo en mémoire ———
function wake(v){const list=v.waiting;v.waiting=[];list.forEach(f=>f())}
function drop(v){
 if(!v||v.failed)return;
 v.failed=true;if(!v.done)v.req.abort();
 wake(v);if(current===v)current=null
}
function start(name,size,answer,fromDisk){
 const v={name,size,data:Buffer.alloc(size),got:0,done:false,failed:false,saving:false,readers:0,waiting:[],req:answer.req,fromDisk};
 const stop=()=>{if(!v.done)drop(v)};
 answer.res.on('data',part=>{
  if(v.failed)return;
  if(v.got+part.length>size){stop();return}
  part.copy(v.data,v.got);v.got+=part.length;
  if(v.got===size){v.done=true;if(!fromDisk)save(v)}
  wake(v)
 });
 answer.res.on('aborted',stop);answer.res.on('close',stop);answer.res.on('end',stop);
 return v
}
async function save(v){
 v.saving=true;
 try{
  const dir=await place(true);
  if(dir){await tidy(v.size);await upload(dir,v.name,v.data)}
 }catch(e){folder=''}
 v.saving=false;rest()
}
// Sans lecteur depuis une minute, la mémoire est rendue. Le disque prend le relais.
function rest(){
 clearTimeout(release);
 release=setTimeout(()=>{if(current&&!current.readers&&!current.saving&&current.done)current=null},60000);
 if(release.unref)release.unref()
}
async function fromDisk(name){
 const dir=await place(false);
 if(!dir)throw error('absente');
 const answer=await open(http,{host:box,port:80,path:prefix+'dl/'+encoded(dir+'/'+name),method:'GET',headers:{Host:'mafreebox.freebox.fr','X-Fbx-App-Auth':session}},null,15000);
 const size=Number(fileName.exec(name)[4]),length=Number(answer.res.headers['content-length']);
 if(answer.res.statusCode!==200||size>maxBytes||length&&length!==size){answer.req.abort();throw error('lecture')}
 return start(name,size,answer,true)
}
const info=v=>({nom:v.name,disque:v.fromDisk});
// Une demande plus récente abandonne la précédente : seul compte le film à l'écran.
async function film(body){
 let q;try{q=JSON.parse(body.toString('utf8'))}catch(e){throw error('format')}
 if(!q||!/^\d{1,12}$/.test(q.allocine)||!Array.isArray(q.versions)||!q.versions.length||q.versions.some(x=>['vf','vost','vo'].indexOf(x)<0))throw error('format');
 const mine=++turn,late=()=>{if(mine!==turn)throw error('remplacee')};
 if(typeof q.jeton==='string'&&q.jeton.length<1025&&privateIP(q.ip)&&(q.jeton!==token||q.ip!==box)){token=q.jeton;box=q.ip;session='';folder=''}
 const is=(name,version)=>{const m=fileName.exec(name);return m[1]===q.allocine&&(!version||m[2]===version)};
 if(current&&!current.failed&&is(current.name,q.versions[0]))return info(current);
 // Sans accès au disque, la vidéo se lit quand même.
 const files=(await kept().catch(()=>[])).filter(f=>f.whole&&f.film===q.allocine);late();
 const best=choose(files,q.versions);
 let wanted=best&&best.version===q.versions[0]?best:null,answer=null,failure=null;
 if(!wanted)try{
  const pick=choose(await videosOf(q.allocine),q.versions);late();
  if(!pick)throw error('absente');
  if(current&&!current.failed&&fileName.exec(current.name)[3]===pick.media)return info(current);
  wanted=files.find(f=>f.media===pick.media);
  if(!wanted){
   drop(current);
   answer=await videoFile(q.allocine,pick.media);
   if(mine!==turn){answer.answer.req.abort();late()}
   return info(current=start('polo-v1-'+q.allocine+'-'+pick.version+'-'+pick.media+'-'+answer.size+'.mp4',answer.size,answer.answer,false))
  }
 }catch(e){if(mine!==turn)throw e;failure=e;wanted=best}
 if(!wanted)throw failure;
 if(current&&!current.failed&&current.name===wanted.name)return info(current);
 drop(current);
 const v=await fromDisk(wanted.name);
 if(mine!==turn){drop(v);late()}
 return info(current=v)
}
// Le lecteur est fermé. Un téléchargement à peine commencé est abandonné, sinon il se termine pour la prochaine fois.
function leave(name){
 if(current&&current.name===name&&!current.done&&current.got<current.size/2)drop(current);
 rest();return {ok:true}
}

// ——— Lecture par la balise vidéo de la page, avec ses demandes partielles ———
async function play(req,res,name){
 let v=current&&current.name===name&&!current.failed?current:null;
 if(!v){
  // La mémoire a été rendue pendant une longue pause : reprendre sur le disque.
  const mine=turn;
  v=await fromDisk(name);
  if(mine!==turn||current&&!current.failed&&current.name!==name){drop(v);throw error('remplacee')}
  if(current&&!current.failed){drop(v);v=current}else current=v
 }
 const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||''),size=v.size;
 let at=0,end=size-1;
 if(m&&(m[1]||m[2])){
  if(m[1]){at=+m[1];if(m[2])end=Math.min(end,+m[2])}else at=Math.max(0,size-m[2]);
  if(at>end){res.writeHead(416,{'Content-Range':'bytes */'+size});res.end();return}
  res.statusCode=206;res.setHeader('Content-Range','bytes '+at+'-'+end+'/'+size)
 }
 res.setHeader('Content-Type','video/mp4');res.setHeader('Accept-Ranges','bytes');res.setHeader('Content-Length',end-at+1);
 if(req.method==='HEAD'){res.end();return}
 v.readers++;clearTimeout(release);
 let over=false;
 res.on('close',()=>{if(!over){over=true;v.readers--;rest()}});
 res.on('finish',()=>{if(!over){over=true;v.readers--;rest()}});
 (function pump(){
  while(!over){
   if(at>end){res.end();return}
   if(at>=v.got){if(v.failed){res.destroy();return}v.waiting.push(pump);return}
   const part=v.data.slice(at,Math.min(v.got,end+1,at+65536));at+=part.length;
   if(!res.write(part)){res.once('drain',pump);return}
  }
 })()
}
const service=http.createServer((req,res)=>{
 if(req.headers.host!=='127.0.0.1:'+port){req.resume();res.writeHead(403);res.end();return}
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 // Une balise vidéo n'envoie pas d'origine. Elle ne lit qu'un fichier du cache, par son nom exact.
 const read=/^\/lire\/([\w.-]{1,90})$/.exec(req.url);
 if(read&&['GET','HEAD'].indexOf(req.method)>=0&&fileName.test(read[1])&&[undefined,origin].indexOf(req.headers.origin)>=0){
  req.resume();play(req,res,read[1]).catch(()=>{if(!res.headersSent)res.writeHead(404);res.end()});return
 }
 if(req.headers.origin!==origin){req.resume();res.writeHead(403);res.end();return}
 res.setHeader('Access-Control-Allow-Origin',origin);
 if(req.method!=='POST'||req.url.length>200){req.resume();res.writeHead(405);res.end();return}
 const quit=/^\/arreter\/([\w.-]{1,90})$/.exec(req.url);
 collect(req,5000).then(body=>req.url==='/etat'?{version:'0.1'}:req.url==='/film'?film(body):quit?leave(quit[1]):Promise.reject(error('inconnu')))
  .then(value=>[200,value],e=>[400,{erreur:e.reason||'reseau'}])
  .then(a=>{res.writeHead(a[0],{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(a[1]))})
});
service.on('error',()=>{});
service.listen(port,'127.0.0.1');
})();
