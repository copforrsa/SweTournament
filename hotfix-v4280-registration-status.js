(()=>{
'use strict';
if(window.__SWE_4280_REG_STATUS)return;window.__SWE_4280_REG_STATUS=true;

const fmt=v=>{if(!v)return'';try{return new Date(v).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}catch(_){return''}};
function apply(){
 const sel=document.getElementById('publicPlayerSelect'),s=window.__swePublicCompositionContext;
 if(!sel||!s?.tournament||document.activeElement===sel)return;
 const tid=s.tournament.id;
 const regs=s.registrations.filter(r=>r.tournament_id===tid);
 const teams=(Array.isArray(s.teams)?s.teams:[]).filter(t=>String(t.tournament_id)===String(tid));
 const tids=new Set(teams.map(t=>String(t.id)));
 const inTeam=new Set((Array.isArray(s.teamPlayers)?s.teamPlayers:[]).filter(tp=>tids.has(String(tp.team_id))).map(tp=>String(tp.player_id)));
 const rm=new Map(regs.map(r=>[String(r.player_id),r])),val=sel.value;
 [...sel.options].forEach(o=>{
   if(!o.value)return;
   const base=o.dataset.sweBaseLabel||o.textContent.split(' — ')[0].trim();o.dataset.sweBaseLabel=base;
   const r=rm.get(String(o.value));let st='';
   if(r){const code=String(r.registration_status||'');if(r.present&&code!=='cancelled'&&code!=='late_withdrawal'){st='Inscrit le '+fmt(r.registered_at);if(inTeam.has(String(o.value)))st+=' • en équipe';else if(r.is_substitute||code==='waitlist')st+=' • remplaçant'}else if(r.deregistered_at||code==='cancelled'||code==='late_withdrawal'){st='Désinscrit le '+fmt(r.deregistered_at||r.registered_at)}}
   const label=base+(st?' — '+st:'');if(o.textContent!==label)o.textContent=label;
 });
 if(sel.value!==val)sel.value=val;sel.dataset.swe4280='1';
}
function watch(){
 const sel=document.getElementById('publicPlayerSelect');if(!sel)return;
 if(!sel.dataset.swe4280Watch){
   sel.dataset.swe4280Watch='1';
   sel.addEventListener('blur',()=>setTimeout(apply,0));
 }
 apply();
}
document.addEventListener('swe:public-page-ready',watch);
document.addEventListener('swe:public-roster-updated',watch);
watch();
})();
