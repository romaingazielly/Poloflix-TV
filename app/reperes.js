'use strict';
// Repères d'une vidéo : chapitres, format de l'image et du son, début et fin de l'intro.
// Les chapitres et le format sont lus dans l'en-tête du fichier MKV, à travers le service MKV
// de la TV : rien ne quitte le réseau local. Les intros viennent des chapitres du fichier,
// sinon de TheIntroDB, qui ne reçoit que l'identifiant IMDb de la série, la saison et l'épisode.
const marksBridge=serviceAddress(18552),markLoads=new Map();
let techFacts={},techTimer=0;
// Décalage des sous-titres : propre au fichier, donc commun aux profils.
let subShifts={};
if(window.PoloRecord)window.PoloRecord('decalages').then(saved=>{if(saved&&typeof saved==='object')subShifts=Object.assign(saved,subShifts)},()=>{});
function subShift(f){return Number(f&&f.timeKey&&subShifts[f.timeKey])||0}
function keepSubShift(f,ms){
 if(!f||!f.timeKey)return;
 if(ms)subShifts[f.timeKey]=ms;else delete subShifts[f.timeKey];
 if(window.PoloRecord)window.PoloRecord('decalages',subShifts).catch(()=>{});
 share()
}
if(window.PoloRecord)window.PoloRecord('reperes').then(saved=>{if(saved&&typeof saved==='object')techFacts=Object.assign(saved,techFacts)},()=>{});

// Lecture EBML, comme dans le service : positions et tailles en octets.
function ebmlInt(b,i,id){
 if(i>=b.length||!b[i])return null;
 let mask=128,n=1;
 while(!(b[i]&mask)){n++;mask>>=1}
 if(i+n>b.length||n>8||id&&n>4)return null;
 let v=id?b[i]:b[i]&(mask-1),open=!id&&v===mask-1;
 for(let j=1;j<n;j++){v=256*v+b[i+j];if(b[i+j]!==255)open=false}
 return {v,n,open}
}
function ebmlTag(b,i){
 const id=ebmlInt(b,i,true);if(!id)return null;
 const size=ebmlInt(b,i+id.n);if(!size)return null;
 const at=i+id.n+size.n;
 return {id:id.v,at,end:size.open?Infinity:at+size.v}
}
function ebmlFields(b,from=0,to=b.length){
 const out=[];
 for(let i=from;i<to&&out.length<4096;){
  const child=ebmlTag(b,i);
  if(!child||child.end>to)break;
  out.push(child);i=child.end
 }
 return out
}
const ebmlNumber=(b,x)=>{if(!x||x.end-x.at>8)return 0;let n=0;for(let i=x.at;i<x.end;i++)n=n*256+b[i];return n};
const ebmlText=(b,x)=>x?new TextDecoder().decode(b.subarray(x.at,Math.min(x.end,x.at+240))).replace(/\0/g,'').trim():'';

// Parcourt le début du fichier sans le garder : seuls les pistes et les chapitres sont lus en entier.
// Les polices jointes à un fichier peuvent précéder les chapitres : elles sont sautées.
async function mkvHead(url){
 const control=new AbortController(),limit=setTimeout(()=>control.abort(),9000),wanted=[0x1654ae6b,0x1043a770],found={};
 try{
  const answer=await fetch(url,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:control.signal});
  if(!answer.ok||!answer.body)return null;
  const reader=answer.body.getReader();
  let buf=new Uint8Array(0),read=0;
  const more=async()=>{
   const {done,value}=await reader.read();
   if(done||!value||(read+=value.length)>24*1024*1024)return false;
   if(buf.length){const joined=new Uint8Array(buf.length+value.length);joined.set(buf);joined.set(value,buf.length);buf=joined}else buf=value;
   return true
  };
  const need=async n=>{while(buf.length<n)if(!await more())return false;return true};
  const skip=async n=>{
   while(n>0){
    if(!buf.length&&!await more())return false;
    const k=Math.min(n,buf.length);buf=buf.subarray(k);n-=k
   }
   return true
  };
  if(!await need(16))return null;
  const head=ebmlTag(buf,0);
  if(!head||head.id!==0x1a45dfa3||!await skip(head.end))return null;
  for(let i=0;i<200&&Object.keys(found).length<wanted.length;i++){
   if(!await need(12))break;
   const t=ebmlTag(buf,0);
   if(!t)break;
   // Segment : ses éléments suivent. Premier groupe d'images : l'en-tête est terminé.
   if(t.id===0x18538067){await skip(t.at);continue}
   if(t.id===0x1f43b675||t.end===Infinity)break;
   if(wanted.includes(t.id)&&t.end<=4*1024*1024){
    if(!await need(t.end))break;
    found[t.id]=buf.slice(t.at,t.end)
   }
   if(!await skip(t.end))break
  }
  reader.cancel().catch(()=>{});
  return found[0x1654ae6b]?found:null
 }catch(e){return null}
 finally{clearTimeout(limit);control.abort()}
}
function mkvTracks(b){
 const out={video:null,audio:{}};
 for(const entry of ebmlFields(b)){
  if(entry.id!==0xae)continue;
  const list=ebmlFields(b,entry.at,entry.end),get=(id,items=list)=>items.find(x=>x.id===id);
  const number=ebmlNumber(b,get(0xd7)),kind=ebmlNumber(b,get(0x83));
  if(kind===1&&!out.video&&get(0xe0)){
   const image=ebmlFields(b,get(0xe0).at,get(0xe0).end),colour=get(0x55b0,image);
   const transfer=colour?ebmlNumber(b,get(0x55ba,ebmlFields(b,colour.at,colour.end))):0;
   // Dolby Vision s'annonce dans un bloc de configuration ajouté à la piste.
   const vision=list.filter(x=>x.id===0x41e4).some(x=>/^dv[cv]C$/.test(ebmlText(b,get(0x41e7,ebmlFields(b,x.at,x.end)))));
   out.video={width:ebmlNumber(b,get(0xb0,image)),height:ebmlNumber(b,get(0xba,image)),codec:ebmlText(b,get(0x86)),
    hdr:vision?'Dolby Vision':transfer===16?'HDR10':transfer===18?'HLG':''}
  }
  if(kind===2&&get(0xe1))out.audio[number]=ebmlNumber(b,get(0x9f,ebmlFields(b,get(0xe1).at,get(0xe1).end)))||0
 }
 return out
}
// Les chapitres de la première édition visible, avec leur nom en français s'il existe.
function mkvChapters(b){
 if(!b)return [];
 const editions=ebmlFields(b).filter(x=>x.id===0x45b9).map(x=>ebmlFields(b,x.at,x.end));
 const edition=editions.find(list=>!ebmlNumber(b,list.find(x=>x.id===0x45bd)))||editions[0]||[];
 const out=[];
 for(const atom of edition){
  if(atom.id!==0xb6)continue;
  const list=ebmlFields(b,atom.at,atom.end),get=id=>list.find(x=>x.id===id);
  if(ebmlNumber(b,get(0x98))||get(0x4598)&&!ebmlNumber(b,get(0x4598)))continue;
  const names=list.filter(x=>x.id===0x80).map(x=>{const d=ebmlFields(b,x.at,x.end);return {name:ebmlText(b,d.find(y=>y.id===0x85)),lang:ebmlText(b,d.find(y=>y.id===0x437c))}}).filter(x=>x.name);
  out.push({t:ebmlNumber(b,get(0x91))/1e9,name:(names.find(x=>/^fr/.test(x.lang))||names[0]||{}).name||''})
 }
 return out.filter(c=>c.t>=0).sort((a,b)=>a.t-b.t)
}

// Format lu dans le fichier, gardé par la TV : les pastilles de la fiche s'affichent ensuite sans attendre.
function keepTech(f,m,codecs){
 if(!f||!f.timeKey||!m.video)return;
 const v=m.video,list=(codecs||[]).map(t=>({codec:t.codec,name:t.name,lang:t.lang,channels:m.audio[t.number]||0}));
 techFacts[f.timeKey]={w:v.width,h:v.height,codec:v.codec,hdr:v.hdr,audio:list.slice(0,8)};
 clearTimeout(techTimer);
 techTimer=setTimeout(()=>{if(window.PoloRecord)window.PoloRecord('reperes',techFacts).catch(()=>{})},1500)
}
// Une lecture par fichier ouvert par le service. data : la réponse du service à l'ouverture.
function loadMarks(f,src,data){
 if(!data||!data.key)return Promise.resolve(null);
 if(!markLoads.has(src)){
  if(markLoads.size>40)markLoads.clear();
  markLoads.set(src,mkvHead(marksBridge+'/film/'+data.key+'/0.mkv').then(found=>{
   if(!found){markLoads.delete(src);return null}
   const marks=Object.assign(mkvTracks(found[0x1654ae6b]),{chapters:mkvChapters(found[0x1043a770])});
   keepTech(f,marks,data.audio);
   return marks
  }).catch(()=>{markLoads.delete(src);return null}))
 }
 return markLoads.get(src)
}

const audioNames={A_DTS:'DTS',A_TRUEHD:'Dolby TrueHD',A_AC3:'Dolby Digital',A_EAC3:'Dolby Digital+',A_AAC:'AAC',A_FLAC:'FLAC',A_OPUS:'Opus'};
const channelNames={1:'mono',2:'stéréo',6:'5.1',8:'7.1'};
function soundName(t){
 const name=String(t.name||''),base=String(t.codec||'').split('/')[0];
 const label=/atmos/i.test(name)?'Dolby Atmos':/dts[- :]?x\b/i.test(name)?'DTS:X':/dts[- ]?hd|\bma\b/i.test(name)&&base==='A_DTS'?'DTS-HD':audioNames[t.codec]||audioNames[base]||'';
 return [label,channelNames[t.channels]||''].filter(Boolean).join(' ')
}
const pictureName=(w,h)=>w>=3200||h>=1700?'4K':w>=1800||h>=1000?'1080p':w>=1200||h>=700?'720p':w?'SD':'';
// Sans lecture du fichier, son nom donne souvent la définition et le son.
function nameTech(file){
 const s=' '+String(file||'').replace(/[._]+/g,' ')+' ',has=re=>re.test(s);
 const picture=has(/\b(2160p|4k|uhd)\b/i)?'4K':has(/\b1080[pi]\b/i)?'1080p':has(/\b720p\b/i)?'720p':'';
 const hdr=has(/\b(dolby ?vision|dovi|dv)\b/i)?'Dolby Vision':has(/\bhdr(10)?(\+|plus)?\b/i)?'HDR':has(/\bhlg\b/i)?'HLG':'';
 const sound=has(/\batmos\b/i)?'Dolby Atmos':has(/\bdts[- ]?x\b/i)?'DTS:X':has(/\bdts[- ]?hd\b/i)?'DTS-HD':has(/\btruehd\b/i)?'Dolby TrueHD':has(/\bdts\b/i)?'DTS':
  has(/\b(e-?ac-?3|ddp|dd\+)/i)?'Dolby Digital+':has(/\b(ac-?3|dd ?5)/i)?'Dolby Digital':'';
 return {picture,hdr,sound:[sound,has(/\b7 1\b/)?'7.1':has(/\b5 1\b/)?'5.1':''].filter(Boolean).join(' ')}
}
// Pastilles de la fiche : définition, HDR et meilleur son du fichier.
function techOf(f){
 if(!f||f.remote)return {badges:[],video:'',audio:''};
 const saved=techFacts[f.timeKey],named=nameTech(f.file);
 if(!saved)return {badges:[named.picture,named.hdr,named.sound].filter(Boolean),video:'',audio:''};
 const sounds=saved.audio.map(soundName).filter(Boolean),rank=n=>/Atmos|DTS:X/.test(n)?4:/TrueHD|DTS-HD/.test(n)?3:/7\.1/.test(n)?2:/5\.1/.test(n)?1:0;
 const best=sounds.slice().sort((a,b)=>rank(b)-rank(a))[0]||'',picture=pictureName(saved.w,saved.h);
 const codec=/HEVC/.test(saved.codec)?'HEVC':/AVC/.test(saved.codec)?'H.264':/AV1/.test(saved.codec)?'AV1':/VP9/.test(saved.codec)?'VP9':'';
 const tongue=t=>trackLanguages[String(t.lang||'').toLowerCase().split(/[-_]/)[0]]||'';
 return {badges:[picture==='SD'?'':picture,saved.hdr,best].filter(Boolean),
  video:[picture,saved.w&&saved.h?saved.w+' × '+saved.h:'',saved.hdr,codec].filter(Boolean).join(' · '),
  audio:Array.from(new Set(saved.audio.map(t=>[tongue(t),soundName(t)].filter(Boolean).join(' ')).filter(Boolean))).join(', ')}
}
const techBadges=f=>techOf(f).badges.map(t=>'<span class="tech">'+esc(t)+'</span>').join('');

// Intro, récap et générique de fin. Les chapitres nommés du fichier d'abord : ils suivent son montage.
const segmentNames=[['recap',/^(recap|r[ée]cap(itulatif)?|previously|pr[ée]c[ée]demment|r[ée]sum[ée])/i],['credits',/^(end(ing)? ?credits?|credits?|ending|outro|g[ée]n[ée]rique de fin|fin)$/i],
 ['intro',/^(intro(duction)?|opening( credits)?|op|g[ée]n[ée]rique( de d[ée]but)?|title sequence|main titles?)$/i]];
function chapterSegments(chapters,duration){
 const out={};
 chapters.forEach((c,i)=>{
  const end=i+1<chapters.length?chapters[i+1].t:duration;
  let kind=(segmentNames.find(x=>x[1].test(c.name.trim()))||[])[0];
  // « Générique » sans précision : celui de fin s'il arrive dans la seconde moitié.
  if(kind==='intro'&&c.t>duration*.5)kind='credits';
  if(!kind||out[kind])return;
  if(kind==='credits'){if(c.t>duration*.5)out.credits=c.t}
  else if(end-c.t>=8&&end-c.t<=300&&end<duration*.6)out[kind]=[c.t,end]
 });
 return out
}
const introLoads=new Map();
const introSpan=(list,duration,max)=>{
 const x=Array.isArray(list)&&list[0],a=x&&Number(x.start_ms)/1000,b=x&&Number(x.end_ms)/1000;
 return x&&a>=0&&b-a>=5&&b-a<=max&&(!duration||b<duration*.7)?[a,b]:null
};
// Une demande par épisode, gardée deux mois ; une semaine quand TheIntroDB ne connaît pas l'épisode.
async function askIntro(f){
 const imdb=(sheetOf(f).imdb||'').trim();
 if(!f.serial||!f.sn||!f.en||!/^tt\d+$/.test(imdb))return null;
 const key='intros:'+f.serial,slot=f.sn+'-'+f.en;
 let saved={};
 try{saved=await window.PoloRecord(key)||{}}catch(e){}
 const old=saved[slot],age=old?Date.now()-old.stamp:-1;
 if(old&&age>=0&&age<(old.intro||old.recap||old.credits?60:7)*dayMs||!internet.online)return old||null;
 try{
  const x=await askJSON('https://api.theintrodb.org/v4/media?imdb_id='+imdb+'&season='+Number(f.sn)+'&episode='+Number(f.en));
  const credits=Array.isArray(x.credits)&&x.credits[0]&&Number(x.credits[0].start_ms)/1000;
  saved[slot]={stamp:Date.now(),intro:introSpan(x.intro,0,300),recap:introSpan(x.recap,0,420),credits:credits>0?credits:0};
  await window.PoloRecord(key,saved).catch(()=>{});
  return saved[slot]
 }catch(e){
  // Épisode inconnu : inutile de redemander à chaque lecture.
  if(e.status===404||e.status===400){saved[slot]={stamp:Date.now()};window.PoloRecord(key,saved).catch(()=>{})}
  return old||null
 }
}
function loadIntro(f){
 if(!introLoads.has(f.id)){
  if(introLoads.size>60)introLoads.clear();
  introLoads.set(f.id,Promise.resolve(loadPreviews(f.serial)).catch(()=>{}).then(()=>askIntro(f)).catch(()=>null))
 }
 return introLoads.get(f.id)
}
// Ce que le lecteur propose de passer : [début, fin] en secondes, et le début du générique de fin.
function segmentsFor(chapters,online,duration){
 const own=chapterSegments(chapters||[],duration),web=online||{},out={intro:own.intro||null,recap:own.recap||null,credits:own.credits||0};
 for(const kind of ['intro','recap'])if(!out[kind]&&web[kind]&&web[kind][1]<duration*.7)out[kind]=web[kind];
 if(!out.credits&&web.credits>duration*.5&&web.credits<duration-5)out.credits=web.credits;
 return out
}
