'use strict';
// Sous-titres automatiques : « Sous-titres par défaut » sur « Désactivés » et son dans une autre langue que celle du profil.
// Lecteur Samsung simulé : la TV annonce ses pistes, garde celles qu'on lui demande et peut en refuser une.
const test=require('node:test'),assert=require('node:assert/strict');
const {demarrer,video,doc,etat,box}=require('./outils');
let app;
test.before(async()=>{app=await demarrer()});
test.after(()=>app.fermer());

const film=video('Voyage',{language:'en'});
const piste=(type,index,lang,label)=>({type,index,extra_info:JSON.stringify({track_lang:lang,label})});
const anglais=piste('AUDIO',0,'eng'),francais=piste('AUDIO',1,'fr-FR'),texte=piste('TEXT',2,'fre');
const lecture=async p=>{
 await p.evaluate(()=>play(films[0]));
 await p.waitForFunction(()=>!document.querySelector('.player .languages').disabled)
};
const ouvrir=p=>p.click('.player .languages');
const choisir=(p,c,i)=>p.click('.tracks [data-col="'+c+'"][data-index="'+i+'"]');
const selection=p=>p.locator('.tracks [aria-checked="true"]').evaluateAll(bs=>bs.map(b=>Number(b.dataset.index)));
// Une réplique envoyée par la TV : elle n'est affichée que si des sous-titres sont choisis.
const replique=()=>{
 webapis.avplay.events.onsubtitlechange(5000,'Bonjour',0);
 const caption=document.querySelector('.player .subtitles');
 return caption.hidden?'':caption.textContent
};
const legende=p=>p.evaluate(replique);
const attendre=(p,texte)=>p.waitForFunction('('+replique+')()==='+JSON.stringify(texte),null,{timeout:8000});
function cas(nom,{profil={},f=film,pistes=[]},verifier){
 test(nom,async()=>{
  const p=await app.ouvrir(doc([f]),{etat:etat(profil),avant:async p=>{
   await p.route('http://'+box+':*/**',r=>r.abort());
   await p.addInitScript(rows=>{
    window.rows=rows;
    window.webapis={avplay:{
     open(){this.selected={AUDIO:0,TEXT:-1}},setDisplayRect(){},setListener(l){this.events=l},setDisplayMethod(){},
     setSilentSubtitle(){},
     prepareAsync(ok){ok()},play(){},pause(){},stop(){},close(){},
     getDuration(){return 6000000},getCurrentTime(){return 0},getState(){return 'PLAYING'},
     getTotalTrackInfo(){return window.rows},
     getCurrentStreamInfo(){return Object.entries(this.selected).map(([type,index])=>({type,index}))},
     setSelectTrack(type,index){if(type!==window.refus)this.selected[type]=index}
    }}
   },pistes)
  }});
  try{await verifier(p);assert.deepEqual(p.erreurs,[])}finally{await p.context().close()}
 })
}

cas('son anglais, profil sans réglage : sous-titres français, la piste complète avant la piste forcée',{
 pistes:[anglais,piste('TEXT',3,'fra','Français (Forcé)'),texte,piste('TEXT',4,'eng')]
},async p=>{
 await lecture(p);await ouvrir(p);
 assert.deepEqual(await selection(p),[0,2]);
 assert.equal(await legende(p),'Bonjour')
});

cas('son français : pas de sous-titres ; ils suivent ensuite le son choisi dans le menu',{pistes:[francais,anglais,texte].map((t,i)=>i<2?{...t,index:i}:t)},async p=>{
 await lecture(p);await ouvrir(p);
 assert.deepEqual(await selection(p),[0,-1]);
 assert.equal(await legende(p),'');
 await choisir(p,0,1);
 await ouvrir(p);assert.deepEqual(await selection(p),[1,2]);
 assert.equal(await legende(p),'Bonjour');
 await choisir(p,0,0);
 await ouvrir(p);assert.deepEqual(await selection(p),[0,-1]);
 assert.equal(await legende(p),'')
});

cas('sous-titres coupés à la main : ils le restent à la réouverture et après un changement de son',{pistes:[anglais,francais,texte]},async p=>{
 await lecture(p);assert.equal(await legende(p),'Bonjour');
 await ouvrir(p);await choisir(p,1,-1);
 assert.equal(await legende(p),'');
 await p.keyboard.press('Escape');await lecture(p);
 await ouvrir(p);assert.deepEqual(await selection(p),[0,-1]);
 assert.equal(await legende(p),'');
 // Le son passe en français puis revient à l'anglais : le choix « Désactivés » tient toujours.
 await choisir(p,0,1);await ouvrir(p);await choisir(p,0,0);
 await ouvrir(p);assert.deepEqual(await selection(p),[0,-1])
});

cas('« Version originale » : aucun sous-titre ajouté',{profil:{languages:['Version originale','Désactivés']},pistes:[francais,anglais,texte].map((t,i)=>i<2?{...t,index:i}:t)},async p=>{
 await lecture(p);await ouvrir(p);
 assert.deepEqual(await selection(p),[1,-1]);
 assert.equal(await legende(p),'')
});

cas('langue de sous-titres choisie dans le profil : elle seule compte, absente rien n’est activé',{profil:{languages:['Automatique','Espagnol']},pistes:[anglais,texte]},async p=>{
 await lecture(p);await ouvrir(p);
 assert.deepEqual(await selection(p),[0,-1]);
 assert.equal(await legende(p),'')
});

cas('audio par défaut en espagnol : sous-titres espagnols, jamais ceux d’une autre langue',{
 profil:{languages:['Espagnol','Désactivés']},pistes:[anglais,texte,piste('TEXT',3,'spa')]
},async p=>{
 await lecture(p);await ouvrir(p);
 assert.deepEqual(await selection(p),[0,3]);
 // Sans piste espagnole, le français du fichier n'est pas pris à la place.
 await p.keyboard.press('Escape');await p.keyboard.press('Escape');
 await p.evaluate(()=>{window.rows.pop()});
 await lecture(p);await ouvrir(p);
 assert.deepEqual(await selection(p),[0,-1])
});

cas('audio par défaut en français, piste française du fichier : elle est prise, sans sous-titres',{
 profil:{languages:['Français','Désactivés']},pistes:[anglais,francais,texte]
},async p=>{
 await lecture(p);await ouvrir(p);
 assert.deepEqual(await selection(p),[1,-1]);
 assert.equal(await legende(p),'')
});

cas('la TV refuse la piste française : le son reste anglais, les sous-titres français arrivent',{
 profil:{languages:['Français','Désactivés']},pistes:[anglais,francais,texte]
},async p=>{
 await p.evaluate(()=>{window.refus='AUDIO'});
 await lecture(p);
 assert.equal(await legende(p),'');
 await attendre(p,'Bonjour');
 await ouvrir(p);assert.deepEqual(await selection(p),[0,2])
});

cas('pistes annoncées après le début : les sous-titres arrivent, puis s’effacent quand le son se révèle français',{
 pistes:[piste('AUDIO',0,'und')]
},async p=>{
 await lecture(p);
 assert.equal(await legende(p),'');
 // Son non identifié : la langue d'origine du film, l'anglais, en tient lieu.
 await p.evaluate(t=>window.rows.push(t),texte);
 await attendre(p,'Bonjour');
 await p.evaluate(t=>{window.rows[0]=t},{...francais,index:0});
 await attendre(p,'');
 await ouvrir(p);assert.deepEqual(await selection(p),[0,-1])
});

cas('son non identifié d’un film français : pas de sous-titres',{f:video('Séjour',{language:'fr'}),pistes:[piste('AUDIO',0,'und'),texte]},async p=>{
 await lecture(p);await ouvrir(p);
 assert.deepEqual(await selection(p),[0,-1]);
 assert.equal(await legende(p),'')
});
