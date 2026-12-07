(()=>{
'use strict';
const VERSION='42.39';
const activeMatches=()=>document.getElementById('view-matches')?.classList.contains('active');
const stableDirectory=()=>document.getElementById('view-players')?.classList.contains('active');
const editingMain=()=>{const a=document.activeElement;return !!(a&&a.closest?.('#main')&&(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||a.isContentEditable));};
function setVersion(){window.SWEApplyBuild?.();}
let pendingFull=false,dirty=false;
function protectedReload(payload){
  if(!S.workspace||!S.session||S.publicMode)return;
  const row=payload?.new?.id?payload.new:payload?.old;
  if(row?.workspace_id&&row.workspace_id!==S.workspace.id)return;
  if(row?.tournament_id&&row.tournament_id!==S.activeTour&&!S.tournaments.some(t=>t.id===row.tournament_id))return;
  if(document.hidden||!navigator.onLine){dirty=true;return}
  const scoreEvent=['matches','goals'].includes(payload?.table);
  pendingFull=pendingFull||!scoreEvent||!S.activeTour||!!(row?.tournament_id&&row.tournament_id!==S.activeTour);

  if(document.getElementById('sweDrawRoom4453')||activeMatches()||stableDirectory()||editingMain())return;
  clearTimeout(window.__sweRealtimeGuardTimer39);
  window.__sweRealtimeGuardTimer39=setTimeout(async()=>{
    if(document.getElementById('sweDrawRoom4453')||activeMatches()||stableDirectory()||editingMain())return;
    if(document.hidden||!navigator.onLine){dirty=true;return}
    if(!S.workspace||!S.session||S.publicMode)return;
    if(typeof managerReads!=='undefined'&&managerReads){protectedReload();return}
    const full=pendingFull;pendingFull=false;
    try{
      if(full)await loadAll();
      else if(S.activeTour){await loadTournament();renderAll();}
    }catch(e){console.warn('realtime guarded reload',e);}
  },450);
}
document.addEventListener('visibilitychange',()=>{
 if(dirty&&!document.hidden){dirty=false;protectedReload();}
});
function guardedSubscribe(){
  try{
    if(typeof S==='undefined'||typeof sb==='undefined'||!S.workspace||!S.session||S.publicMode)return;
    if(S.channel)sb.removeChannel(S.channel);
    let ch=sb.channel('tournoi-manager-v4239');
    ['players','seasons','tournaments','tournament_players','teams','team_players','matches','goals'].forEach(table=>{
      ch=ch.on('postgres_changes',{event:'*',schema:'public',table},protectedReload);
    });
    S.channel=ch.subscribe();
  }catch(e){console.warn('guardedSubscribe',e);}
}
try{subscribeRealtime=guardedSubscribe;}catch(_){}
function install(){setVersion();guardedSubscribe();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(install,0),{once:true});else setTimeout(install,0);
document.addEventListener('swe:rendered',()=>{setVersion();});
// Pendant l'écran Matchs, les synchros de sécurité existantes voient l'utilisateur comme actif.
document.addEventListener('click',e=>{
  if(e.target.closest?.('[data-view="matches"],#view-matches,.tab')){
    try{if(activeMatches()&&typeof lastUserInteractionAt!=='undefined')lastUserInteractionAt=Date.now()+21600000;}catch(_){}
  }
},true);
// Dès qu'on saisit un score, verrouillage de 6 h maximum; quitter Matchs libère naturellement le garde realtime.
document.addEventListener('focusin',e=>{
  if(activeMatches()&&e.target.closest?.('#view-matches')){
    try{if(typeof lastUserInteractionAt!=='undefined')lastUserInteractionAt=Date.now()+21600000;}catch(_){}
  }
},true);
})();
