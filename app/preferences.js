'use strict';
// Préférences du profil : un seul panneau, un onglet par réglage. Tout se fait sur un brouillon :
// « Enregistrer » applique tous les onglets, Retour les annule tous.
const prefTabs=[
 {field:'genres',title:'Genres préférés',hint:'Les films et séries de ces genres passent en premier, dans ta sélection comme dans les nouveautés.'},
 {field:'excluded',title:'Genres à éviter',hint:'Ces titres reculent dans ta sélection et dans les nouveautés, sans disparaître : un film qui te correspond par ailleurs peut encore s’afficher.'},
 {field:'discovery',title:'Découvertes',hint:'Part des autres genres dans les nouveautés cinéma.'},
 {field:'languages',title:'Langues originales',hint:'Les nouveautés cinéma tournées dans ces langues passent en priorité. La piste audio et les sous-titres ne changent pas.'},
 {field:'audio',title:'Audio par défaut',hint:'Si la langue choisie manque dans un fichier, la TV garde son audio.'},
 {field:'subtitles',title:'Sous-titres par défaut',hint:'Si le son est dans une autre langue que la tienne, la TV le sous-titre d’elle-même.'},
 {field:'watch',title:'Affichage et lecture',hint:'Pour ce profil, sur toute la collection.'},
 {field:'netflix',title:'Préférences Netflix',hint:'L’historique Netflix du profil, importé depuis la Freebox, oriente ses recommandations.'}
];
const discoveryChoices=[
 ['first','Mes genres d’abord','Compléter avec d’autres films s’il reste de la place.'],
 ['only','Mes genres uniquement','Garder les films qui ont au moins un de mes genres préférés.'],
 ['more','Plus de découvertes','Réserver jusqu’à cinq places en fin de rayon à d’autres genres.']
];
const watchChoices=[
 ['hideSeen','Masquer les films vus','Masqués','Les films terminés quittent le catalogue et la recherche.'],
 ['autoNext','Lecture automatique de l’épisode suivant','Épisode suivant','Après un compte à rebours de dix secondes.'],
 ['replaySubs','Sous-titres après un retour en arrière','Sous-titres','Pendant quelques secondes, pour une réplique mal comprise.']
];
let prefDraft=null,prefIndex=0,genreOptions=[];
function prefs(field='genres'){
 const c=cinemaDefaults(user.cinema);
 prefDraft={genres:user.genres.slice(),excluded:c.excluded,discovery:c.discovery,languages:c.languages,
  audio:user.languages[0],subtitles:user.languages[1],hideSeen:user.hideSeen,autoNext:user.autoNext,replaySubs:user.replaySubs!==false};
 genreOptions=cleanGenres([...genres,...user.genres,...c.excluded,...Object.values(releaseGenres).map(localGenre),'Coréen','Français']).sort((a,b)=>a.localeCompare(b,'fr'));
 prefIndex=prefTabs.findIndex(t=>t.field===field);
 prefPanel()
}
// Aussi au retour des films masqués : le brouillon est encore là.
function prefPanel(selector='[data-a="preftab-'+prefIndex+'"]'){
 const on=netflixHistory().total>0;
 const menu=prefTabs.map((t,i)=>btn('preftab-'+i,'<span>'+t.title+'<small></small></span>'+(t.field==='netflix'?checkMark(on):icon('next')),'prefTab')).join('');
 modal('prefs','<div class="settingsTitle">'+avatar(user,state.who)+'<h1>Préférences</h1><span class="prefName">'+esc(user.name)+'</span></div>'+
  '<div class="prefBody"><div class="prefMenu">'+menu+'</div><div class="prefPane">'+
  '<h2 id="prefTitle"></h2><p id="prefHint"></p><div class="prefOptions" role="group" aria-labelledby="prefTitle"></div><div id="prefNote"></div></div></div>'+
  '<div class="actions" data-row>'+btn('save','Enregistrer','btn primary')+btn('prefreset','Réinitialiser les filtres')+'</div>',
  'prefPanel');
 $('.prefPanel').setAttribute('aria-label','Préférences de '+user.name);
 showPrefTab();focusOn($(selector)||$('.prefTab'))
}
const checkMark=on=>'<i class="checkMark'+(on?' on':'')+'">'+icon('check')+'</i>';
function prefSummary(field){
 const value=prefDraft[field];
 if(field==='discovery')return discoveryChoices.find(x=>x[0]===value)[1];
 if(field==='watch')return watchChoices.filter(x=>prefDraft[x[0]]).map(x=>x[2]).join(', ')||'Aucune option';
 if(field==='netflix')return netflixStatus();
 if(Array.isArray(value))return value.join(', ')||{genres:'Aucun choix',excluded:'Aucun genre',languages:'Toutes les langues'}[field];
 return value
}
function prefValues(field){
 if(field==='discovery')return discoveryChoices.map(x=>x[0]);
 if(field==='languages')return langChoices;
 if(field==='audio')return languageOptions[0];
 if(field==='subtitles')return languageOptions[1];
 if(field==='watch')return watchChoices.map(x=>x[0]);
 return field==='netflix'?[]:genreOptions
}
function showPrefTab(){
 const {field,title,hint}=prefTabs[prefIndex],selected=prefDraft[field];
 $$('.prefTab').forEach((el,i)=>{
  el.setAttribute('aria-current',String(i===prefIndex));
  el.querySelector('small').textContent=prefSummary(prefTabs[i].field)
 });
 $('#prefTitle').textContent=title;
 $('#prefHint').textContent=field==='discovery'&&!prefDraft.genres.length?
  'Choisis d’abord des genres préférés pour activer ce réglage. Sinon, ton historique guide la sélection.':hint;
 const box=$('.prefOptions'),wide={discovery:discoveryChoices.map(x=>x.slice(1)),watch:watchChoices.map(x=>[x[1],x[3]])}[field];
 box.className='prefOptions'+(wide?' wide':'');
 box.innerHTML=prefValues(field).map((value,i)=>{
  const checked=field==='watch'?prefDraft[value]:Array.isArray(selected)?selected.includes(value):selected===value;
  const label=wide?'<span>'+wide[i][0]+'<small>'+wide[i][1]+'</small></span>':esc(value);
  return '<button class="prefChoice" data-a="prefoption-'+i+'" aria-pressed="'+checked+'">'+icon('check')+label+'</button>'
 }).join('')+(field==='watch'?'<button class="prefChoice plain" data-a="hidden">'+icon('hide')+'<span>Films masqués ('+manualTitles().length+')<small>Revoir et réafficher les titres masqués depuis leur fiche.</small></span></button>':'');
 $('#prefNote').innerHTML=field==='netflix'?netflixPanel():field==='genres'?originNote():''
}
function prefTab(index,enter=true){
 prefIndex=index;showPrefTab();
 $('.prefOptions').scrollTop=0;
 focusOn(enter&&($('.prefChoice[aria-pressed="true"]')||$('.prefChoice'))||$$('.prefTab')[index])
}
function prefOption(index){
 const field=prefTabs[prefIndex].field,value=prefValues(field)[index],current=prefDraft[field];
 if(field==='watch')prefDraft[value]=!prefDraft[value];
 else if(Array.isArray(current)){
  toggle(current,value);
  // Un genre est préféré ou à éviter, pas les deux : le dernier choix l'emporte.
  const other={genres:'excluded',excluded:'genres'}[field];
  if(other&&current.includes(value))prefDraft[other]=prefDraft[other].filter(g=>cinemaGenre(g)!==cinemaGenre(value))
 }else prefDraft[field]=value;
 const top=$('.prefOptions').scrollTop;
 showPrefTab();$('.prefOptions').scrollTop=top;focusOn($$('.prefChoice')[index])
}
function resetFilters(){
 const {excluded,discovery,languages}=cinemaDefaults();
 Object.assign(prefDraft,{excluded,discovery,languages});
 showPrefTab();notify('Filtres réinitialisés')
}
function savePreferences(){
 const d=prefDraft,spoken=[d.audio,d.subtitles];
 user.hideSeen=d.hideSeen;user.autoNext=d.autoNext;user.replaySubs=d.replaySubs;user.genres=d.genres;
 user.cinema=cinemaDefaults(d);
 // Les exceptions par vidéo restent valables jusqu’au changement du réglage correspondant.
 for(const pair of Object.values(user.pistes)){
  if(!Array.isArray(pair))continue;
  for(let c=0;c<2;c++)if(user.languages[c]!==spoken[c])pair[c]=null
 }
 user.languages=spoken;
 prefDraft=null;
 save();closeBox();navigate('home')
}
// « Français » et « Coréen » dépendent des fiches : dire combien de titres ne peuvent pas être classés.
function originNote(){
 const items=uniqueShows(films),missing=items.filter(f=>!originCodes(f.country).length&&!originCodes(f.language).length).length;
 return missing?'<p class="originNote">Pays et langue d’origine absents pour '+missing+' titre'+(missing>1?'s':'')+' sur '+items.length+' : impossible de les classer en Français ou Coréen.</p>':''
}
// Déplacement par rangées réelles, y compris si le nombre de colonnes change.
function prefKeys(el,k){
 const tabs=$$('.prefTab'),options=$$('.prefChoice'),tab=tabs.indexOf(el),i=options.indexOf(el);
 const save=$('.prefPanel [data-a="save"]'),reset=$('[data-a="prefreset"]');
 if(tab>=0){
  if(k===39)prefTab(tab);
  if(k===38){if(tab)prefTab(tab-1,false);else focusOn($('.prefPanel .close'))}
  if(k===40){if(tab+1<tabs.length)prefTab(tab+1,false);else focusOn(save)}
 }else if(i>=0){
  const cols=options.filter(b=>b.offsetTop===options[0].offsetTop).length;
  if(k===37)focusOn(i%cols?options[i-1]:tabs[prefIndex]);
  if(k===39&&(i+1)%cols)focusOn(options[i+1]);
  if(k===38)focusOn(options[i-cols]||tabs[prefIndex]);
  if(k===40){
   const next=i-i%cols+cols;
   focusOn(next<options.length?options[Math.min(i+cols,options.length-1)]:save)
  }
 }else if(el===save||el===reset){
  if(k===37||k===39)focusOn(k===37?save:reset);
  if(k===38)focusOn(tabs[prefIndex])
 }else if(k===40||k===37)focusOn(tabs[prefIndex])
}
