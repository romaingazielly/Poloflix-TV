'use strict';
// Liste explicite : aucune donnée de démonstration ou de la TV dans le paquet.
const fs=require('fs'),path=require('path');
const read=(dir,name)=>fs.readFileSync(path.join(__dirname,dir,name));
module.exports=function fichiersLocaux(){
 const fichiers=[],ajout=(uri,data)=>fichiers.push({uri,data:Buffer.from(data)});
 const app=name=>read('../app',name);
 const version=require('../package.json').version;
 ajout('config.xml',read('autonome','config.xml').toString().replace(/version="[0-9]+\.[0-9]+\.[0-9]+"/,'version="'+version+'"'));
 ajout('logo-carre.png',read('application','logo-carre.png'));
 ajout('local.js',read('autonome','local.js'));
 ajout('run.html',app('run.html').toString().replace('<script src="reseau.js">','<script src="local.js"></script>\n<script src="reseau.js">'));
 for(const name of ['logo.webp','logo-gratte.webp','style.css','cinema.css','lecteur.css','sync.css',
  'reseau.js','collection.js','app.js','episodes.js','reperes.js','netflix.js','personnes.js','nouveautes.js','preferences-cinema.js','sagas.js','cinema.js','lecteur.js','fiches.js','complements.js','suivi.js','partage.js'])ajout(name,app(name));
 // Même code de lecture et d'import que dans TizenBrew, démarré par Tizen.
 ajout('service/poloflix.js',read('autonome','service.js')+'\nfunction startServices(acceptLocal){\n'+
  read('..','service094.js')+'\n'+read('..','mkv099.js')+'\n}\n');
 return fichiers
};
