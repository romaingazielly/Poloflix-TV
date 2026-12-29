'use strict';
const api=path=>path;
function pictureAttr(value){
 return (/^[0-9a-f]{64}\.(?:webp|jpg|png)$/.test(value)?'data-art="':'src="')+esc(value)+'"'
}
const films=[],photos={};
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s)), topbar=$('#top'), main=$('#main'), overlay=$('#overlay'), input=$('#file');
const paths={
 search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
 plus:'<path d="M12 4v16M4 12h16"/>',check:'<path d="m4 12 5 5L20 6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.25"/>',
 play:'<path fill="currentColor" stroke="none" d="M5 4Q5 1 8 3L21 11Q23 12 21 13L8 21Q5 23 5 20Z"/>',
 down:'<path d="m6 9 6 6 6-6"/>',next:'<path d="m9 6 6 6-6 6"/>',prev:'<path d="m15 6-6 6 6 6"/>',close:'<path d="m5 5 14 14m0-14L5 19"/>',
 heart:'<path d="M12 21 3.8 13C-2 6 7 0 12 6c5-6 14 0 8.2 7Z"/>',hide:'<path d="m3 3 18 18M10 5C16 3 21 10 22 12c-.3.7-1.6 2.5-3 3.8M6 6Q3 8 2 12c2 4 7 9 14 6M10 10a3 3 0 0 0 4 4"/>',
 folder:'<path d="M2 6q0-2 2-2h6l2 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z"/>',
 tune:'<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+paths[k]+'</svg>';
const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const btn=(a,t,c='btn',label='')=>'<button class="'+c+'" data-a="'+a+'" '+(label?'aria-label="'+esc(label)+'"':'')+'>'+t+'</button>';
const plain=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
// Les mêmes noms et genres reviennent des milliers de fois.
const plainNames=new Map();
function norm(s){
 let v=plainNames.get(s);
 if(v===undefined){v=plain(s);plainNames.set(s,v)}
 return v
}
const trackLanguages={fr:'Français',fra:'Français',fre:'Français',en:'Anglais',eng:'Anglais',es:'Espagnol',spa:'Espagnol',ja:'Japonais',jpn:'Japonais',de:'Allemand',ger:'Allemand',deu:'Allemand',it:'Italien',ita:'Italien',ko:'Coréen',kor:'Coréen',zh:'Chinois',chi:'Chinois',zho:'Chinois',ar:'Arabe',ara:'Arabe',ru:'Russe',rus:'Russe',pt:'Portugais',por:'Portugais',nl:'Néerlandais',nld:'Néerlandais',dut:'Néerlandais',hi:'Hindi',hin:'Hindi',tr:'Turc',tur:'Turc',pl:'Polonais',pol:'Polonais'};
function cleanGenres(values){
 const out=new Map();
 for(const value of values){
  const name=String(value||'').trim(),key=norm(name);
  if(!key)continue;
  if(['scififantasy','sciencefictionetfantastique','sciencefictionfantastique'].includes(key)){
   out.set('sciencefiction','Science-fiction');out.set('fantastique','Fantastique')
  }else if(['sciencefiction','scifi','sf'].includes(key))out.set('sciencefiction','Science-fiction');
  else if(['coreen','coreenne','korean'].includes(key))out.set('coreen','Coréen');
  else if(['francais','francaise','french'].includes(key))out.set('francais','Français');
  else if(['western','westerns'].includes(key))out.set('western','Western');
  else if(!out.has(key))out.set(key,name)
 }
 return Array.from(out.values())
}
const originCodes=x=>String(x||'').split(/[,;/|]|\s+et\s+/i).map(norm).filter(Boolean);
function korean(f){
 const tokens=originCodes;
 return tokens(f.country).some(k=>['kr','kor','kp','prk','korea','southkorea','northkorea','republicofkorea','coree','coreedusud','coreedunord','republiquedecoree'].includes(k))
  ||tokens(f.language).some(k=>['ko','kor','korean','coreen','kokr'].includes(k))
}
// Origine et non langue audio. Une coproduction américaine où la France figure ne suffit pas.
function french(f){
 const countries=originCodes(f.country),languages=originCodes(f.language);
 const isFrance=k=>['fr','fra','france'].includes(k);
 const spoken=languages.length>0&&['fr','fra','fre','frfr','french','francais'].includes(languages[0]);
 if(!countries.length)return spoken;
 if(!countries.some(isFrance))return false;
 return spoken||countries.every(isFrance)||(!languages.length&&isFrance(countries[0]))
}
const originGenres=f=>[korean(f)&&'Coréen',french(f)&&'Français'].filter(Boolean);
const langChoices=['Français','Anglais',...Array.from(new Set(Object.values(trackLanguages))).filter(v=>!['Français','Anglais'].includes(v)).sort((a,b)=>a.localeCompare(b,'fr'))];
const languageOptions=[['Automatique','Version originale',...langChoices],['Désactivés',...langChoices]];
const defaultLanguages=values=>languageOptions.map((options,c)=>values&&options.includes(values[c])?values[c]:options[0]);
const profile=(name,genres=[])=>({name,genres,list:[],like:[],people:[],hide:[],resume:{},seen:{},elsewhere:{},pistes:{}});
const profileKey='poloflix.08.tv';
// Au-delà de 95 % de la durée, seul le générique reste en général.
const nearEnd=(t,d)=>d>0&&t>=d*.95;
function readState(key){
 try{
  const v=JSON.parse(localStorage.getItem(key));
  if(v&&Array.isArray(v.users)&&v.users.length)return v
 }catch(e){}
 return null
}
function roster(list){
 if(!Array.isArray(list)||list.length!==4||!list.every(n=>typeof n==='string'&&n.trim()&&n.length<=32))return null;
 const names=list.map(n=>n.trim());
 return new Set(names.map(norm)).size===4?names:null
}
function loadProfiles(){
 const saved=readState(profileKey);
 const old=saved||readState('poloflix.tv4');
 const prior=old&&old.users.filter(x=>x&&typeof x.name==='string'&&x.name.trim())||[];
 const names=roster(window.POLO_PROFILES)||roster(prior.map(x=>x.name));
 // Un ancien catalogue peut encore être utilisé avant la prochaine synchronisation.
 const users=(names||(prior.length?prior.map(x=>x.name):['Maison'])).map(name=>{
  const prev=prior.find(x=>norm(x.name)===norm(name));
  const result=profile(name);
  if(prev){
   for(const k of ['genres','list','like','hide','people'])if(Array.isArray(prev[k]))result[k]=prev[k].filter(x=>k==='genres'||k==='people'?typeof x==='string':Number.isSafeInteger(x));
   for(const k of ['resume','seen','elsewhere','pistes'])if(prev[k]&&typeof prev[k]==='object')result[k]=prev[k]
  }
  // Les anciennes versions gardaient en reprise les titres quittés au générique.
  for(const [id,r] of Object.entries(result.resume))if(r&&nearEnd(r.t,r.d)){
   if(!result.seen[id])result.seen[id]=r.stamp||true;
   delete result.resume[id]
  }
  result.languages=defaultLanguages(prev&&prev.languages);
  result.genres=cleanGenres(result.genres);
  result.hideSeen=!!(prev&&prev.hideSeen===true);
  return result
 });
 const lastUser=old&&Number.isInteger(old.who)&&old.users[old.who];
 const who=lastUser&&typeof lastUser.name==='string'?users.findIndex(x=>norm(x.name)===norm(lastUser.name)):-1;
 return {who,users,needsSync:!names}
}
let state=loadProfiles();
let user=state.users[state.who]||null, page='home',genre='',query='',slide=0,active=null,last=null,mode='',draft=[],pending=null,timer;
const localMedia=window.POLOFLIX_MEDIA;
films.length=0;
const available={},lookup=new Map();
for(const f of localMedia){
 f.genres=cleanGenres([...f.genres,...originGenres(f)]);
 films.push(f);available[f.id]=f.url;lookup.set(f.id,f)}
const by=id=>lookup.get(id),genres=cleanGenres(films.flatMap(f=>f.genres)).sort((a,b)=>a.localeCompare(b,'fr'));
// Un genre apparu avec une nouvelle fiche devient un filtre de « Films ».
function learnGenres(items){
 const known=new Set(genres),size=known.size;
 for(const f of items)for(const g of f.genres)known.add(g);
 if(known.size===size)return;
 // La liste est rangée : le filtre actif est retenu par son nom, pas par sa place.
 genres.splice(0,genres.length,...cleanGenres(Array.from(known)).sort((a,b)=>a.localeCompare(b,'fr')))
}
// Vidéos ajoutées ou modifiées par la recherche au lancement, sans recharger l'application.
let stale=false;
function updateMedia(changed,lost=[]){
 for(const f of changed){
  f.genres=cleanGenres([...f.genres,...originGenres(f)]);
  const old=by(f.id);
  previewLoads.delete(f.serial);
  if(old){if(!f.measured)f.measured=old.measured;Object.assign(old,f);for(const cache of [searchText,filmTokens,filmPeople])cache.delete(old)}
  else{films.push(f);lookup.set(f.id,f)}
  available[f.id]=f.url
 }
 for(const id of lost){
  const i=films.findIndex(f=>f.id===id);
  if(i>=0&&active!==films[i]){films.splice(i,1);lookup.delete(id);delete available[id]}
 }
 applySheets(changed);learnGenres(changed);
 shown=advice=tokenWeights=netflixIndex=null;vectors.clear();netflixCache.clear();
 applyNetflix();
 if(mode||page==='search')stale=true;else refreshPage()
}
function refreshPage(){
 stale=false;
 if(!user)return;
 const el=document.activeElement,key=el&&el.dataset&&el.dataset.a,rail=el&&el.closest('.rail'),title=rail&&rail.parentNode.querySelector('h2').textContent;
 render();
 if(!key)return;
 const same=$$('[data-a="'+key+'"]');
 focusOn(same.find(x=>title&&x.closest('.rail')&&x.closest('.rail').parentNode.querySelector('h2').textContent===title)||same[0]||$('.nav.active'))
}
let show='';
// Un titre par série dans les rayons, une ligne par fichier dans la saison.
let season=null, showSource=null, seriesTarget=0;
function uniqueShows(items){
 const seen=new Set();
 return items.filter(f=>{
  if(!f.serial)return true;
  if(seen.has(f.serial))return false;
  seen.add(f.serial);return true
 })
}
const countLabel=(n,s)=>n+' '+s+(n>1?'s':'');
const seasonLabel=n=>Number(n)===0?'Hors-série':'Saison '+Number(n);
const episodeOrder=(a,b)=>a.sn-b.sn||a.en-b.en||String(a.file||'').localeCompare(b.file||'','fr',{numeric:true});
// Épisode suivant visible, sans relire un doublon ni passer des hors-série à la saison 1.
function nextEpisode(f){
 if(!f||!f.serial)return null;
 return visible().filter(x=>x.serial===f.serial&&available[x.id]&&(x.sn===f.sn?x.en>f.en:f.sn>0&&x.sn>f.sn)).sort(episodeOrder)[0]||null
}
// L'épisode à proposer pour une série : celui en cours, sinon celui qui suit le dernier vu.
function continueSeries(items){
 let ongoing=null,ended=null,endStamp=0;
 for(const f of items.slice().sort(episodeOrder)){
  const r=user.resume[f.id],stamp=user.elsewhere[f.id]?0:Number(user.seen[f.id])||0;
  if(r&&(!ongoing||r.stamp>user.resume[ongoing.id].stamp))ongoing=f;
  if(stamp&&stamp>=endStamp){ended=f;endStamp=stamp}
 }
 if(ended&&(!ongoing||endStamp>user.resume[ongoing.id].stamp)){
  const next=nextEpisode(ended);
  if(next&&!user.seen[next.id])return {f:next,stamp:endStamp}
 }
 return ongoing&&{f:ongoing,stamp:user.resume[ongoing.id].stamp}
}
function continueWatching(){
 const rows=[],shows=new Map();
 for(const f of visible()){
  if(f.serial){if(!shows.has(f.serial))shows.set(f.serial,[]);shows.get(f.serial).push(f)}
  else if(user.resume[f.id])rows.push({f,stamp:user.resume[f.id].stamp})
 }
 for(const items of shows.values()){const row=continueSeries(items);if(row)rows.push(row)}
 return rows.sort((a,b)=>b.stamp-a.stamp).map(x=>x.f)
}
const seriesName=f=>f.title.replace(/\s*·\s*S\d+\s*E\d+$/i,'').trim()||f.serial;
function seriesCard(f,following){
 const items=visible().filter(x=>x.serial===f.serial),name=seriesName(f);
 const picture=items.find(x=>x.art)||f;
 const status=user.resume[f.id]?'Reprendre · S'+f.sn+' E'+f.en:following?'Suivant · S'+f.sn+' E'+f.en:countLabel(new Set(items.map(x=>x.sn)).size,'saison')+' · '+countLabel(items.length,'épisode');
 return btn('show-'+f.id,seriesArt(picture)+'<span class="caption" style="--hue:'+((f.id%360+207)%360)+'">'+
  '<small>'+esc(status)+'</small><b>'+esc(name)+'</b></span>','poster serie',name+' · '+status)
}
function openSeries(f,button){
 if(!f)return;
 // Une série ouverte depuis une autre garde l’écran de départ.
 if(!show)showSource={page,query,genre,slide,action:button.dataset.a,top:scrollY,
   rail:$$('.rail').indexOf(button.closest('.rail')),offsets:$$('.rail').map(r=>r.scrollLeft)};
 if(mode)closeBox();
 show=f.serial;page='series';
 const items=visible().filter(x=>x.serial===show).sort(episodeOrder);
 const target=(showSource.page==='search'||showSource.page==='list')?f:(upNext(items)||f);
 seriesTarget=target.id;
 season=target.sn;browsing=false;render(true);loadTeam(target);
 focusOn($('.epResume')||$('.goBack'))
}
function leaveSeries(){
 const prev=showSource;
 showSource=null;season=null;show='';
 if(!prev){navigate('series');return}
 page=prev.page;query=prev.query;genre=prev.genre;slide=prev.slide;
 render(true);
 const rails=$$('.rail');
 rails.forEach((r,i)=>r.scrollLeft=prev.offsets[i]||0);
 const selector='[data-a="'+prev.action+'"]';
 while(!$(selector)&&growGrid());
 window.scrollTo(0,prev.top);
 focusOn((rails[prev.rail]||document).querySelector(selector)||$(selector)||$('.nav.active'))
}
function episodeTitle(f){
 const base=String(f.file||'').replace(/\.[a-z0-9]{2,5}$/i,'').replace(/[._]+/g,' ');
 const tag=base.match(/(?:^|\b)(?:s(?:aison)?\s*\d{1,2}\s*[- ]?[eé](?:p(?:isode)?|pisode)?\s*|\d{1,2}x)\d{1,3}\b/i)
   ||base.match(/^(?:[eé](?:p(?:isode)?)?\s*)?\d{1,3}\b/i);
 if(!tag)return '';
 const name=base.slice(tag.index+tag[0].length).split(/\b(?:1080[pi]|720p|2160p|480p|4k|multi\w*|vost\w*|vf[fqi]?|vo|truefrench|french|web(?:[ -]?dl|rip)?|bluray|blu-ray|hd\w*|remux|dts\w*|dvdrip|bdrip|x26[45]|h ?26[45]|aac\w*|ac3|hevc|amzn|nf|ddp?\d*)\b/i)[0]
   .replace(/^[\s–—\-:()[\]]+|[\s–—\-:()[\]]+$/g,'').trim();
 return name.length<=96&&/[a-zÀ-ÿ]/i.test(name)&&!/^([eé]pisode|ep?)\s*\d+$/i.test(name)&&norm(name)!==norm(show)?name:''
}
const resumeTime=r=>Math.floor(r.t/60)+':'+String(Math.floor(r.t%60)).padStart(2,'0');
// Deux fichiers pour un même épisode : leur nom permet de les distinguer.
function rowName(f){
 const twin=!episodeTitle(f)&&visible().some(x=>x!==f&&x.serial===f.serial&&x.sn===f.sn&&x.en===f.en);
 return twin?f.file:episodeName(f)
}
function episodeLabel(f){
 const r=user.resume[f.id];
 return (r?'Reprendre':'Lire')+' · Épisode '+Number(f.en)+' '+rowName(f)+(r?' à '+resumeTime(r):user.seen[f.id]?' · Vu':'')
}
function episodeContent(f){
 const r=user.resume[f.id],e=previewOf(f),name=rowName(f),length=timeLabel(f);
 const progress=r&&r.d>0?Math.max(0,Math.min(100,100*r.t/r.d)):0;
 const facts=[name?'Épisode '+Number(f.en):'',previewDate(e),e&&e.rating?'★ '+String(e.rating).replace('.',','):''].filter(Boolean).map(esc).join(' · ');
 const status=r?'<span class="epProgress">Reprendre à '+resumeTime(r)+'</span>':
  user.seen[f.id]?'<span class="epDone">'+icon('check')+'Vu</span>':'';
 return '<span class="epThumb">'+episodePicture(f)+'<span class="epCircle">'+icon('play')+'</span>'+
   '<span class="epDuration"'+(length?'':' hidden')+'>'+length+'</span>'+(r?'<i class="epBar"><b style="width:'+progress+'%"></b></i>':'')+'</span>'+
  '<span class="epName"><strong>'+esc(name||'Épisode '+Number(f.en))+'</strong><span class="epFacts">'+(facts?'<span>'+facts+'</span>':'')+status+'</span>'+
   (e&&e.story?'<span class="epStory">'+esc(e.story)+'</span>':'')+'</span>'
}
function episodeRow(f){
 return '<li>'+btn('episode-'+f.id,episodeContent(f),'epPlay',episodeLabel(f))+
   btn('open-'+f.id,icon('info'),'epInfo','Fiche · Épisode '+Number(f.en))+'</li>'
}
// L'épisode du bouton principal : en cours, sinon suivant, sinon premier non vu.
function upNext(items){
 const next=continueSeries(items),regular=items.filter(f=>f.sn>0);
 return next&&next.f||regular.find(f=>!user.seen[f.id])||regular[0]||items[0]
}
// La fiche la plus complète de la série : tous les épisodes ne sont pas toujours renseignés.
const seriesSheet=items=>items.find(x=>x.story&&x.story!==x.file&&credits(x).length)||items.find(x=>credits(x).length)||items.find(x=>x.story&&x.story!==x.file)||items[0];
function seasonSpan(items){
 const n=Array.from(new Set(items.map(x=>x.sn).filter(Boolean)));
 return !n.length?'Hors-série':n.length===1?'Saison '+n[0]:n[n.length-1]-n[0]===n.length-1?'Saisons '+n[0]+' à '+n[n.length-1]:countLabel(n.length,'saison')
}
function seriesIntro(items){
 const f=upNext(items),sheet=seriesSheet(items),team=credits(sheet),online=sheetOf(sheet),rating=Number(sheet.rating)||Number(online.rating);
 const wide=(items.find(x=>x.backdrop)||online).backdrop,story=synopsisOf(sheet);
 const verb=user.resume[f.id]?'Reprendre':user.seen[f.id]?'Revoir':items.some(x=>user.seen[x.id])?'Continuer':'Voir';
 const has=field=>items.some(x=>user[field].includes(x.id));
 const makers=team.filter(p=>p.category==='creator'||p.category==='director').map(p=>p.name);
 const cast=team.map(personButton).join('');
 const facts=[['De',Array.from(new Set(makers)).slice(0,4).join(', ')],['Pays',sheet.country||online.country],['Année',sheet.year||online.year]].filter(x=>x[1]);
 return (wide?'<div class="epCover"><img '+pictureAttr(wide)+' alt=""></div>':'')+
  '<div class="epIntro"><div class="epSheet"><div><h1>'+esc(seriesName(items[0]))+'</h1>'+
  '<div class="filmMeta">'+['Série',...sheet.genres.slice(0,2),seasonSpan(items)].map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>'+
  '<div class="epActions">'+btn('start-'+f.id,icon('play')+verb+' épisode '+Number(f.en)+' · '+(f.sn?'saison '+Number(f.sn):'hors-série'),'btn epResume')+
  btn('serieslist',icon(has('list')?'check':'plus'),'btn round',has('list')?'Retirer de ma liste':'Ajouter à ma liste')+
  btn('serieslike',icon('heart'),'btn round'+(has('like')?' on':''),has('like')?'Retirer la mention J’aime':'J’aime')+'</div></div>'+
  '<div class="epAbout">'+'<p class="epPlot">'+esc(story||'Résumé indisponible en français.')+'</p>'+
  facts.map(([k,v])=>'<p><span>'+k+' :</span> '+esc(v)+'</p>').join('')+
  (rating>0?'<p class="score">★ '+esc(String(rating).replace('.',','))+' / 10</p>':'')+'</div></div>'+
  (cast?'<h2>'+(team[0].category==='cast'?'Avec':'Création et distribution')+'</h2><div class="team">'+cast+'</div>':'')+
  btn('showepisodes',countLabel(items.length,'épisode')+icon('down'),'epMore','Voir les épisodes')+'</div>'
}
// La série entière entre ou sort, quel que soit l'épisode ajouté au départ.
function toggleSeries(field,button){
 const ids=films.filter(f=>f.serial===show).map(f=>f.id),on=user[field].some(id=>ids.includes(id));
 user[field]=user[field].filter(id=>!ids.includes(id));
 if(!on)user[field].push(seriesSheet(shownEpisodes()).id);
 save();render();focusOn($('[data-a="'+button+'"]'));
 notify(field==='like'?'Recommandations mises à jour':on?'Retiré de ma liste':'Ajouté à ma liste')
}
function episodeBrowser(items){
 const groups=new Map();
 for(const x of items){if(!groups.has(x.sn))groups.set(x.sn,[]);groups.get(x.sn).push(x)}
 if(!groups.has(season))season=items[0].sn;
 const rows=groups.get(season);
 const choices=Array.from(groups,([n,list])=>'<button class="seasonChoice" data-a="season-'+Number(n)+'" aria-pressed="'+(n===season)+'">'+
  seasonLabel(n)+'<span>'+list.length+'</span></button>').join('');
 return '<div class="epBrowser"><div class="epSeasons"><h2>Saisons</h2><div class="seasonScroll" role="group" aria-label="Saisons">'+choices+
  '</div></div><div class="epList"><h2>'+seasonLabel(season)+'<button class="epFrench" data-a="tmdb"'+(needsFrenchKey()?'':' hidden')+'>Résumés en anglais · Passer en français</button><span>'+countLabel(rows.length,'épisode')+'</span></h2>'+
  '<ol class="epScroll" aria-label="Épisodes">'+rows.map(episodeRow).join('')+'</ol></div></div>'
}
const shownEpisodes=()=>visible().filter(f=>f.serial===show).sort(episodeOrder);
function seriesPage(){
 const items=shownEpisodes(),seasons=new Set(items.map(x=>x.sn)).size;
 return '<div class="episodePage'+(browsing||!items.length?' browsing':'')+'"><div class="epHeading">'+btn('returnshows',icon('prev')+'Retour','goBack')+
  '<h1>'+esc(items.length?seriesName(items[0]):show)+'</h1><span>'+countLabel(seasons,'saison')+' · '+countLabel(items.length,'épisode')+'</span></div>'+
  (items.length?seriesIntro(items)+episodeBrowser(items):'<p class="empty">Aucun épisode visible pour ce profil.</p>')+'</div>'
}
// Deux vues : la présentation de la série, puis les épisodes. focusOn passe de
// l'une à l'autre, car un bouton caché ne peut pas recevoir la sélection.
let browsing=false;
function browseEpisodes(on){
 const page=$('.episodePage');
 browsing=on;if(page)page.classList.toggle('browsing',on)
}
function focusEpisode(){focusOn($('[data-a="episode-'+seriesTarget+'"]')||$('.epPlay'))}
function selectSeason(n,enter){
 if(n!==season){season=n;$('.epBrowser').outerHTML=episodeBrowser(shownEpisodes())}
 const selected=$('.seasonChoice[aria-pressed="true"]');
 focusOn(selected);
 if(enter)focusOn($('.epPlay'))
}
function episodeKeys(el,key){
 if(!el.closest('.episodePage')||key<37||key>40)return false;
 const up=key===38,down=key===40,left=key===37;
 const selected=$('.seasonChoice[aria-pressed="true"]');
 if(el.classList.contains('goBack')){
  if(up)focusOn($('.nav.active'));
  else if(down||key===39)focusOn($('.epResume')||selected);
 }else if(el.classList.contains('epResume')){
  if(up)focusOn($('.goBack'));
  else if(down)$('.epIntro .personTile')?focusOn($('.epIntro .personTile')):focusEpisode();
  else if(key===39)focusOn(el.nextElementSibling)
 }else if(el.closest('.epIntro')){
  const tile=el.classList.contains('personTile'),more=el.classList.contains('epMore');
  if(up)focusOn(more&&$('.epIntro .personTile')||(tile||more?$('.epResume'):$('.goBack')));
  else if(down)tile||more||!$('.epIntro .personTile')?focusEpisode():focusOn($('.epIntro .personTile'));
  else if(!more)focusOn(left?el.previousElementSibling:el.nextElementSibling)
 }else if(el.classList.contains('epFrench')){
  if(up)focusOn($('.epResume'));
  else if(down)focusOn($('.epPlay'));
  else if(left)focusOn(selected)
 }else if(el.classList.contains('seasonChoice')){
  if(window.innerWidth<=800){
   const next=left?el.previousElementSibling:el.nextElementSibling;
   if(up)focusOn($('.epResume'));
   else if(down)focusOn($('.epPlay'));
   else if(next)selectSeason(Number(next.dataset.a.split('-')[1]),false)
  }else if(key===39)selectSeason(Number(el.dataset.a.split('-')[1]),true);
  else if(left)focusOn($('.goBack'));
  else{
   const next=up?el.previousElementSibling:el.nextElementSibling;
   if(next)selectSeason(Number(next.dataset.a.split('-')[1]),false);
   else if(up)focusOn($('.epResume'))
  }
 }else{
  const row=el.closest('li'),info=el.classList.contains('epInfo');
  if(left)focusOn(info?row.firstElementChild:selected);
  else if(key===39)focusOn(row.lastElementChild);
  else{
   const next=down?row.nextElementSibling:row.previousElementSibling;
   if(next)focusOn(info?next.lastElementChild:next.firstElementChild);
   else if(up)focusOn($('.epFrench:not([hidden])')||$('.epResume'))
  }
 }
 return true
}

const groupBySeries=arr=>Array.from(new Set(arr.map(f=>f.serial).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'fr'));
const save=()=>{shown=null;try{localStorage.setItem(profileKey,JSON.stringify(state))}catch(e){notify('Mémoire locale indisponible')}};
function notify(t,ms=2700){const el=$('#toast');el.textContent=t;el.className='show';clearTimeout(timer);timer=setTimeout(()=>el.className='',ms)}
// Travail en arrière-plan : le logo de l'en-tête s'anime.
function activity(on){topbar.classList.toggle('working',on)}
// Une annonce importante reste à l'écran, et attend la fin de la vidéo en cours.
let news='';
function announce(t){if(mode==='video')news=t;else{news='';notify(t,9000)}}
function toggle(a,v){let i=a.indexOf(v);i<0?a.push(v):a.splice(i,1)}
const showFilm=f=>!!f&&(!user.hideSeen||f.serial||!user.seen[f.id]||!!user.resume[f.id]);
// Gardé jusqu’au prochain enregistrement du profil. Ne pas modifier ce tableau.
let shown=null,shownFor=null;
function visible(){
 if(!shown||shownFor!==user){
  const hidden=new Set(user.hide);
  shown=films.filter(f=>!hidden.has(f.id)&&showFilm(f));shownFor=user
 }
 return shown
}
function myList(){
 const hidden=new Set(user.hide);
 return user.list.slice().reverse().map(by).filter(f=>showFilm(f)&&!hidden.has(f.id))
}
const filmTokens=new Map();
function tokens(f){
 let list=filmTokens.get(f);
 if(!list)filmTokens.set(f,list=Array.from(new Set([
  ...f.genres.map(g=>'g:'+norm(g)),
  ...String(f.director||'').split(/,| et /).map(d=>'d:'+norm(d)),
  ...String(f.cast||'').split(',').slice(0,5).map(n=>'a:'+norm(n))
 ].filter(x=>x.length>2))));
 return list
}
// Recommandations. Un titre vaut un film ou une série entière.
const titleKey=f=>f.serial?'s:'+f.serial:f.id;
// Un point commun rare (réalisateur, genre peu présent) compte plus qu'un genre
// partagé par la moitié du catalogue. Présent sur un seul titre, il ne relie rien.
let tokenWeights=null;
function tokenWeight(k){
 if(!tokenWeights){
  const items=uniqueShows(films).concat(Array.from(netflixSheets.values())),count=new Map();
  for(const f of items)for(const t of tokens(f))count.set(t,(count.get(t)||0)+1);
  tokenWeights=new Map(Array.from(count,([t,n])=>[t,n<2?0:Math.log(1+items.length/n)*(t[0]==='a'?.35:t[0]==='d'?.6:1)]))
 }
 return tokenWeights.get(k)||0
}
const vectors=new Map();
// Points communs pondérés, ramenés à une longueur de 1 : une fiche complète n'est pas avantagée.
function vector(f){
 let v=vectors.get(f);
 if(!v){
  v=tokens(f).map(k=>[k,tokenWeight(k)]).filter(x=>x[1]>0);
  const length=Math.sqrt(v.reduce((sum,x)=>sum+x[1]*x[1],0));
  v=new Map(v.map(([k,n])=>[k,n/length]));vectors.set(f,v)
 }
 return v
}
const dot=(v,weights)=>{let sum=0;for(const [k,n] of v)sum+=n*(weights.get(k)||0);return sum};
// Départage les titres proches. Change chaque jour, reste stable dans la journée.
function dailyShare(f,day){
 let h=2166136261;
 for(const c of user.name+day+':'+f.id)h=Math.imul(h^c.charCodeAt(0),16777619);
 h=Math.imul(h^h>>>15,2246822507);
 return ((h^h>>>13)>>>0)/4294967296
}
// Ce que le profil a aimé, vu, commencé ou mis dans sa liste : un signal par titre,
// pour qu'une saison entière ne domine pas tous les films.
function tasteSignals(){
 const signals=new Map(),hidden=new Set(user.hide),now=Date.now();
 // Un visionnage compte moitié moins après six mois, jamais moins de 40 %.
 const fade=stamp=>stamp?Math.max(.4,Math.pow(.5,Math.max(0,now-stamp)/15552e6)):1;
 function add(id,value,stamp,reason){
  const f=by(Number(id));if(!f||hidden.has(f.id))return;
  value*=fade(stamp);
  const key=titleKey(f),old=signals.get(key);
  if(!old||old.value<value)signals.set(key,{f,value,reason,stamp:Math.max(stamp,old?old.stamp:0)});
  else old.stamp=Math.max(old.stamp,stamp)
 }
 for(const id of user.list)add(id,1,0,'list');
 for(const [id,r] of Object.entries(user.resume)){
  if(r&&r.d>0&&r.t>=Math.min(120,r.d*.1))add(id,Math.min(2,.5+2*r.t/r.d),Number(r.stamp)||0,'seen')
 }
 for(const [id,stamp] of Object.entries(user.seen))if(!user.elsewhere[id])add(id,2,stamp>1?Number(stamp):0,'seen');
 for(const id of user.like)add(id,5,0,'like');
 // Vu sur Netflix : moins fiable qu'une lecture sur la TV, le fichier ne dit pas si le titre a été fini.
 const netflix=netflixHistory();
 for(const x of netflix.seen.values())add(x.f.id,x.value,x.stamp,'netflix');
 for(const x of netflix.outside)signals.set(x.f.id,{f:x.f,value:x.value*fade(x.stamp),stamp:x.stamp,reason:'netflix'});
 // Un film masqué sans avoir été vu ni aimé est un refus. Un épisode masqué ne dit rien de sa série.
 const known=new Set(user.like);
 for(const id of user.hide){
  const f=by(id);
  if(f&&!f.serial&&!user.seen[id]&&!user.resume[id]&&!known.has(id)&&!netflix.seen.has(f.id))signals.set(f.id,{f,value:-1.5,stamp:0,reason:'hide'})
 }
 return signals
}
// Acteurs et réalisateurs aimés, retenus par leur nom : il n'y a pas d'autre identifiant commun aux fiches.
const personKey=name=>norm(name)||name;
const likesPerson=name=>user.people.some(x=>personKey(x)===personKey(name));
function togglePerson(name){
 if(likesPerson(name))user.people=user.people.filter(x=>personKey(x)!==personKey(name));
 else user.people.push(name)
}
const filmPeople=new Map();
// Toute la distribution, et pas seulement les premiers rôles. Vrai pour qui a réalisé ou créé le titre.
function peopleOf(f){
 let map=filmPeople.get(f);
 if(!map){
  map=new Map();
  for(const p of credits(f))map.set(personKey(p.name),map.get(personKey(p.name))||p.category==='director'||p.category==='creator');
  filmPeople.set(f,map)
 }
 return map
}
let advice=null,adviceFor=null,adviceDay='';
// Titres triés du plus au moins conseillé. Gardé jusqu'au prochain enregistrement du profil.
function recommendations(){
 const base=visible(),day=new Date().toDateString();
 if(advice&&adviceFor===base&&adviceDay===day)return advice;
 const signals=tasteSignals(),weights=new Map(),choice=new Set(user.genres.map(norm));
 // Un historique Netflix compte des centaines de titres : ensemble, ils pèsent au plus deux J'aime.
 const streamed=new Map();
 for(const {f,value,reason} of signals.values()){
  const target=reason==='netflix'?streamed:weights;
  for(const [k,n] of vector(f))target.set(k,(target.get(k)||0)+value*n)
 }
 const size=Math.sqrt(Array.from(streamed.values()).reduce((sum,n)=>sum+n*n,0)),scale=size?Math.min(1,10/size):0;
 for(const [k,n] of streamed)weights.set(k,(weights.get(k)||0)+n*scale);
 const people=user.people.map(personKey);
 const known=new Set([...user.like,...user.list,...Object.keys(user.seen),...Object.keys(user.resume)]
  .map(id=>by(Number(id))).filter(Boolean).map(titleKey));
 for(const key of netflixHistory().seen.keys())known.add(key);
 const rows=uniqueShows(base).map(f=>({f,taste:dot(vector(f),weights)}));
 const top=rows.reduce((max,x)=>Math.max(max,Math.abs(x.taste)),0)||1;
 for(const row of rows){
  const f=row.f,preferred=f.genres.filter(g=>choice.has(norm(g))).length,rating=Number(f.rating);
  row.known=known.has(titleKey(f));
  const liked=people.length?people.filter(k=>peopleOf(f).has(k)):[];
  const affinity=Math.min(6,liked.reduce((sum,k)=>sum+(peopleOf(f).get(k)?4:3),0));
  row.n=6*row.taste/top+affinity+(preferred?3+Math.min(3,preferred):0)+
   (rating>0?Math.max(-1.5,Math.min(1.5,(rating-6.5)*.6)):0)+.8*dailyShare(f,day)
 }
 rows.sort((a,b)=>b.n-a.n);
 adviceFor=base;adviceDay=day;
 return advice={rows,signals,personal:choice.size>0||signals.size>0||people.length>0}
}
// Choix varié : un titre recule si ses genres dominent déjà la sélection.
function varied(rows,size){
 const pool=rows.slice(0,Math.max(60,size*5)),out=[],count=new Map();
 while(out.length<size&&pool.length){
  let best=0,score=-Infinity;
  pool.forEach((x,i)=>{
   const g=x.f.genres,used=g.reduce((sum,name)=>sum+(count.get(name)||0),0);
   const n=x.n-(out.length&&g.length?2.5*used/g.length/out.length:0);
   if(n>score){score=n;best=i}
  });
  const f=pool.splice(best,1)[0].f;
  for(const name of f.genres)count.set(name,(count.get(name)||0)+1);
  out.push(f)
 }
 return out
}
// Titres à la une, fixes jusqu'au prochain changement d'écran : la sélection de la
// télécommande ne doit pas perdre le film quand on l'ajoute à sa liste.
let featured=null;
function features(){
 if(!featured){
  const rows=recommendations().rows.filter(({f})=>!f.serial&&(f.backdrop||f.art));
  featured=varied(rows.filter(x=>!x.known),5);
  if(featured.length<5)featured=featured.concat(rows.filter(x=>x.known).map(x=>x.f)
   .sort((a,b)=>Number(!!user.seen[a.id])-Number(!!user.seen[b.id])).slice(0,5-featured.length))
 }
 const shownNow=new Set(visible());
 return featured.filter(f=>shownNow.has(f))
}
// « Parce que tu… » : la dernière personne aimée, le dernier titre regardé et le dernier aimé
// qui ont assez de titres proches.
function becauseRows(rows,signals,used){
 const all=Array.from(signals.values()),out=[];
 const watched=all.filter(x=>['seen','netflix'].includes(x.reason)||x.reason==='like'&&x.stamp).sort((a,b)=>b.stamp-a.stamp);
 const liked=user.like.slice().reverse().map(id=>by(id)).filter(Boolean).map(f=>signals.get(titleKey(f))).filter(Boolean);
 // D'abord la dernière personne aimée qui a au moins trois titres à découvrir.
 for(const name of user.people.slice().reverse()){
  const items=rows.filter(x=>!x.known&&!used.has(x.f)&&peopleOf(x.f).has(personKey(name))).slice(0,10).map(x=>x.f);
  if(items.length<3)continue;
  items.forEach(f=>used.add(f));out.push({title:'Parce que tu aimes '+name,items});
  break
 }
 const done=new Set();
 for(const list of [watched,liked]){
  for(const seed of list.slice(0,8)){
   const key=titleKey(seed.f);if(done.has(key))continue;
   done.add(key);
   const mine=vector(seed.f),near=[];
   for(const {f,known,n} of rows){
    if(known||used.has(f))continue;
    const common=Array.from(vector(f).keys()).filter(k=>mine.has(k));
    // Un seul genre commun ne suffit pas à justifier le titre du rayon.
    if(common.length<2&&!common.some(k=>k[0]!=='g'))continue;
    const close=dot(vector(f),mine);
    if(close>=.2)near.push({f,n:close+n*.01})
   }
   if(near.length<4)continue;
   const items=near.sort((a,b)=>b.n-a.n).slice(0,10).map(x=>x.f);
   items.forEach(f=>used.add(f));
   out.push({title:'Parce que tu '+(user.like.some(id=>{const f=by(id);return f&&titleKey(f)===key})?'aimes ':'as regardé ')+(seed.f.serial?seriesName(seed.f):seed.f.title),items});
   break
  }
 }
 return out
}
function adviceRails(){
 const {rows,signals,personal}=recommendations(),used=new Set(features());
 // Les rayons les plus précis se servent d'abord : la sélection, plus large, a toujours de quoi suivre.
 const because=becauseRows(rows,signals,used);
 const fresh=rows.filter(x=>!x.known),rest=fresh.filter(x=>!used.has(x.f));
 // Dans une petite collection, mieux vaut répéter des titres que laisser un rayon presque vide.
 const pick=varied(rest.length<6?fresh:rest,12);
 return rail(personal?'Sélection pour '+user.name:'À découvrir',pick)+because.map(x=>rail(x.title,x.items)).join('')
}
const avatar=(u,i)=>'<span class="avatar av'+(i%4)+'" aria-hidden="true">'+esc(u.name[0].toUpperCase())+'</span>';
function header(){
 topbar.innerHTML=btn('home','<img src="'+esc(window.POLO_LOGO||'logo.webp')+'" alt="">'+'<span><b>POLO</b>FLIX</span>','brand','Poloflix, accueil')+[['home','Accueil'],['films','Films'],['series','Séries'],['list','Ma liste']].map(([a,t])=>btn(a,t,'nav '+(a===page?'active':''))).join('')+btn('search',icon('search'),'search','Rechercher')+btn('profiles',avatar(user,state.who)+'<span>'+esc(user.name)+'</span>'+icon('down'),'profile','Changer de profil ou de préférences');
 shade()
}
function shade(){topbar.classList.toggle('solid',page!=='home'||scrollY>45)}
window.addEventListener('scroll',shade);
// Une durée lue sur le fichier prime sur la fiche et sur les valeurs UPnP.
function runtime(f){
 const resume=user&&user.resume[f.id];
 const seconds=f.measured||(resume&&resume.d)||f.mediaSeconds;
 if(Number.isFinite(seconds)&&seconds>0)return Math.max(1,Math.round(seconds/60));
 // Sans mesure, on évite la moyenne de la série et les durées courtes
 // ambiguës des anciennes fiches. Les vrais courts métrages restent lisibles.
 return !f.serial&&f.min>=60?f.min:0
}
function timeLabel(f){
 const n=runtime(f);
 return !n?'':n<60?n+' min':Math.floor(n/60)+' h '+String(n%60).padStart(2,'0')
}
const meta=f=>'<div class="meta" data-runtime="'+f.id+'">'+[f.year,timeLabel(f),...f.genres].filter(Boolean).map(esc).join('<i></i>')+'</div>';
function measuredTime(f,seconds){
 if(!Number.isFinite(seconds)||seconds<=0||Math.round(seconds)===f.measured)return;
 f.measured=Math.max(1,Math.round(seconds));
 window.PoloDuration(f.timeKey,f.measured);
 const banner=$('[data-runtime="'+f.id+'"]');
 if(banner)banner.outerHTML=meta(f);
 const ep=$('[data-a="episode-'+f.id+'"] .epDuration');
 if(ep){ep.textContent=timeLabel(f);ep.hidden=false}
}
let stopProbe=()=>{};
function probeTime(f,refresh){
 if(f.measured||!f.url)return;
 const v=document.createElement('video');
 const timer=setTimeout(clear,8000);
 function clear(){
  clearTimeout(timer);
  v.onloadedmetadata=v.ondurationchange=v.onerror=null;
  v.removeAttribute('src');v.load();
  stopProbe=()=>{}
 }
 stopProbe=clear;
 v.preload='metadata';v.muted=true;
 v.onloadedmetadata=v.ondurationchange=()=>{
  if(!Number.isFinite(v.duration)||v.duration<=0)return;
  measuredTime(f,v.duration);clear();
  if(mode==='detail'&&active===f)refresh()
 };
 v.onerror=clear;v.src=api(f.url)
}
function listbtn(f){return btn('list-'+f.id,icon(user.list.includes(f.id)?'check':'plus')+'Ma liste','btn',user.list.includes(f.id)?'Retirer de ma liste':'Ajouter à ma liste')}
function poster(f){
 if(f.serial)return seriesCard(f);
 const r=user.resume[f.id];
 return btn('open-'+f.id,(f.local&&!f.art?'<span class="caption" style="--hue:'+f.id%360+'">'+icon('play')+'<small>'+esc(f.serial?'Saison '+f.sn+' · Épisode '+f.en:f.year||'Film')+'</small><b>'+esc(f.title)+'</b>'+'</span><div style="height:calc(var(--w)*1.47)"></div>':artwork(f))+(user.list.includes(f.id)?'<span class="tick">'+icon('check')+'</span>':'')+(r?'<div class="bar"><div style="width:'+100*r.t/r.d+'%"></div></div>':''),'poster',f.title)
}
function rail(title,arr,card=f=>poster(f)){
 arr=uniqueShows(arr);
 if(!arr.length)return '';
 return '<section><div class="line"><h2>'+esc(title)+'</h2>'+(arr.length>3?'<div class="pager">'+btn('prev',icon('prev'),'','Précédents')+btn('next',icon('next'),'','Suivants')+'</div>':'')+'</div><div class="rail" data-row>'+arr.map(card).join('')+'</div></section>'
}
function hero(){
 const a=features();if(!a.length)return '';slide%=a.length;const f=a[slide];
 return '<div class="hero"><div class="cover"><img '+pictureAttr(f.backdrop||f.art)+' alt=""></div><div class="copy">'+('<h1>'+esc(f.title)+'</h1>')+meta(f)+'<p>'+esc(!f.story||f.story===f.file?'':f.story.length>180?f.story.slice(0,177)+'…':f.story)+'</p><div class="actions" data-row>'+(available[f.id]?btn('start-'+f.id,icon('play')+'Lecture','btn primary')+btn('open-'+f.id,icon('info')+'Voir la fiche'):btn('open-'+f.id,icon('info')+'Voir la fiche','btn primary'))+listbtn(f)+'</div></div><div class="dots" data-row>'+a.map((m,i)=>btn('slide-'+i,'','dot '+(i===slide?'current':''),m.title)).join('')+'</div></div>'
}
function localBtn(){return window.POLO_BUNDLE?'':btn('copie',icon('folder')+'Ma Freebox')}
function home(){
 const resumed=continueWatching();
 const arr=visible(),shows=groupBySeries(arr);
 const favs=myList();
 const filmsOnly=arr.filter(f=>!f.serial);
 const shelf=shows.map(name=>arr.find(f=>f.serial===name));
 return (hero()||'<div class="intro"><small>FREEBOX &nbsp; / &nbsp; MÉDIATHÈQUE</small><h1>Pour '+esc(user.name)+'</h1><p>'+filmsOnly.length+' film(s) · '+shows.length+' série(s) · '+(arr.length-filmsOnly.length)+' épisode(s)</p><div class="actions" data-row>'+localBtn()+btn('prefs',icon('tune')+'Mes préférences')+'</div></div>')+
 rail('Reprendre la lecture',resumed,f=>f.serial?seriesCard(f,true):poster(f))+rail('Ma liste',favs)+
 adviceRails()+
 rail('Films sur la Freebox',filmsOnly.slice(0,36))+rail('Séries sur la Freebox',shelf.slice(0,36))+
 '<div class="entry local" data-row>'+btn('films','Tous les films')+btn('series','Toutes les séries')+localBtn()+'</div>'
}
function pageHtml(){
 if(page==='series'&&show)return seriesPage();
 const arr=visible();
 let h={films:'Films',series:'Séries',list:'Ma liste',search:'Rechercher'}[page];
 const filters=['',...genres.filter(g=>arr.some(f=>!f.serial&&f.genres.includes(g)))];
 const controls=(page==='list'?hiddenButton():'')+localBtn();
 return '<div class="page"><div class="entry" data-row><h1>'+esc(h)+'</h1>'+controls+'</div>'+(page==='search'?'<div data-row><input class="field" id="query" type="search" aria-label="Rechercher" placeholder="Titre, fichier, dossier, acteur…" value="'+esc(query)+'"></div>':'')+(page==='films'&&filters.length>1?'<div class="chips" data-row>'+filters.map(g=>btn('genre-'+(genres.indexOf(g)+1),esc(g||'Tous'),'chip '+(g===genre?'on':''))).join('')+'</div>':'')+'<div id="results">'+results()+'</div></div>'
}
// Une grille s’affiche par morceaux : les jaquettes suivantes sont ajoutées
// quand la sélection ou le défilement approche de la fin.
const gridStep=36;
let gridItems=[],gridCount=gridStep;
function grid(items){
 gridItems=items;
 return '<div class="grid" data-grid>'+items.slice(0,gridCount).map(poster).join('')+'</div>'
}
function growGrid(){
 const el=$('.grid'),next=gridItems.slice(gridCount,gridCount+gridStep);
 if(!el||!next.length)return false;
 gridCount+=gridStep;
 el.insertAdjacentHTML('beforeend',next.map(poster).join(''));
 return true
}
document.addEventListener('focusin',e=>{
 const el=e.target.closest('.grid .poster');
 if(!el)return;
 const left=n=>{let x=el;while(x&&n--)x=x.nextElementSibling;return !!x};
 // Toujours une ligne complète sous la sélection, le reste après l’affichage.
 if(!left(12))growGrid();
 else if(!left(24))setTimeout(()=>{if(el.isConnected&&!left(24))growGrid()},0)
});
window.addEventListener('scroll',()=>{
 const el=$('.grid');
 if(el&&gridCount<gridItems.length&&el.getBoundingClientRect().bottom<innerHeight*2)growGrid()
});
const searchText=new Map();
function matches(f,wanted){
 let text=searchText.get(f);
 if(text===undefined)searchText.set(f,text=plain([f.title,f.file,f.folder,f.cast,f.director,...f.genres,f.year].join(' ')));
 return text.includes(wanted)
}
function results(){
 if(page==='series'&&!show){
  const arr=visible(),shows=groupBySeries(arr);
  return shows.length?grid(shows.map(g=>arr.find(f=>f.serial===g))):'<p class="empty">Aucun épisode reconnu. Recherche le nom du fichier avec la loupe.</p>'
 }
 const wanted=norm(query);
 const arr=page==='list'?myList():visible().filter(f=>page==='search'?matches(f,wanted):!f.serial&&(!genre||f.genres.includes(genre)));
 return arr.length?grid(uniqueShows(arr)):'<p class="empty">'+(page==='list'?(user.list.some(id=>by(id))?'Les titres de ta liste sont masqués pour ce profil.':'Ta liste est vide. Ajoute une vidéo depuis sa fiche.'):'Aucune vidéo trouvée.')+'</p>'
}
function render(reset=false){
 if(!user){if(!mode)profiles();return}
 if(reset){gridCount=gridStep;featured=null}
 document.body.classList.toggle('choosingEpisode',page==='series'&&!!show);
 const offsetsEp=reset?[]:$$('.seasonScroll,.epScroll').map(el=>el.scrollTop);
 const y=scrollY,offsets=$$('.rail').map(r=>r.scrollLeft);header();main.innerHTML=page==='home'?home():pageHtml();
 // Toutes les mesures avant les écritures : une seule mise en page.
 const updates=[];
 $$('.rail').forEach((r,i)=>{
  const p=r.parentNode.querySelector('.pager');if(!p)return;
  if(!reset&&offsets[i])r.scrollLeft=offsets[i];
  function measure(){
   const width=r.clientWidth,total=r.scrollWidth,left=r.scrollLeft;
   return ()=>{p.hidden=total<=width+1;p.firstChild.disabled=left<2;p.lastChild.disabled=left+width>=total-2}
  }
  r.onscroll=()=>measure()();updates.push(measure)
 });
 updates.map(measure=>measure()).forEach(write=>write());
 $$('.seasonScroll,.epScroll').forEach((el,i)=>el.scrollTop=offsetsEp[i]||0);
 window.scrollTo(0,reset?0:y);shade()
}
function focusOn(el){if(!el)return;if(el.closest('.epBrowser'))browseEpisodes(true);else if(el.closest('.epIntro'))browseEpisodes(false);el.focus({preventScroll:true});if(el.closest('header'))return;
 if(el.closest('.filmPanel')){focusFilmControl(el);return}
 const rec=el.getBoundingClientRect();
 const area=el.closest('.epScroll,.seasonScroll,.epIntro .team,.languageList,.tastePanel .chips,.manageRows');
 if(area){
  const box=area.getBoundingClientRect(),margin=10;
  if(rec.top<box.top+margin)area.scrollTop+=rec.top-box.top-margin;
  else if(rec.bottom>box.bottom-margin)area.scrollTop+=rec.bottom-box.bottom+margin;
  if(rec.left<box.left+margin)area.scrollLeft+=rec.left-box.left-margin;
  else if(rec.right>box.right-margin)area.scrollLeft+=rec.right-box.right+margin;
  return
 }
 if(rec.top<topbar.offsetHeight+6||rec.bottom>innerHeight-8||rec.right>innerWidth-5||rec.left<5)el.scrollIntoView({block:'center',inline:'center'})
}
function openView(kind,markup,selector){
 stopProbe();
 if(!mode)last=document.activeElement;
 mode=kind;overlay.hidden=false;
 document.body.classList.add('lock');
 document.body.classList.toggle('readingFilm',kind==='detail');
 overlay.innerHTML=markup;
 focusOn(overlay.querySelector(selector)||overlay.querySelector('button'))
}
function modal(kind,html,cl='',selector='[data-a]:not(.close)'){
 openView(kind,'<div role="dialog" aria-modal="true" class="box '+cl+'"><div data-row>'+btn('close',icon('close'),'close','Fermer')+'</div>'+html+'</div>',selector)
}
function closeBox(){
 stopProbe();stopCountdown();
 if(mode==='video'&&window.lecteur)window.lecteur.stop();
 const fromFilm=mode==='detail';
 overlay.hidden=true;overlay.innerHTML='';document.body.classList.remove('lock','readingFilm');mode='';
 if(stale&&user&&page!=='search')refreshPage();
 if(news)announce(news);
 if(last&&last.isConnected){
  if(fromFilm)last.focus({preventScroll:true});else focusOn(last)
 }else if(last&&last.dataset&&last.dataset.a)focusOn($('[data-a="'+last.dataset.a+'"]')||$('.nav.active'));
 last=null
}
let pickerIndex=0;
function profiles(){
 const who=user?state.who:0;pickerIndex=who;
 const choices=state.users.map((u,i)=>btn('user-'+i,avatar(u,i)+'<strong>'+esc(u.name)+'</strong>'+
   (i===state.who?'<small>'+icon('check')+' Profil actuel</small>':''),'chooseUser',u.name)).join('');
 const sync=state.needsSync?'<p class="muted">Importe les profils depuis le disque de la Freebox.</p>'+localBtn():localBtn();
 const manage=user?btn('prefs',icon('tune')+'Préférences de '+esc(user.name),'btn settingsUser'):'';
 const content='<img class="pickerBrand" src="logo.webp" alt="Poloflix"><h1>Qui regarde ?</h1><div class="chooseUsers" data-row>'+choices+'</div>'+
  '<div class="pickerActions">'+manage+(user?btn('settings',icon('tune')+'Réglages PoloFlix'):'')+sync+'</div><small class="pickerVersion">Poloflix '+esc(window.POLO_VERSION||'0.9')+'</small>';
 modal('profiles',content,'profilePicker'+(!user?' firstPick':''),choices?'[data-a="user-'+who+'"]':'[data-a="copie"]')
}
let draftHideSeen=false,draftOptions=[],draftLanguages=[],languageColumn=0;
function prefs(){
 draftHideSeen=user.hideSeen;draft=user.genres.slice();draftLanguages=user.languages.slice();
 draftOptions=cleanGenres([...genres,...draft,'Coréen','Français','Western']).sort((a,b)=>a.localeCompare(b,'fr'));
 preferencePanel(0)
}
function preferencePanel(focus){
 const buttons=['Audio par défaut','Sous-titres par défaut'].map((title,i)=>
  btn('language-'+i,'<span><small>'+title+'</small><strong>'+esc(draftLanguages[i])+'</strong></span>'+icon('down'),'languageBtn')).join('');
 modal('prefs','<div class="settingsTitle">'+avatar(user,state.who)+'<h1>'+esc(user.name)+'</h1></div>'+
  '<div class="languageRow" data-row>'+buttons+'</div>'+
  '<p class="muted">Si une piste manque, la TV garde son audio ou lit la vidéo sans sous-titres.</p>'+
  '<button class="seenSetting" role="checkbox" aria-checked="'+draftHideSeen+'" data-a="hideSeen"><span>'+icon('check')+'</span>Masquer les films vus</button>'+
  '<h2>Mes genres préférés</h2>'+
  '<div class="chips" data-row>'+draftOptions.map((g,i)=>btn('pref-'+i,icon('check')+esc(g),'chip '+(draft.includes(g)?'on':''))).join('')+'</div>'+
  originNote()+netflixNote()+
  '<div class="actions" data-row>'+btn('save','Enregistrer','btn primary')+hiddenButton()+'</div>','tastePanel','[data-a="language-'+focus+'"]')
}
// « Français » et « Coréen » dépendent des fiches : dire combien de titres ne peuvent pas être classés.
function originNote(){
 const items=uniqueShows(films),missing=items.filter(f=>!originCodes(f.country).length&&!originCodes(f.language).length).length;
 return missing?'<p class="muted originNote">Pays et langue d’origine absents pour '+missing+' titre'+(missing>1?'s':'')+' sur '+items.length+' : impossible de les classer en Français ou Coréen.</p>':''
}
let hiddenFromPrefs=false,tmdbFrom='';
function manualTitles(){return Array.from(new Set(user.hide)).reverse().map(by).filter(Boolean)}
function hiddenButton(){return btn('hidden',icon('hide')+'Films masqués ('+manualTitles().length+')')}
function listView(kind,title,sub,rows,empty,extra,index){
 const head='<div class="manageHead">'+btn('close',icon('prev')+'Retour')+'<div><h1>'+title+'</h1><p>'+sub+'</p></div>'+extra+'</div>';
 const body=rows.length?'<div class="manageRows">'+rows.join('')+'</div>':'<p class="empty">'+empty+'</p>';
 openView(kind,'<section class="managePanel" role="dialog" aria-modal="true" aria-label="'+title+'">'+head+body+'</section>','.manageHead [data-a="close"]');
 if(rows.length)focusOn($$('.manageRows > *')[Math.min(index,rows.length-1)])
}
function hiddenFilms(index=0){
 const items=manualTitles();
 const rows=items.map(f=>{
  const pic=!f.serial&&f.art?'<img alt="" '+pictureAttr(f.art)+'>':icon(f.serial?'play':'hide');
  const label=f.serial?f.serial:f.title;
  const meta=[f.serial?'Saison '+f.sn+' · Épisode '+f.en:f.year,!showFilm(f)?'Déjà vu · Filtré par tes préférences':''].filter(Boolean).join(' · ');
  return btn('restore-'+f.id,'<span class="managePic">'+pic+'</span><span class="manageTitle"><strong>'+esc(label)+'</strong><small>'+esc(meta)+'</small></span><b>Réafficher</b>','managedItem')
 });
 listView('hidden','Films masqués',esc(user.name)+' · Titres masqués depuis leur fiche',rows,'Aucun titre masqué pour ce profil.',rows.length>1?btn('unhide','Tout réafficher'):'',index)
}
function restoreTitles(id,button){
 const index=$$('.manageRows button').indexOf(button);
 const items=id===null?manualTitles():[by(id)].filter(Boolean);
 const restored=new Set(items.map(f=>f.id));
 user.hide=user.hide.filter(x=>!restored.has(x));
 save();render();hiddenFilms(Math.max(0,index));
 notify(items.some(f=>!showFilm(f))?'Le filtre « Masquer les films vus » reste actif.':id===null?'Titres réaffichés':'Titre réaffiché')
}
// Ces réglages appartiennent à la TV et non à un profil.
function settings(selector='[data-a="tmdb"]'){
 const on=!!tmdbKey();
 modal('settings','<h1>Réglages PoloFlix</h1><p class="muted">Pour tous les profils de cette TV.</p>'+
  '<div class="settingRows">'+btn('tmdb','<span><small>Photos, biographies et résumés en français</small><strong>'+(on?'TMDB activé':'À activer avec une clé TMDB gratuite')+'</strong></span>'+icon(on?'check':'next'),'languageBtn')+'</div>'+sheetsNote()+
  '<p class="credits">Poloflix '+esc(window.POLO_VERSION||'')+'. Fiches et images : Cinemeta, TMDB, TVmaze (tvmaze.com). Personnes : Wikidata, Wikimedia Commons. Extraits : Wikipédia en français. Textes de TVmaze et Wikipédia sous licence CC BY-SA. Ce produit utilise l’API TMDB mais n’est ni approuvé ni certifié par TMDB.</p>','settingsPanel',selector)
}
function chooseLanguage(c){
 languageColumn=c;
 const buttons=languageOptions[c].map((name,i)=>btn('option-'+i,esc(name)+(name===draftLanguages[c]?icon('check'):''),'languageOpt'+(name===draftLanguages[c]?' selected':''))).join('');
 modal('language','<h1>'+(c?'Sous-titres par défaut':'Audio par défaut')+'</h1><div class="languageList">'+buttons+'</div>','languagePanel','.languageOpt.selected')
}
function savePreferences(){
 user.hideSeen=draftHideSeen;user.genres=draft.slice();
 // Les exceptions par vidéo restent valables jusqu’au changement du réglage correspondant.
 for(const pair of Object.values(user.pistes)){
  if(!Array.isArray(pair))continue;
  for(let c=0;c<2;c++)if(user.languages[c]!==draftLanguages[c])pair[c]=null
 }
 user.languages=draftLanguages.slice();
 save();closeBox();navigate('home')
}
function startHome(){
 render(true);
 if(user)focusOn($('.hero button')||$('.poster')||$('.nav.active'))
}
function remember(v,done=false){
 if(!active||!v||!Number.isFinite(v.duration)||!v.duration)return;
 const finished=done||v.ended||nearEnd(v.currentTime,v.duration);
 if(finished){if(!user.seen)user.seen={};user.seen[active.id]=Date.now();delete user.elsewhere[active.id]}
 if(finished||v.currentTime<.5)delete user.resume[active.id];
 else user.resume[active.id]={t:v.currentTime,d:v.duration,stamp:Date.now()};save()
}
function play(f){if(available[f.id]){active=f;seriesTarget=f.id;loadPreviews(f.serial);window.lecteur.open(f)}}
// Fin d'épisode : la suite démarre après un compte à rebours. Après trois
// enchaînements sans toucher la télécommande, la TV attend une confirmation.
let countdown=null,chained=0;
function stopCountdown(){clearInterval(countdown);countdown=null}
function playNext(f,auto=false){
 stopCountdown();chained=auto?chained+1:0;
 if(show===f.serial)season=f.sn;
 play(f)
}
function offerNext(f){
 let left=10;
 const wait=chained>=3,name=episodeName(f),preview=previewOf(f);
 active=f;if(show===f.serial)season=f.sn;
 modal('next',(preview&&preview.image?'<span class="nextStill">'+episodePicture(f)+'</span>':'')+'<div class="filmType">Épisode suivant</div><h1>'+esc(seriesName(f))+'</h1><p>Saison '+Number(f.sn)+' · Épisode '+Number(f.en)+(name?' · '+esc(name):'')+'</p>'+
  '<p class="muted" id="countdown">'+(wait?'Toujours là ? Appuie sur OK pour continuer.':'Lecture dans '+left+' s')+'</p>'+
  '<div class="actions" data-row>'+btn('next-episode',icon('play')+'Lire maintenant','btn primary')+btn('close','Arrêter')+'</div>','nextBox','[data-a="next-episode"]');
 if(!wait)countdown=setInterval(()=>{
  if(--left>0)$('#countdown').textContent='Lecture dans '+left+' s';
  else playNext(f,true)
 },1000)
}
document.addEventListener('keydown',()=>{chained=0},true);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&countdown){stopCountdown();$('#countdown').textContent='Appuie sur OK pour continuer.'}
});
function navigate(a){
 showSource=null;season=null;page=a;show='';slide=0;query='';genre='';render(true);focusOn(page==='search'?$('#query'):page==='home'?$('.hero button')||$('.poster')||$('.nav.active'):$('.chip')||$('.poster')||$('.page button'))
}
function back(){
 if(mode==='profiles'&&!user)return;
 if(mode==='language'){preferencePanel(languageColumn);return}
 if(mode==='tmdb'&&tmdbFrom){settings();return}
 if(mode==='settings'){profiles();focusOn($('#overlay [data-a="settings"]'));return}
 if(mode==='hidden'&&hiddenFromPrefs){
  const origin=mode;preferencePanel(0);focusOn($('.tastePanel [data-a="'+origin+'"]'));return
 }
 if(mode==='person'){returnToFilm();return}
 if(mode){let was=mode;closeBox();if(was==='video'||was==='next'){render();focusOn($('[data-a="episode-'+active.id+'"]')||$('[data-a="open-'+active.id+'"]')||$('.epPlay')||$('.nav.active'))}return}
 if(page==='series'&&show){leaveSeries();return}
 if(page!=='home'||scrollY>0){navigate('home');return}
 if(window.tizen){modal('exit','<h1>Quitter Poloflix ?</h1><div data-row class="actions">'+btn('close','Annuler')+btn('exit','Quitter')+'</div>')}
}
document.addEventListener('click',e=>{
 if(e.target===overlay){back();return}
 const b=e.target.closest('button');if(!b||!b.dataset.a)return;
 const [a,k]=b.dataset.a.split('-'),i=Number(k);
 if(!user&&!['user','copie','exit'].includes(a))return;
 if(a==='list'&&k){toggle(user.list,i);save();const added=user.list.includes(i);render();if(mode==='detail')details(by(i),'[data-a="list-'+i+'"]');else focusOn($('[data-a="list-'+i+'"]'));notify(added?'Ajouté à ma liste':'Retiré de ma liste');return}
 if(['home','films','series','list','search'].includes(a)){navigate(a);return}
 if(b.dataset.a==='next-episode'){playNext(active);return}
 switch(a){
 case 'person':if(mode!=='person')personFrom=mode;if(!mode)active=seriesSheet(shownEpisodes());personView(i);break;

 case 'likeperson':{togglePerson(currentPerson.name);save();render();personView(personIndex(),'[data-a="likeperson"]');notify('Recommandations mises à jour');break}
 case 'returnfilm':returnToFilm();break;
 case 'fromperson':details(by(i));break;
 case 'copie':window.PoloSync();break;
 case 'show':openSeries(by(i),b);break;
 case 'returnshows':leaveSeries();break;
 case 'serieslist':toggleSeries('list',a);break;
 case 'serieslike':toggleSeries('like',a);break;
 case 'showepisodes':focusEpisode();break;
 case 'season':selectSeason(i,true);break;
 case 'episode':play(by(i));break;
 case 'exit':window.tizen.application.getCurrentApplication().exit();break;
 case 'prev':case 'next':{let r=b.closest('section').querySelector('.rail');r.scrollBy({left:(a==='next'?1:-1)*r.clientWidth*.8,behavior:'smooth'});break}
 case 'slide':slide=i;$('.hero').outerHTML=hero();focusOn($('.dot.current'));break;
 case 'start':play(by(i));break;
 case 'open':details(by(i));break;
 case 'close':back();break;
 case 'profiles':profiles();break;
 case 'prefs':if(user)prefs();break;
 case 'pref':if(draftOptions[i]){toggle(draft,draftOptions[i]);b.classList.toggle('on')}break;
 case 'hidden':hiddenFromPrefs=mode==='prefs';hiddenFilms();break;
 case 'restore':restoreTitles(i,b);break;
 case 'unhide':restoreTitles(null,b);break;
 case 'settings':settings();break;
 case 'tmdb':tmdbFrom=mode;tmdbPanel();break;
 case 'tmdbsave':saveTmdbKey();break;
 case 'tmdbforget':forgetTmdbKey();break;
 case 'language':chooseLanguage(i);break;
 case 'option':draftLanguages[languageColumn]=languageOptions[languageColumn][i];preferencePanel(languageColumn);break;
 case 'hideSeen':draftHideSeen=!draftHideSeen;b.setAttribute('aria-checked',String(draftHideSeen));break;
 case 'save':savePreferences();break;
 case 'user':if(state.users[i]){state.who=i;user=state.users[i];active=null;save();closeBox();navigate('home')}break;
 case 'like':toggle(user.like,active.id);save();render();details(active,'[data-a="like"]');notify('Recommandations mises à jour');break;
 case 'hide':if(!user.hide.includes(active.id))user.hide.push(active.id);save();closeBox();render();focusOn($('.nav.active'));notify((active.serial?'Épisode':'Film')+' masqué pour '+user.name);if(show)focusOn($('.epPlay')||$('.goBack'));break;
 case 'play':play(active);break;
 case 'library':page='films';genre='Mes vidéos';render(true);focusOn($('.poster')||$('.chip'));break;
 case 'import':pending=null;input.multiple=true;input.click();break;
 case 'genre':genre=['',...genres][i];gridCount=gridStep;render();focusOn($('[data-a="genre-'+i+'"]'));break;
 }
});
document.addEventListener('input',e=>{if(e.target.id==='query'){query=e.target.value;gridCount=gridStep;$('#results').innerHTML=results()}});
// OK maintenu répète la touche : une seule action par appui.
document.addEventListener('keydown',e=>{if(e.keyCode===13&&e.repeat&&mode!=='video')e.preventDefault()},true);
document.addEventListener('pointerdown',()=>document.body.classList.remove('keys'));
document.addEventListener('keydown',e=>{
 const k=e.keyCode,el=document.activeElement,field=el.tagName==='INPUT';
 if(k===10009||k===27||(!field&&k===8)){if(!user)return;e.preventDefault();back();return}
 if(mode==='video')return;
 if(mode==='next'&&(k===415||k===10252)){e.preventDefault();playNext(active);return}
 if(mode==='next'&&k===413){e.preventDefault();back();return}

 if(k===13&&field){e.preventDefault();focusOn(mode==='tmdb'?$('[data-a="tmdbsave"]'):mode?$('#overlay .chip'):$('.grid button'));return}
 if((k<37||k>40)&&k!==9&&k!==13)return;
 document.body.classList.add('keys');
 if(mode==='hidden'){
  const controls=$$('.manageHead button,.manageRows > *'),j=controls.indexOf(el);
  if(k===13)return;
  e.preventDefault();
  if(k===9){focusOn(controls[(j+(e.shiftKey?-1:1)+controls.length)%controls.length]);return}
  const head=el.closest('.manageHead');
  if(k===37)focusOn($('.manageHead button'));
  if(k===39)focusOn($('.manageHead [data-a="unhide"]'));
  if(k===40)focusOn(head?$('.manageRows > *'):el.nextElementSibling);
  if(k===38&&!head)focusOn(el.previousElementSibling||$('.manageHead button'));
  return
 }
 if(mode==='prefs'&&k===40&&el.classList.contains('languageBtn')){e.preventDefault();focusOn($('.seenSetting'));return}
 if(mode==='prefs'&&el.classList.contains('seenSetting')&&(k===38||k===40)){
  e.preventDefault();focusOn($(k===38?'.languageBtn':'.tastePanel .chip'));return
 }
 if(mode==='detail'&&filmKeys(el,k)){e.preventDefault();return}
 if(mode==='profiles'&&el.classList.contains('chooseUser')&&k>=37&&k<=40){
  e.preventDefault();
  const i=Number(el.dataset.a.split('-')[1]),columns=innerWidth<=760?2:4;
  pickerIndex=i;
  if((k===37&&i%columns===0)||(k===39&&i%columns===columns-1))return;
  const j=i+(k===37?-1:k===39?1:k===38?-columns:columns);
  focusOn(overlay.querySelector('[data-a="user-'+j+'"]')||(j<0&&user?$('.close'):j>=state.users.length?$('.pickerActions button'):null));return
 }
 if(mode==='profiles'&&k>=37&&k<=40){
  e.preventDefault();
  const buttons=$$('.pickerActions button'),index=buttons.indexOf(el);
  const target=overlay.querySelector('[data-a="user-'+pickerIndex+'"]');
  if(index<0){if(k===40)focusOn(target)}
  else if(k===38)focusOn(buttons[index-1]||target);
  else if(k===40)focusOn(buttons[index+1]);
  return
 }
 if(mode==='language'&&k>=37&&k<=40){
  e.preventDefault();
  if(k===38)focusOn(el.previousElementSibling||$('.languagePanel .close'));
  if(k===40)focusOn(el.classList.contains('close')?$('.languageOpt'):el.nextElementSibling);
  return
 }
 if(!mode&&episodeKeys(el,k)){e.preventDefault();return}
 if(!mode&&show&&el.closest('header')&&k===40){e.preventDefault();focusOn($('.goBack'));return}
 if(field&&(k===37||k===39))return;
 const root=mode?overlay:document;
 const all=Array.from(root.querySelectorAll('button:not(:disabled),input')).filter(x=>x.offsetWidth&&(!x.closest('.pager')||k===9));
 if(k===9&&mode){e.preventDefault();focusOn(all[(all.indexOf(el)+(e.shiftKey?all.length-1:1))%all.length]);return}
 if(!all.includes(el)){e.preventDefault();focusOn(mode?all[0]:$('.hero button')||all[0]);return}
 if(k===13||k===9)return;
 e.preventDefault();
 const horiz=k===37||k===39,dir=(k===37||k===38)?-1:1;
 if(horiz&&el.closest('.rail,.works,.team')){focusOn(dir===1?el.nextElementSibling:el.previousElementSibling);return}
 const rect=el.getBoundingClientRect(),center=r=>[r.left+r.width/2,r.top+r.height/2],[x,y]=center(rect);
 let best=Infinity,choice;
 for(const t of all){
 if(t===el)continue;
 const r=t.getBoundingClientRect(),[u,v]=center(r),dx=u-x,dy=v-y;
 if(horiz){if(dx*dir<3||Math.abs(dy)>Math.max(rect.height,r.height)*.55)continue}
 else{if(dy*dir<Math.min(rect.height,r.height)*.62||u<0||u>innerWidth)continue}
 if(mode&&!horiz&&k===38&&el.closest('.team')&&t.classList.contains('close'))continue;
 if(!mode&&!horiz&&el.closest('header')&&scrollY>60&&k===40&&v<topbar.offsetHeight)continue;
 if(!mode&&!horiz&&k===38&&scrollY>0&&t.closest('header')&&el.closest('.rail,.grid'))continue;
 const weight=horiz?Math.abs(dx)+4*Math.abs(dy):Math.abs(dy)+.34*Math.abs(dx);
 if(weight<best){best=weight;choice=t}
 }
 if(!choice&&!mode&&k===38)choice=$('.nav.active');if(choice){if(choice.closest('header'))window.scrollTo(0,0);focusOn(choice)}
});

document.body.classList.add('tv');
