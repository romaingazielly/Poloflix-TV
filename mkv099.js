// Service local TizenBrew. Aucun fichier créé sur le disque de la Freebox.
'use strict';
(function(){
const http=require('http'),url=require('url'),crypto=require('crypto');
const embedded=typeof acceptLocal==='function';
const host='127.0.0.1',port=embedded?18554:18552,origin='http://127.0.0.1:8081';
// Sans nouvelle de la Freebox pendant ce délai, la lecture est reprise sur une autre connexion.
const idle=Number(process.env.POLOFLIX_DELAI)||25000;
const magic=Buffer.from([31,67,182,117]),limit=1024*1024;
let active=null,opening=false;

// Lecture EBML. Les positions et tailles sont exprimées en octets.
function vint(b,i,id){
 if(!b[i])return null;
 let mask=128,n=1;
 while(!(b[i]&mask)){n++;mask>>=1}
 if(i+n>b.length||id&&n>4)return null;
 let v=id?b[i]:b[i]&(mask-1);
 for(let j=1;j<n;j++)v=256*v+b[i+j];
 return {v,n}
}
function tag(b,i){
 const id=vint(b,i,true);if(!id)return null;
 const size=vint(b,i+id.n);if(!size)return null;
 const at=i+id.n+size.n;
 return {id:id.v,start:i,at,end:at+size.v}
}
function fields(b,node){
 const out=[];
 for(let i=node.at;i<node.end&&out.length<2048;){
  const child=tag(b,i);
  if(!child||child.end>node.end||child.end>b.length)break;
  out.push(child);i=child.end
 }
 return out
}
function num(b,x){
 if(!x||x.end-x.at>8)return 0;
 let n=0;for(let i=x.at;i<x.end;i++)n=n*256+b[i];return n
}
function str(b,x){
 return x?b.slice(x.at,Math.min(x.end,x.at+192)).toString('utf8').replace(/\0/g,'').trim():''
}
function metadata(b){
 const head=tag(b,0);
 if(!head||head.id!==0x1a45dfa3)throw Error('format');
 let i=head.end,tracks,scale=1000000;
 for(let j=0;j<128&&i<b.length;j++){
  const t=tag(b,i);if(!t)break;
  if(t.id===0x18538067){i=t.at;continue}
  if(t.end>b.length||t.id===0x1f43b675)break;
  if(t.id===0x1549a966)scale=num(b,fields(b,t).find(f=>f.id===0x2ad7b1))||scale;
  if(t.id===0x1654ae6b)tracks=t;
  i=t.end
 }
 if(!tracks)throw Error('entete');
 const audio=[],subs=[],items=fields(b,tracks);
 let images=0;
 for(const entry of items){
  if(entry.id!==0xae)continue;
  const list=fields(b,entry),get=id=>list.find(x=>x.id===id);
  const number=num(b,get(0xd7)),kind=num(b,get(0x83)),codec=str(b,get(0x86));
  if(!number||number>65535||get(0x6d80))continue;
  const t={number,codec,lang:str(b,get(0x22b59d))||str(b,get(0x22b59c)),name:str(b,get(0x536e)),
   forced:!!num(b,get(0x55aa)),main:!get(0x88)||!!num(b,get(0x88)),offset:entry.start};
  if(kind===2)audio.push(t);
  if(kind===17){
   if(/^S_TEXT\/(UTF8|ASS|SSA|WEBVTT)$|^D_WEBVTT\/(SUBTITLES|CAPTIONS)$/.test(codec))subs.push(t);
   else images++
  }
 }
 if(!audio.length&&!subs.length)throw Error('pistes');
 return {audio,subs,scale:scale/1000000,images,tracks,header:Buffer.from(b.slice(0,tracks.end))}
}
function cue(m,cluster,b,node,duration){
 const track=vint(b,node.at);if(!track)return;
 const sub=m.byId.get(track.v);if(!sub)return;
 const i=node.at+track.n;
 if(i+3>=node.end||(b[i+2]&6))return;
 const start=Math.round((cluster+b.readInt16BE(i))*m.scale);
 let text=b.slice(i+3,node.end).toString('utf8');
 if(/\/(ASS|SSA)$/.test(sub.codec))text=text.split(',').slice(8).join(',');
 if(/^D_WEBVTT/.test(sub.codec))text=text.split('\n').slice(2).join('\n');
 if(!text.trim()||text.length>8192||start<0)return;
 const end=start+Math.min(300000,Math.max(1,Math.round(duration*m.scale)||4000));
 const key=track.v+'-'+start;
 m.lines.set(key,[track.v,start,end,text]);
 if(m.lines.size>4000)m.lines.delete(m.lines.keys().next().value)
}
// Suivre les blocs pendant la lecture. Ne garder que les textes et les en-têtes
// incomplets. Une nouvelle requête Range reprend au prochain groupe de blocs.
function extract(m){
 let carry=Buffer.alloc(0),skip=0,cluster=null,search=true;
 return function(chunk){
  if(!m.subs.length)return;
  if(skip>=chunk.length){skip-=chunk.length;return}
  let b=chunk.slice(skip);skip=0;
  if(carry.length)b=Buffer.concat([carry,b]);
  carry=Buffer.alloc(0);
  let i=0;
  while(i<b.length){
   if(search){
    i=b.indexOf(magic,i);
    if(i<0){carry=Buffer.from(b.slice(-3));return}
   }
   const x=tag(b,i);
   if(!x){
    if(b.length-i<12){carry=Buffer.from(b.slice(i));return}
    search=true;i++;continue
   }
   if(x.id===0x1f43b675){cluster=null;search=false;i=x.at;continue}
   if(x.end-x.at>128*1024*1024){search=true;i++;continue}
   if((x.id===0xe7||x.id===0xa3||x.id===0xa0)&&x.end-x.at<=16384){
    if(x.end>b.length){carry=Buffer.from(b.slice(i));return}
    if(x.id===0xe7)cluster=num(b,x);
    else if(cluster!==null){
     if(x.id===0xa3)cue(m,cluster,b,x,0);
     else{
      const group=fields(b,x),block=group.find(t=>t.id===0xa1);
      if(block)cue(m,cluster,b,block,num(b,group.find(t=>t.id===0x9b)))
     }
    }
   }
   i=x.end
  }
  skip=i-b.length
 }
}
// Ne modifier que la copie de l’en-tête envoyée au décodeur. La piste choisie
// est placée en premier et déclarée par défaut. Les numéros restent identiques.
function headerFor(m,number){
 const b=m.header;
 if(!number||m.audio.length<2)return b;
 const selected=m.audio.find(t=>t.number===number);
 if(!selected)throw Error('piste');
 const out=Buffer.from(b),items=fields(b,m.tracks);
 if(!items.length||items[items.length-1].end!==m.tracks.end)throw Error('entete');
 const first=items.findIndex(x=>x.start===m.audio[0].offset);
 const pos=items.findIndex(x=>x.start===selected.offset);
 items.splice(first,0,items.splice(pos,1)[0]);
 let at=m.tracks.at;
 for(const entry of items){
  const audio=m.audio.find(t=>t.offset===entry.start);
  const bytes=Buffer.from(b.slice(entry.start,entry.end));
  if(entry.id===0xbf)bytes[0]=0xec;
  if(audio){
   const attrs=fields(b,entry);
   const main=audio===selected;
   for(const c of attrs)if(c.id===0xbf)bytes[c.start-entry.start]=0xec;
   const flag=attrs.find(c=>c.id===0x88);
   if(flag&&flag.end>flag.at)bytes[flag.end-entry.start-1]=main?1:0;
   else if(!main){
    // Utiliser l’espace d’un champ facultatif pour ajouter FlagDefault=0.
    const extra=attrs.find(c=>[0x536e,0x22b59c,0x22b59d,0xbf].includes(c.id)&&c.end-c.start>=5&&c.end-c.start<=131);
    if(extra){
     const off=extra.start-entry.start;
     bytes[off]=0x88;bytes[off+1]=0x81;bytes[off+2]=0;
     bytes[off+3]=0xec;bytes[off+4]=0x80+extra.end-extra.start-5
    }
   }
  }
  bytes.copy(out,at);at+=bytes.length
 }
 return out
}
// Réseau local uniquement. Aucune redirection, aucun cookie ou jeton Freebox OS.
function request(target,range,max){
 return new Promise((ok,fail)=>{
  const req=http.get({host:target.hostname,port:target.port||80,path:target.path,
   headers:range?{Range:range,'Accept-Encoding':'identity'}:{Host:'mafreebox.freebox.fr'}},res=>{
   if(res.statusCode!==(range?206:200)){res.destroy();fail(Error('plage'));return}
   const data=[];let size=0;
   res.on('data',chunk=>{
    size+=chunk.length;
    if(size>max){res.destroy();fail(Error('volume'));return}
    data.push(chunk)
   });
   res.on('aborted',()=>fail(Error('lecture')));res.on('error',fail);
   res.on('end',()=>ok({data:Buffer.concat(data),headers:res.headers}))
  });
  req.setTimeout(5000,()=>req.destroy(Error('delai')));req.on('error',fail)
 })
}
function local(ip){
 const p=ip.split('.');
 return p.length===4&&p.every(x=>/^(0|[1-9]\d?\d?)$/.test(x)&&+x<=255)&&
  (+p[0]===10||+p[0]===192&&+p[1]===168||+p[0]===172&&+p[1]>=16&&+p[1]<=31)
}
async function inspect(raw){
 const parsed=new url.URL(raw);
 if(parsed.protocol!=='http:'||!local(parsed.hostname)||parsed.username||parsed.password||
  !parsed.port||+parsed.port<1024||parsed.hash)throw Error('adresse');
 const target={hostname:parsed.hostname,port:parsed.port,path:parsed.pathname+parsed.search};
 const info=await request({hostname:target.hostname,path:'/api_version'},null,50000);
 if(JSON.parse(info.data.toString()).api_base_url!=='/api/')throw Error('serveur');
 let result=await request(target,'bytes=0-65535',65536);
 let m;
 try{m=metadata(result.data)}catch(e){
  if(e.message!=='entete')throw e;
  result=await request(target,'bytes=0-'+(limit-1),limit);m=metadata(result.data)
 }
 const match=String(result.headers['content-range']).match(/^bytes 0-(\d+)\/(\d+)$/i);
 if(!match||+match[1]+1!==result.data.length||!Number.isSafeInteger(+match[2]))throw Error('plage');
 const key=crypto.randomBytes(20).toString('hex');
 const byId=new Map();m.subs.forEach(t=>byId.set(t.number,t));
 active=Object.assign(m,{target,key,byId,length:+match[2],lines:new Map(),streams:new Set(),stamp:Date.now()});
 return {key,audio:m.audio,subs:m.subs,images:m.images}
}
// Le lecteur ne voit qu'une réponse. Derrière, la connexion à la Freebox est reprise à
// l'octet suivant après une coupure. Pendant une pause, rien n'est lu et rien n'est coupé :
// si la Freebox ferme la connexion, elle est rouverte quand le lecteur relit.
function stream(req,res,m,number){
 const header=headerFor(m,number),range=req.headers.range;
 const parts=range&&range.match(/^bytes=(\d+)-(\d*)$/);
 if(range&&!parts||m.streams.size>=8)throw Error('plage');
 const start=parts?Number(parts[1]):0,end=parts&&parts[2]?Math.min(+parts[2],m.length-1):m.length-1;
 if(!Number.isSafeInteger(start)||start>end){res.writeHead(416,{'Content-Range':'bytes */'+m.length});res.end();return}
 const headers={'Content-Type':'video/x-matroska','Accept-Ranges':'bytes','Content-Length':end-start+1};
 if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+m.length;
 if(req.method==='HEAD'){res.writeHead(range?206:200,headers);res.end();return}
 const feed=extract(m);
 let offset=start,upstream=null,body=null,full=false,over=false,tries=0,timer;
 function drop(){
  const up=upstream;upstream=body=null;
  if(up)up.destroy()
 }
 function finish(){
  if(over)return;
  over=true;clearTimeout(timer);m.streams.delete(handle);drop()
 }
 function fail(){
  finish();
  if(!res.headersSent){res.writeHead(502);res.end()}else res.destroy()
 }
 function lost(up){
  if(over||up!==upstream)return;
  drop();
  // Lecteur en pause : la suite sera demandée quand il relira.
  if(full)return;
  if(++tries>4){fail();return}
  timer=setTimeout(connect,tries>1?300*(tries-1):0)
 }
 function connect(){
  if(over||upstream)return;
  const from=offset;
  const up=upstream=http.get({host:m.target.hostname,port:m.target.port,path:m.target.path,
   headers:{Range:'bytes='+from+'-'+end,'Accept-Encoding':'identity'}},r=>{
   if(up!==upstream){r.destroy();return}
   if(r.statusCode!==206||r.headers['content-range']!=='bytes '+from+'-'+end+'/'+m.length){lost(up);return}
   body=r;
   if(!res.headersSent)res.writeHead(range?206:200,headers);
   r.on('data',chunk=>{
    if(up!==upstream)return;
    if(offset<header.length)header.copy(chunk,0,offset,Math.min(header.length,offset+chunk.length));
    try{feed(chunk)}catch(e){}
    offset+=chunk.length;tries=0;m.stamp=Date.now();
    if(!res.write(chunk)){full=true;r.pause()}
   });
   r.on('end',()=>{
    if(up!==upstream)return;
    if(offset>end){finish();res.end()}else lost(up)
   });
   r.on('aborted',()=>lost(up));r.on('error',()=>lost(up))
  });
  up.setTimeout(idle,()=>{if(!full)lost(up)});
  up.on('error',()=>lost(up))
 }
 const handle={destroy(){finish();res.destroy()}};
 m.streams.add(handle);
 res.on('drain',()=>{
  full=false;
  if(over)return;
  if(body)body.resume();
  else if(!upstream){clearTimeout(timer);connect()}
 });
 res.on('close',finish);
 connect()
}
function close(m){
 if(!m)return;
 m.streams.forEach(flow=>flow.destroy());m.lines.clear();
 if(active===m)active=null
}
function body(req){
 return new Promise((ok,fail)=>{
  let data='';req.setEncoding('utf8');
  req.on('data',chunk=>{if(data.length<=8192)data+=chunk});
  req.on('end',()=>data.length>8192?fail(Error('taille')):ok(data));
  req.on('error',fail)
 })
}
const server=http.createServer(async(req,res)=>{
 if(embedded&&!acceptLocal(req)){res.writeHead(403);res.end();return}
 const play=req.url.match(/^\/film\/([a-f0-9]{40})\/(\d{1,5})\.mkv$/);
 if(req.headers.host!==host+':'+port||!embedded&&req.headers.origin!==origin&&!(play&&!req.headers.origin)){
  res.writeHead(403);res.end();return
 }
 res.setHeader('Access-Control-Allow-Origin',embedded?req.headers.origin||'null':origin);
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 function reply(code,data){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 try{
  if(play&&active&&play[1]===active.key&&['GET','HEAD'].includes(req.method))return stream(req,res,active,+play[2]);
  if(req.method!=='POST')return reply(403,{});
  if(req.url==='/etat')return reply(200,{version:'0.9.9'});
  if(req.url==='/ouvrir'&&!opening){
   opening=true;
   try{const raw=await body(req);close(active);return reply(200,await inspect(raw))}
   finally{opening=false}
  }
  const cuePath=req.url.match(/^\/texte\/([a-f0-9]{40})\/(\d{1,5})\/(\d{1,12})$/);
  if(cuePath&&active&&active.key===cuePath[1]){
   active.stamp=Date.now();
   const time=+cuePath[3],list=[];
   for(const row of active.lines.values())if(row[0]===+cuePath[2]&&row[2]>=time-3000&&row[1]<time+30000&&list.length<120)list.push(row);
   return reply(200,list)
  }
  if(active&&req.url==='/fermer/'+active.key){close(active);return reply(200,{})}
  reply(404,{})
 }catch(e){if(!res.headersSent)reply(400,{erreur:['format','plage','entete','pistes','adresse','serveur'].includes(e.message)?e.message:'lecture'});else res.destroy()}
});
// Un lecteur en pause garde sa connexion.
server.setTimeout(0);
server.on('error',()=>close(active));server.listen(port,host);
function housekeeping(){
 if(active&&!active.streams.size&&Date.now()-active.stamp>1800000)close(active);
 if(server.listening)setTimeout(housekeeping,60000)
}
setTimeout(housekeeping,60000);
})();
