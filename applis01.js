// Service Poloflix : ouvre l'appli Netflix ou Canal+ installée sur la TV.
// TizenBrew affiche Poloflix comme une page web, sans accès aux commandes de la TV. Son service, lui, peut lancer
// une appli. Seules ces deux plateformes sont acceptées, jamais un identifiant libre venu de la page.
'use strict';
(function(){
const http=require('http'),origin='http://127.0.0.1:8081',port=18560;
const platforms={
 netflix:{name:/netflix/i,ids:['org.tizen.netflix-app','3201907018807','RN1MCdNq8t.Netflix','11101200001'],code:/^\d{5,12}$/,
  data:code=>'m=https://www.netflix.com/title/'+code+'&source_type=4'},
 canal:{name:/canal/i,ids:['guMmq95nKK.CanalPlusLauncher','3201606009910']}
};
function error(code){const e=new Error(code);e.reason=code;return e}
function within(ms,work){
 return new Promise((ok,fail)=>{
  const timer=setTimeout(()=>fail(error('muet')),ms);
  work(x=>{clearTimeout(timer);ok(x)},e=>{clearTimeout(timer);fail(e)})
 })
}
const reason=e=>error(/Security/i.test(e&&e.name||'')?'refus':/NotFound/i.test(e&&e.name||'')?'absente':'ouverture');
// Les identifiants connus d'abord : une autre appli peut porter un nom voisin.
function installed(p){
 return within(2500,(ok,fail)=>{
  try{tizen.application.getAppsInfo(list=>ok(Array.from(list||[])),e=>fail(reason(e)))}catch(e){fail(reason(e))}
 }).then(list=>{
  const ids=list.filter(a=>a&&a.id&&(p.ids.indexOf(a.id)>=0||p.name.test(a.name||''))).map(a=>a.id);
  return ids.filter(id=>p.ids.indexOf(id)>=0).concat(ids.filter(id=>p.ids.indexOf(id)<0))
 })
}
function launch(id,data){
 return within(3500,(ok,fail)=>{
  const refused=e=>fail(reason(e));
  try{
   if(!data)tizen.application.launch(id,ok,refused);
   else tizen.application.launchAppControl(new tizen.ApplicationControl('http://samsung.com/appcontrol/operation/eden_resume',null,null,null,
    [new tizen.ApplicationControlData('PAYLOAD',[JSON.stringify({values:data})])]),id,ok,refused)
  }catch(e){refused(e)}
 })
}
// La TV ouvre aussi ses applis par son interface réseau, celle des télécommandes. La demande reste dans la TV.
function launchByNetwork(id){
 return within(3500,(ok,fail)=>{
  const req=http.request({host:'127.0.0.1',port:8001,path:'/api/v2/applications/'+id,method:'POST',headers:{'Content-Length':0}},res=>{
   res.resume();
   if(res.statusCode>=200&&res.statusCode<300)ok();
   else fail(error(res.statusCode===404?'absente':[401,403].indexOf(res.statusCode)>=0?'refus':'ouverture'))
  });
  req.on('error',()=>fail(error('ouverture')));
  req.end()
 })
}
function route(path){
 if(path==='/etat')return Promise.resolve({version:'0.1'});
 const m=path.match(/^\/(applis|accueil|fiche|reseau)\/(netflix|canal)(?:\/([\w.-]{1,80}))?(?:\/(\d{1,12}))?$/),p=m&&platforms[m[2]];
 if(!p)return Promise.reject(error('inconnu'));
 const how=m[1],id=m[3],code=m[4]||'';
 if(how==='applis')return id?Promise.reject(error('inconnu')):installed(p).then(ids=>({ids}));
 if(!id||(how==='fiche')!==!!code||code&&!(p.code&&p.code.test(code)))return Promise.reject(error('inconnu'));
 const known=p.ids.indexOf(id)>=0;
 if(how==='reseau'&&(!known||!/^\d+$/.test(id)))return Promise.reject(error('inconnu'));
 return (known?Promise.resolve():installed(p).then(ids=>{if(ids.indexOf(id)<0)throw error('inconnu')}))
  .then(()=>how==='reseau'?launchByNetwork(id):launch(id,code&&p.data(code))).then(()=>({ok:true}))
}
const service=http.createServer((req,res)=>{
 req.resume();
 if(req.headers.host!=='127.0.0.1:'+port||req.headers.origin!==origin){res.writeHead(403);res.end();return}
 res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST'||req.url.length>300){res.writeHead(405);res.end();return}
 const answer=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))};
 route(req.url).then(value=>answer(200,value),e=>answer(400,{erreur:e.reason||'ouverture'}))
});
service.on('error',()=>{});
service.listen(port,'127.0.0.1');
})();
