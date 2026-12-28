'use strict';
// Icône de l'accueil : ouvre TizenBrew puis disparaît, ou explique l'échec.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {pathToFileURL}=require('url'),{chromium}=require('playwright');
const dossier=path.join(__dirname,'../accueil/application');
let navigateur;
test.before(async()=>{navigateur=await chromium.launch()});
test.after(()=>navigateur.close());
async function ouvrir(erreur){
 const page=await navigateur.newPage();
 await page.addInitScript(erreur=>{
  window.appels=[];
  window.tizen={application:{
   launch(id,ok,ko){appels.push(id);setTimeout(()=>erreur?ko({name:erreur}):ok())},
   getCurrentApplication:()=>({exit(){appels.push('sortie')}})
  }}
 },erreur);
 await page.goto(pathToFileURL(path.join(dossier,'index.html')).href);
 return page
}
test('icône : ouvre TizenBrew et se ferme',async()=>{
 const page=await ouvrir('');
 await page.waitForFunction(()=>appels.length===2);
 assert.deepEqual(await page.evaluate(()=>appels),['xvvl3S1bvH.TizenBrewStandalone','sortie'])
});
test('icône : TizenBrew absent, message puis OK pour quitter',async()=>{
 const page=await ouvrir('NotFoundError');
 await page.waitForFunction(()=>/pas installé/.test(document.querySelector('#info').textContent));
 assert.equal(await page.evaluate(()=>appels.length),1);
 await page.keyboard.press('Enter');
 assert.equal(await page.evaluate(()=>appels[1]),'sortie')
});
test('icône : jamais préchargée par la TV',()=>{
 const config=fs.readFileSync(path.join(dossier,'config.xml'),'utf8');
 assert.match(config,/prelaunch\.support" value="false"/);
 assert.match(config,/privilege\/application\.launch"/)
});
