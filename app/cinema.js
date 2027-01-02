'use strict';
const localBox=true,ecriture=[],composition=[],roles=[];
const splitNames=s=>String(s||'').split(/,\s*| et /).map(x=>x.trim()).filter(Boolean);
function filmPic(f){return f.art||''}
// Une même personne peut réaliser et écrire : une seule vignette porte ses deux métiers.
function addMember(members,name,role,category,photo){
 if(!name)return;
 const prior=members.find(x=>norm(x.name)===norm(name)&&(x.category===category||category!=='cast'&&x.category!=='cast'));
 if(!prior){members.push({name,role,category,photo:photo||''});return}
 if(photo)prior.photo=photo;
 if(prior.category===category){if(role&&role!=='Distribution')prior.role=role}
 else if(!prior.also){prior.also=category;prior.role+=' et '+role.toLowerCase()}
}
function credits(f){
 const members=[],add=(...member)=>addMember(members,...member);
 const own=f.people||[],online=sheetOf(f).people||[];
 // Les fiches en ligne ne comblent que ce qui manque : réalisation ou distribution.
 const rich=own.concat(online.filter(p=>p.category==='cast'?!f.cast&&!own.some(x=>x.category==='cast'):!f.director&&!own.some(x=>x.category!=='cast')));
 for(const p of rich.filter(x=>x.category!=='cast'))add(p.name,p.role,p.category,p.photo);
 for(const n of splitNames(f.director))if(!members.some(x=>x.name===n))add(n,'Réalisation','director');
 for(const n of splitNames(String(f.writers||'').replace(/\([^)]*\)/g,'')))add(n,'Scénario','writer');
 const known=!f.relinked&&roles[f.id];
 splitNames(f.cast).forEach((name,i)=>add(name,known&&known[i]||'Distribution','cast'));
 for(const p of rich.filter(x=>x.category==='cast'))add(p.name,p.role||'Distribution','cast',p.photo);
 for(const m of members){
  const same=online.find(p=>norm(p.name)===norm(m.name)&&(p.photo||p.tmdb));
  if(same){if(!m.photo)m.photo=same.photo;m.tmdb=same.tmdb}
 }
 joinTeam(members,f);
 return members.filter(p=>p.category!=='cast').concat(members.filter(p=>p.category==='cast'))
}
function face(p){
 const initials=p.name.split(/\s+/).slice(0,2).map(x=>x[0]).join('');
 return '<span class="face"><span>'+esc(initials)+'</span>'+(p.photo?'<img '+pictureAttr(p.photo)+' alt="">':'')+'</span>'
}
function personButton(p,i){
 const liked=likesPerson(p.name);
 return '<button class="personTile" data-a="person-'+i+'" data-who="'+esc(p.name)+'" aria-label="'+esc(p.name+' · '+p.role+(liked?' · Aimé':''))+'">'+face(p)+'<span class="who"><strong>'+esc(p.name)+(liked?' <span class="likedPerson">'+icon('heart')+'</span>':'')+'</strong><span>'+esc(p.role)+'</span></span>'+'</button>'
}
const synopsisOf=f=>f.story&&f.story!==f.file?f.story:sheetOf(f).story||'';
// Le début d'un résumé, sans couper une phrase : la première, et la suivante si elle est très courte.
// Le point d'une initiale ou d'une abréviation (« M. », « Dr. ») ne termine pas une phrase.
function leadOf(text){
 const clean=String(text||'').replace(/\s+/g,' ').trim(),end=/[.!?…]+["»”)]*(?= )/g;
 let m;
 while(m=end.exec(clean)){
  const stop=m.index+m[0].length;
  if(stop>=60&&/^ [«"“(—–-]? ?[A-ZÀ-ÖØ-Þ0-9]/.test(clean.slice(stop))&&!/(?:^|[\s.(«"’'-])(?:[A-ZÀ-Þ]|MM|Mr|Mrs|Ms|Dr|Pr|St|Jr|Sr)\.$/.test(clean.slice(0,stop)))return shorten(clean.slice(0,stop),300)
 }
 return shorten(clean,300)
}
// En haut de la fiche, un texte court : l'accroche du film selon TMDB, sinon le début du résumé. Le résumé
// complet est dans « À propos », sauf si le haut le montre déjà en entier. Pour un épisode, celui de la série le suit.
function storyOf(f){
 const text=(previewOf(f)||{}).story||synopsisOf(f),top=!f.serial&&teamOf(f).tagline||leadOf(text)||'Résumé indisponible.';
 const plain=t=>String(t||'').replace(/\s+/g,' ').trim();
 return {top,full:[...new Set([text,f.serial?synopsisOf(f):''])].filter(t=>t&&plain(t)!==top)}
}
const aboutBlock=full=>full.length?'<div class="about">'+full.map(t=>'<p>'+esc(t)+'</p>').join('')+'</div>':'';
// L'accroche et les résumés en ligne arrivent après l'ouverture de la fiche.
function showStory(f){
 const {top,full}=storyOf(f),old=$('.specCols .about');
 $('.filmPanel .plot').textContent=top;
 if(old)old.remove();
 $('.specCols').insertAdjacentHTML('beforeend',aboutBlock(full))
}
let loadFilmExtras;
function details(f,sel){
 if(f.remote&&!internet.online)return;
 active=f;
 const r=user.resume[f.id],pic=releaseArt(f),wide=releaseBackdrop(f),team=credits(f);
 const picture=wide||pic;
 const art=picture?'<div class="filmBg '+(wide?'':'soft')+'"><img alt="" '+posterAttr(f,picture)+'></div>':'';
 const resume=r?'Reprendre à '+resumeTime(r):'';
 const playText=available[f.id]?(resume||'Lecture'):'Lire mon fichier';
 const story=storyOf(f);
 const directors=team.filter(x=>x.category==='director'||x.category==='creator');
 const tags=()=>[f.year,timeLabel(f),...f.genres.slice(0,3)].filter(Boolean).map(t=>'<span>'+esc(t)+'</span>').join('')+techBadges(f);
 const label=directors.length&&directors[0].category==='creator'?'Création':'Réalisation';
 // Une nouveauté n'est pas sur la Freebox : ses plateformes ou la lecture grisée, ni liste, ni J'aime, ni masquage.
 // Une nouveauté présente sur la Freebox garde sa lecture, suivie de ses plateformes.
 const controls=f.remote?absentControls(f):
  btn('play',icon('play')+playText,'btn primary')+offerButtons(f)+listbtn(f)+opinionButton([f.id])+btn('hide',icon('hide'),'btn round','Masquer ce titre');
 const facts=()=>[['Titre original',f.original!==f.title?f.original:''],['Sortie',f.remote&&frenchDay(f.released)],['Disponible sur',offerNames(f)&&offerNames(f)+' (source : JustWatch)'],['Scénario',f.writers||(!f.relinked&&ecriture[f.id])],['Musique',!f.relinked&&composition[f.id]],['Pays',f.country],['Langue originale',f.language||(!f.relinked&&roles[f.id]&&([11,14,15,16].includes(f.id)?'français':f.id===18?'japonais':f.id===8?'coréen':'anglais'))],['Genres',f.genres.join(', ')],['Année',f.year],['Image',techOf(f).video],['Son',techOf(f).audio]].filter(v=>v[1]).map(([a,b])=>'<p><span>'+a+'</span> '+esc(b)+'</p>').join('');
 const heading='<div class="filmHead">'+art+'<div class="filmWords"><div class="filmType">'+esc(f.serial?episodeHeading(f):f.remote?(sagaOf(f)?'Film · Saga '+sagaOf(f).name:'Film · Nouveauté'):'Film')+'</div><h1 id="filmTitle">'+esc(f.title)+'</h1><div class="filmMeta">'+tags()+'</div>'+
 (directors.length?'<p class="maker">'+label+' <b>'+esc(directors.map(p=>p.name).join(' et '))+'</b></p>':'')+
 '<div class="filmScores'+(scoresAwaited(f)?' wait':'')+'">'+scoreBadges(f)+'</div>'+
 '<p class="plot">'+esc(story.top)+'</p>'+
 '<div class="actions" data-row>'+controls+'</div>'+
 filmTools(f)+'</div></div>';
 const sheet='<div class="filmBody">'+'<div class="teamBlock">'+teamBlock(f)+'</div>'+
 '<div class="extra" tabindex="-1" role="region" aria-label="À propos">'+(pic?'<img class="miniPoster" '+posterAttr(f,pic)+' alt="Affiche de '+esc(f.title)+'">':'')+'<div class="specs">'+
 '<div class="specCols"><div class="specRows">'+facts()+'</div>'+
 aboutBlock(story.full)+'</div></div></div>'+fixRow(f)+'</div>';
 const exit=btn('close',icon('prev')+'Retour','filmBack');
 openView('detail','<article class="filmPanel" aria-labelledby="filmTitle">'+exit+heading+sheet+'</article>',sel||(f.remote?'.actions button':'[data-a="play"]'));
 const redraw=()=>{$('.filmMeta').innerHTML=tags();$('.filmScores').innerHTML=scoreBadges(f);$('.specRows').innerHTML=facts()};
 const loading=loadTeam(f);
 // La durée et le pays d'une nouveauté arrivent avec son équipe.
 if(f.remote)loading.then(()=>{
  if(mode!=='detail'||active!==f)return;
  redraw();showOffers(f)
 });
 probeTime(f,()=>{$('.filmMeta').innerHTML=tags()});
 // Relancer aussi les demandes interrompues quand la fiche reste ouverte.
 loadFilmExtras=()=>{
  if(!f.remote&&!f.serial&&!sagaOf(f))sagaFor(f).then(saga=>{
   if(saga&&mode==='detail'&&active===f)addFilmTool(sagaButton(f))
  });
  loadScores(f).then(changed=>{
   if(mode!=='detail'||active!==f)return;
   $('.filmScores').classList.remove('wait');if(changed)redraw()
  });
  loadTrailer(f).then(found=>{if(found&&mode==='detail'&&active===f){addFilmTool(filmTrailerButton(f));planBackTrailer(f)}})
 };
 backTrailer(f);loadFilmExtras();
 // La page du film chez ses plateformes est cherchée dès l'ouverture : OK l'ouvre sans attendre.
 if(!f.remote&&filmOffers(f).length)loadLinks(offerFilm(f));
 // La lecture démarre plus vite si le fichier est déjà ouvert.
 if(available[f.id]){
  const format=window.lecteur.prepare(f);
  if(format)format.then(m=>{if(m&&mode==='detail'&&active===f)redraw()}).catch(()=>{})
 }
}
// Le bouton Retour reste accessible même au bas d’une longue fiche.
function focusFilmControl(el){
 const panel=el.closest('.filmPanel,.sagaPanel');
 if(el.classList.contains('filmBack')){panel.scrollTop=0;return}
 if(el.closest('.actions,.watchTools'))panel.scrollTop=0;
 const row=el.closest('.team,.works');
 if(row){
  // Les films d'une saga vont jusqu'aux bords de l'écran : la carte choisie reste dans la marge de la page.
  const item=el.getBoundingClientRect(),box=row.getBoundingClientRect(),gap=row.classList.contains('works')?parseFloat(getComputedStyle(row).paddingLeft)||10:10;
  if(item.left<box.left+gap)row.scrollLeft+=item.left-box.left-gap;
  else if(item.right>box.right-gap)row.scrollLeft+=item.right-box.right+gap
 }
 const rect=el.getBoundingClientRect(),top=$('.filmBack').getBoundingClientRect().bottom+18;
 const bottom=innerHeight*.95;
 if(rect.height>bottom-top||rect.top<top)panel.scrollTop+=rect.top-top;
 else if(rect.bottom>bottom)panel.scrollTop+=rect.bottom-bottom
}
function filmKeys(el,key){
 if(key<37||key>40)return false;
 const up=key===38,down=key===40;
 const panel=$('.filmPanel'),play=panel.querySelector('.actions button');
 if(el.classList.contains('filmBack')){
  if(down||key===39)focusOn(play);
  return true
 }
 const tools=panel.querySelector('.watchTools button'),person=panel.querySelector('.team .personTile'),fix=panel.querySelector('.fixRow button');
 // Tout en bas, sous « À propos » : la correction de la fiche.
 if(el.closest('.fixRow')){
  if(up)focusOn(panel.querySelector('.extra'));
  return true
 }
 if(el.classList.contains('extra')){
  const step=Math.round(innerHeight*.55);
  // Un long résumé défile d'abord jusqu'au bout.
  if(down&&fix&&fix.getBoundingClientRect().bottom<=innerHeight){focusOn(fix);return true}
  if(up&&el.getBoundingClientRect().top>=$('.filmBack').getBoundingClientRect().bottom)focusOn(person||tools||play);
  else if(up||down)panel.scrollTop+=up?-step:step;
  return true
 }
 if(!up&&!down)return false;
 // Les plateformes d'un film absent peuvent tenir sur deux lignes.
 if(el.closest('.actions')){
  const gap=b=>b.offsetTop-el.offsetTop,line=$$('.filmPanel .actions button').filter(b=>up?gap(b)<-4:gap(b)>4);
  const far=b=>Math.abs(gap(b))*9+Math.abs(b.offsetLeft-el.offsetLeft);
  if(line.length){focusOn(line.sort((a,b)=>far(a)-far(b))[0]);return true}
 }
 if(el.closest('.actions')&&up){focusOn($('.filmBack'));return true}
 if(up){focusOn(el.closest('.team')&&tools||play);return true}
 if(down){focusOn(el.closest('.actions')&&tools||!el.closest('.team')&&person||panel.querySelector('.extra'));return true}
 return false
}
let currentPerson=null,personFrom='detail';
function personView(i,sel){
 const p=credits(active)[i];if(!p)return;
 currentPerson=p;
 const collection=visible().filter(f=>credits(f).some(q=>norm(q.name)===norm(p.name))).sort((a,b)=>(b.year||0)-(a.year||0));
 const content='<div class="personInfo">'+face(p)+'<div><div class="filmType">'+esc(p.role)+'</div><h1>'+esc(p.name)+'</h1><div id="personFacts"></div><p id="bio" role="status">'+(internet.online?'Recherche de la fiche…':'')+'</p><p id="personCredit"></p></div></div>'+
 '<div class="actions" data-row>'+btn('returnfilm',personFrom?'Retour à la fiche':'Retour à la série','btn primary')+btn('likeperson',icon('heart')+(likesPerson(p.name)?'Aimé':'J’aime'),'btn'+(likesPerson(p.name)?' on':''),(likesPerson(p.name)?'Retirer la mention J’aime · ':'J’aime · ')+p.name)+'</div>'+
 '<h2>Dans '+(localBox?'ta collection':'le catalogue')+'</h2><div class="works" data-row>'+uniqueShows(collection).map(f=>btn((f.serial?'show-':'fromperson-')+f.id,(filmPic(f)?'<img alt="" '+posterAttr(f)+'>':'')+'<strong>'+esc(f.serial?seriesName(f):f.title)+'</strong><span>'+esc(f.year||'')+'</span>','work')).join('')+'</div>';
 modal('person',content,'personBox',sel);
 loadPerson(active,p).then(sheet=>showPerson(p,sheet))
}
const personIndex=()=>credits(active).findIndex(p=>p.name===currentPerson.name&&p.category===currentPerson.category);
// Une personne ouverte depuis la page d'une série y ramène.
function returnToFilm(){
 if(!personFrom){closeBox();return}
 details(active,'[data-a="person-'+personIndex()+'"]')
}
document.addEventListener('error',e=>{
 const image=e.target;
 if(image.tagName!=='IMG')return;
 revealPoster(image);
 const card=image.closest('.poster');
 // Affiche en ligne inaccessible : la carte garde sa taille.
 if(card&&!image.closest('.watchImage'))card.style.minHeight='calc(var(--w)*1.47)';
 if(image.closest('.poster,.cover,.epCover,.epThumb,.nextStill,.face,.filmBg,.specs,.extra,.work'))image.remove()
},true)

function artwork(f){return '<img loading="lazy" '+posterAttr(f)+' alt="'+esc(f.title)+'">'+(f.serial?'<span class="epno">S'+Number(f.sn)+' · E'+Number(f.en)+'</span>':'')}
function seriesArt(f){return f.art?'<img loading="lazy" '+posterAttr(f)+' alt="">':''}
