/* Team and invitation badges on the public player list and team cards. */
(()=>{
  'use strict';
  const $=selector=>document.querySelector(selector);
  let groups=[];

  function decorateList(){
    const list=$('#publicRegisteredList'); if(!list)return;
    list.querySelectorAll('.player.row').forEach(row=>{
      const text=row.textContent||'';
      const captain=groups.find(group=>group.creatorName&&text.includes(group.creatorName));
      const invitation=groups.flatMap(group=>group.invitations.map(item=>({...item,teamName:group.name}))).find(item=>item.status==='pending'&&text.includes(item.name));
      if((!captain&&!invitation)||row.querySelector('[data-team-roster-badge]'))return;
      const target=row.querySelector('span[style*="flex"]')||row.querySelector('span'); if(!target)return;
      const item=document.createElement('span'); item.dataset.teamRosterBadge='1'; item.className='guest-badge';
      if(captain){
        const complete=captain.confirmedCount>=captain.teamSize;
        item.style.cssText='display:inline-block;margin:4px 0 0 4px;'+(complete?'background:#ecfdf5;border-color:#86efac;color:#166534':'background:#eff6ff;border-color:#93c5fd;color:#1d4ed8');
        item.textContent=complete?'⚽ Équipe complète : '+captain.name:'👥 Équipe en préparation : '+captain.confirmedCount+'/'+captain.teamSize;
      }else{
        item.style.cssText='display:inline-block;margin:4px 0 0 4px;background:#fff7ed;border-color:#fdba74;color:#9a3412';
        item.textContent='⏳ Proposition : '+invitation.teamName;
      }
      target.appendChild(item);
    });
  }

  // A refusal frees a slot, but the player is only selected during the final
  // draw.  Show that future slot on the team card until the draw fills it.
  function decorateTeamCards(){
    document.querySelectorAll('#registrationTeamGrid .sp-team').forEach(card=>{
      const name=card.querySelector('h3')?.textContent?.trim();
      const group=groups.find(item=>item.name===name);
      const refusals=group?.invitations.filter(item=>item.status==='declined'||item.status==='rejected').length||0;
      // The final draw may already have filled the freed slot.  In that case
      // the card must show only the real player, never an obsolete placeholder.
      const randomSlots=group?Math.min(refusals,Math.max(0,group.teamSize-group.confirmedCount)):0;
      if(!randomSlots)return;
      const roster=card.querySelector('ol'); if(!roster)return;
      if(!roster.querySelector('[data-random-team-slot]')){
        for(let index=0;index<randomSlots;index++){
          const slot=document.createElement('li');
          slot.dataset.randomTeamSlot='1';
          slot.style.cssText='border:1px dashed #a78bfa;background:#f5f3ff;color:#5b21b6';
          slot.textContent='🎲 Joueur aléatoire · attribué au tirage final';
          roster.appendChild(slot);
        }
      }
      const strength=card.querySelector('.sp-team-strength');
      if(strength){
        strength.textContent=group.confirmedCount+' / '+group.teamSize+' joueurs confirmés · '+randomSlots+' joueur'+(randomSlots>1?'s':'')+' aléatoire'+(randomSlots>1?'s':'')+' au tirage';
      }
    });
  }

  function decorate(){
    decorateList();
    decorateTeamCards();
  }

  function load(){
    const snapshot=window.__swePublicCompositionContext;
    const tour=snapshot?.tournament;
    if(!tour)return;
    const tournamentId=tour.id;
    const players=new Map(snapshot.players.map(player=>[String(player.id),player]));
    const teamSize=Math.max(2,Math.min(11,Number(tour.team_size)||5));
    const rosterByTeam=new Map();
    (snapshot.teamPlayers||[]).forEach(row=>{const list=rosterByTeam.get(String(row.team_id))||[];list.push(String(row.player_id));rosterByTeam.set(String(row.team_id),list);});
    const invitationsByTeam=new Map();
    (snapshot.teamInvitations||[]).filter(row=>String(row.tournament_id)===String(tournamentId)).forEach(row=>{const list=invitationsByTeam.get(String(row.team_id))||[];list.push(row);invitationsByTeam.set(String(row.team_id),list);});
    groups=(snapshot.teams||[]).filter(team=>String(team.tournament_id)===String(tournamentId)).map(team=>{
      const direct=rosterByTeam.get(String(team.id))||[];
      const invitations=invitationsByTeam.get(String(team.id))||[];
      const confirmedIds=new Set(direct);
      if(!direct.length)invitations.filter(item=>item.status==='accepted').forEach(item=>confirmedIds.add(String(item.player_id)));
      const creatorName=players.get(String(team.created_by_player_id))?.name||'';
      return {
        name:team.name||'Équipe',creatorName,teamSize,confirmedCount:confirmedIds.size,
        invitations:invitations.filter(item=>item.status!=='accepted').map(item=>({
          name:players.get(String(item.player_id))?.name||'Joueur',status:item.status||'pending'
        }))
      };
    });
    decorate();
    requestAnimationFrame(decorate);
  }
  document.addEventListener('swe:rendered',decorate);
  // The registered-player list can be expanded after its first render.  Decorate
  // those additional rows once, without observing or rebuilding the page.
  document.addEventListener('click',()=>setTimeout(decorate,80));
  document.addEventListener('swe:public-page-ready',load);
  document.addEventListener('swe:public-roster-updated',load);
  if(window.__swePublicCompositionContext)load();
})();
