'use strict';
window.lecteur=(()=>{
 let session=null;
 const av=window.webapis&&window.webapis.avplay;
 const lang={fr:'Français',fra:'Français',fre:'Français',en:'Anglais',eng:'Anglais',es:'Espagnol',spa:'Espagnol',ja:'Japonais',jpn:'Japonais',de:'Allemand',ger:'Allemand',deu:'Allemand',it:'Italien',ita:'Italien',ko:'Coréen',kor:'Coréen',zh:'Chinois',chi:'Chinois',zho:'Chinois',ar:'Arabe',ara:'Arabe',ru:'Russe',rus:'Russe',pt:'Portugais',por:'Portugais',nl:'Néerlandais',nld:'Néerlandais',dut:'Néerlandais',hi:'Hindi',hin:'Hindi',tr:'Turc',tur:'Turc',pl:'Polonais',pol:'Polonais'};
 const clock=t=>{t=Math.max(0,Math.floor(t)||0);return (t>=3600?Math.floor(t/3600)+':':'')+String(Math.floor(t/60)%60).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
 function track(index,info,n){
  if(typeof info==='string')try{info=JSON.parse(info)}catch(e){info={}}
  info=info||{};
  const code=(info.track_lang||info.language||'').toLowerCase().split(/[-_]/)[0];
  let title=lang[code];
  if(!title&&code&&code!=='und')try{const label=new Intl.DisplayNames('fr',{type:'language'}).of(code);if(label&&label!==code)title=label[0].toUpperCase()+label.slice(1)}catch(e){}
  const channels=({1:'Mono',2:'Stéréo',6:'5.1',8:'7.1'})[info.channels]||'';
  return {index:Number(index),title:title||'Piste '+(n+1),extra:[info.fourCC,channels].filter(Boolean).join(' · ')}
 }
 function list(s){
  const audio=[],sub=[{index:-1,title:'Désactivés'}];
  let selected=-1;
  if(s.av){
   for(const t of s.av.getTotalTrackInfo()){
    if(t.index<0)continue;
    if(t.type==='AUDIO')audio.push(track(t.index,t.extra_info,audio.length));
    if(t.type==='TEXT')sub.push(track(t.index,t.extra_info,sub.length-1))
   }
   try{const playing=s.av.getCurrentStreamInfo().find(t=>t.type==='AUDIO');if(playing)selected=Number(playing.index)}catch(e){}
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
 function apply(s,col,index){
  if(!s.rows[col].some(t=>t.index===index))return false;
  try{
   if(s.av){
    if(col===0){
     if(index!==s.pick[0]){
      const paused=s.av.getState()==='PAUSED';
      if(paused)s.av.play();
      try{s.av.setSelectTrack('AUDIO',index)}finally{if(paused)s.av.pause()}
     }
    }else{
     if(index>=0){
      try{s.av.setSelectTrack('TEXT',index)}
      catch(e){
       if(s.av.getState()!=='PAUSED')throw e;
       s.av.play();try{s.av.setSelectTrack('TEXT',index)}finally{s.av.pause()}
      }
     }
     s.av.setSilentSubtitle(index<0)
    }
   }else if(col===0){
    s.video.audioTracks[index].enabled=true;
    Array.from(s.video.audioTracks).forEach((t,i)=>{if(i!==index)t.enabled=false})
   }else Array.from(s.video.textTracks).forEach((t,i)=>{if(['subtitles','captions'].includes(t.kind))t.mode=i===index?'showing':'disabled'});
   s.pick[col]=index;return true
  }catch(e){notify('Cette piste est indisponible sur cet appareil.');return false}
 }
 function choose(s,c,i){
  if(!apply(s,c,i))return;
  user.pistes=user.pistes||{};user.pistes[s.key]=s.pick.slice();save();
  for(const b of $$('.tracks button[data-col]'))b.setAttribute('aria-checked',String(s.pick[+b.dataset.col]===+b.dataset.index))
 }
 function openSheet(s){
  if(!s.ready){s.pendingMenu=true;return}
  const panel=$('.tracks');
  panel.innerHTML='<div class="trackTitle">Audio et sous-titres</div><div class="cols">'+s.rows.map((rows,c)=>
   '<section role="radiogroup" aria-label="'+(c?'Sous-titres':'Audio')+'"><h2>'+(c?'Sous-titres':'Audio')+'</h2>'+
   (rows.length?rows.map(t=>'<button role="radio" data-a="piste" data-col="'+c+'" data-index="'+t.index+'" aria-checked="'+(s.pick[c]===t.index)+'"><span>'+esc(t.title)+(t.extra?'<small>'+esc(t.extra)+'</small>':'')+'</span>'+icon('check')+'</button>').join(''):'<p>Piste par défaut</p>')+'</section>').join('')+'</div>'+
   '<div class="trackFoot"><span>'+(s.av?'Samsung AVPlay':'Pistes détectées par le navigateur')+'</span>'+btn('retour','Terminé','btn primary')+'</div>';
  panel.hidden=false;$('.player').classList.add('menuOpen');show(s);($('.tracks [aria-checked="true"]')||$('.tracks .btn')).focus()
 }
 function dismiss(s){$('.tracks').hidden=true;$('.player').classList.remove('menuOpen');$('.playKey').focus();show(s)}
 function show(s){
  clearTimeout(s.timer);$('.player').classList.remove('sleep');
  if(!s.paused&&$('.tracks').hidden&&s.ready)s.timer=setTimeout(()=>{if(s===session){$('.player').classList.add('sleep');$('.playKey').focus()}},4500)
 }
 function update(s){
  if(session!==s||!s.ready)return;
  try{
   if(!s.seeking)s.currentTime=s.av?s.av.getCurrentTime()/1000:s.video.currentTime;
   s.duration=s.av?s.av.getDuration()/1000:s.video.duration;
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
    s.seeking=true;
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
  const prev=user.pistes&&user.pistes[s.key];
  if(prev)apply(s,0,prev[0]);
  if(!apply(s,1,prev?prev[1]:-1)&&prev)apply(s,1,-1);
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
  session=null;
  for(const id of [s.limit,s.poll,s.timer])clearTimeout(id);
  if(s.av){try{s.av.stop()}catch(e){}try{s.av.close()}catch(e){}}
  if(s.video){s.video.pause();s.video.removeAttribute('src');s.video.load()}
  document.documentElement.classList.remove('nativeTV');document.body.classList.remove('projection','nativeTV')
 }
 function open(f){
  const s=session={f,av,key:(av?'tv:':'web:')+f.url,paused:true,currentTime:0,saved:Date.now()};
  const src=new URL(api(f.url),location.href).href;
  document.body.classList.add('projection');
  modal('video',(av?'<object type="application/avplayer" id="av"></object>':'<video playsinline></video>')+
   '<div class="playStatus" role="status">Ouverture de la vidéo…</div><div class="transport"><strong>'+esc(f.title)+'</strong>'+
   '<div class="scrub"><span class="timeNow">00:00</span><div class="timeline"><i></i></div><span class="timeEnd">00:00</span></div>'+
   '<div class="playerBtns">'+btn('moins','−10 s')+btn('marche','Lecture','btn primary playKey')+btn('plusdix','+10 s')+
   btn('langues','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 4h18v14h-6l-3 3-3-3H3zM6 10h5m2 0h5M6 14h12"/></svg>Audio et sous-titres','btn languages')+
   (av?'':btn('plein','Plein écran'))+'</div></div><div class="tracks" hidden></div>','player','.playKey');
  $('.languages').disabled=true;
  const end=()=>{if(s===session){s.ended=true;remember(s,true);back()}};
  function failed(){
   if(s!==session)return;
   clearTimeout(s.limit);
   if(s.av&&!s.ready){
    const player=s.av;s.av=null;
    try{player.stop()}catch(e){}try{player.close()}catch(e){}
    document.documentElement.classList.remove('nativeTV');document.body.classList.remove('nativeTV');
    $('#av').outerHTML='<video playsinline></video>';
    notify('Essai avec le lecteur du navigateur');html();return
   }
   $('.playStatus').textContent='Lecture impossible. Vérifie le format et la connexion à la Freebox. Si elle a redémarré, synchronise à nouveau la TV.';
   show(s)
  }
  function html(){
   const v=s.video=$('.player video');s.key='web:'+f.url;
   v.onloadedmetadata=()=>ready(s);v.onerror=failed;v.onended=end;
   v.onplay=v.onpause=()=>{if(session===s){update(s);show(s)}};
   v.src=src;v.play().catch(()=>{if(session===s&&!v.error)show(s)})
  }
  if(!av){html();return}
  document.documentElement.classList.add('nativeTV');document.body.classList.add('nativeTV');
  try{
   av.open(src);av.setDisplayRect(0,0,1920,1080);
   av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
   av.setListener({onstreamcompleted:()=>{if(s.av)end()},onerror:()=>{if(s.av)failed()},
    onbufferingstart:()=>{if(session===s&&s.av)$('.playStatus').textContent='Chargement…'},
    onbufferingcomplete:()=>{if(session===s&&s.av)$('.playStatus').textContent=''},
    oncurrentplaytime:()=>{},onsubtitlechange:()=>{},onbufferingprogress:()=>{},ondrmevent:()=>{},onevent:()=>{}});
   s.limit=setTimeout(failed,25000);
   av.prepareAsync(()=>{if(s!==session||!s.av)return;try{av.play();ready(s)}catch(e){failed()}},()=>{if(s.av)failed()})
  }catch(e){if(s.av)failed()}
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
   case 'retour':dismiss(s);break;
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
   else next=here[here.indexOf(el)+1]||$('.tracks .btn');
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
