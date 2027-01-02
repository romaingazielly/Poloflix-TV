'use strict';
// Le service qui ouvre Netflix et Canal+ sur la TV, chargé comme par TizenBrew : dans un contexte où « tizen » existe.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('http'),fs=require('fs'),path=require('path'),vm=require('vm');
const lancements=[],reseau=[];
let applis=[],refus='',tv,service;
const lancer=(id,suite,ok,ko)=>{
 if(refus)return ko({name:refus});
 if(!applis.some(a=>a.id===id))return ko({name:'NotFoundError'});
 lancements.push({id,...suite});ok()
};
const tizen={ApplicationControl:function(operation,uri,mime,category,data){Object.assign(this,{operation,data})},
 ApplicationControlData:function(key,value){Object.assign(this,{key,value})},
 application:{getAppsInfo:ok=>ok(applis),launch:(id,ok,ko)=>lancer(id,{},ok,ko),
  launchAppControl:(c,id,ok,ko)=>lancer(id,{operation:c.operation,cle:c.data[0].key,valeur:c.data[0].value[0]},ok,ko)}};
test.before(async()=>{
 // L'interface réseau de la TV, à la place du port 8001.
 tv=http.createServer((q,r)=>{reseau.push(q.method+' '+q.url);r.writeHead(q.url.endsWith('/3201606009910')?404:200);r.end('{}')});
 await new Promise(ok=>tv.listen(0,'127.0.0.1',ok));
 const faux={...http,request:(o,f)=>http.request({...o,port:o.port===8001?tv.address().port:o.port},f),
  createServer:f=>service=http.createServer(f)};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../applis01.js'),'utf8'),{require:n=>n==='http'?faux:require(n),tizen,setTimeout,clearTimeout});
 if(!service.listening)await new Promise(ok=>service.once('listening',ok))
});
test.after(()=>{service.close();tv.close()});
test.beforeEach(()=>{lancements.length=reseau.length=0;refus='';applis=[{id:'autre.app',name:'Réglages'},{id:'x.netflix',name:'Netflix'},{id:'3201907018807',name:'Netflix'}]});
const demander=(url,{method='POST',origin='http://127.0.0.1:8081'}={})=>new Promise((ok,ko)=>{
 const q=http.request({host:'127.0.0.1',port:18560,path:url,method,headers:{Origin:origin},agent:false},r=>{
  let t='';r.on('data',x=>t+=x);r.on('end',()=>ok([r.statusCode,t&&JSON.parse(t)]))
 });
 q.on('error',ko);q.end()
});

test('applis installées : celles de la plateforme, l’identifiant connu d’abord',async()=>{
 assert.deepEqual(await demander('/etat'),[200,{version:'0.1'}]);
 assert.deepEqual(await demander('/applis/netflix'),[200,{ids:['3201907018807','x.netflix']}]);
 assert.deepEqual(await demander('/applis/canal'),[200,{ids:[]}])
});
test('ouvre l’appli à la page du film, à son accueil ou par l’interface réseau de la TV',async()=>{
 assert.equal((await demander('/fiche/netflix/3201907018807/81234567'))[0],200);
 assert.equal((await demander('/accueil/netflix/x.netflix'))[0],200);
 assert.deepEqual(lancements,[{id:'3201907018807',operation:'http://samsung.com/appcontrol/operation/eden_resume',cle:'PAYLOAD',
  valeur:'{"values":"m=https://www.netflix.com/title/81234567&source_type=4"}'},{id:'x.netflix'}]);
 assert.equal((await demander('/reseau/netflix/3201907018807'))[0],200);
 assert.deepEqual(reseau,['POST /api/v2/applications/3201907018807'])
});
test('dit pourquoi l’appli ne s’ouvre pas',async()=>{
 assert.deepEqual(await demander('/accueil/canal/3201606009910'),[400,{erreur:'absente'}]);
 assert.deepEqual(await demander('/reseau/canal/3201606009910'),[400,{erreur:'absente'}]);
 refus='SecurityError';
 assert.deepEqual(await demander('/accueil/netflix/3201907018807'),[400,{erreur:'refus'}])
});
test('n’ouvre rien d’autre, et ne répond qu’à Poloflix',async()=>{
 for(const url of ['/accueil/netflix/autre.app','/accueil/autre/autre.app','/reseau/netflix/x.netflix','/fiche/canal/3201606009910/81234567','/fiche/netflix/3201907018807','/accueil/netflix','/../etat'])
  assert.deepEqual(await demander(url),[400,{erreur:'inconnu'}],url);
 assert.equal((await demander('/accueil/netflix/3201907018807',{origin:'https://exemple.invalid'}))[0],403);
 assert.equal((await demander('/etat',{method:'GET'}))[0],405);
 assert.deepEqual([lancements,reseau],[[],[]])
});
