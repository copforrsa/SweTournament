(()=>{
'use strict';
// Visual sandbox only: no Supabase client, requests, credentials or production writes.
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tournamentStages=[['open','Inscriptions ouvertes'],['closed','Inscriptions closes'],['review','Équipes en validation'],['ready','Équipes validées'],['live','Premier match commencé'],['finished','Tournoi terminé · notation ouverte'],['expired','Notation clôturée après 48 h']];
const simpleStages=[['open','Inscriptions ouvertes'],['full','Match complet · liste d’attente'],['review','Composition générée · à valider'],['ready','Équipes validées · vue joueurs'],['closed','Inscriptions closes · coup d’envoi'],['finished','Match terminé · bilan'],['expired','SWÉ expiré · effectif incomplet']];
const stages=type=>type==='simple'?simpleStages:tournamentStages;
const simpleAccess={auto:'Accès libre',manual:'Sur demande',link:'Privé par lien',private:'Sur invitation'};
function joinStatus({access,invited,full}){return access==='private'&&!invited?'blocked':access==='manual'&&!invited?'requested':full?'waiting':'confirmed'}
function kingRules(format){return format==='swe_crown'?'Victoire sur Carrefour : 4 points dès le premier tour. En cas de nul sur Carrefour, les deux équipes quittent le terrain. Le défi revient aux équipes prioritaires selon les buts marqués et les rencontres inédites.':'Carrefour : victoire à 3 points au premier match, puis 4 points. Aucun nul au premier match : tirs au but avec 3 tireurs. Dès le deuxième match, en cas de nul, le Roi conserve son terrain.'}
if(typeof module==='object'&&module.exports){module.exports={stages,joinStatus,kingRules};return}


let type='tournament',phase='open',frame=null;
function readConfig(){
 const f=$('previewConfig').elements,get=n=>f.namedItem(n).value.trim(),num=(n,min,max)=>Math.max(min,Math.min(max,Number(get(n))||0)),yes=n=>f.namedItem(n).checked;
 return {access:get('access'),payment:get('payment'),title:get('title'),venue:get('venue'),date:get('date'),time:get('time'),format:get('format'),teamSize:num('teamSize',2,6),count:num('count',0,60),capacity:num('capacity',2,60),fee:num('fee',0,999),duration:num('duration',1,120),deadline:get('deadline'),reservation:get('reservation'),general:get('general'),observe:yes('observe'),evening:yes('evening'),rating:yes('rating'),redraw:yes('redraw'),history:yes('history'),thirdHalf:yes('thirdHalf'),views:yes('views')};
}
function render(){
 const config=readConfig();config.count=Math.min(config.count,config.capacity);
 if(type==='tournament'&&config.format==='swe_crown'){config.capacity=Math.max(30,Math.min(34,config.capacity));config.teamSize=5;}
 const state={type:'swe-preview-config',eventType:type,phase,role:$('previewRole').value,config};
 const player=$('previewSurface').value==='player';const surface=player?'player':type;
 if(player)state.role='member';
 const next=document.createElement('iframe');next.title=player?'Aperçu de l’espace joueur SWÉ':type==='simple'?'Aperçu de la page actuelle du SWÉ simple':'Aperçu de la page actuelle du tournoi';next.setAttribute('sandbox','allow-scripts');next.setAttribute('referrerpolicy','no-referrer');
 next.onload=()=>{if(frame===next)next.contentWindow.postMessage(state,'*')};
 if(window.SWEPreviewFrames?.[surface])next.srcdoc=window.SWEPreviewFrames[surface];else next.src=player?'./registration-preview-player.html?v=143b-tournament-player':type==='simple'?'./registration-preview-simple.html?swe=00000000-0000-4000-8000-000000000001&v=142-team-history':'./registration-preview-tournament.html?v=155-capacity34';
 frame=next;$('previewPage').replaceChildren(next);
}
window.addEventListener('message',e=>{if(e.source!==frame?.contentWindow||e.data?.type!=='swe-preview-height')return;const height=Number(e.data.height);if(Number.isFinite(height))frame.style.height=Math.max(360,Math.min(24000,Math.ceil(height)))+'px'});
function switchType(next){type=next;const simple=type==='simple',f=$('previewConfig').elements;
 document.querySelectorAll('[data-tournament]').forEach(e=>e.hidden=simple);document.querySelectorAll('[data-simple]').forEach(e=>e.hidden=!simple);
 f.title.value=simple?'SWÉ simple du dimanche':'SWÉ du dimanche';f.capacity.value=simple?10:30;f.count.value=simple?7:14;f.duration.value=simple?60:10;
 $('previewSurface').value='match';$('previewRole').disabled=false;phase='open';$('previewPhase').innerHTML=stages(type).map(([v,n],i)=>'<option value="'+v+'">'+(i+1)+' · '+n+'</option>').join('');render();
}
function resetDates(){const d=new Date();d.setDate(d.getDate()+((7-d.getDay())%7||7));const iso=x=>[x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-');const f=$('previewConfig').elements;f.date.value=iso(d);d.setDate(d.getDate()-1);f.deadline.value=iso(d)+'T22:00';}
$('previewType').onchange=e=>switchType(e.target.value);
$('previewPhase').onchange=e=>{phase=e.target.value;render()};
$('previewRole').onchange=render;
$('previewSurface').onchange=()=>{if($('previewSurface').value==='player')$('previewRole').value='member';$('previewRole').disabled=$('previewSurface').value==='player';render()};
$('previewConfig').onsubmit=e=>{e.preventDefault();render();$('configFeedback').textContent='Page actuelle rechargée avec des données fictives.'};
$('emptyInstructions').onclick=()=>{const f=$('previewConfig').elements;f.general.value='';for(const n of ['observe','evening','rating','redraw'])f.namedItem(n).checked=false;render();$('configFeedback').textContent='Consignes facultatives désactivées.'};
document.querySelectorAll('[data-size]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-size]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));$('previewStage').style.width=b.dataset.size==='full'?'100%':b.dataset.size+'px'});
resetDates();switchType('tournament');
})();
