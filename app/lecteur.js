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
 const bridge='http://127.0.0.1:18551';
 async function mkRequest(path,body,ms=3500){
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),ms);
  try{
   const r=await fetch(bridge+'/'+path,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:c.signal,body});
   const data=await r.json();
   if(!r.ok)throw Error(data.erreur||'lecture');
   return data
  }finally{clearTimeout(timer)}
 }
 function releaseMKV(s){
  if(!s.mkv)return;
  mkRequest('fermer/'+s.mkv.key).catch(()=>{});
  clearInterval(s.sync);clearInterval(s.display);clearTimeout(s.loadLimit);
  clearCaption(s);s.mkv=null
 }
 function mkRows(s){
  const build=(t,i)=>{
   const row=track(t.number,{language:t.lang,label:t.name},i);
   row.extra=[t.forced?'Forcés':'',t.name||t.codec.replace(/^(A_|S_TEXT\/)/,'')].filter(Boolean).join(' · ');
   return row
  };
  s.rows=[s.mkv.audio.map(build),[{index:-1,title:'Désactivés'},...s.mkv.subs.map(build)]];
  for(const rows of s.rows)for(const t of rows)if(rows.some(u=>u!==t&&u.title===t.title&&u.extra===t.extra))t.extra+=' · '+t.index;
  s.pick=[s.audioNo,-1]
 }
 function paintMKV(s){
  if(s!==session||!s.mkv||s.pick[1]<0||s.video.seeking)return;
  const time=s.video.currentTime*1000;
  const line=s.lines.find(t=>t[0]===s.pick[1]&&t[1]<=time&&t[2]>time);
  const text=line?cleanText(line[3]):'';
  if(s.caption.textContent!==text)s.caption.textContent=text;
  s.caption.hidden=!text
 }
 async function syncMKV(s){
  if(s!==session||!s.mkv||s.pick[1]<0||s.fetching)return;
  const index=s.pick[1],time=Math.floor(s.video.currentTime*1000)||0;
  const id=s.fetching={};
  try{
   const rows=await mkRequest('texte/'+s.mkv.key+'/'+index+'/'+time);
   if(s===session&&s.mkv&&s.fetching===id&&s.pick[1]===index){s.lines=rows;paintMKV(s)}
  }catch(e){}finally{if(s.fetching===id)s.fetching=null}
 }
 function playMKV(s,index,position,paused){
  const v=s.video;
  const target=bridge+'/film/'+s.mkv.key+'/'+index+'.mkv';
  const swap=s.ready;
  s.audioNo=index;
  if(swap){
   s.swap={position,paused};clearCaption(s);
   $('.playStatus').textContent='Changement de piste audio…'
  }
  clearTimeout(s.loadLimit);
  s.loadLimit=setTimeout(()=>{if(s===session&&s.mkv)s.direct()},15000);
  v.onloadedmetadata=()=>{
   if(session!==s||!s.mkv||s.audioNo!==index)return;
   clearTimeout(s.loadLimit);
   // Les anciennes pistes natives ne doivent pas doubler notre texte.
   Array.from(v.textTracks||[]).forEach(t=>{if(['subtitles','captions'].includes(t.kind))t.mode='disabled'});
   if(swap){
    $('.playStatus').textContent='';
    if(position>0&&position<v.duration)v.currentTime=position;
    s.swap=null;
    if(!paused)v.play().catch(()=>{});
    update(s);syncMKV(s);show(s)
   }else ready(s)
  };
  v.onerror=()=>{if(s===session&&s.mkv&&s.audioNo===index)s.direct()};
  v.src=target;
  if(swap||paused)v.load();
  else v.play().catch(()=>{})
 }
 async function tryMKV(s,src){
  if(!window.poloMKV||!(/\.(mkv|webm)(?:$|[?#])/i.test(s.f.file||'')||/\.(mkv|webm)(?:$|[?#])/i.test(src)||!/[.](mp4|mov|avi|m4v|ts|m2ts|flv|wmv|mpg|mpeg)$/i.test(s.f.file||'')))return false;
  $('.playStatus').textContent='Lecture des pistes du fichier…';
  try{
   await window.poloMKV();
   if(session!==s)return true;
   const data=await mkRequest('ouvrir',src,11000);
   if(session!==s){mkRequest('fermer/'+data.key).catch(()=>{});return true}
   s.mkv=data;s.key='mkv:'+src;s.lines=[];
   const first=data.audio.find(t=>t.main)||data.audio[0];
   s.audioNo=first?first.number:0;
   mkRows(s);
   const saved=(user.pistes[s.key]||[])[0];
   const preferred=data.audio.some(t=>t.number===saved)?saved:defaultTrack(s,0);
   const v=s.video;
   v.onseeking=()=>{clearCaption(s);s.lines=[];s.fetching=null};
   v.onseeked=()=>syncMKV(s);
   s.sync=setInterval(()=>syncMKV(s),850);
   s.display=setInterval(()=>paintMKV(s),90);
   playMKV(s,preferred||s.audioNo,0,false);
   return true
  }catch(e){
   releaseMKV(s);
   s.reason='MKV · '+({service:'service TV indisponible',plage:'lecture partielle refusée',format:'format non reconnu',entete:'en-tête non lu',adresse:'source incompatible',pistes:'pistes non reconnues'}[e.message]||'lecture directe');
   return false
  }
 }
 function playerStatus(s){
  const audio=s.rows[0].length,subs=s.rows[1].length-1;
  if(s.mkv)return 'MKV · '+audio+' audio · '+subs+' sous-titre'+(subs>1?'s':'')+(s.mkv.images?' · '+s.mkv.images+' non pris en charge':'');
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
  for(const b of $$('.tracks button[data-col]'))b.setAttribute('aria-checked',String(s.pick[+b.dataset.col]===+b.dataset.index))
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
   markSelected(s);notify(c?'La TV a conservé les sous-titres précédents.':'La TV a conservé la piste audio précédente.')
  }
  s.checks[c]=setTimeout(()=>verify(true),1200)
 }
 function originalLanguage(f){
  const first=String(f.language||'').split(/[,;/|]|\s+et\s+/i)[0].trim();
  return languageName(first)
 }
 function languageName(input){
  const value=String(input||'').trim().toLowerCase();
  const code=value.split(/[-_]/)[0];
  const aliases={english:'Anglais',french:'Français',korean:'Coréen',japanese:'Japonais',german:'Allemand',spanish:'Espagnol',italian:'Italien',chinese:'Chinois',mandarin:'Chinois',portuguese:'Portugais'};
  return trackLanguages[code]||aliases[value]||langChoices.find(name=>norm(name)===norm(value))||''
 }
 function defaultTrack(s,c){
  const value=user.languages[c];
  const wanted=value==='Version originale'?originalLanguage(s.f):value;
  if(!wanted||value===languageOptions[c][0])return null;
  const row=s.rows[c].find(t=>t.title===wanted);
  return row?row.index:null
 }
 function restoreTrack(s,c){
  const pair=user.pistes&&user.pistes[s.key];
  const saved=pair&&pair[c];
  const explicit=Number.isInteger(saved)&&(saved>=0||c===1&&saved===-1);
  const found=explicit&&s.rows[c].some(t=>t.index===saved);
  const target=found?saved:defaultTrack(s,c);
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
  let title=languageName(raw)||languageName(info.label);
  if(!title&&code&&code!=='und')try{const label=new Intl.DisplayNames('fr',{type:'language'}).of(code);if(label&&label!==code)title=label[0].toUpperCase()+label.slice(1)}catch(e){}
  const channels=({1:'Mono',2:'Stéréo',6:'5.1',8:'7.1'})[info.channels]||'';
  return {index:Number(index),title:title||'Piste '+(n+1),extra:[info.fourCC,channels].filter(Boolean).join(' · ')}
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
  s.captionEnd=0;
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
  for(let c=0;c<2;c++){
   if(s.rows[c].some(t=>t.index===before[c]))s.pick[c]=before[c];
   if(s.pendingTrack[c]&&JSON.stringify(old[c])!==JSON.stringify(s.rows[c]))restoreTrack(s,c)
  }
  if(!$('.tracks').hidden&&JSON.stringify(old)!==JSON.stringify(s.rows))renderSheet(s,document.activeElement)
 }
 function apply(s,col,index,retry=false){
  if(!s.rows[col].some(t=>t.index===index))return false;
  if(s.mkv){
   if(col===0&&s.audioNo!==index){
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
  if(!apply(s,c,i))return;
  s.pendingTrack[c]=false;
  const pair=user.pistes[s.key]||[null,null];
  pair[c]=i;user.pistes[s.key]=pair;save();
  markSelected(s);dismiss(s)
 }
 function openSheet(s){
  if(!s.ready){s.pendingMenu=true;return}
  refreshTracks(s);renderSheet(s)
 }
 function renderSheet(s,previous){
  const panel=$('.tracks');
  panel.innerHTML='<div class="trackTitle">Audio et sous-titres</div><div class="cols">'+s.rows.map((rows,c)=>
   '<section role="radiogroup" aria-label="'+(c?'Sous-titres':'Audio')+'"><h2>'+(c?'Sous-titres':'Audio')+'</h2>'+
   (rows.length?rows.map(t=>'<button role="radio" data-a="piste" data-col="'+c+'" data-index="'+t.index+'" aria-checked="'+(s.pick[c]===t.index)+'"><span>'+esc(t.title)+(t.extra?'<small>'+esc(t.extra)+'</small>':'')+'</span>'+icon('check')+'</button>').join(''):'<p>Piste par défaut</p>')+
   (c&&rows.length===1?'<p class="noSub">Aucune piste de sous-titres détectée par le lecteur.</p>':'')+'</section>').join('')+'</div>'+
   '<div class="trackFoot"><span>'+esc(playerStatus(s))+'</span></div>';
  panel.hidden=false;$('.player').classList.add('menuOpen');show(s);
  const same=previous&&Array.from(panel.querySelectorAll('button')).find(b=>b.dataset.a===previous.dataset.a&&b.dataset.col===previous.dataset.col&&b.dataset.index===previous.dataset.index);
  (same||$('.tracks [aria-checked="true"]')||panel.querySelector('button')).focus()
 }
 function dismiss(s){$('.tracks').hidden=true;$('.player').classList.remove('menuOpen');$('.playKey').focus();show(s)}
 function show(s){
  clearTimeout(s.timer);$('.player').classList.remove('sleep');
  if(!s.paused&&$('.tracks').hidden&&s.ready)s.timer=setTimeout(()=>{if(s===session){$('.player').classList.add('sleep');$('.playKey').focus()}},4500)
 }
 function update(s){
  if(session!==s||!s.ready||s.swap)return;
  try{
   if(!s.seeking)s.currentTime=s.av?s.av.getCurrentTime()/1000:s.video.currentTime;
   s.duration=s.av?s.av.getDuration()/1000:s.video.duration;
   if(s.av)expireCaption(s,s.currentTime*1000);
   measuredTime(s.f,s.duration);
   s.paused=s.av?s.av.getState()!=='PLAYING':s.video.paused;
   $('.playKey').textContent=s.paused?'Lecture':'Pause';
   $('.timeNow').textContent=clock(s.currentTime);$('.timeEnd').textContent=clock(s.duration);
   $('.timeline i').style.width=(s.duration>0?Math.min(100,s.currentTime*100/s.duration):0)+'%';
   if(!s.paused&&!s.seeking&&Date.now()-s.saved>5000){remember(s);s.saved=Date.now()}
  }catch(e){}
 }
 function jump(s,t){
  if(!s.ready||!Number.isFinite(s.duration)||s.duration<=1)return;
  t=Math.min(s.duration-.6,Math.max(.1,t));
  try{
   if(s.av){
    if(s.seeking)return;
    clearCaption(s);s.seeking=true;
    s.av.seekTo(Math.round(t*1000),()=>{s.seeking=false;update(s)},()=>{s.seeking=false;if(s===session)notify('Déplacement indisponible')})
   }else s.video.currentTime=t;
   s.currentTime=t
  }catch(e){s.seeking=false;notify('Déplacement indisponible')}
  show(s)
 }
 function togglePlay(s,play){
  if(!s.ready)return;
  try{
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
  update(s);
  const r=user.resume[s.f.id];if(r&&r.t<s.duration)jump(s,r.t);
  s.poll=setInterval(()=>update(s),500);
  $('.languages').disabled=false;
  if(s.pendingMenu)openSheet(s);
  show(s)
 }
 function stop(){
  const s=session;if(!s)return;
  if(s.ready&&!s.ended&&s.currentTime>.5)remember(s);
  releaseMKV(s);
  clearCaption(s);session=null;
  for(const id of [...(s.trackTimers||[]),...s.checks])clearTimeout(id);
  if(s.video)for(const tracks of [s.video.textTracks,s.video.audioTracks])if(tracks)try{tracks.onaddtrack=null}catch(e){}
  for(const id of [s.limit,s.poll,s.timer])clearTimeout(id);
  if(s.av){try{s.av.stop()}catch(e){}try{s.av.close()}catch(e){}}
  if(s.video){s.video.pause();s.video.removeAttribute('src');s.video.load()}
  document.documentElement.classList.remove('nativeTV');document.body.classList.remove('projection','nativeTV')
 }
 function open(f){
  const sdk=document.getElementById('samsungAPI');
  let av=nativePlayer();
  const reason=!sdk||sdk.dataset.state==='error'?'API Samsung non chargée':sdk.dataset.state==='ok'?'AVPlay indisponible':'API Samsung en attente';
  const s=session={f,av,reason,checks:[],key:(av?'tv:':'web:')+f.url,paused:true,currentTime:0,saved:Date.now()};
  const src=new URL(api(f.url),location.href).href;
  document.body.classList.add('projection');
  modal('video',(av?'<object type="application/avplayer" id="av"></object>':'<video playsinline></video>')+
   '<div class="subtitles" hidden dir="auto"></div><div class="playStatus" role="status">Ouverture de la vidéo…</div><div class="transport"><strong>'+esc(f.title)+'</strong>'+
   '<div class="scrub"><span class="timeNow">00:00</span><div class="timeline"><i></i></div><span class="timeEnd">00:00</span></div>'+
   '<div class="playerBtns">'+btn('moins','−10 s')+btn('marche','Lecture','btn primary playKey')+btn('plusdix','+10 s')+
   btn('langues','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 4h18v14h-6l-3 3-3-3H3zM6 10h5m2 0h5M6 14h12"/></svg>Audio et sous-titres','btn languages')+
   (av?'':btn('plein','Plein écran'))+'</div></div><div class="tracks" hidden></div>','player','.playKey');
  s.caption=$('.player .subtitles');
  $('.languages').disabled=true;
  const end=()=>{if(s===session){s.ended=true;remember(s,true);back()}};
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
    $('.player video').outerHTML='<object type="application/avplayer" id="av"></object>';
    const full=$('.player [data-a="plein"]');if(full)full.remove()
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
   case 'piste':choose(s,+b.dataset.col,+b.dataset.index);break;
   case 'langues':openSheet(s);break;
   case 'marche':togglePlay(s);break;
   case 'moins':case 'plusdix':jump(s,s.currentTime+(b.dataset.a==='moins'?-10:10));break;
   case 'plein':if(document.fullscreenElement)document.exitFullscreen();else if($('.player').requestFullscreen)$('.player').requestFullscreen().catch(()=>{});break
  }
 },true);
 document.addEventListener('keydown',e=>{
  const s=session,k=e.keyCode;if(!s||![8,9,13,19,27,32,37,38,39,40,412,413,415,417,10009,10252].includes(k))return;
  e.preventDefault();e.stopImmediatePropagation();document.body.classList.add('keys');
  const el=document.activeElement,menu=!$('.tracks').hidden;
  show(s);
  if([8,27,10009].includes(k)){if(menu)dismiss(s);else back();return}
  if(k===413){back();return}
  if([32,19,415,10252].includes(k)){togglePlay(s,k===19?false:k===415?true:undefined);return}
  if(k===13){if(el&&el.closest('.player')&&el.tagName==='BUTTON')el.click();else togglePlay(s);return}
  if(menu){
   const col=Number(el.dataset.col),rows=c=>$$('.tracks [data-col="'+c+'"]'),here=rows(col);
   let next;
   if(k===37||k===39)next=rows(k===37?0:1).find(b=>b.getAttribute('aria-checked')==='true');
   else if(k===38)next=here.length?here[Math.max(here.indexOf(el)-1,0)]:$('.tracks [aria-checked="true"]');
   else next=here[here.indexOf(el)+1];
   if(next){next.focus();next.scrollIntoView({block:'nearest'})}return
  }
  if(k===38||k===40){openSheet(s);return}
  if(k===9){const buttons=$$('.playerBtns button:not(:disabled)');buttons[(buttons.indexOf(el)+1)%buttons.length].focus();return}
  jump(s,s.currentTime+([37,412].includes(k)?-10:10))
 },true);
 document.addEventListener('mousemove',()=>{if(session)show(session)});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&session&&session.ready){togglePlay(session,false);remember(session)}});
 window.addEventListener('pagehide',stop);
 for(const key of ['MediaPlay','MediaPause','MediaPlayPause','MediaStop','MediaRewind','MediaFastForward'])try{if(window.tizen)tizen.tvinputdevice.registerKey(key)}catch(e){}
 return {open,stop}
})();
