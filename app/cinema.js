'use strict';
const localBox=true,ecriture=[],composition=[],roles=[];
const splitNames=s=>String(s||'').split(/,\s*| et /).map(x=>x.trim()).filter(Boolean);
function filmPic(f){return f.art||''}
function landscape(f){return f.backdrop||''}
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
// Le résumé de l'épisode remplace celui de la série, qui reste dans « À propos ».
function shortStory(f){
 const text=(previewOf(f)||{}).story||synopsisOf(f);
 return !text?'Résumé indisponible.':text.length>300?text.slice(0,296).replace(/\s+\S*$/,'')+'…':text
}
function details(f,sel){
 if(f.remote&&!internet.online)return;
 active=f;
 const r=user.resume[f.id],pic=filmPic(f),wide=landscape(f),team=credits(f);
 const picture=wide||pic;
 const art=picture?'<div class="filmBg '+(wide?'':'soft')+'"><img alt="" '+pictureAttr(picture,pic)+'></div>':'';
 const resume=r?'Reprendre à '+resumeTime(r):'';
 const playText=available[f.id]?(resume||'Lecture'):'Lire mon fichier';
 const synopsis=synopsisOf(f);
 const directors=team.filter(x=>x.category==='director'||x.category==='creator');
 const tags=()=>[f.year,timeLabel(f),...f.genres.slice(0,3)].filter(Boolean).map(t=>'<span>'+esc(t)+'</span>').join('');
 const rating=Number(f.rating)>0?'<span class="score">★ '+esc(String(f.rating).replace('.',','))+' / 10</span>':'';
 const label=directors.length&&directors[0].category==='creator'?'Création':'Réalisation';
 // Une nouveauté n'est pas sur la Freebox : lecture grisée, ni liste, ni J'aime, ni masquage.
 const controls=f.remote?'<button class="btn primary absent" data-a="play" aria-disabled="true" aria-describedby="absentNote">'+icon('play')+'Lecture</button><span class="absentNote" id="absentNote">'+absentLabel+'</span>':
  btn('play',icon('play')+playText,'btn primary')+listbtn(f)+btn('like',icon('heart'),'btn round '+(user.like.includes(f.id)?'on':''),user.like.includes(f.id)?'Retirer la mention J’aime':'J’aime')+btn('hide',icon('hide'),'btn round','Masquer ce titre');
 const facts=()=>[['Titre original',f.original!==f.title?f.original:''],['Sortie',f.remote&&frenchDay(f.released)],['Scénario',f.writers||(!f.relinked&&ecriture[f.id])],['Musique',!f.relinked&&composition[f.id]],['Pays',f.country],['Langue originale',f.language||(!f.relinked&&roles[f.id]&&([11,14,15,16].includes(f.id)?'français':f.id===18?'japonais':f.id===8?'coréen':'anglais'))],['Genres',f.genres.join(', ')],['Année',f.year],['Note '+(f.remote?'TMDB':f.ratingBy||'IMDb'),Number(f.rating)>0?String(f.rating).replace('.',',')+' / 10':'']].filter(v=>v[1]).map(([a,b])=>'<p><span>'+a+'</span> '+esc(b)+'</p>').join('');
 const heading='<div class="filmHead">'+art+'<div class="filmWords"><div class="filmType">'+esc(f.serial?episodeHeading(f):f.remote?(sagaOf(f)?'Film · Saga '+sagaOf(f).name:'Film · Nouveauté'):'Film')+'</div><h1 id="filmTitle">'+esc(f.title)+'</h1><div class="filmMeta">'+rating+tags()+'</div>'+
 (directors.length?'<p class="maker">'+label+' <b>'+esc(directors.map(p=>p.name).join(' et '))+'</b></p>':'')+
 '<p class="plot">'+esc(shortStory(f))+'</p>'+
 '<div class="actions" data-row>'+controls+'</div>'+
 filmTools(f)+'</div></div>';
 const sheet='<div class="filmBody">'+'<div class="teamBlock">'+teamBlock(f)+'</div>'+
 '<div class="extra" tabindex="-1" role="region" aria-label="À propos">'+(pic?'<img class="miniPoster" '+pictureAttr(pic)+' alt="Affiche de '+esc(f.title)+'">':'')+'<div class="specs"><h2>À propos '+(f.serial?'de la série':'du film')+'</h2>'+
 '<div class="specCols"><div class="specRows">'+facts()+'</div>'+
 (synopsis&&(f.serial||synopsis.length>300)?'<p class="about">'+esc(synopsis)+'</p>':'')+'</div></div></div></div>';
 const exit=btn('close',icon('prev')+'Retour','filmBack');
 openView('detail','<article class="filmPanel" aria-labelledby="filmTitle">'+exit+heading+sheet+'</article>',sel||'[data-a="play"]');
 const loading=loadTeam(f);
 // La durée et le pays d'une nouveauté arrivent avec son équipe.
 if(f.remote)loading.then(()=>{
  if(mode!=='detail'||active!==f)return;
  $('.filmMeta').innerHTML=rating+tags();$('.specRows').innerHTML=facts();
  if(!synopsis)$('.plot').textContent=shortStory(f)
 });
 // La saga d'un film pas encore rangé arrive après coup : son bouton s'ajoute sans déplacer la sélection.
 if(!f.remote&&!f.serial&&!sagaOf(f))sagaFor(f).then(saga=>{
  if(saga&&mode==='detail'&&active===f)addSagaButton(f)
 });
 probeTime(f,()=>{$('.filmMeta').innerHTML=rating+tags()});
 // La lecture démarre plus vite si le fichier est déjà ouvert.
 if(available[f.id])window.lecteur.prepare(f)
}
// Le bouton Retour reste accessible même au bas d’une longue fiche.
function focusFilmControl(el){
 const panel=el.closest('.filmPanel');
 if(el.classList.contains('filmBack')){panel.scrollTop=0;return}
 if(el.closest('.actions,.watchTools'))panel.scrollTop=0;
 const row=el.closest('.team');
 if(row){
  const item=el.getBoundingClientRect(),box=row.getBoundingClientRect();
  if(item.left<box.left+10)row.scrollLeft+=item.left-box.left-10;
  else if(item.right>box.right-10)row.scrollLeft+=item.right-box.right+10
 }
 const rect=el.getBoundingClientRect(),top=$('.filmBack').getBoundingClientRect().bottom+18;
 const bottom=innerHeight*.95;
 if(rect.height>bottom-top||rect.top<top)panel.scrollTop+=rect.top-top;
 else if(rect.bottom>bottom)panel.scrollTop+=rect.bottom-bottom
}
function filmKeys(el,key){
 if(key<37||key>40)return false;
 const up=key===38,down=key===40;
 const panel=$('.filmPanel'),play=panel.querySelector('[data-a="play"]');
 if(el.classList.contains('filmBack')){
  if(down||key===39)focusOn(play);
  return true
 }
 const tools=panel.querySelector('.watchTools button'),person=panel.querySelector('.team .personTile');
 if(el.classList.contains('extra')){
  const step=Math.round(innerHeight*.55);
  if(up&&el.getBoundingClientRect().top>=$('.filmBack').getBoundingClientRect().bottom)focusOn(person||tools||play);
  else if(up||down)panel.scrollTop+=up?-step:step;
  return true
 }
 if(!up&&!down)return false;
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
 '<h2>Dans '+(localBox?'ta collection':'le catalogue')+'</h2><div class="works" data-row>'+uniqueShows(collection).map(f=>btn((f.serial?'show-':'fromperson-')+f.id,(filmPic(f)?'<img alt="" '+pictureAttr(filmPic(f))+'>':'')+'<strong>'+esc(f.serial?seriesName(f):f.title)+'</strong><span>'+esc(f.year||'')+'</span>','work')).join('')+'</div>';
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
 if(image.closest('.poster,.cover,.epCover,.epThumb,.nextStill,.face,.filmBg,.specs,.extra,.work,.sagaCover'))image.remove()
},true)

function artwork(f){return '<img loading="lazy" '+pictureAttr(f.art)+' alt="'+esc(f.title)+'">'+(f.serial?'<span class="epno">S'+Number(f.sn)+' · E'+Number(f.en)+'</span>':'')}
function seriesArt(f){return f.art?'<img loading="lazy" '+pictureAttr(f.art)+' alt="">':''}
