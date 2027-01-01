'use strict';
// Bibliothèque du profil : tri et filtres des pages Films et Séries, épisodes absents ou annoncés
// d'une série, rayon « Prochainement » et bilan de ce qui a été regardé. Tout est calculé dans la TV
// à partir du catalogue, du profil et des fiches d'épisodes déjà reçues.

// ——— Tri et filtres ———
// Le tri est gardé avec le profil. « Non vus » et la décennie durent le temps de la séance.
const sortChoices={
 films:[['','Ordre du catalogue'],['recent','Ajouts récents'],['note','Mieux notés'],['annee','Année, du plus récent'],['ancien','Année, du plus ancien'],['court','Durée, du plus court'],['long','Durée, du plus long'],['az','Titre, de A à Z']],
 series:[['','Titre, de A à Z'],['recent','Ajouts récents'],['note','Mieux notées'],['annee','Année, du plus récent'],['ancien','Année, du plus ancien']]
};
const libraryView={films:{unseen:false,decade:0},series:{unseen:false,decade:0}};
const viewKey=()=>page==='series'?'series':'films';
function sortOf(){
 const k=viewKey(),v=user.sort&&user.sort[k]||'';
 return sortChoices[k].some(c=>c[0]===v)?v:''
}
const seenTitle=f=>f.serial?seriesItems(f.serial).every(x=>user.seen[x.id]):!!user.seen[f.id];
const decadeOf=f=>Math.floor((Number(f.year)||0)/10)*10;
const decadesOf=items=>Array.from(new Set(uniqueShows(items).map(decadeOf).filter(Boolean))).sort((a,b)=>b-a);
let libraryItems=[];
function libraryControls(all){
 const k=viewKey(),view=libraryView[k],sort=sortOf(),decades=decadesOf(all);
 libraryItems=all;
 if(!decades.includes(view.decade))view.decade=0;
 const pick=(action,label,on)=>'<button class="btn pickBtn'+(on?' on':'')+'" data-a="'+action+'" aria-haspopup="dialog">'+esc(label)+icon('down')+'</button>';
 // Avec « Masquer les films vus », la page Films ne montre déjà que des films non vus.
 const unseen=k==='films'&&user.hideSeen?'':'<button class="btn pickBtn'+(view.unseen?' on':'')+'" data-a="unseen" aria-pressed="'+view.unseen+'">'+(view.unseen?icon('check'):'')+(k==='series'?'Non terminées':'Non vus')+'</button>';
 return pick('sort','Tri : '+sortChoices[k].find(c=>c[0]===sort)[1],!!sort)+unseen+
  (decades.length>1?pick('decades',view.decade?'Années '+view.decade:'Toutes les années',!!view.decade):'')
}
function arrange(items){
 const k=viewKey(),view=libraryView[k],sort=sortOf();
 let out=items;
 if(view.unseen&&!(k==='films'&&user.hideSeen))out=out.filter(f=>!seenTitle(f));
 if(view.decade)out=out.filter(f=>decadeOf(f)===view.decade);
 if(!sort)return out;
 const name=f=>f.serial?seriesName(f):f.title;
 if(sort==='az')return out.slice().sort((a,b)=>name(a).localeCompare(name(b),'fr',{numeric:true}));
 // Une série vaut par ses épisodes : dernier ajout, meilleure note connue, première année.
 const parts=f=>f.serial?seriesItems(f.serial):[f],most=(f,get)=>Math.max(0,...parts(f).map(x=>Number(get(x))||0));
 const value={recent:f=>most(f,x=>x.addedOnTV),note:f=>most(f,x=>x.rating)||Number(sheetOf(f).rating)||0,
  annee:f=>Number(f.year)||0,ancien:f=>Number(f.year)||0,court:f=>durationSeconds(f),long:f=>durationSeconds(f)}[sort];
 const up=sort==='ancien'||sort==='court';
 // Sans valeur connue, un titre va à la fin. À égalité, l'ordre du catalogue est gardé.
 return out.map(f=>({f,v:value(f)||0})).sort((a,b)=>!a.v-!b.v||(up?a.v-b.v:b.v-a.v)).map(x=>x.f)
}
function pickList(title,rows){
 modal('pick','<h1>'+esc(title)+'</h1><div class="languageList">'+rows.map(([action,label,on])=>btn(action,esc(label)+(on?icon('check'):''),'languageOpt'+(on?' selected':''))).join('')+'</div>','languagePanel','.languageOpt.selected')
}
function applyView(action){
 if(mode)closeBox();
 gridCount=gridStep;render();focusOn($('[data-a="'+action+'"]')||$('.entry button'))
}
actions.sort=()=>{
 const k=viewKey(),now=sortOf();
 pickList(k==='series'?'Trier les séries':'Trier les films',sortChoices[k].map((c,i)=>['sortpick-'+i,c[1],c[0]===now]))
};
actions.sortpick=i=>{
 const k=viewKey(),choice=sortChoices[k][i];
 if(!choice)return;
 user.sort=Object.assign({films:'',series:''},user.sort,{[k]:choice[0]});save();applyView('sort')
};
actions.unseen=()=>{const view=libraryView[viewKey()];view.unseen=!view.unseen;applyView('unseen')};
actions.decades=()=>{
 const now=libraryView[viewKey()].decade;
 pickList('Années de sortie',[['decade-0','Toutes les années',!now],...decadesOf(libraryItems).map(d=>['decade-'+d,'Années '+d,d===now])])
};
actions.decade=i=>{libraryView[viewKey()].decade=i||0;applyView('decades')};

// ——— Épisodes absents ou annoncés ———
// Les fiches d'épisodes disent ce qui existe : ce qui manque sur la Freebox est montré grisé,
// dans les saisons de la Freebox, celles qui manquent entre elles et la saison suivante.
function absentEpisodes(serial){
 if(!internet.online)return [];
 const entries=previews.get(serial),all=entries?films.filter(f=>f.serial===serial&&f.sn>0):[];
 if(!all.length)return [];
 const own=new Set(all.map(f=>f.sn+'-'+f.en)),top=new Map(),today=isoDay(Date.now()),out=[];
 for(const f of all)top.set(f.sn,Math.max(top.get(f.sn)||0,f.en));
 const first=Math.min(...top.keys()),last=Math.max(...top.keys());
 for(const [key,e] of Object.entries(entries)){
  const [sn,en]=key.split('-').map(Number);
  if(!e||!(sn>0)||!(en>0)||own.has(key)||sn<first||sn>last+1)continue;
  // Sans date de diffusion, seul un trou avant un épisode présent est sûr.
  if(!e.date&&!(en<(top.get(sn)||0)))continue;
  out.push({absent:true,serial,sn,en,entry:e,upcoming:!!e.date&&e.date>today})
 }
 return out.sort((a,b)=>a.sn-b.sn||a.en-b.en)
}
const absentMark=list=>list.map(x=>x.sn+'-'+x.en+(x.upcoming?'+':'')).join();
function absentNote(rows){
 const gone=rows.filter(x=>x.absent&&!x.upcoming).length,soon=rows.filter(x=>x.absent&&x.upcoming).length;
 return (gone?' · '+gone+' absent'+(gone>1?'s':''):'')+(soon?' · '+soon+' à venir':'')
}
// Un épisode à venir ne montre ni image ni résumé.
function absentRow(x){
 const e=x.entry,when=previewDate(e),status=x.upcoming?'Prochainement'+(when?' · '+when:''):'Pas sur la Freebox';
 const facts=[e.name?'Épisode '+x.en:'',x.upcoming?'':when].filter(Boolean).join(' · ');
 return '<li class="epAbsent"><button class="epPlay" data-a="absent-'+x.sn+'-'+x.en+'" data-soon="'+(x.upcoming?1:0)+'" aria-disabled="true" aria-label="'+esc('Épisode '+x.en+(e.name?' · '+e.name:'')+' · '+status)+'">'+
  '<span class="epThumb">'+(e.image&&!x.upcoming?'<img class="still" loading="lazy" '+pictureAttr(e.image)+' alt="">':'')+'</span>'+
  '<span class="epName"><strong>'+esc(e.name||'Épisode '+x.en)+'</strong><span class="epFacts">'+(facts?'<span>'+esc(facts)+'</span>':'')+'<span class="epAway">'+esc(status)+'</span></span></span></button></li>'
}
actions.absent=(i,b)=>notify(b.dataset.soon==='1'?'Cet épisode n’est pas encore sorti':'Cet épisode n’est pas sur la Freebox');
// Les fiches arrivent après l'affichage : la liste est refaite si les absents ont changé.
function showAbsent(){
 const el=$('.epBrowser');
 if(!el||(el.dataset.absent||'')===absentMark(absentEpisodes(show)))return;
 const now=document.activeElement,focused=now&&el.contains(now)?now.dataset.a:'',tops=$$('.seasonScroll,.epScroll').map(x=>x.scrollTop);
 el.outerHTML=episodeBrowser(shownEpisodes());
 $$('.seasonScroll,.epScroll').forEach((x,i)=>{x.scrollTop=tops[i]||0});
 if(focused)focusOn($('.epBrowser [data-a="'+focused+'"]:not([hidden])')||$('.epPlay[data-a^="episode-"]')||$('.epPlay'))
}

// ——— Rayon « Prochainement » ———
// Les séries suivies par le profil : commencées, vues, aimées ou dans sa liste, sauf celles qu’il a refusées.
function followedSeries(){
 const ids=new Set([...user.list,...user.like,...Object.keys(user.seen).map(Number),...Object.keys(user.resume).map(Number)]);
 return uniqueShows(visible().filter(f=>f.serial)).filter(f=>{const all=seriesItems(f.serial);return all.some(x=>ids.has(x.id))&&opinionOf(all.map(x=>x.id))!=='dislike'})
}
function nextAired(serial){
 const today=isoDay(Date.now()),limit=isoDay(Date.now()+90*dayMs);
 return absentEpisodes(serial).filter(x=>x.entry.date>=today&&x.entry.date<=limit).sort((a,b)=>a.entry.date.localeCompare(b.entry.date)||a.sn-b.sn||a.en-b.en)[0]||null
}
function airDay(date){
 const today=isoDay(Date.now()),day=new Date(date+'T12:00:00');
 if(date===today)return 'Aujourd’hui';
 if(date===isoDay(Date.now()+dayMs))return 'Demain';
 return day.toLocaleDateString('fr-FR',date<isoDay(Date.now()+7*dayMs)?{weekday:'long'}:{day:'numeric',month:'short'})
}
const upcomingRows=()=>followedSeries().map(f=>({f,next:nextAired(f.serial)})).filter(x=>x.next).sort((a,b)=>a.next.entry.date.localeCompare(b.next.entry.date));
function upcomingRail(){
 if(!internet.online)return '';
 loadFollowed();
 const rows=upcomingRows(),notes=new Map(rows.map(x=>[x.f.serial,'S'+x.next.sn+' E'+x.next.en+' · '+airDay(x.next.entry.date)]));
 return rail('Prochainement',rows.map(x=>x.f).slice(0,24),f=>seriesCard(f,notes.get(f.serial)),'Épisodes annoncés de tes séries')
}
// Une fois par profil et par séance : les fiches gardées sont relues, puis celles des séries en cours
// de diffusion sont redemandées si elles ont plus de trois jours, une par une et jamais pendant une lecture.
let followedFor=null;
function loadFollowed(){
 if(followedFor===user)return;
 const who=followedFor=user,list=followedSeries().map(f=>f.serial).slice(0,60),wait=ms=>new Promise(ok=>setTimeout(ok,ms));
 const mark=()=>upcomingRows().map(x=>x.f.serial+absentMark([x.next])+x.next.entry.date).join();
 (async()=>{
  let asked=0;
  for(const serial of list){
   while(internet.online&&mode==='video')await wait(5000);
   if(!internet.online||who!==user)return;
   const was=mark(),items=films.filter(f=>f.serial===serial);
   let saved=null;
   try{saved=await window.PoloRecord('episodes:'+serial)||null}catch(e){}
   // Fiche absente ou périmée : loadPreviews la demande. Sinon, seule une série encore diffusée est relue.
   let due=internet.online&&previewExpired(saved,items);
   if(due&&asked>=20)continue;
   await Promise.resolve(loadPreviews(serial)).catch(()=>{});
   if(!due&&internet.online&&asked<20&&saved&&!(saved.sheet&&saved.sheet.ended)&&Date.now()-saved.stamp>3*dayMs){
    due=true;await Promise.resolve(loadPreviews(serial,true)).catch(()=>{})
   }
   if(who===user&&was!==mark())refreshHome();
   if(due){asked++;await wait(1500)}
  }
 })().catch(()=>{})
}

// ——— Bilan du profil ———
// Ce qui a été terminé sur Poloflix : les titres « vus ailleurs » de l'historique Netflix ne comptent pas.
let bilanYear=0;
const hoursLabel=s=>{const m=Math.round(s/60);return m<60?m+' min':m<600&&m%60?Math.floor(m/60)+' h '+String(m%60).padStart(2,'0'):Math.round(m/60)+' h'};
const watchSeconds=f=>durationSeconds(f)||(f.min>0?f.min*60:0);
const bilanButton=()=>btn('bilan',icon('star')+'Mon bilan');
function bilanYears(){
 const years=new Set();
 for(const [id,stamp] of Object.entries(user.seen))if(Number(stamp)>1e11&&!user.elsewhere[id]&&by(Number(id)))years.add(new Date(Number(stamp)).getFullYear());
 return Array.from(years).sort((a,b)=>b-a)
}
function bilanData(year){
 const seen=[],add=(map,key,n)=>map.set(key,(map.get(key)||0)+n),top=(map,n)=>Array.from(map).sort((a,b)=>b[1]-a[1]).slice(0,n);
 for(const [id,stamp] of Object.entries(user.seen)){
  const f=by(Number(id)),at=Number(stamp)>1e11?Number(stamp):0;
  if(!f||user.elsewhere[id]||year&&(!at||new Date(at).getFullYear()!==year))continue;
  seen.push({f,at,seconds:watchSeconds(f)})
 }
 let seconds=seen.reduce((sum,x)=>sum+x.seconds,0);
 // Les lectures en cours comptent pour le temps déjà regardé.
 for(const [id,r] of Object.entries(user.resume))if(r&&by(Number(id))&&(!year||new Date(r.stamp).getFullYear()===year))seconds+=Number(r.t)||0;
 const genres=new Map(),shows=new Map(),cast=new Map(),makers=new Map(),spans=new Map(),titles=new Set();
 for(const x of seen){
  for(const g of x.f.genres)add(genres,g,x.seconds);
  if(x.f.serial)add(shows,x.f.serial,x.seconds);
  if(x.at)add(spans,year?new Date(x.at).getMonth():new Date(x.at).getFullYear(),x.seconds);
  // Une série compte une fois pour ses acteurs, quel que soit le nombre d'épisodes vus.
  const key=titleKey(x.f);
  if(titles.has(key))continue;
  titles.add(key);
  const team=credits(x.f.serial?seriesSheet(seriesItems(x.f.serial).concat(x.f)):x.f);
  for(const p of team.filter(p=>p.category==='cast').slice(0,6))add(cast,p.name,1);
  for(const p of team.filter(p=>p.category==='director'||p.category==='creator'))add(makers,p.name,1)
 }
 const movies=seen.filter(x=>!x.f.serial),rated=movies.filter(x=>Number(x.f.rating)>0).sort((a,b)=>b.f.rating-a.f.rating)[0];
 return {seconds,films:movies.length,episodes:seen.length-movies.length,series:shows.size,genres:top(genres,4),shows:top(shows,4),
  cast:top(cast,5).filter(x=>x[1]>1),maker:top(makers,1).filter(x=>x[1]>1)[0]||null,spans,
  longest:movies.slice().sort((a,b)=>b.seconds-a.seconds)[0]||null,rated:rated||null,
  first:year?seen.filter(x=>x.at).sort((a,b)=>a.at-b.at)[0]||null:null}
}
// Barres fines d'une seule teinte : la longueur dit le temps, le texte donne le nom et la valeur.
function bilanBars(rows,value){
 const max=Math.max(1,...rows.map(x=>x[1]));
 return '<ol class="bilanBars">'+rows.map(([name,n])=>'<li><span>'+esc(name)+'</span><b>'+esc(value(n))+'</b><i style="width:'+Math.max(2,100*n/max).toFixed(1)+'%"></i></li>').join('')+'</ol>'
}
function bilanSpans(d,year){
 const now=new Date(),keys=year?Array.from({length:12},(_,i)=>i):Array.from(d.spans.keys()).sort((a,b)=>a-b).slice(-12);
 if(!year&&keys.length<2)return '';
 const max=Math.max(1,...keys.map(k=>d.spans.get(k)||0)),best=keys.find(k=>(d.spans.get(k)||0)===max);
 const label=k=>year?new Date(2000,k,1).toLocaleDateString('fr-FR',{month:'short'}).replace('.',''):String(k);
 const long=k=>year?new Date(2000,k,1).toLocaleDateString('fr-FR',{month:'long'}):String(k);
 return '<section class="bilanBlock bilanTime"><h2>'+(year?'Mois par mois':'Année par année')+'</h2><div class="bilanCols" role="img" aria-label="'+esc(keys.map(k=>long(k)+' : '+hoursLabel(d.spans.get(k)||0)).join(', '))+'">'+
  keys.map(k=>{
   const n=d.spans.get(k)||0,future=year===now.getFullYear()&&k>now.getMonth();
   return '<div'+(future?' class="later"':'')+'><em><b>'+(k===best&&n?esc(hoursLabel(n)):'')+'</b><i style="height:'+(n?Math.max(3,100*n/max).toFixed(1):0)+'%"></i></em><span>'+esc(label(k))+'</span></div>'
  }).join('')+'</div></section>'
}
function bilan(year=bilanYear){
 const years=bilanYears();
 bilanYear=year=years.includes(year)?year:0;
 const d=bilanData(year),tile=(n,label)=>'<div class="bilanTile"><strong>'+esc(n)+'</strong><span>'+esc(label)+'</span></div>';
 const chips=years.length?'<div class="chips bilanYears" data-row role="group" aria-label="Période">'+[0,...years].map(y=>filterButton('bilanyear-'+y,y?String(y):'Depuis toujours',y===year)).join('')+'</div>':'';
 const head='<div class="manageHead">'+btn('close',icon('prev')+'Retour')+'<div><h1>'+(year?'Rétrospective '+year:'Bilan')+' de '+esc(user.name)+'</h1><p>Ce que tu as regardé jusqu’au bout sur Poloflix'+(year?' en '+year:'')+'.</p></div>'+chips+'</div>';
 const fact=(label,x,note)=>x?'<p><span>'+label+'</span> '+esc(x.f.serial?seriesName(x.f)+' · S'+x.f.sn+' E'+x.f.en:x.f.title)+(note?' <small>'+esc(note)+'</small>':'')+'</p>':'';
 const names=(title,rows,unit)=>rows.length?'<h2>'+title+'</h2><ol class="bilanNames">'+rows.map(([name,n])=>'<li><span>'+esc(name)+'</span><b>'+n+' '+unit+'</b></li>').join('')+'</ol>':'';
 const body=!d.films&&!d.episodes?'<p class="empty" role="status">Aucun film ni épisode terminé'+(year?' en '+year:' pour ce profil')+'. Le bilan se remplit au fil des lectures sur Poloflix.</p>':
  '<div class="bilanTiles">'+tile(hoursLabel(d.seconds),'devant Poloflix')+tile(d.films,d.films>1?'films vus':'film vu')+tile(d.episodes,d.episodes>1?'épisodes vus':'épisode vu')+tile(d.series,d.series>1?'séries suivies':'série suivie')+'</div>'+
  '<div class="bilanGrid">'+
  (d.genres.length?'<section class="bilanBlock"><h2>Genres préférés</h2>'+bilanBars(d.genres,hoursLabel)+'</section>':'')+
  (d.shows.length?'<section class="bilanBlock"><h2>Séries les plus regardées</h2>'+bilanBars(d.shows,hoursLabel)+'</section>':'')+
  (d.cast.length?'<section class="bilanBlock">'+names('Visages les plus vus',d.cast,'titres')+'</section>':'')+
  bilanSpans(d,year)+
  '<section class="bilanBlock bilanFacts"><h2>À retenir</h2>'+fact('Premier titre de l’année',d.first,d.first&&new Date(d.first.at).toLocaleDateString('fr-FR',{day:'numeric',month:'long'}))+
   fact('Film le plus long',d.longest,d.longest&&hoursLabel(d.longest.seconds))+fact('Film le mieux noté',d.rated,d.rated&&'★ '+String(d.rated.f.rating).replace('.',','))+
   (d.maker?'<p><span>Derrière la caméra</span> '+esc(d.maker[0])+' <small>'+d.maker[1]+' titres</small></p>':'')+'</section></div>';
 openView('bilan','<section class="managePanel bilanPanel" role="dialog" aria-modal="true" aria-label="Bilan de '+esc(user.name)+'">'+head+'<div class="bilanBody">'+body+'</div></section>',
  year!==0||!years.length?'[data-a="bilanyear-'+year+'"]':'.manageHead [data-a="close"]')
}
actions.bilan=()=>bilan(0);
actions.bilanyear=i=>{bilan(i||0);focusOn($('[data-a="bilanyear-'+bilanYear+'"]'))};
// Le tri est à droite du titre de la page, hors de l'axe des genres : haut y mène, bas en revient.
document.addEventListener('keydown',e=>{
 const k=e.keyCode,el=document.activeElement,sort=$('.entry [data-a="sort"]');
 if(mode||!sort||k!==38&&k!==40||!el||!el.closest)return;
 const first=$('.grid .poster'),chips=$('.genreFilters'),below=chips?el.closest('.genreFilters'):first&&el.closest('.grid')&&el.offsetTop===first.offsetTop;
 const target=k===38&&below?sort:k===40&&el.closest('.entry')?chips&&(chips.querySelector('.on')||chips.querySelector('.chip'))||first:null;
 if(!target)return;
 e.preventDefault();e.stopImmediatePropagation();document.body.classList.add('keys');focusOn(target)
},true);
