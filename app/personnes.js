'use strict';
// Photos et fiches des acteurs, réalisateurs et scénaristes. Sources : TMDB avec une clé,
// sinon Wikidata, Wikimedia Commons et Wikipédia en français. Rien n'est demandé avant
// l'ouverture d'un titre ou d'une personne, et les réponses restent dans la TV.
const teams=new Map(),teamLoads=new Map();
const teamOf=f=>teams.get(titleKey(f))||{people:[],unclear:[]};
const makerRoles={director:'Réalisation',creator:'Création',writer:'Scénario',cast:'Distribution'};
// Comédiens, cinéastes et auteurs : écarte le sportif ou l'élu qui porte le même nom.
const screenJobs=['Q33999','Q10800557','Q10798782','Q2405480','Q2259451','Q245068','Q2526255','Q28389','Q3455803','Q578109','Q3282637'];
const values=list=>list.map(x=>'wd:'+x).join(' ');
async function sparql(query){
 const url='https://query.wikidata.org/sparql?format=json&query='+encodeURIComponent('SELECT DISTINCT '+query);
 // Ce service public a des ratés passagers : un seul nouvel essai.
 const answer=await askJSON(url).catch(async e=>{
  if(!internet.online)throw e;
  await new Promise(ok=>setTimeout(ok,1500));
  return askJSON(url)
 });
 return answer.results.bindings.map(row=>{
  const out={};
  for(const [k,v] of Object.entries(row))out[k]=v.value.replace(/^http:\/\/www\.wikidata\.org\/entity\//,'');
  return out
 })
}
const commonsName=url=>decodeURIComponent((/\/Special:FilePath\/([^?]+)/.exec(url||'')||[])[1]||'');
// Adresse des miniatures et auteurs, en une seule demande pour toute l'équipe :
// Wikimedia limite le nombre de demandes rapprochées.
async function commonsPhotos(people){
 const names=Array.from(new Set(people.map(p=>p.file).filter(Boolean))).slice(0,50),found=new Map();
 if(!names.length)return;
 const pages=(await askJSON('https://commons.wikimedia.org/w/api.php?format=json&origin=*&action=query&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=330&iiextmetadatafilter=Artist%7CLicenseShortName&titles='+
  encodeURIComponent(names.map(n=>'File:'+n).join('|')))).query.pages;
 const text=x=>x?new DOMParser().parseFromString(x.value,'text/html').body.textContent.replace(/\s+/g,' ').trim().slice(0,60):'';
 for(const page of Object.values(pages)){
  const info=page.imageinfo&&page.imageinfo[0],data=info&&info.extmetadata||{};
  if(info&&/^https:\/\/[a-z]+\.wikimedia\.org\//.test(info.thumburl||''))found.set(page.title.replace(/^File:/,''),
   {photo:info.thumburl,credit:'Photo : '+[text(data.Artist),text(data.LicenseShortName),'Wikimedia Commons'].filter(Boolean).join(', ')})
 }
 for(const p of people)if(p.file)Object.assign(p,found.get(p.file.replace(/_/g,' ')))
}

// Toutes les personnes de cinéma ou de télévision qui portent l'un de ces noms.
function namesakes(names){
 const labels=names.map(n=>['fr','en','mul'].map(l=>JSON.stringify(n)+'@'+l).join(' ')).join(' ');
 return sparql('?n ?p ?img WHERE{hint:Query hint:optimizer "None". VALUES ?n {'+labels+'} ?p rdfs:label ?n; wdt:P31 wd:Q5. '+
  'FILTER EXISTS{?p wdt:P106 ?o. VALUES ?o {'+values(screenJobs)+'}} OPTIONAL{?p wdt:P18 ?img}}')
}
// L'œuvre doit porter le bon titre, ou réunir trois des personnes, à un an près.
async function findWork(f,found){
 const year=Number(f.year),ids=Array.from(new Set(found.map(x=>x.p))).slice(0,40);
 if(!year||!ids.length)return '';
 const titles=new Set([f.serial?seriesName(f):f.title,f.original].map(t=>norm(bareTitle(t))).filter(Boolean));
 const works=new Map(),nameOf=new Map(found.map(x=>[x.p,norm(x.n)]));
 for(const row of await sparql('?t ?p ?l WHERE{VALUES ?p {'+values(ids)+'} ?t wdt:P57|wdt:P58|wdt:P161|wdt:P170 ?p; wdt:P577|wdt:P580 ?d. '+
  'FILTER(YEAR(?d)>='+(year-1)+'&&YEAR(?d)<='+(year+1)+') ?t rdfs:label ?l. FILTER(LANG(?l) IN ("fr","en","mul"))}')){
  const w=works.get(row.t)||{id:row.t,exact:0,names:new Set()};
  w.names.add(nameOf.get(row.p));if(titles.has(norm(row.l)))w.exact=1;
  works.set(row.t,w)
 }
 const best=Array.from(works.values()).filter(w=>w.exact||w.names.size>2).sort((a,b)=>b.exact-a.exact||b.names.size-a.names.size)[0];
 return best?best.id:''
}
async function workTeam(where){
 const category={P57:'director',P58:'writer',P170:'creator',P161:'cast'};
 const rows=await sparql('?prop ?p ?n ?img ?l WHERE{'+where+' VALUES ?prop {wdt:P57 wdt:P58 wdt:P170 wdt:P161} ?t ?prop ?p. ?p wdt:P31 wd:Q5; rdfs:label ?n. '+
  'BIND(LANG(?n) AS ?l) FILTER(?l IN ("fr","en","mul")) OPTIONAL{?p wdt:P18 ?img}}');
 const people=new Map();
 for(const row of rows){
  const kind=category[row.prop.split('/').pop()],id=kind+row.p,p=people.get(id)||{names:[],category:kind,qid:row.p,photo:'',file:commonsName(row.img)};
  p.names[row.l==='fr'?'unshift':'push'](row.n);people.set(id,p)
 }
 return Array.from(people.values(),p=>({...p,name:p.names[0],role:makerRoles[p.category]}))
}
async function wikidataTeam(f,names){
 const imdb=sheetOf(f).imdb;
 let work=/^tt\d+$/.test(imdb||'')?await workTeam('?t wdt:P345 "'+imdb+'".'):[];
 const known=new Set(work.flatMap(p=>p.names.map(norm))),missing=names.filter(n=>!known.has(norm(n)));
 if(!missing.length)return {people:work,unclear:[]};
 const found=await namesakes(missing);
 if(!work.length){
  const id=await findWork(f,found);
  if(id)work=await workTeam('VALUES ?t {wd:'+id+'}')
 }
 const people=work.slice(),unclear=[];
 for(const name of missing){
  if(work.some(p=>p.names.some(n=>norm(n)===norm(name))))continue;
  const rows=found.filter(x=>norm(x.n)===norm(name)),ids=new Set(rows.map(x=>x.p));
  // Sans lien avec ce titre, un nom partagé ne désigne personne.
  if(ids.size===1)people.push({name,names:[name],category:'',role:'',qid:rows[0].p,photo:'',file:commonsName(rows[0].img)});
  else if(ids.size)unclear.push(norm(name))
 }
 return {people,unclear}
}
async function tmdbTeam(f){
 const names=Array.from(new Set([f.title,f.original].map(bareTitle).filter(Boolean))),wanted=new Set(names.map(norm)),year=Number(f.year);
 for(const name of names){
  const hit=(await askTMDB('search/movie?query='+encodeURIComponent(name))).results
   .filter(x=>[x.title,x.original_title].some(t=>wanted.has(norm(t||'')))&&year&&Math.abs(Number(String(x.release_date||'').slice(0,4))-year)<=1)[0];
  if(!hit)continue;
  // L'accroche du film arrive avec son équipe, en une seule demande.
  const x=await askTMDB('movie/'+Number(hit.id)+'?append_to_response=credits'),{cast=[],crew=[]}=x.credits||{};
  const person=(p,category,role)=>({name:String(p.name||''),names:[p.name,p.original_name].filter(Boolean),category,role:role||makerRoles[category],tmdb:Number(p.id),photo:tmdbImage('w185',p.profile_path)});
  return {tagline:String(x.tagline||'').trim(),people:crew.filter(p=>p.job==='Director').map(p=>person(p,'director'))
   .concat(crew.filter(p=>['Screenplay','Writer','Story'].includes(p.job)).map(p=>person(p,'writer')),cast.slice(0,20).map(p=>person(p,'cast',p.character)))}
 }
 return {people:[],tagline:''}
}
async function loadTeam(f){
 if(f.remote)return loadRelease(f);
 if(f.serial){
  await loadPreviews(f.serial);
  f=seriesSheet(films.filter(x=>x.serial===f.serial))
 }
 const id=titleKey(f);
 if(!teamLoads.has(id))teamLoads.set(id,gatherTeam(f,id).catch(()=>teamLoads.delete(id)));
 return teamLoads.get(id)
}
async function gatherTeam(f,id){
 const key='equipe:'+id,hasKey=!!tmdbKey();
 let saved=null;
 try{saved=await window.PoloRecord(key)||null}catch(e){}
 if(saved){teams.set(id,saved);showTeam(f)}
 if(!internet.online)return;
 const age=saved?Date.now()-saved.stamp:-1;
 if(age>=0&&age<(saved.people.length&&!saved.partial?30:1)*dayMs&&(saved.tmdb||!hasKey)){
  // Une équipe gardée par une version précédente n'a pas l'accroche : elle seule est ajoutée.
  if(!hasKey||f.serial||saved.tagline!==undefined)return;
  saved.tagline=(await tmdbTeam(f)).tagline;
  showTeam(f);
  await window.PoloRecord(key,saved).catch(()=>{});
  return
 }
 const {people,tagline}=hasKey&&!f.serial?await tmdbTeam(f).catch(()=>({people:[],tagline:undefined})):{people:[],tagline:undefined};
 const answered=people.length>0;
 let unclear=[];
 // Les noms déjà identifiés avec une photo n'ont pas besoin de Wikidata.
 const names=Array.from(new Set(credits(f).filter(p=>!p.tmdb&&!people.some(q=>q.photo&&q.names.some(n=>norm(n)===norm(p.name)))).map(p=>p.name))).slice(0,20);
 if(names.length||f.serial){
  try{const wiki=await wikidataTeam(f,names);people.push(...wiki.people);unclear=wiki.unclear}
  catch(e){if(!answered)throw e}
 }
 if(!internet.online)return;
 const team={stamp:Date.now(),tmdb:hasKey,people,unclear,tagline};
 // Les noms et les fiches n'attendent pas les photos.
 teams.set(id,team);showTeam(f);
 try{await commonsPhotos(people)}catch(e){team.partial=true}
 if(!internet.online)return;
 teams.set(id,team);showTeam(f);
 await window.PoloRecord(key,team).catch(()=>{})
}
// Complète l'équipe affichée : photo et identité par le nom, puis les métiers absents de la fiche.
function joinTeam(members,f){
 const {people}=teamOf(f),absent=['creator','director','writer','cast'].filter(c=>!members.some(p=>p.category===c||p.also===c));
 for(const c of absent){
  // Une série a souvent un réalisateur par épisode : ses créateurs suffisent.
  if(c==='creator'&&!f.serial||c==='director'&&f.serial&&members.some(p=>p.category==='creator'))continue;
  for(const p of people.filter(x=>x.category===c).slice(0,c==='cast'?12:3))addMember(members,p.name,p.role,c,p.photo)
 }
 for(const m of members){
  const same=people.filter(p=>p.names.some(n=>norm(n)===norm(m.name)));
  for(const p of same){
   if(!m.photo&&p.photo){m.photo=p.photo;m.credit=p.credit}
   if(!m.qid&&p.qid)m.qid=p.qid;
   if(!m.tmdb&&p.tmdb)m.tmdb=p.tmdb
  }
 }
 return members
}
// Redessine sans perdre la sélection, retrouvée par le nom car l'ordre peut changer.
function keepPerson(redraw){
 const tile=document.activeElement.closest('.personTile'),name=tile&&tile.dataset.who;
 redraw();
 if(name)focusOn($$('.personTile').find(x=>x.dataset.who===name)||$('.personTile'))
}
function showTeam(f){
 if(f.serial&&show===f.serial&&$('.epIntro'))showIntro();
 if(mode==='detail'&&titleKey(active)===titleKey(f))keepPerson(()=>{$('.teamBlock').innerHTML=teamBlock(active);showStory(active)})
}
function teamBlock(f){
 const team=credits(f);
 return team.length?'<h2>Réalisation, scénario et distribution</h2><div class="team" data-row>'+team.map(personButton).join('')+'</div>':''
}

// La fiche d'une personne.
const frenchDay=(value,precision=11)=>{
 const day=new Date(String(value||'').slice(0,10)+'T12:00:00');
 if(isNaN(day))return '';
 return day.toLocaleDateString('fr-FR',precision>10?{day:'numeric',month:'long',year:'numeric'}:precision>9?{month:'long',year:'numeric'}:{year:'numeric'})
};
function ageBetween(from,to){
 const a=new Date(from),b=to?new Date(to):new Date();
 return b.getUTCFullYear()-a.getUTCFullYear()-(b.getUTCMonth()<a.getUTCMonth()||b.getUTCMonth()===a.getUTCMonth()&&b.getUTCDate()<a.getUTCDate()?1:0)
}
function shorten(text,max){
 const clean=text.replace(/\s+/g,' ').trim();
 if(clean.length<=max)return clean;
 const cut=clean.slice(0,max),stop=cut.lastIndexOf('. ');
 return stop>max*.4?cut.slice(0,stop+1):cut.replace(/\s+\S*$/,'')+'…'
}
async function gatherPerson(p){
 const sheet={stamp:Date.now(),tmdb:!!(p.tmdb&&tmdbKey()),bio:'',birth:'',death:'',photo:p.photo||'',credit:''},credits=[];
 let online=null,failed=null;
 if(sheet.tmdb)try{online=await askTMDB('person/'+Number(p.tmdb))}catch(e){failed=e}
 const who=p.qid?'VALUES ?p {wd:'+p.qid+'}':p.tmdb?'?p wdt:P4985 "'+Number(p.tmdb)+'".':'';
 let row={};
 if(who)try{
  row=(await sparql('?desc ?b ?bp ?d ?dp ?place ?img ?art WHERE{'+who+' OPTIONAL{?p schema:description ?desc FILTER(LANG(?desc)="fr")} '+
   'OPTIONAL{?p p:P569/psv:P569 [wikibase:timeValue ?b;wikibase:timePrecision ?bp]} OPTIONAL{?p p:P570/psv:P570 [wikibase:timeValue ?d;wikibase:timePrecision ?dp]} '+
   'OPTIONAL{?p wdt:P19/rdfs:label ?place FILTER(LANG(?place)="fr")} OPTIONAL{?p wdt:P18 ?img} OPTIONAL{?art schema:about ?p;schema:isPartOf <https://fr.wikipedia.org/>}} ORDER BY DESC(?bp) LIMIT 1'))[0]||{}
 }catch(e){if(!online)throw e}
 else if(failed)throw failed;
 if(online){
  sheet.bio=shorten(String(online.biography||''),650);
  if(!sheet.photo)sheet.photo=tmdbImage('w185',online.profile_path);
  if(!row.b&&online.birthday)Object.assign(row,{b:online.birthday,bp:11});
  if(!row.d&&online.deathday)Object.assign(row,{d:online.deathday,dp:11});
  if(!row.place)row.place=online.place_of_birth||''
 }
 if(!sheet.bio&&/^https:\/\/fr\.wikipedia\.org\/wiki\//.test(row.art||''))try{
  const pages=(await askJSON('https://fr.wikipedia.org/w/api.php?format=json&origin=*&action=query&prop=extracts&exintro=1&explaintext=1&redirects=1&titles='+encodeURIComponent(decodeURIComponent(row.art.slice(30))))).query.pages;
  sheet.bio=shorten(Object.values(pages)[0].extract||'',650);
  if(sheet.bio)credits.push('Texte : Wikipédia, CC BY-SA')
 }catch(e){sheet.partial=true}
 if(!sheet.bio&&row.desc)sheet.bio=row.desc[0].toUpperCase()+row.desc.slice(1)+'.';
 if(sheet.photo)credits.push(p.credit);
 else if(row.img){
  const own={file:commonsName(row.img),photo:'',credit:''};
  try{await commonsPhotos([own])}catch(e){sheet.partial=true}
  sheet.photo=own.photo;credits.push(own.credit)
 }
 const exact=row.b&&Number(row.bp)>10,age=(from,to)=>' · '+ageBetween(from,to)+' ans';
 if(row.b)sheet.birth=frenchDay(row.b,Number(row.bp))+(row.place?' à '+row.place:'')+(exact&&!row.d?age(row.b):'');
 else if(row.place)sheet.birth=row.place;
 if(row.d)sheet.death=frenchDay(row.d,Number(row.dp))+(exact&&Number(row.dp)>10?age(row.b,row.d):'');
 sheet.credit=credits.filter(Boolean).join(' · ');
 return sheet
}
async function loadPerson(f,p){
 // Le titre dit de qui il s'agit : son équipe est nécessaire avant la fiche.
 await loadTeam(f);
 const known=credits(f).find(x=>norm(x.name)===norm(p.name))||p;
 if(!known.qid&&!known.tmdb)return {photo:known.photo,unclear:teamOf(f).unclear.includes(norm(p.name)),offline:!teams.has(titleKey(f))};
 const key='personne:'+(known.qid||'tmdb-'+known.tmdb);
 let saved=null;
 try{saved=await window.PoloRecord(key)||null}catch(e){}
 if(!internet.online)return saved||{photo:known.photo,offline:true};
 const age=saved?Date.now()-saved.stamp:-1;
 if(age>=0&&age<(saved.partial?1:30)*dayMs&&(saved.tmdb||!known.tmdb||!tmdbKey()))return saved;
 try{
  const sheet=await gatherPerson(known);
  if(!internet.online)return saved||{photo:known.photo,offline:true};
  await window.PoloRecord(key,sheet).catch(()=>{});
  return sheet
 }catch(e){return saved||{photo:known.photo,offline:true}}
}
function showPerson(p,sheet){
 if(mode!=='person'||currentPerson!==p)return;
 $('#bio').textContent=sheet.bio||(sheet.birth||sheet.death||!internet.online?'':sheet.unclear?'Plusieurs personnes portent ce nom et rien ne permet de savoir laquelle a travaillé sur ce titre.':
  sheet.offline?'Fiche indisponible : vérifie la connexion Internet, puis rouvre cette page.':'Aucune information trouvée en ligne.');
 $('#personFacts').innerHTML=[['Naissance',sheet.birth],['Décès',sheet.death]].filter(x=>x[1]).map(([k,v])=>'<p><span>'+k+' :</span> '+esc(v)+'</p>').join('');
 $('#personCredit').textContent=sheet.credit||'';
 if(sheet.photo&&!$('.personInfo .face img'))$('.personInfo .face').outerHTML=face({name:p.name,photo:sheet.photo})
}
