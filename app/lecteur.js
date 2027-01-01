'use strict';
window.lecteur=(()=>{
 let session=null,alternate=null;
 // La page du module peut être chargée avant le SDK de la TV.
 function nativePlayer(){
  try{
   const api=window.webapis;
   if(api&&api.avplay&&typeof api.avplay.open==='function')return api.avplay
  }catch(e){}
  try{
   if(!alternate&&window.webapis&&window.webapis.avplaystore)alternate=window.webapis.avplaystore.getPlayer();
   if(alternate&&typeof alternate.open==='function')return alternate
  }catch(e){}
  return null
 }
 const bridge=serviceAddress(18552);
 async function mkRequest(path,body,ms=3500){
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),ms);
  try{
   const r=await fetch(bridge+'/'+path,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:c.signal,body});
   const data=await r.json();
   if(!r.ok)throw Error(data.erreur||'lecture');
   return data
  }finally{clearTimeout(timer)}
 }
 // Le service ne suit qu'un fichier à la fois : les ouvertures passent l'une après l'autre.
 let queue=Promise.resolve(),warm=null;
 function openMKV(src,stale){
  const task=queue.then(()=>{
   if(stale&&stale())throw Error('lecture');
   return mkRequest('ouvrir',src,11000)
  });
  queue=task.catch(()=>{});
  return task
 }
 const address=f=>new URL(api(f.url),location.href).href;
 const container=(f,src)=>/\.(mkv|webm)(?:$|[?#])/i.test(f.file||'')||/\.(mkv|webm)(?:$|[?#])/i.test(src)||!/[.](mp4|mov|avi|m4v|ts|m2ts|flv|wmv|mpg|mpeg)$/i.test(f.file||'');
 // Avant l'appui sur Lecture : démarrer le service, puis lire l'en-tête du fichier
 // pendant que sa fiche est à l'écran. Sans fichier, seul le service est démarré.
 function prepare(f){
  if(session||nativePlayer()||!window.poloMKV)return;
  if(!f||!f.url){window.poloMKV().catch(()=>{});return}
  const src=address(f);
  if(!container(f,src)||warm&&warm.src===src)return;
  const w=warm={src,data:null};
  const stale=()=>!!session||warm!==w;
  // Le résultat est gardé même si la lecture a commencé entre-temps : elle l'attend.
  w.pending=window.poloMKV().then(()=>openMKV(src,stale)).then(data=>{w.data=data},()=>{if(warm===w)warm=null});
  // Le format du fichier, pour les pastilles de la fiche.
  return w.pending.then(()=>w.data&&warm===w&&window.loadMarks?loadMarks(f,src,w.data):null)
 }
 // Fichier déjà ouvert depuis la fiche, si le service le suit encore.
 async function opened(src){
  const w=warm;warm=null;
  if(w&&w.src===src){
   await w.pending;
   if(w.data)try{await mkRequest('texte/'+w.data.key+'/0/0',undefined,1500);return w.data}catch(e){}
  }
  return openMKV(src)
 }
 function releaseMKV(s){
  if(!s.mkv)return;
  mkRequest('fermer/'+s.mkv.key).catch(()=>{});
  clearInterval(s.sync);clearInterval(s.display);clearTimeout(s.loadLimit);clearTimeout(s.restart);
  s.video.ontimeupdate=null;s.video.muted=false;
  clearCaption(s);s.mkv=null
 }
 // « Forced », « Forcé », « Forcés » dans le nom d'une piste : elle ne traduit que quelques répliques.
 const forcedName=value=>/\bforc(?:ed|ée?s?)(?![a-zà-ÿ])/i.test(value||'');
 function mkRows(s){
  const build=(t,i)=>{
   const row=track(t.number,{language:t.lang,label:t.name},i);
   row.forced=!!t.forced||!!row.forced;
   row.extra=[row.forced?'Forcés':'',t.name,codecName(t.codec)].filter(Boolean).join(' · ');
   return row
  };
  s.rows=[s.mkv.audio.map(build),[{index:-1,title:'Désactivés'},...s.mkv.subs.map(build)]];
  for(const rows of s.rows)for(const t of rows)if(rows.some(u=>u!==t&&u.title===t.title&&u.extra===t.extra))t.extra+=' · '+t.index;
  s.pick=[s.audioNo,-1]
 }
 // Sous-titres en avance ou en retard sur l'image : le texte est cherché à l'heure décalée.
 const shiftOf=s=>s.mkv&&window.subShift?subShift(s.f):0;
 function paintMKV(s){
  if(s!==session||!s.mkv||s.pick[1]<0||s.video.seeking)return;
  const time=s.video.currentTime*1000-shiftOf(s);
  const line=s.lines.find(t=>t[0]===s.pick[1]&&t[1]<=time&&t[2]>time);
  const text=line?line[3]:'';
  if(s.shownText===text)return;
  s.shownText=text;s.caption.textContent=text;s.caption.hidden=!text
 }
 async function syncMKV(s){
  if(s!==session||!s.mkv||s.pick[1]<0||s.fetching)return;
  const index=s.pick[1],time=Math.max(0,Math.floor(s.video.currentTime*1000-shiftOf(s))||0);
  const id=s.fetching={};
  try{
   const rows=await mkRequest('texte/'+s.mkv.key+'/'+index+'/'+time);
   if(s===session&&s.mkv&&s.fetching===id&&s.pick[1]===index){
    for(const row of rows)row[3]=cleanText(row[3]);
    s.lines=rows;paintMKV(s)
   }
  }catch(e){}finally{if(s.fetching===id)s.fetching=null}
 }
 const audioCodecs={A_DTS:'DTS',A_TRUEHD:'TrueHD',A_AC3:'Dolby Digital',A_EAC3:'Dolby Digital+',A_AAC:'AAC',A_FLAC:'FLAC',A_OPUS:'Opus',A_VORBIS:'Vorbis','A_MPEG/L3':'MP3'};
 const codecName=codec=>audioCodecs[codec]||audioCodecs[String(codec).split('/')[0]]||String(codec).replace(/^(A_|S_TEXT\/)/,'');
 function hideNativeText(v){
  // Les anciennes pistes natives ne doivent pas doubler notre texte.
  Array.from(v.textTracks||[]).forEach(t=>{if(['subtitles','captions'].includes(t.kind))t.mode='disabled'})
 }
 function playMKV(s,index,position,paused,status='Changement de piste audio…'){
  const v=s.video,turn=s.turn=(s.turn||0)+1;
  const target=bridge+'/film/'+s.mkv.key+'/'+index+'.mkv';
  const current=()=>s===session&&s.mkv&&s.turn===turn;
  s.audioNo=index;
  clearTimeout(s.loadLimit);clearTimeout(s.restart);
  if(!s.ready){
   s.loadLimit=setTimeout(()=>{if(current())s.direct()},15000);
   v.onloadedmetadata=()=>{
    if(!current())return;
    clearTimeout(s.loadLimit);s.goodAudio=index;hideNativeText(v);ready(s)
   };
   v.onerror=()=>{if(!current())return;if(s.ready)revive(s,'flux coupé');else s.direct()};
   v.src=target;v.play().catch(()=>{});
   return
  }
  // Libérer le décodeur, relancer la vidéo comme à l'ouverture, puis revenir
  // à la position une fois les images en route.
  s.swap={position,paused};clearCaption(s);
  $('.playStatus').textContent=status;
  function failed(){
   if(!current())return;
   const swap=s.swap;
   if(index===s.goodAudio){revive(s,'flux coupé');return}
   const row=s.rows[0].find(t=>t.index===index),pair=user.pistes[s.key];
   if(pair&&pair[0]===index){pair[0]=null;save()}
   s.pick[0]=s.goodAudio;followAudio(s);markSelected(s);
   s.failure='Piste refusée : '+(row?[row.title,row.extra].filter(Boolean).join(' · '):index);
   notify('La TV ne lit pas cette piste audio. Retour à la précédente.');
   playMKV(s,s.goodAudio,swap.position,swap.paused)
  }
  s.loadLimit=setTimeout(failed,12000);
  v.onerror=v.onloadedmetadata=v.ontimeupdate=null;
  v.pause();v.removeAttribute('src');v.load();
  s.restart=setTimeout(()=>{
   if(!current())return;
   let from=-1;
   v.muted=true;
   v.onerror=failed;
   v.onloadedmetadata=()=>hideNativeText(v);
   v.ontimeupdate=()=>{
    if(!current()||v.seeking||v.currentTime<=0)return;
    if(from<0){
     from=position>1?Math.max(0,Math.min(position,v.duration-3)):0;
     if(from){v.currentTime=from;return}
    }
    if(v.currentTime<=from+.1||!v.videoWidth)return;
    clearTimeout(s.loadLimit);v.ontimeupdate=null;v.muted=false;
    const pause=s.swap.paused;
    s.goodAudio=index;s.swap=null;
    if(pause)v.pause();
    $('.playStatus').textContent='';
    update(s);syncMKV(s);show(s)
   };
   v.src=target;v.play().catch(()=>{})
  },250)
 }
 // Flux perdu en pleine lecture (Freebox injoignable, service arrêté, image figée) : rouvrir le fichier
 // et revenir au même endroit, avec les mêmes pistes. Tant que la Freebox ne répond pas, l'essai est répété.
 // La vidéo d'origine, sans les pistes du service, ne sert que si le service ne démarre plus
 // ou si la lecture échoue quatre fois au même endroit.
 async function revive(s,why){
  if(s!==session||!s.mkv||s.rescue)return;
  const v=s.video,{position,paused}=s.swap||{position:s.currentTime,paused:s.paused};
  const again=s.lost&&Math.abs(s.lost.position-position)<5;
  s.lost={position,count:again?s.lost.count+1:1};
  if(s.lost.count>3){s.direct();return}
  s.failure='Reprise à '+clock(position)+' ('+why+')';
  s.rescue=true;s.still=0;s.swap={position,paused};s.turn++;
  clearTimeout(s.loadLimit);clearTimeout(s.restart);
  v.onerror=v.onloadedmetadata=v.ontimeupdate=null;v.pause();
  const status='Connexion à la Freebox perdue. Reprise automatique…';
  $('.playStatus').textContent=status;
  for(let turn=1,absent=0;s===session;turn++){
   let started=false;
   try{
    await window.poloMKV();started=true;
    if(s!==session)return;
    const data=await openMKV(s.src,()=>s!==session);
    if(s!==session){mkRequest('fermer/'+data.key).catch(()=>{});return}
    s.mkv=data;s.rescue=false;
    playMKV(s,s.audioNo,s.swap.position,s.swap.paused,status);
    return
   }catch(e){
    if(s!==session)return;
    if(!started&&++absent>1){s.rescue=false;s.direct();return}
   }
   await new Promise(ok=>setTimeout(ok,Math.min(5000,turn*1000)))
  }
 }
 // Toutes les demi-secondes : si l'image n'avance plus, le dire, puis rouvrir le flux après dix secondes.
 // Un déplacement peut demander plus de temps au disque.
 function watch(s){
  if(!s.mkv)return;
  const v=s.video;
  if(!s.paused&&!v.ended&&s.duration-s.currentTime>2&&s.currentTime===s.lastTime){
   s.still=(s.still||0)+1;
   if(s.still===3)$('.playStatus').textContent='Chargement…';
   // Le service ne répond plus ou ne suit plus ce fichier : inutile d'attendre.
   if(s.still===4){
    const key=s.mkv.key;
    mkRequest('texte/'+key+'/0/0').catch(()=>{if(s.still>=4&&s.mkv&&s.mkv.key===key)revive(s,'service arrêté')})
   }
   if(s.still>=(v.seeking?30:20))revive(s,'image figée');
   return
  }
  s.lastTime=s.currentTime;
  if(s.still>=3)$('.playStatus').textContent='';
  s.still=0
 }
 async function tryMKV(s,src){
  if(!window.poloMKV||!container(s.f,src))return false;
  $('.playStatus').textContent='Lecture des pistes du fichier…';
  try{
   await window.poloMKV();
   if(session!==s)return true;
   const data=await opened(src);
   if(session!==s){mkRequest('fermer/'+data.key).catch(()=>{});return true}
   s.mkv=data;s.key='mkv:'+src;s.lines=[];
   const first=data.audio.find(t=>t.main)||data.audio[0];
   s.audioNo=first?first.number:0;
   mkRows(s);
   const saved=(user.pistes[s.key]||[])[0],serie=seriesTrack(s,0);
   const preferred=data.audio.some(t=>t.number===saved)?saved:serie!==null?serie:defaultTrack(s,0);
   const v=s.video;
   v.onseeking=()=>{clearCaption(s);s.lines=[];s.fetching=null};
   v.onseeked=()=>syncMKV(s);
   s.sync=setInterval(()=>syncMKV(s),850);
   s.display=setInterval(()=>paintMKV(s),90);
   s.src=src;playMKV(s,preferred||s.audioNo,0,false);
   return true
  }catch(e){
   releaseMKV(s);
   s.reason='MKV · '+({service:'service TV indisponible',plage:'lecture partielle refusée',format:'format non reconnu',entete:'en-tête non lu',adresse:'source incompatible',pistes:'pistes non reconnues'}[e.message]||'lecture directe');
   return false
  }
 }
 function playerStatus(s){
  const audio=s.rows[0].length,subs=s.rows[1].length-1;
  if(s.mkv)return 'MKV · '+audio+' audio · '+subs+' sous-titre'+(subs>1?'s':'')+(s.mkv.images?' · '+s.mkv.images+' non pris en charge':'')+(s.failure?' · '+s.failure:'');
  const name=s.av?'Samsung AVPlay':'Navigateur · '+s.reason;
  return name+' · '+audio+' audio · '+subs+' sous-titre'+(subs>1?'s':'')
 }
 function streamIndex(s,c){
  try{
   if(s.av){
    const type=c?'TEXT':'AUDIO';
    const current=Array.from(s.av.getCurrentStreamInfo()).find(t=>t.type===type);
    if(current&&current.index!=null&&Number(current.index)>=0)return Number(current.index)
   }else{
    const list=Array.from((c?s.video.textTracks:s.video.audioTracks)||[]);
    const i=list.findIndex(t=>c?t.mode==='showing':t.enabled);
    if(i>=0)return i
   }
  }catch(e){}
  return null
 }
 function markSelected(s){
  for(const b of $$('.tracks button[data-a="piste"]'))b.setAttribute('aria-checked',String(s.pick[+b.dataset.col]===+b.dataset.index))
 }
 function checkTrack(s,c,index){
  clearTimeout(s.checks[c]);
  if(index<0)return;
  // La TV peut accepter une commande puis conserver la piste précédente.
  function verify(retry){
   if(session!==s||s.pick[c]!==index)return;
   const actual=streamIndex(s,c);
   if(actual===null||actual===index||!s.rows[c].some(t=>t.index===actual))return;
   if(retry){
    if(!s.seeking)apply(s,c,index,true);
    s.checks[c]=setTimeout(()=>verify(false),1300);
    return
   }
   s.pick[c]=actual;
   if(c)clearCaption(s);
   const pair=user.pistes[s.key];
   if(pair&&pair[c]===index){pair[c]=null;save()}
   if(!c)followAudio(s);
   markSelected(s);notify(c?'La TV a conservé les sous-titres précédents.':'La TV a conservé la piste audio précédente.')
  }
  s.checks[c]=setTimeout(()=>verify(true),1200)
 }
 function defaultTrack(s,c){
  const value=user.languages[c];
  const wanted=value==='Version originale'?firstLanguage(s.f.language):value;
  if(!wanted||value===languageOptions[c][0])return null;
  const rows=s.rows[c].filter(t=>t.title===wanted);
  // À langue égale, éviter les formats que beaucoup de TV Samsung ne décodent pas,
  // et les sous-titres forcés, qui ne traduisent que quelques répliques.
  const row=rows.find(t=>!heavy(s,t)&&!t.forced)||rows.find(t=>!heavy(s,t))||rows[0];
  return row?row.index:null
 }
 const heavy=(s,t)=>!!s.mkv&&s.mkv.audio.some(a=>a.number===t.index&&/^A_(DTS|TRUEHD)/.test(a.codec));
 // Choix fait sur un autre épisode de la série. Il est retrouvé par la langue :
 // les numéros de piste changent d'un fichier à l'autre.
 const seriesKey=s=>s.f.serial?'serie:'+s.f.serial:'';
 function seriesTrack(s,c){
  const pair=seriesKey(s)&&user.pistes[seriesKey(s)],spec=Array.isArray(pair)?pair[c]:null;
  if(typeof spec!=='string'||!spec)return null;
  if(spec==='off')return c?-1:null;
  const [title,forced,extra]=spec.split('|');
  const rows=s.rows[c].filter(t=>t.index>=0&&t.title===title&&(!c||!!t.forced===!!forced));
  const row=rows.find(t=>(t.extra||'')===(extra||''))||rows.find(t=>!heavy(s,t))||rows[0];
  return row?row.index:null
 }
 function keepSeriesTrack(s,c,i){
  const key=seriesKey(s);if(!key)return;
  const row=s.rows[c].find(t=>t.index===i),pair=Array.isArray(user.pistes[key])?user.pistes[key]:[null,null];
  pair[c]=i<0?'off':row?[row.title,row.forced?'f':'',row.extra||''].join('|'):null;
  user.pistes[key]=pair
 }
 // Sous-titres désactivés et audio doublé : la piste forcée, dans la langue du son,
 // traduit les seuls passages en langue étrangère.
 function forcedTrack(s){
  const audio=s.rows[0].find(t=>t.index===s.pick[0]);
  const row=audio&&s.rows[1].find(t=>t.forced&&t.title===audio.title);
  return row?row.index:null
 }
 // Sous-titres désactivés et son dans une autre langue que celle du profil : les sous-titres de cette langue,
 // une piste complète avant une piste forcée. La langue du profil est celle d'« Audio par défaut », le français
 // en « Automatique ». En « Version originale », le profil ne dit pas quelle langue traduire : rien n'est activé.
 // La piste lue fait foi : la langue d'une fiche ne garantit pas un doublage. Si sa langue n'est pas reconnue,
 // la langue d'origine du titre la remplace ; inconnue elle aussi, le son est tenu pour étranger.
 function autoSubtitle(s){
  const value=user.languages[0];
  if(user.languages[1]!==languageOptions[1][0]||value==='Version originale')return null;
  const wanted=value===languageOptions[0][0]?'Français':value;
  const audio=s.rows[0].find(t=>t.index===s.pick[0]);
  const spoken=audio&&!audio.unknown?audio.title:firstLanguage(s.f.language||sheetOf(s.f).language);
  if(spoken===wanted)return null;
  const rows=s.rows[1].filter(t=>t.index>=0&&t.title===wanted);
  const row=rows.find(t=>!t.forced)||rows[0];
  return row?row.index:null
 }
 // Sans choix pour cette vidéo, cette série ou ce profil (s.autoSubs), les sous-titres suivent le son :
 // après un changement de piste audio, ou quand la TV annonce ses pistes après le début de la lecture.
 function followAudio(s){
  if(!s.autoSubs||!s.rows)return;
  let target=autoSubtitle(s);
  if(target===null)target=forcedTrack(s);
  if(target===null)target=-1;
  if(target===s.pick[1])return;
  s.replay=null;
  if(!apply(s,1,target)&&target!==-1)apply(s,1,-1);
  markSelected(s)
 }
 function restoreTrack(s,c){
  const pair=user.pistes&&user.pistes[s.key];
  const saved=pair&&pair[c];
  const explicit=Number.isInteger(saved)&&(saved>=0||c===1&&saved===-1);
  const found=explicit&&s.rows[c].some(t=>t.index===saved);
  let target=found?saved:seriesTrack(s,c);
  if(target===null)target=defaultTrack(s,c);
  if(c===1){
   s.autoSubs=target===null;
   if(target===null)target=autoSubtitle(s);
   if(target===null)target=forcedTrack(s)
  }
  if(found||(!explicit&&target!==null))s.pendingTrack[c]=false;
  if(target!==null&&apply(s,c,target))return;
  if(c===1)apply(s,1,-1)
 }

 const clock=t=>{t=Math.max(0,Math.floor(t)||0);return (t>=3600?Math.floor(t/3600)+':':'')+String(Math.floor(t/60)%60).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
 function track(index,info,n){
  if(typeof info==='string')try{info=JSON.parse(info)}catch(e){info={}}
  info=info||{};
  const raw=info.track_lang||info.language||info.lang||info.track_language||'';
  const code=String(raw).toLowerCase().split(/[-_]/)[0];
  let title=trackLanguage(raw)||trackLanguage(info.label);
  if(!title&&code&&code!=='und')try{const label=new Intl.DisplayNames('fr',{type:'language'}).of(code);if(label&&label!==code)title=label[0].toUpperCase()+label.slice(1)}catch(e){}
  const channels=({1:'Mono',2:'Stéréo',6:'5.1',8:'7.1'})[info.channels]||'';
  // unknown : langue non reconnue, la piste porte alors son numéro. forced : le nom de la piste le dit.
  const forced=forcedName(info.label);
  return Object.assign({index:Number(index),title:title||'Piste '+(n+1),extra:[forced?'Forcés':'',info.fourCC,channels].filter(Boolean).join(' · ')},!title&&{unknown:true},forced&&{forced:true})
 }
 function list(s){
  if(s.mkv){mkRows(s);return}
  const audio=[],sub=[{index:-1,title:'Désactivés'}];
  let selected=-1;
  if(s.av){
   for(const t of Array.from(s.av.getTotalTrackInfo()||[])){
    if(t.index==null||!Number.isInteger(Number(t.index))||t.index<0)continue;
    if(t.type==='AUDIO')audio.push(track(t.index,t.extra_info,audio.length));
    if(t.type==='TEXT')sub.push(track(t.index,t.extra_info,sub.length-1))
   }
   const current=streamIndex(s,0);
   if(current!==null)selected=current
  }else{
   Array.from(s.video.audioTracks||[]).forEach((t,i)=>{audio.push(track(i,t,i));if(t.enabled)selected=i});
   Array.from(s.video.textTracks||[]).forEach((t,i)=>{if(['subtitles','captions'].includes(t.kind))sub.push(track(i,t,sub.length-1))})
  }
  for(const rows of [audio,sub]){
   const names=rows.map(t=>t.title);
   rows.forEach((t,i)=>{if(names.indexOf(t.title)!==names.lastIndexOf(t.title))t.extra=[t.extra,'Piste '+(rows===audio?i+1:i)].filter(Boolean).join(' · ')})
  }
  s.rows=[audio,sub];s.pick=[selected>=0?selected:audio.length?audio[0].index:-1,-1]
 }
 // Les événements d’AVPlay sont horodatés en millisecondes de lecture.
 function clearCaption(s){
  s.captionEnd=0;s.shownText='';
  if(s.caption){s.caption.hidden=true;s.caption.textContent=''}
 }
 function expireCaption(s,ms){
  if(session===s&&s.captionEnd&&ms>=s.captionEnd)clearCaption(s)
 }
 function cleanText(value){
  return String(value).replace(/<br\s*\/?\s*>|\\[Nn]/gi,'\n')
   .replace(/<\/?(?:i|b|u|s|font|span|p|c|v|ruby|rt)\b[^>]*>|\{\\[^}]*\}/gi,'')
   .replace(/&(amp|quot|apos|lt|gt|nbsp|#39);/g,(_,name)=>({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ','#39':"'"}[name])).trim();
 }
 function subtitle(s,duration,value,type){
  if(session!==s||!s.av||!s.overlayText||s.seeking||!s.pick||s.pick[1]<0)return;
  clearCaption(s);
  if(!value)return;
  if(Number(type)===1){
   // Pour les pistes bitmap, confier le dessin au décodeur de la TV.
   try{s.av.setSilentSubtitle(false);s.overlayText=false}
   catch(e){notify('Cette piste utilise des images non prises en charge.')}
   return
  }
  const text=cleanText(value);
  if(!text)return;
  let now=s.currentTime*1000;
  try{const pos=Number(s.av.getCurrentTime());if(Number.isFinite(pos))now=pos}catch(e){}
  const ms=Number(duration);
  s.captionEnd=now+(Number.isFinite(ms)&&ms>0?ms:4000);
  s.caption.textContent=text;s.caption.hidden=false
 }
 function selectSubtitle(s,index){
  const was=s.pick[1],overlay=s.overlayText;
  const paused=s.av.getState()==='PAUSED';
  // Le mode silencieux laisse Poloflix dessiner le texte sans doublon.
  let custom=false;
  try{s.av.setSilentSubtitle(true);custom=true}
  catch(e){if(index<0&&was>=0)throw e}
  s.pick[1]=index;s.overlayText=custom;
  clearCaption(s);
  try{
   if(index>=0){
    try{s.av.setSelectTrack('TEXT',index)}
    catch(e){
     if(!paused)throw e;
     s.av.play();try{s.av.setSelectTrack('TEXT',index)}finally{s.av.pause()}
    }
   }
  }catch(e){
   clearCaption(s);s.pick[1]=was;s.overlayText=overlay;
   try{s.av.setSilentSubtitle(was<0||!!overlay)}catch(ignore){}
   throw e
  }
 }
 function refreshTracks(s){
  if(s.mkv)return;
  if(session!==s||!s.ready)return;
  const before=s.pick,old=s.rows;
  try{list(s)}catch(e){return}
  if(!s.rows[0].length&&old[0].length)s.rows[0]=old[0];
  if(s.rows[1].length===1&&old[1].length>1)s.rows[1]=old[1];
  const changed=JSON.stringify(old)!==JSON.stringify(s.rows);
  for(let c=0;c<2;c++){
   if(s.rows[c].some(t=>t.index===before[c]))s.pick[c]=before[c];
   if(s.pendingTrack[c]&&JSON.stringify(old[c])!==JSON.stringify(s.rows[c]))restoreTrack(s,c)
  }
  // Une piste audio reconnue après coup peut rendre les sous-titres inutiles, ou nécessaires.
  if(changed)followAudio(s);
  if(!$('.tracks').hidden&&!s.menuFrom&&!s.ui.player.classList.contains('tuning')&&changed)renderSheet(s,s.cursor)
 }
 function apply(s,col,index,retry=false){
  if(!s.rows[col].some(t=>t.index===index))return false;
  if(s.mkv){
   if(col===0&&s.rescue)s.audioNo=index;
   else if(col===0&&s.audioNo!==index){
    const swap=s.swap||{position:s.video.currentTime,paused:s.video.paused};
    playMKV(s,index,swap.position,swap.paused)
   }
   s.pick[col]=index;
   if(col===1){clearCaption(s);s.fetching=null;s.lines=[];syncMKV(s)}
   return true
  }
  try{
   if(s.av){
    if(col===0){
     if(retry||index!==streamIndex(s,0)){
      const paused=s.av.getState()==='PAUSED';
      if(paused)s.av.play();
      try{s.av.setSelectTrack('AUDIO',index)}finally{if(paused)s.av.pause()}
     }
    }else selectSubtitle(s,index)
   }else if(col===0){
    const tracks=Array.from(s.video.audioTracks);
    const previous=tracks.find(t=>t.enabled);
    try{
     tracks.forEach((t,i)=>{if(i!==index&&t.enabled)t.enabled=false});
     tracks[index].enabled=true;
     if(!tracks[index].enabled)throw Error('audio')
    }catch(e){if(previous)previous.enabled=true;throw e}
   }else Array.from(s.video.textTracks).forEach((t,i)=>{if(['subtitles','captions'].includes(t.kind))t.mode=i===index?'showing':'disabled'});
   s.pick[col]=index;
   if(!retry)checkTrack(s,col,index);
   return true
  }catch(e){notify('Cette piste est indisponible sur cet appareil.');return false}
 }
 function choose(s,c,i){
  if(c)s.replay=null;
  if(!apply(s,c,i))return;
  s.pendingTrack[c]=false;
  const pair=user.pistes[s.key]||[null,null];
  pair[c]=i;user.pistes[s.key]=pair;keepSeriesTrack(s,c,i);save();
  // Un choix de sous-titres, « Désactivés » compris, garde la main. Un autre son peut en demander d'autres.
  if(c)s.autoSubs=false;else followAudio(s);
  markSelected(s);dismiss(s)
 }
 function openSheet(s){
  if(!s.ready){s.pendingMenu=true;return}
  s.menuFrom=null;refreshTracks(s);renderSheet(s)
 }
 function openChapters(s){
  const list=s.chapterList||[];
  if(!list.length)return;
  const panel=$('.tracks'),now=list.reduce((best,c,i)=>c.t<=s.currentTime+1?i:best,0);
  panel.innerHTML='<div class="trackTitle">Chapitres</div><div class="cols"><section class="chapterList" role="radiogroup" aria-label="Chapitres">'+
   list.map((c,i)=>'<button role="radio" data-a="chapitre" data-index="'+i+'" aria-checked="'+(i===now)+'"><span>'+esc(c.name||'Chapitre '+(i+1))+'<small>'+clock(c.t)+'</small></span>'+icon('check')+'</button>').join('')+'</section></div>';
  panel.hidden=false;$('.player').classList.add('menuOpen');s.menuFrom=s.ui.chapters;show(s);
  point(s,panel.querySelector('[aria-checked="true"]'))
 }
 // Taille et fond suivent le profil. Le décalage suit le fichier, lu par le service MKV.
 const sizeNames=['Petite','Normale','Grande','Très grande'],backNames=['Contour seul','Bandeau sombre','Bandeau noir'];
 const subLook=()=>user.subs||{size:1,back:0};
 function dress(s){
  const look=subLook(),list=s.ui.player.classList;
  ['subSize0','subSize2','subSize3','subBack1','subBack2'].forEach(name=>list.remove(name));
  if(look.size!==1)list.add('subSize'+look.size);
  if(look.back)list.add('subBack'+look.back)
 }
 function shiftName(ms){
  if(!ms)return 'Aucun';
  return (ms>0?'Plus tard de ':'Plus tôt de ')+String(Math.abs(ms)/1000).replace('.',',')+' s'
 }
 const tuneValue=(s,kind)=>kind==='size'?sizeNames[subLook().size]:kind==='back'?backNames[subLook().back]:s.mkv?shiftName(shiftOf(s)):'Indisponible avec ce lecteur';
 function tuneSummary(s){
  const ms=shiftOf(s);
  return [sizeNames[subLook().size],backNames[subLook().back],ms?shiftName(ms).toLowerCase():''].filter(Boolean).join(' · ')
 }
 function openTune(s,kind='size'){
  const panel=$('.tracks'),row=(k,label)=>'<button data-a="reglage" data-kind="'+k+'"'+(k==='shift'&&!s.mkv?' aria-disabled="true"':'')+'><span>'+label+'</span><b>'+esc(tuneValue(s,k))+'</b></button>';
  panel.innerHTML='<div class="trackTitle">Réglage des sous-titres</div><div class="cols"><section class="subSet" aria-label="Réglage des sous-titres">'+
   row('size','Taille')+row('back','Fond')+row('shift','Décalage')+'</section></div>'+
   '<div class="trackFoot"><span>Gauche et droite pour régler · OK sur « Décalage » le remet à zéro</span></div>';
  panel.hidden=false;s.ui.player.classList.add('menuOpen','tuning');show(s);
  point(s,panel.querySelector('[data-kind="'+kind+'"]'))
 }
 // step 0 : OK. Il passe à la valeur suivante, ou annule le décalage.
 function tune(s,kind,step){
  const look=user.subs=Object.assign({},subLook());
  if(kind==='shift'){
   if(!s.mkv||!window.keepSubShift)return;
   const ms=step?Math.max(-10000,Math.min(10000,shiftOf(s)+step*250)):0;
   if(ms===shiftOf(s))return;
   keepSubShift(s.f,ms);s.shownText=null;paintMKV(s);syncMKV(s)
  }else{
   const key=kind==='size'?'size':'back',count=kind==='size'?sizeNames.length:backNames.length;
   const value=step?look[key]+step:(look[key]+1)%count;
   if(value<0||value>=count)return;
   look[key]=value;save();dress(s)
  }
  const cell=$('.tracks [data-kind="'+kind+'"] b');
  if(cell)cell.textContent=tuneValue(s,kind)
 }
 function renderSheet(s,previous){
  const panel=$('.tracks');
  panel.innerHTML='<div class="trackTitle">Audio et sous-titres</div><div class="cols">'+s.rows.map((rows,c)=>
   '<section role="radiogroup" aria-label="'+(c?'Sous-titres':'Audio')+'"><h2>'+(c?'Sous-titres':'Audio')+'</h2>'+
   (rows.length?rows.map(t=>'<button role="radio" data-a="piste" data-col="'+c+'" data-index="'+t.index+'" aria-checked="'+(s.pick[c]===t.index)+'"><span>'+esc(t.title)+(t.extra?'<small>'+esc(t.extra)+'</small>':'')+'</span>'+icon('check')+'</button>').join(''):'<p>Piste par défaut</p>')+
   (c&&rows.length===1?'<p class="noSub">Aucune piste de sous-titres détectée par le lecteur.</p>':'')+
   (c&&rows.length>1?'<button class="subTune" data-a="reglages" data-col="1" data-index="-9"><span>Taille, fond, décalage<small>'+esc(tuneSummary(s))+'</small></span>'+icon('next')+'</button>':'')+'</section>').join('')+'</div>'+
   '<div class="trackFoot"><span>'+esc(playerStatus(s))+'</span></div>';
  panel.hidden=false;$('.player').classList.add('menuOpen');show(s);
  const same=previous&&Array.from(panel.querySelectorAll('button')).find(b=>b.dataset.a===previous.dataset.a&&b.dataset.col===previous.dataset.col&&b.dataset.index===previous.dataset.index);
  point(s,same||$('.tracks [aria-checked="true"]')||panel.querySelector('button'))
 }
 // La sélection du menu ne dépend pas du focus, que la TV peut perdre.
 function point(s,b){
  if(!b)return;
  if(s.cursor)s.cursor.classList.remove('sel');
  s.cursor=b;b.classList.add('sel');b.focus({preventScroll:true});
  const area=b.closest('section'),box=area.getBoundingClientRect(),r=b.getBoundingClientRect();
  if(r.top<box.top+8)area.scrollTop+=r.top-box.top-8;
  else if(r.bottom>box.bottom-8)area.scrollTop+=r.bottom-box.bottom+8
 }
 function menuKey(s,k){
  if(s.cursor.dataset.a==='chapitre'){
   const all=$$('.tracks [data-a="chapitre"]');
   if(k===38||k===40)point(s,all[all.indexOf(s.cursor)+(k===38?-1:1)]);
   return
  }
  if(s.cursor.dataset.a==='reglage'){
   const all=$$('.tracks [data-a="reglage"]');
   if(k===38||k===40)point(s,all[all.indexOf(s.cursor)+(k===38?-1:1)]);
   else tune(s,s.cursor.dataset.kind,k===37?-1:1);
   return
  }
  const col=Number(s.cursor.dataset.col),rows=c=>$$('.tracks [data-col="'+c+'"]'),here=rows(col);
  if(k===38||k===40)point(s,here[here.indexOf(s.cursor)+(k===38?-1:1)]);
  else{
   const c=k===37?0:1,list=rows(c);
   if(c!==col)point(s,list.find(b=>b.getAttribute('aria-checked')==='true')||list[0])
  }
 }
 function dismiss(s){
  if(s.ui.player.classList.contains('tuning')){
   s.ui.player.classList.remove('tuning');renderSheet(s);
   const entry=$('.tracks [data-a="reglages"]');
   if(entry)point(s,entry);
   return
  }
  s.cursor=null;$('.tracks').hidden=true;$('.player').classList.remove('menuOpen');aim(s,s.menuFrom||$('.languages'));s.menuFrom=null;show(s)}
 function show(s){
  const ui=s.ui;
  clearTimeout(s.timer);
  s.skipSince=Date.now();
  if(s.asleep){s.asleep=false;ui.player.classList.remove('sleep');if(s.ready&&!s.swap)draw(s)}
  if(!s.paused&&ui.tracks.hidden&&s.ready)s.timer=setTimeout(()=>{if(s===session){s.asleep=true;ui.player.classList.add('sleep');aim(s,ui.hint.hidden?ui.key:ui.hint)}},4500)
 }
 // Comme dans le menu des pistes, la sélection de la barre ne dépend pas du focus.
 function aim(s,el){
  if(!el)return;
  if(s.spot)s.spot.classList.remove('sel');
  s.spot=el;el.classList.add('sel');el.focus({preventScroll:true})
 }
 // Barre masquée : OK met en pause, gauche et droite déplacent la lecture.
 // Barre visible : les flèches parcourent les boutons, la barre de temps et Fermer.
 function barKey(s,k,asleep){
  const hint=s.ui.hint,pass=s.ui.skip,line=$('.timeline'),play=$('.playKey'),close=$('.player .close');
  const step=k===37?-10:10;
  if(asleep){
   if(k===13){if(s.spot===hint&&!hint.hidden)skip(s);else if(s.spot===pass&&!pass.hidden)passSegment(s);else{aim(s,play);togglePlay(s)}}
   else if(k===37||k===39){aim(s,line);move(s,step)}
   else aim(s,play);
   return
  }
  const buttons=$$('.playerBtns button:not(:disabled)'),i=buttons.indexOf(s.spot);
  if(k===13){if(s.spot===line)togglePlay(s);else s.spot.click()}
  else if(k===9)aim(s,buttons[(i+1)%buttons.length]);
  else if(k===37||k===39){
   if(s.spot===line)move(s,step);
   else if(i>=0)aim(s,buttons[i+(k===37?-1:1)])
  }else{
   const levels=[close,hint,pass,line,i>=0?s.spot:play].filter(x=>!x.hidden);
   aim(s,levels[levels.indexOf(s.spot)+(k===38?-1:1)])
  }
 }
 // Barre masquée : rien n'est redessiné par-dessus l'image.
 function draw(s){
  const ui=s.ui;
  ui.key.textContent=s.paused?'Lecture':'Pause';
  ui.now.textContent=clock(s.currentTime);ui.end.textContent=clock(s.duration);
  const left=s.duration-s.currentTime,end=left>0&&Number.isFinite(left)?new Date(Date.now()+left*1000):null;
  ui.ends.textContent=end?'Fin à '+end.getHours()+'h'+String(end.getMinutes()).padStart(2,'0'):'';
  ui.bar.style.width=(s.duration>0?Math.min(100,s.currentTime*100/s.duration):0)+'%'
 }
 function update(s){
  if(session!==s||!s.ready||s.swap)return;
  try{
   if(!s.seeking)s.currentTime=s.av?s.av.getCurrentTime()/1000:s.video.currentTime;
   s.duration=s.av?s.av.getDuration()/1000:s.video.duration;
   if(s.av)expireCaption(s,s.currentTime*1000);
   measuredTime(s.f,s.duration);
   if(s.marksDirty&&s.duration>0)placeMarks(s);
   if(s.replay&&!s.seeking&&s.currentTime>=s.replay.until)endReplay(s);
   s.paused=s.av?s.av.getState()!=='PLAYING':s.video.paused;
   if(!s.asleep)draw(s);
   offer(s);watch(s);
   if(!s.paused&&!s.seeking&&Date.now()-s.saved>5000){remember(s);s.saved=Date.now()}
  }catch(e){}
 }
 // Repères de chapitres sur la barre, bouton « Chapitres », intro et générique à passer.
 function placeMarks(s){
  s.marksDirty=false;
  const ui=s.ui,list=(s.chapters||[]).filter(c=>c.t<s.duration-2);
  s.chapterList=list.length>1?list:[];
  for(const tick of ui.line.querySelectorAll('b'))tick.remove();
  ui.line.insertAdjacentHTML('beforeend',s.chapterList.filter(c=>c.t>1).map(c=>'<b style="left:'+(100*c.t/s.duration).toFixed(2)+'%"></b>').join(''));
  ui.chapters.hidden=ui.chapters.disabled=!s.chapterList.length;
  s.segments=window.segmentsFor?segmentsFor(s.chapters,s.online,s.duration):{}
 }
 function passSegment(s){
  const span=s.segments&&s.segments[s.skipKind];
  if(span)jump(s,span[1])
 }
 // Au générique de fin ou dans les 40 dernières secondes, OK lance l'épisode suivant si la barre est masquée.
 // Pendant l'intro ou le récap, il les passe : le bouton reste dix secondes, puis OK retrouve la pause.
 function offer(s){
  const ui=s.ui,left=s.duration-s.currentTime,marks=s.segments||{};
  const credits=marks.credits>0&&s.currentTime>=marks.credits;
  const near=!!s.next&&!s.swap&&s.duration>300&&(left<=40||credits)&&!s.paused&&ui.tracks.hidden;
  if(ui.hint.hidden===near)ui.hint.hidden=!near;
  if(near&&s.asleep&&s.spot!==ui.hint)aim(s,ui.hint);
  if(!near&&s.spot===ui.hint)aim(s,ui.key);
  const kind=near||s.swap||!ui.tracks.hidden?'':['recap','intro'].find(k=>marks[k]&&s.currentTime>=marks[k][0]&&s.currentTime<marks[k][1]-1)||'';
  if(kind!==s.skipKind){
   s.skipKind=kind;s.skipSince=Date.now();
   if(kind)ui.skip.innerHTML=icon('next')+(kind==='intro'?'Passer l’intro':'Passer le récap')
  }
  const on=!!kind&&(!s.asleep||Date.now()-s.skipSince<10000);
  if(ui.skip.hidden===on)ui.skip.hidden=!on;
  if(on&&s.asleep&&!s.paused&&s.spot!==ui.skip)aim(s,ui.skip);
  if(!on&&s.spot===ui.skip)aim(s,ui.key)
 }
 // Retour en arrière : « qu'a-t-il dit ? ». Les sous-titres s'affichent jusqu'à l'endroit
 // d'où l'on est parti, puis s'effacent. Un choix dans le menu garde la main.
 function replay(s,from){
  if(user.replaySubs===false||!s.ready||s.swap||!s.rows)return;
  if(s.replay){s.replay.until=Math.max(s.replay.until,from+1);return}
  const now=s.rows[1].find(t=>t.index===s.pick[1]);
  if(now&&now.index>=0&&!now.forced)return;
  const audio=s.rows[0].find(t=>t.index===s.pick[0]),full=s.rows[1].filter(t=>t.index>=0&&!t.forced);
  const row=audio&&full.find(t=>t.title===audio.title)||full.find(t=>t.title===user.languages[1])||full.find(t=>t.title==='Français');
  if(!row)return;
  const back=s.pick[1];
  if(apply(s,1,row.index))s.replay={until:from+1,back}
 }
 function endReplay(s){
  const back=s.replay.back;
  s.replay=null;apply(s,1,back)
 }
 // Dix secondes en avant ou en arrière, depuis la télécommande.
 function move(s,step){
  const from=s.currentTime;
  jump(s,from+step);
  if(step<0&&s.currentTime<from)replay(s,from)
 }
 function skip(s){
  s.ended=true;remember(s,true);
  const next=s.next;stop();playNext(next)
 }
 function jump(s,t){
  if(!s.ready||s.swap||!Number.isFinite(s.duration)||s.duration<=1)return;
  t=Math.min(s.duration-.6,Math.max(.1,t));
  try{
   if(s.av){
    if(s.seeking)return;
    clearCaption(s);s.seeking=true;
    s.av.seekTo(Math.round(t*1000),()=>{s.seeking=false;update(s)},()=>{s.seeking=false;if(s===session)notify('Déplacement indisponible')})
   }else s.video.currentTime=t;
   s.currentTime=t
  }catch(e){s.seeking=false;notify('Déplacement indisponible')}
  show(s);draw(s)
 }
 function togglePlay(s,play){
  if(!s.ready)return;
  try{
   if(s.swap){s.swap.paused=play===undefined?!s.swap.paused:!play;return}
   if(play===undefined)play=s.paused;
   if(s.av){if(play)s.av.play();else s.av.pause()}
   else if(play)s.video.play().catch(()=>{});else s.video.pause();
   update(s);show(s)
  }catch(e){notify('Commande indisponible')}
 }
 function ready(s){
  if(session!==s||s.ready)return;
  clearTimeout(s.limit);s.ready=true;$('.playStatus').textContent='';
  try{list(s)}catch(e){s.rows=[[],[{index:-1,title:'Désactivés'}]];s.pick=[-1,-1]}
  s.pendingTrack=[true,true];
  restoreTrack(s,0);restoreTrack(s,1);
  // Certains fichiers annoncent les pistes après le début de la lecture.
  s.trackTimers=[800,3000,6500].map(ms=>setTimeout(()=>refreshTracks(s),ms));
  if(s.video&&!s.mkv)for(const tracks of [s.video.textTracks,s.video.audioTracks])if(tracks)try{tracks.onaddtrack=()=>refreshTracks(s)}catch(e){}
  // Ne pas écraser la position mémorisée si la préparation a pris plus de 5 s.
  s.saved=Date.now();update(s);
  // Chapitres et format du fichier : lus une fois les images en route, pour ne pas retarder la lecture.
  if(s.mkv&&window.loadMarks)loadMarks(s.f,s.src,s.mkv).then(m=>{if(session===s&&m){s.chapters=m.chapters;s.marksDirty=true}});
  const r=user.resume[s.f.id];if(!s.fromStart&&r&&r.t<s.duration)jump(s,r.t);
  s.poll=setInterval(()=>update(s),500);
  $('.languages').disabled=false;
  if(s.pendingMenu)openSheet(s);
  show(s)
 }
 function stop(){
  const s=session;if(!s)return;
  // Quitté pendant le générique de fin : l'épisode est vu.
  if(s.ready&&!s.ended&&s.currentTime>.5)remember(s,!!(s.segments&&s.segments.credits>0&&s.currentTime>=s.segments.credits));
  releaseMKV(s);
  clearCaption(s);session=null;
  for(const id of [...(s.trackTimers||[]),...s.checks])clearTimeout(id);
  if(s.video)for(const tracks of [s.video.textTracks,s.video.audioTracks])if(tracks)try{tracks.onaddtrack=null}catch(e){}
  for(const id of [s.limit,s.poll,s.timer])clearTimeout(id);
  if(s.av){try{s.av.stop()}catch(e){}try{s.av.close()}catch(e){}}
  if(s.video){s.video.pause();s.video.removeAttribute('src');s.video.load()}
  document.documentElement.classList.remove('nativeTV');document.body.classList.remove('projection','nativeTV')
 }
 function open(f,fromStart=false){
  const sdk=document.getElementById('samsungAPI');
  let av=nativePlayer();
  const reason=!sdk||sdk.dataset.state==='error'?'API Samsung non chargée':sdk.dataset.state==='ok'?'AVPlay indisponible':'API Samsung en attente';
  const s=session={f,av,fromStart,reason,next:nextEpisode(f),checks:[],key:(av?'tv:':'web:')+f.url,paused:true,currentTime:0,saved:Date.now()};
  const src=new URL(api(f.url),location.href).href;
  document.body.classList.add('projection');
  modal('video',(av?'<object type="application/avplayer" id="av"></object>':'<video playsinline></video>')+
   '<button class="btn nextHint" data-a="suivant" hidden>'+icon('play')+'Épisode suivant</button><button class="btn nextHint skipHint" data-a="passer" hidden></button><div class="subtitles" hidden dir="auto"></div><div class="subtitles subSample" aria-hidden="true">Exemple de sous-titres</div><div class="playStatus" role="status">Ouverture de la vidéo…</div><div class="transport"><span class="endsAt"></span><strong>'+esc(f.title)+'</strong>'+
   '<div class="scrub"><span class="timeNow">00:00</span><div class="timeline" tabindex="-1" role="slider" aria-label="Position"><i></i></div><span class="timeEnd">00:00</span></div>'+
   '<div class="playerBtns">'+btn('marche','Lecture','btn primary playKey')+btn('chapitres',icon('stack')+'Chapitres','btn chapters')+
   btn('langues','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 4h18v14h-6l-3 3-3-3H3zM6 10h5m2 0h5M6 14h12"/></svg>Audio et sous-titres','btn languages')+'</div></div><div class="tracks" hidden></div>','player','.playKey');
  s.caption=$('.player .subtitles');
  s.ui={player:$('.player'),key:$('.playKey'),now:$('.timeNow'),end:$('.timeEnd'),bar:$('.timeline i'),hint:$('.nextHint'),skip:$('.skipHint'),ends:$('.endsAt'),line:$('.timeline'),chapters:$('.chapters'),tracks:$('.tracks')};
  s.ui.chapters.hidden=s.ui.chapters.disabled=true;
  dress(s);
  // Intro et générique de l'épisode, d'après TheIntroDB si les chapitres du fichier ne les nomment pas.
  if(f.serial&&window.loadIntro)loadIntro(f).then(x=>{if(session===s&&x){s.online=x;s.marksDirty=true}});
  $('.languages').disabled=true;aim(s,$('.playKey'));
  const end=()=>{if(s===session){s.ended=true;remember(s,true);if(s.next){stop();offerNext(s.next)}else back()}};
  function failed(){
   if(s!==session)return;
   clearTimeout(s.limit);
   if(s.av&&!s.ready){
    s.reason='échec AVPlay · '+s.step;
    clearCaption(s);const player=s.av;s.av=null;
    try{player.stop()}catch(e){}try{player.close()}catch(e){}
    document.documentElement.classList.remove('nativeTV');document.body.classList.remove('nativeTV');
    $('#av').outerHTML='<video playsinline></video>';
    notify('Essai avec le lecteur du navigateur');html();return
   }
   $('.playStatus').textContent='Lecture impossible. Vérifie le format et la connexion à la Freebox. Si elle a redémarré, synchronise à nouveau la TV.';
   show(s)
  }
  async function html(){
   const v=s.video=$('.player video');s.key='web:'+f.url;
   v.onplay=v.onpause=()=>{if(session===s){update(s);show(s)}};
   v.onended=()=>{if(!s.swap)end()};
   s.direct=()=>{
    if(s!==session)return;
    const pos=s.swap?s.swap.position:s.currentTime;
    const paused=s.swap?s.swap.paused:false;
    if(s.mkv)s.reason='MKV · retour à la vidéo originale';
    releaseMKV(s);s.swap=null;
    v.onseeking=v.onseeked=null;s.key='web:'+f.url;
    v.onloadedmetadata=()=>{
     if(session!==s)return;
     if(!s.ready)ready(s);
     else{
      list(s);restoreTrack(s,0);restoreTrack(s,1);
      if(pos&&pos<v.duration)v.currentTime=pos;
      $('.playStatus').textContent='';
      notify('Retour aux pistes du navigateur')
     }
    };
    v.onerror=failed;v.src=src;
    if(!paused)v.play().catch(()=>{if(session===s&&!v.error)show(s)})
   };
   if(!await tryMKV(s,src))s.direct()
  }
  // Laisser le temps au script Samsung de se charger sans bloquer le catalogue.
  const limit=Date.now()+3500;
  function start(){
   if(s!==session)return;
   av=av||nativePlayer();
   if(!av&&sdk&&!sdk.dataset.state&&Date.now()<limit){
    $('.playStatus').textContent='Ouverture du lecteur Samsung…';
    s.limit=setTimeout(start,100);return
   }
   if(!av){
    if(sdk&&sdk.dataset.state)s.reason=sdk.dataset.state==='ok'?'AVPlay indisponible':'API Samsung non chargée';
    html();return
   }
   s.av=av;s.key='tv:'+f.url;
   if(!$('#av')){
    $('.player video').outerHTML='<object type="application/avplayer" id="av"></object>'
   }
   startSamsung()
  }
  start();
  function startSamsung(){
   document.documentElement.classList.add('nativeTV');document.body.classList.add('nativeTV');
   try{
    s.step='ouverture';av.open(src);
    s.step='écran';av.setDisplayRect(0,0,1920,1080);
    try{av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX')}catch(e){}
    s.step='événements';
    av.setListener({onstreamcompleted:()=>{if(s.av)end()},onerror:()=>{if(s.av)failed()},
     onbufferingstart:()=>{if(session===s&&s.av)$('.playStatus').textContent='Chargement…'},
     onbufferingcomplete:()=>{if(session===s&&s.av)$('.playStatus').textContent=''},
     oncurrentplaytime:ms=>expireCaption(s,Number(ms)),
     onsubtitlechange:(duration,value,type)=>subtitle(s,duration,value,type),
     onbufferingprogress:()=>{},ondrmevent:()=>{},onevent:()=>{}});
    try{av.setSilentSubtitle(true)}catch(e){}
    s.step='préparation';s.limit=setTimeout(failed,25000);
    av.prepareAsync(()=>{if(s!==session||!s.av)return;s.step='lecture';try{av.play();ready(s)}catch(e){failed()}},()=>{if(s.av)failed()})
   }catch(e){if(s.av)failed()}
  }
 }
 document.addEventListener('click',e=>{
  const s=session;if(!s)return;
  const b=e.target.closest('button');
  e.stopImmediatePropagation();show(s);
  if(!b){
   if(!$('.tracks').hidden){if(!e.target.closest('.tracks'))dismiss(s);return}
   const bar=e.target.closest('.timeline');
   if(bar)jump(s,s.duration*(e.clientX-bar.getBoundingClientRect().left)/bar.clientWidth);
   else if(e.target.tagName==='VIDEO')togglePlay(s);
   return
  }
  switch(b.dataset.a){
   case 'close':back();break;
   case 'suivant':skip(s);break;
   case 'passer':passSegment(s);break;
   case 'chapitres':openChapters(s);break;
   case 'chapitre':{const c=(s.chapterList||[])[+b.dataset.index];dismiss(s);if(c)jump(s,c.t+.05);break}
   case 'piste':choose(s,+b.dataset.col,+b.dataset.index);break;
   case 'reglages':openTune(s);break;
   case 'reglage':tune(s,b.dataset.kind,0);break;
   case 'langues':openSheet(s);break;
   case 'marche':togglePlay(s);break;
  }
 },true);
 document.addEventListener('keydown',e=>{
  const s=session,k=e.keyCode;if(!s||![8,9,13,19,27,32,37,38,39,40,412,413,415,417,10009,10252].includes(k))return;
  e.preventDefault();e.stopImmediatePropagation();document.body.classList.add('keys');
  const menu=!$('.tracks').hidden,asleep=$('.player').classList.contains('sleep');
  show(s);
  if([8,27,10009].includes(k)){if(menu)dismiss(s);else back();return}
  if(k===413){back();return}
  if([32,19,415,10252].includes(k)){if(!e.repeat)togglePlay(s,k===19?false:k===415?true:undefined);return}
  if(k===13&&e.repeat)return;
  if(menu){
   if(k===13&&s.cursor)s.cursor.click();
   else if(s.cursor&&k>=37&&k<=40)menuKey(s,k);
   return
  }
  if(k===412||k===417){aim(s,$('.timeline'));move(s,k===412?-10:10);return}
  barKey(s,k,asleep)
 },true);
 document.addEventListener('mousemove',()=>{if(session)show(session)});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&session&&session.ready){togglePlay(session,false);remember(session)}});
 window.addEventListener('pagehide',stop);
 for(const key of ['MediaPlay','MediaPause','MediaPlayPause','MediaStop','MediaRewind','MediaFastForward'])try{if(window.tizen)tizen.tvinputdevice.registerKey(key)}catch(e){}
 return {open,stop,prepare}
})();
