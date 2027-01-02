// Essai des liens Netflix et Canal+ : lance l'une des demandes de la liste, jamais une demande libre venue de la page.
'use strict';
(function(){
const http=require('http'),origin='http://127.0.0.1:8081',port=18571;
const eden='http://samsung.com/appcontrol/operation/eden_resume',standard='http://tizen.org/appcontrol/operation/default',view='http://tizen.org/appcontrol/operation/view';
const apps={
 netflix:{name:/netflix/i,ids:['org.tizen.netflix-app','3201907018807','RN1MCdNq8t.Netflix','11101200001'],close:[8080,'/ws/apps/Netflix/run']},
 canal:{name:/canal/i,ids:['guMmq95nKK.CanalPlusLauncher','3201606009910'],close:[8001,'/api/v2/applications/guMmq95nKK.CanalPlusLauncher']}
};
const nf='https://www.netflix.com/',api='https://api-global.netflix.com/catalog/titles/movies/',coded='m=http%3A%2F%2Fapi-global.netflix.com%2Fcatalog%2Ftitles%2Fmovies%2F',cp='https://www.canalplus.com';
// values : ce que l'appli reçoit dans PAYLOAD. uri : l'adresse jointe à la demande.
const trials=[
 {app:'netflix',film:'Wonka',operation:eden,values:'m='+nf+'title/81602840&source_type=4'},
 {app:'netflix',film:'Constantine',operation:eden,values:'m='+api+'70019508&source_type=4'},
 {app:'netflix',film:'La Mule',operation:eden,values:coded+'81035551&source_type=4'},
 {app:'netflix',film:'Gremlins',operation:eden,values:'-Q '+coded+'562050'},
 {app:'netflix',film:'Inception',operation:eden,values:nf+'watch/70131314'},
 {app:'netflix',film:'Top Gun : Maverick',operation:standard,values:'m='+nf+'watch/81198910&source_type=4'},
 {app:'netflix',film:'Love Actually',operation:view,uri:nf+'title/60031262'},
 {app:'canal',film:'Paris, Texas',operation:eden,values:'/cinema/paris-texas/h/2173705_50001'},
 {app:'canal',film:'Million Dollar Baby',operation:eden,values:cp+'/cinema/million-dollar-baby/h/653887_50001'},
 {app:'canal',film:'Usual Suspects',operation:eden,values:JSON.stringify({path:'/cinema/usual-suspects/h/372237_50001'})},
 {app:'canal',film:'Le Prestige',operation:eden,values:JSON.stringify({deeplink:{path:'/cinema/le-prestige/h/2863354_50001'}})},
 {app:'canal',film:'Dune',operation:eden,values:JSON.stringify({contentId:'819215_50001'})},
 {app:'canal',film:'Once Upon a Time in… Hollywood',operation:eden,values:'path=/cinema/once-upon-a-time-in-hollywood/h/12192256_50001'},
 {app:'canal',film:'The Gentlemen',operation:view,uri:cp+'/cinema/the-gentlemen/h/13239914_50001'}
];
function within(ms,work){
 return new Promise((ok,fail)=>{
  const timer=setTimeout(()=>fail({name:'SansReponse'}),ms);
  work(x=>{clearTimeout(timer);ok(x)},e=>{clearTimeout(timer);fail(e||{})})
 })
}
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
// Les applis installées d'abord, puis les identifiants connus.
function candidates(app){
 return within(2500,(ok,fail)=>{try{tizen.application.getAppsInfo(ok,fail)}catch(e){fail(e)}})
  .then(list=>Array.from(list||[]).filter(a=>a&&a.id&&(app.ids.indexOf(a.id)>=0||app.name.test(a.name||''))).map(a=>a.id),()=>[])
  .then(found=>found.concat(app.ids.filter(id=>found.indexOf(id)<0)))
}
// Une appli déjà ouverte peut ignorer le lien : elle est d'abord fermée, si la TV l'accepte.
function close(app){
 return within(3000,(ok,fail)=>{
  const req=http.request({host:'127.0.0.1',port:app.close[0],path:app.close[1],method:'DELETE'},res=>{res.resume();ok(res.statusCode)});
  req.on('error',fail);req.end()
 }).then(code=>wait(2500).then(()=>code),()=>0)
}
function launch(t,id){
 return within(5000,(ok,fail)=>{
  try{
   const data=t.values?[new tizen.ApplicationControlData('PAYLOAD',[JSON.stringify({values:t.values})])]:[];
   tizen.application.launchAppControl(new tizen.ApplicationControl(t.operation,t.uri||null,null,null,data),id,ok,fail)
  }catch(e){fail(e)}
 })
}
// Le premier identifiant que la TV accepte. Les refus sont rapportés tels quels.
function run(t,closing){
 const app=apps[t.app],refused=[];
 return Promise.all([candidates(app),closing?close(app):null]).then(x=>{
  const ids=x[0],next=i=>i>=ids.length?{ok:false,ferme:x[1],refus:refused}:launch(t,ids[i]).then(()=>({ok:true,id:ids[i],ferme:x[1],refus:refused}),
   e=>{refused.push(ids[i]+' : '+(e&&e.name||'erreur'));return next(i+1)});
  return next(0)
 })
}
let busy=false;
http.createServer((req,res)=>{
 req.resume();
 if(req.headers.host!=='127.0.0.1:'+port||req.headers.origin!==origin){res.writeHead(403);res.end();return}
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const answer=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value))};
 if(req.method!=='POST'){answer(405,{});return}
 if(req.url==='/liste'){answer(200,{essais:trials.map(t=>({app:t.app,film:t.film}))});return}
 const m=req.url.match(/^\/essai\/(\d{1,2})\/(ferme|ouvert)$/),t=m&&trials[m[1]-1];
 if(!t){answer(400,{});return}
 if(busy){answer(409,{});return}
 busy=true;
 run(t,m[2]==='ferme').then(x=>{busy=false;answer(200,x)},()=>{busy=false;answer(500,{})})
}).on('error',()=>{}).listen(port,'127.0.0.1');
})();
