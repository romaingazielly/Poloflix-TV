'use strict';
(async()=>{
const $=s=>document.querySelector(s),service='http://127.0.0.1:18571',key='poloflix.essai.liens',waiting=key+'.encours',words={O:'Film ouvert',N:'Accueil',R:'Pas ouverte',A:'Autre'};
let results={},current=0,running=false,list=[];
try{results=JSON.parse(localStorage.getItem(key))||{}}catch(e){}
const ask=(path,ms)=>{
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),ms);
 return fetch(service+path,{method:'POST',credentials:'omit',cache:'no-store',signal:c.signal}).then(r=>{if(!r.ok)throw Error();return r.json()}).finally(()=>clearTimeout(timer))
};
function draw(){
 document.querySelectorAll('[data-n]').forEach(b=>{const r=results[b.dataset.n];b.lastChild.textContent=words[r]||'';b.className=r==='O'?'oui':''});
 $('#code').textContent=Object.keys(results).sort((a,b)=>a-b).map(n=>n+results[n]).join(' ')||'aucun'
}
function question(n,detail){
 current=n;$('#q').textContent=n+'. '+list[n-1].film+' s’est-il ouvert ?';$('#detail').textContent=detail;
 $('#question').classList.add('on');$('#question button').focus()
}
async function start(n){
 if(running)return;
 running=true;try{localStorage.setItem(waiting,n)}catch(e){}
 $('#info').textContent='Ouverture de l’essai '+n+'…';
 let detail='La TV n’a pas répondu.';
 try{
  const x=await ask('/essai/'+n+'/ferme',45000);
  detail=x.ok?'La TV dit avoir ouvert '+x.id+'.':'La TV a refusé. '+x.refus.join(' ; ')
 }catch(e){}
 running=false;$('#info').textContent=detail;question(n,detail)
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.n){start(Number(b.dataset.n));return}
 results[current]=b.dataset.r;try{localStorage.removeItem(waiting);localStorage.setItem(key,JSON.stringify(results))}catch(e){}
 $('#question').classList.remove('on');draw();
 // L'essai suivant reçoit la sélection.
 ($('[data-n="'+(current+1)+'"]')||$('[data-n="'+current+'"]')).focus()
});
document.addEventListener('keydown',e=>{
 const open=$('#question').classList.contains('on');
 if(e.keyCode===10009){if(open){try{localStorage.removeItem(waiting)}catch(e){}$('#question').classList.remove('on');$('[data-n="'+current+'"]').focus()}else history.back();return}
 const step={37:'g',38:-1,39:'d',40:1}[e.keyCode];if(!step)return;
 e.preventDefault();
 const at=document.activeElement,group=Array.from((open?$('#question'):at.closest('section')||$('#netflix')).querySelectorAll('button')),i=group.indexOf(at);
 if(typeof step==='number'){(group[Math.max(0,Math.min(group.length-1,i+step))]||group[0]).focus();return}
 if(open)return;
 const other=Array.from($(step==='g'?'#netflix':'#canal').querySelectorAll('button'));
 (other[Math.max(0,Math.min(i,other.length-1))]||at).focus()
});
// TizenBrew démarre le service en même temps que la page.
for(let i=0;i<40&&!list.length;i++){try{list=(await ask('/liste',2000)).essais}catch(e){await new Promise(ok=>setTimeout(ok,500))}}
if(!list.length){$('#info').textContent='Le service ne démarre pas. Quitte TizenBrew, rouvre-le et réessaie.';return}
list.forEach((t,i)=>{
 const b=document.createElement('button'),name=document.createElement('span');
 b.dataset.n=i+1;name.textContent=(i+1)+'. '+t.film;b.append(name,document.createElement('span'));$('#'+t.app).append(b)
});
$('#info').textContent='Prêt.';draw();
(Array.from(document.querySelectorAll('[data-n]')).find(b=>!results[b.dataset.n])||$('[data-n]')).focus();
// TizenBrew peut recharger la page au retour d'une appli : la question en attente est reposée.
let left=0;try{left=Number(localStorage.getItem(waiting))}catch(e){}
if(list[left-1])question(left,'')
})();
