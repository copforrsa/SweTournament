/* Keeps the registered-player team action aligned with the real invitation. */
(()=>{
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  let invitation=null,players=new Map(),teams=new Map();
  const teamButton=()=>document.querySelector('[data-registered-action="team"]');
  function paint(){
    const button=teamButton(); if(!button)return;
    const available=!!invitation;
    button.disabled=!available;
    button.title=available?'Ouvrir ta proposition d’équipe':'Aucune proposition d’équipe en attente.';
    button.setAttribute('aria-disabled',String(!available));
    button.style.opacity=available?'1':'.48'; button.style.cursor=available?'pointer':'not-allowed';
  }
  function load(){
    const pid=$('#publicPlayerSelect')?.value;
    const state=window.__swePublicCompositionContext;
    if(!teamButton())return;
    players=new Map((state?.players||[]).map(p=>[String(p.id),p]));
    teams=new Map((state?.teams||[]).map(t=>[String(t.id),t]));
    invitation=state?.teamInvitations?.find(item=>item.tournament_id===state.tournament?.id&&item.player_id===pid&&item.status==='pending')||null;
    paint();
  }
  function renderProposal(){
    const box=$('#publicTeamInvitationDecision'); if(!box||!invitation)return;
    const team=teams.get(String(invitation.team_id)),captain=players.get(String(invitation.invited_by_player_id));
    box.hidden=false;box.className='player';box.style.display='block';box.style.background='#fff8e8';box.style.border='1px solid #f2d18a';
    box.innerHTML='<b>👥 Ta proposition d’équipe</b><div class="muted" style="margin-top:5px;line-height:1.6"><b>'+esc(captain?.name||'Le capitaine')+'</b> te propose de rejoindre <b>'+esc(team?.name||'cette équipe')+'</b>. Si tu refuses, tu restes inscrit et participeras au tirage en équipe aléatoire.</div><div class="row" style="margin-top:10px"><button type="button" data-proposal-accept class="primary">✅ Accepter l’équipe</button><button type="button" data-proposal-decline>🎲 Refuser / équipe aléatoire</button></div>';
    box.querySelector('[data-proposal-accept]').onclick=()=>respond(true);
    box.querySelector('[data-proposal-decline]').onclick=()=>respond(false);
  }
  async function respond(accept){
    const button=$('[data-proposal-'+(accept?'accept':'decline')+']');if(button)button.disabled=true;
    const pid=$('#publicPlayerSelect')?.value||'';
    const {token,tournament}=window.__swePublicCompositionContext;
    const tournamentId=tournament.id;
    const {error}=await (accept?registerWithCooler:sb.rpc.bind(sb))('public_respond_team_invitation',{p_token:token,p_tournament_id:tournamentId,p_player_id:pid,p_accept:accept});
    if(error){if(button)button.disabled=false;toast(error.message);return;}
    await publicBootState?.refresh?.();
    load();
  }
  document.addEventListener('change',event=>{if(event.target.id==='publicPlayerSelect')load();});
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-registered-action="team"]');if(!button)return;
    if(!invitation){event.preventDefault();event.stopImmediatePropagation();return;}
    setTimeout(renderProposal,0);
  },true);
  document.addEventListener('swe:public-page-ready',load);
  document.addEventListener('swe:public-roster-updated',load);
  load();
})();
