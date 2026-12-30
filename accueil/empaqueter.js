'use strict';
// Fabrique Poloflix.wgt, signé avec les certificats publics du SDK Tizen, comme
// TizenBrew. Suffisant jusqu'à Tizen 6.5 ; à partir de Tizen 7, l'installateur
// doit signer de nouveau avec un certificat Samsung. Aucun secret n'est utilisé.
const fs=require('fs'),path=require('path'),os=require('os');
const {createRequire}=require('module');
const {TizenCertificateCreator,Signature}=require('tizen');
const outils=createRequire(require.resolve('tizen'));
const forge=outils('node-forge'),JSZip=outils('jszip');

(async()=>{
 const source=path.join(__dirname,'application'),local=process.argv.includes('--local');
 // tizen.js place dans le certificat d'auteur une clé qui ne lui correspond pas.
 // On lui fournit la paire de clés et on la remet au moment de l'export.
 const cles=forge.pki.rsa.generateKeyPair(2048),exporter=forge.pkcs12.toPkcs12Asn1;
 forge.pki.rsa.generateKeyPair=()=>cles;
 forge.pkcs12.toPkcs12Asn1=(_,chaine,...reste)=>{
  // Le SDK de tizen.js contient l'autorité expirant le 01/01/2027. Même clé
  // publique, certificat renouvelé du SDK officiel, dossier certificates/developer.
  // https://download.tizen.org/sdk/tizenstudio/official/binary/certificate-generator_0.1.6_ubuntu-64.zip
  if(local)chaine[1]=fs.readFileSync(path.join(__dirname,'tizen-developer-ca.cer'),'utf8');
  return exporter(cles.privateKey,chaine,...reste)
 };
 const secret=forge.util.bytesToHex(forge.random.getBytesSync(16));
 const p12=(der,mdp)=>forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der),false,mdp);
 const auteur=p12(await new TizenCertificateCreator().createCertificate({name:'Poloflix',password:secret}),secret);
 const sdk=path.join(os.homedir(),'share/.tizen-cert/distributor/sdk-public');
 // Le certificat historique de la tuile a expiré en 2022. Le nouveau paquet
 // utilise le certificat public actuel du même SDK.
 const certificat=local?'tizen-distributor-signer-new.p12':'tizen-distributor-signer.p12';
 const diffuseur=p12(fs.readFileSync(path.join(sdk,certificat),'binary'),'tizenpkcs12passfordsigner');
 const nomPaquet=local?'Poloflix-Local.wgt':'Poloflix.wgt';
 let fichiers=local?require('./paquet-local')():fs.readdirSync(source).sort().map(nom=>({uri:encodeURIComponent(nom),data:fs.readFileSync(path.join(source,nom))}));
 fichiers=await new Signature('AuthorSignature',fichiers).sign(auteur);
 fichiers=await new Signature('DistributorSignature',fichiers).sign(diffuseur);
 const zip=new JSZip();
 for(const f of fichiers)zip.file(decodeURIComponent(f.uri),f.data);
 fs.writeFileSync(path.join(__dirname,nomPaquet),await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));
 console.log(nomPaquet+' : '+fichiers.map(f=>f.uri).join(', '))
})().catch(e=>{console.error(e);process.exit(1)});
