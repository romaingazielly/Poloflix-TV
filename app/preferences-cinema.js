'use strict';
// Brouillon indépendant. Retour conserve les changements déjà faits dans les
// préférences du profil, sans enregistrer ceux de ce panneau.
const cinemaTabs=[
 {field:'discovery',title:'Découvertes',hint:'Les genres exclus et la note minimale restent toujours respectés.'},
 {field:'genres',title:'Genres préférés',hint:'Les mêmes genres guident les nouveautés et les autres recommandations du profil.'},
 {field:'excluded',title:'Genres à exclure',hint:'Un seul de ces genres suffit à écarter un film des nouveautés, même si tu aimes ses autres genres.'},
 {field:'languages',title:'Langues originales',hint:'Ces langues passent en priorité. La piste audio et les sous-titres ne changent pas.'},
 {field:'minimum',title:'Note minimale',hint:'Avec un seuil, les films sans note et ceux sous la note choisie sont écartés.'}
];
const discoveryChoices=[
 ['first','Mes genres d’abord','Compléter avec d’autres films s’il reste de la place.'],
 ['only','Mes genres uniquement','Garder les films qui ont au moins un de mes genres préférés.'],
 ['more','Plus de découvertes','Réserver jusqu’à cinq places en fin de rayon à d’autres genres.']
];
let cinemaDraft=null,cinemaIndex=0,cinemaFromPrefs=false;
function openCinemaPrefs(fromPrefs){
 cinemaFromPrefs=fromPrefs;
 cinemaDraft={...cinemaDefaults(user.cinema),genres:draft.slice()};
 cinemaIndex=0;
 const menu=cinemaTabs.map((t,i)=>btn('cinematab-'+i,'<span>'+t.title+'<small></small></span>'+icon('next'),'cinemaTab')).join('');
 modal('cinemaPrefs','<div class="settingsTitle">'+avatar(user,state.who)+'<h1>Nouveautés cinéma</h1><span class="cinemaName">'+esc(user.name)+'</span></div>'+
  '<div class="cinemaBody"><div class="cinemaMenu">'+menu+'</div><div class="cinemaChoices">'+
  '<h2 id="cinemaTitle"></h2><p id="cinemaHint"></p><div class="cinemaOptions" role="group" aria-labelledby="cinemaTitle"></div></div></div>'+
  '<div class="actions" data-row>'+btn('cinemasave','Enregistrer','btn primary')+btn('cinemareset','Réinitialiser les filtres')+'</div>',
  'cinemaPanel','[data-a="cinematab-0"]');
 $('.cinemaPanel').setAttribute('aria-label','Nouveautés cinéma');
 showCinemaTab()
}
function cinemaSummary(field){
 const value=cinemaDraft[field];
 if(field==='minimum')return value?String(value).replace('.',',')+' / 10':'Aucun seuil';
 if(field==='discovery')return discoveryChoices.find(x=>x[0]===value)[1];
 if(!value.length)return field==='languages'?'Toutes les langues':field==='genres'?'Selon mon historique':'Aucune exclusion';
 return value.join(', ')
}
function cinemaValues(field){
 if(field==='minimum')return cinemaRatings;
 if(field==='discovery')return discoveryChoices.map(x=>x[0]);
 return field==='languages'?langChoices:draftOptions
}
function showCinemaTab(){
 const {field,title,hint}=cinemaTabs[cinemaIndex],selected=cinemaDraft[field];
 $$('.cinemaTab').forEach((el,i)=>{
  el.setAttribute('aria-current',String(i===cinemaIndex));
  el.querySelector('small').textContent=cinemaSummary(cinemaTabs[i].field)
 });
 $('#cinemaTitle').textContent=title;
 $('#cinemaHint').textContent=field==='discovery'&&!cinemaDraft.genres.length?
  'Choisis tes genres préférés pour activer ce réglage. Sinon, ton historique guide la sélection.':hint;
 const box=$('.cinemaOptions');
 box.className='cinemaOptions '+field;
 box.innerHTML=cinemaValues(field).map((value,i)=>{
  const checked=Array.isArray(selected)?selected.includes(value):selected===value;
  let label=esc(value);
  if(field==='discovery')label='<span>'+discoveryChoices[i][1]+'<small>'+discoveryChoices[i][2]+'</small></span>';
  if(field==='minimum')label=value?String(value).replace('.',',')+' / 10':'Aucun seuil';
  return '<button class="cinemaChoice" data-a="cinemaoption-'+i+'" aria-pressed="'+checked+'">'+icon('check')+label+'</button>'
 }).join('')
}
function cinemaTab(index,enter=true){
 cinemaIndex=index;showCinemaTab();
 $('.cinemaOptions').scrollTop=0;
 focusOn(enter?$('.cinemaChoice[aria-pressed="true"]')||$('.cinemaChoice'):$$('.cinemaTab')[index])
}
function cinemaOption(index){
 const field=cinemaTabs[cinemaIndex].field,value=cinemaValues(field)[index],current=cinemaDraft[field];
 if(Array.isArray(current))toggle(current,value);else cinemaDraft[field]=value;
 showCinemaTab();focusOn($$('.cinemaChoice')[index])
}
function resetCinemaPrefs(){
 Object.assign(cinemaDraft,cinemaDefaults());
 showCinemaTab();notify('Filtres réinitialisés · Genres préférés conservés')
}
function cancelCinemaPrefs(){
 cinemaDraft=null;
 if(cinemaFromPrefs){preferencePanel(0);focusOn($('.cinemaSetup'))}
 else closeBox()
}
function saveCinemaPrefs(){
 user.cinema=cinemaDefaults(cinemaDraft);
 draft=cinemaDraft.genres;cinemaDraft=null;
 savePreferences()
}
// Déplacement par rangées réelles, y compris si le nombre de colonnes change.
function cinemaKeys(el,k){
 const tabs=$$('.cinemaTab'),options=$$('.cinemaChoice'),tab=tabs.indexOf(el),i=options.indexOf(el);
 const save=$('[data-a="cinemasave"]'),reset=$('[data-a="cinemareset"]');
 if(tab>=0){
  if(k===39)cinemaTab(tab);
  if(k===38){if(tab)cinemaTab(tab-1,false);else focusOn($('.cinemaPanel .close'))}
  if(k===40){if(tab+1<tabs.length)cinemaTab(tab+1,false);else focusOn(save)}
 }else if(i>=0){
  const cols=options.filter(b=>b.offsetTop===options[0].offsetTop).length;
  if(k===37)focusOn(i%cols?options[i-1]:tabs[cinemaIndex]);
  if(k===39&&(i+1)%cols)focusOn(options[i+1]);
  if(k===38)focusOn(options[i-cols]||tabs[cinemaIndex]);
  if(k===40){
   const next=i-i%cols+cols;
   focusOn(next<options.length?options[Math.min(i+cols,options.length-1)]:save)
  }
 }else if(el===save||el===reset){
  if(k===37||k===39)focusOn(k===37?save:reset);
  if(k===38)focusOn(tabs[cinemaIndex])
 }else if(k===40||k===37)focusOn(tabs[cinemaIndex])
}
