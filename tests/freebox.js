'use strict';
// Fausse Freebox avec un disque en mémoire. L'envoi passe par le WebSocket décrit dans la documentation
// de Freebox OS : https://dev.freebox.fr/sdk/os/upload/
const http=require('http'),crypto=require('crypto');
const b64=s=>Buffer.from(s).toString('base64'),clair=s=>Buffer.from(s,'base64').toString();
// « avant » répond à la place de la Freebox pour certaines adresses, s'il renvoie true.
async function fausseFreebox(avant=()=>false){
 const f={fichiers:{},dates:{},dossiers:new Set(),demandes:0,revoque:false,refus:'',tronque:false};
 f.vider=(fichiers={})=>{
  for(const k of Object.keys(f.fichiers))delete f.fichiers[k];
  f.dossiers.clear();f.dossiers.add('/Disque');Object.assign(f.fichiers,fichiers);
  for(const k of Object.keys(fichiers))for(let d=k;(d=d.slice(0,d.lastIndexOf('/')));)f.dossiers.add(d)
 };
 f.vider();
 const enfants=dossier=>{
  const prefixe=dossier==='/'?'/':dossier+'/',direct=k=>k.startsWith(prefixe)&&!k.slice(prefixe.length).includes('/');
  return [...[...f.dossiers].filter(direct).map(k=>['dir',k]),...Object.keys(f.fichiers).filter(direct).map(k=>['file',k])]
   .map(([type,k])=>({type,name:k.slice(prefixe.length),path:b64(k),...(type==='file'?{size:f.fichiers[k].length,modification:f.dates[k]||Math.floor(Date.now()/1000)}:{})}))
 };
 const serveur=http.createServer((req,res)=>{
  if(avant(req,res))return;
  let corps='';req.on('data',d=>corps+=d);req.on('end',()=>{
   const oui=result=>res.end(JSON.stringify({success:true,result})),non=(code,status=404)=>{res.statusCode=status;res.end(JSON.stringify({success:false,error_code:code}))};
   if(req.url==='/api_version')return res.end(JSON.stringify({api_base_url:'/api/',api_version:'16.1'}));
   const p=req.url.replace('/api/v4/','');
   if(p==='login/')return oui({challenge:'x'});
   if(p==='login/authorize/'){f.demandes++;return oui({app_token:'jeton',track_id:1})}
   if(p==='login/authorize/1')return oui({status:'granted'});
   if(p==='login/session/')return f.revoque?non('invalid_token',403):oui({session_token:'s',permissions:{explorer:true}});
   if(req.headers['x-fbx-app-auth']!=='s')return non('auth_required',403);
   if(p==='login/logout/')return oui();
   if(p==='fs/rm/'){
    const {files}=JSON.parse(corps);
    for(const file of files)delete f.fichiers[clair(file)];
    return oui({state:'done'})
   }
   if(p==='fs/mkdir/'){
    const {parent,dirname}=JSON.parse(corps),dossier=clair(parent)+'/'+dirname;
    if(!f.dossiers.has(clair(parent)))return non('path_not_found');
    if(f.dossiers.has(dossier))return non('destination_conflict');
    f.dossiers.add(dossier);return oui()
   }
   const m=p.match(/^(fs\/ls|dl)\/(.+)$/),chemin=m&&clair(m[2]);
   if(m&&m[1]==='dl'&&chemin in f.fichiers)return res.end(f.fichiers[chemin]);
   if(m&&m[1]==='fs/ls'&&(chemin==='/'||f.dossiers.has(chemin)))return oui(enfants(chemin));
   non('path_not_found')
  })
 });
 serveur.on('upgrade',(req,socket)=>{
  socket.on('error',()=>{});
  socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: '+
   crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n');
  const dire=v=>{const b=Buffer.from(JSON.stringify(v));socket.write(Buffer.concat([b.length<126?Buffer.from([129,b.length]):Buffer.from([129,126,b.length>>8,b.length&255]),b]))};
  if(req.headers['x-fbx-app-auth']!=='s'||req.url!=='/api/v4/ws/upload')return dire({success:false,error_code:'auth_required'});
  let tampon=Buffer.alloc(0),envoi=null;
  function trame(op,data){
   if(op===2){
    envoi.data=Buffer.concat([envoi.data,data]);
    // Un ping peut s'intercaler entre deux réponses.
    socket.write(Buffer.from([137,0]));
    return dire({success:true,request_id:1,action:'upload_data',result:{total_len:envoi.data.length,complete:false}})
   }
   if(op!==1)return;
   const m=JSON.parse(data);
   if(m.action==='upload_start'){
    if(f.refus)return dire({success:false,request_id:m.request_id,action:m.action,msg:'non',error_code:f.refus});
    const chemin=clair(m.dirname)+'/'+m.filename;
    if(!f.dossiers.has(clair(m.dirname)))return dire({success:false,error_code:'path_not_found'});
    if(chemin in f.fichiers&&m.force!=='overwrite')return dire({success:false,error_code:'conflict'});
    envoi={chemin,size:m.size,data:Buffer.alloc(0)}
   }
   if(m.action==='upload_finalize'){
    if(envoi.data.length!==envoi.size)return dire({success:false,error_code:'invalid_request'});
    f.fichiers[envoi.chemin]=f.tronque?envoi.data.slice(0,5):envoi.data;
    return dire({success:true,request_id:m.request_id,action:m.action,result:{total_len:envoi.size,complete:true}})
   }
   dire({success:true,request_id:m.request_id,action:m.action})
  }
  socket.on('data',part=>{
   tampon=Buffer.concat([tampon,part]);
   for(;;){
    if(tampon.length<2)return;
    if(!(tampon[1]&128))throw Error('trame client non masquée');
    let n=tampon[1]&127,i=2;
    if(n===126){if(tampon.length<4)return;n=tampon.readUInt16BE(2);i=4}
    else if(n===127){if(tampon.length<10)return;n=tampon.readUInt32BE(6);i=10}
    if(tampon.length<i+4+n)return;
    const cle=tampon.slice(i,i+4),data=Buffer.from(tampon.slice(i+4,i+4+n)).map((x,j)=>x^cle[j&3]),op=tampon[0]&15;
    tampon=tampon.slice(i+4+n);trame(op,Buffer.from(data))
   }
  })
 });
 await new Promise(ok=>serveur.listen(0,'127.0.0.1',ok));
 f.port=serveur.address().port;
 f.fermer=()=>{serveur.close();serveur.closeAllConnections&&serveur.closeAllConnections()};
 return f
}
module.exports={fausseFreebox};
