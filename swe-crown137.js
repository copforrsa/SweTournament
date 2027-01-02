/* Creation and management hints for the improved Roi du terrain format. */
(()=>{'use strict';
const byId=id=>document.getElementById(id);
function creation(){
 const select=byId('tourFormat');if(!select)return;
 let note=byId('sweCrownCreation137');
 if(!note){note=document.createElement('div');note.id='sweCrownCreation137';note.className='player hidden';note.style.cssText='margin-top:8px;padding:12px;background:#fff5da;border:1px solid #d5ac55;border-radius:12px;color:#523d0d';note.innerHTML='<b>👑 Roi du terrain · nouvelles règles</b><p style="margin:6px 0">6 équipes de 5 sur le terrain · jusqu’à 36 inscrits (30 titulaires + 6 remplaçants attitrés) · Carrefour, Mercedes, Boulogne · tours de 3 matchs sans limite.</p><p style="margin:0">Prépare les trois premières rencontres ; les suivantes seront générées après validation des trois résultats. L’admin peut ajuster les matchs non joués. Les rotations continuent jusqu’à la clôture du tournoi, avec priorité aux équipes n’ayant pas joué sur Carrefour.</p>';select.closest('label')?.after(note);}
 note.classList.toggle('hidden',select.value!=='swe_crown');
 if(!select.dataset.crown137){
  select.dataset.crown137='1';select.addEventListener('change',()=>{if(typeof syncTournamentPlayerCapControl==='function')syncTournamentPlayerCapControl();if(select.value==='swe_crown'&&byId('tourMaxPlayers'))byId('tourMaxPlayers').value=String(Math.min(36,Number(byId('tourMaxPlayers').max)||36));creation();});
 }
}
function management(){try{
 const t=currentTour();const crown=t?.format==='swe_crown';
 document.body.classList.toggle('swe-crown-mode',crown);
 const card=byId('matchCreateAdminCard');
 if(crown&&card)card.classList.add('swe-king-opening-hidden102');
 if(!crown&&card&&t?.format!=='king_of_pitch')card.classList.remove('swe-king-opening-hidden102');
}catch(_){}}
const style=document.createElement('style');style.textContent='.swe-crown-mode #matchCreateAdminCard,.swe-crown-mode #addMatch,.swe-crown-mode #roundRobin{display:none!important}.swe-crown-mode [data-swe-match-delete="single"]{display:none!important}';document.head.append(style);
function run(){creation();management();}
document.addEventListener('DOMContentLoaded',run,{once:true});document.addEventListener('swe:rendered',run);document.addEventListener('swe:page-view',run);
document.addEventListener('change',e=>{if(e.target?.id==='matchCompetitionSelect')setTimeout(run,100)});
run();
})();
