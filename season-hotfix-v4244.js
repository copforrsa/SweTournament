(()=>{
'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function rankRows(rows){let prev=null,rank=0;return rows.map((x,i)=>{const v=Number(x.avg||0).toFixed(1);if(v!==prev){rank=i+1;prev=v}return {...x,rank}})}
function playedMatch(m,goalIds){return !!(m.finished_at||m.started_at||m.status==='finished'||m.status==='started'||Number(m.home_score)||Number(m.away_score)||goalIds.has(String(m.id)))}
function ratingFor(match,playerId,teamId,goals){const hs=Number(match.home_score||0),as=Number(match.away_score||0),home=String(teamId)===String(match.home_team_id),away=String(teamId)===String(match.away_team_id);if(!home&&!away)return null;const own=home?hs:as,opp=home?as:hs,base=own>opp?6:(own===opp?5:4);const mg=goals.filter(g=>String(g.match_id)===String(match.id));const g=mg.filter(x=>String(x.scorer_player_id)===String(playerId)).length,a=mg.filter(x=>String(x.assister_player_id||'')===String(playerId)).length;return Math.min(10,base+g+a*.5)}

// Participation means a real SWÉ, not a registration, a guest flag or a match count.
const NEWCOMER_MAX93=3;
function buildSeasonNewcomers93(data,seasonId){
  for(const field of ['players','tournaments','matches','goals','match_player_assignments','tournament_players']){
    if(!Array.isArray(data[field]))throw Error('Historique des participations indisponible.');
  }
  const target=String(seasonId),players=data.players,tournaments=data.tournaments,allMatches=data.matches,allGoals=data.goals,assignments=data.match_player_assignments;
  const tourMap=new Map(tournaments.map(t=>[String(t.id),t]));
  const seasonTours=new Set(tournaments.filter(t=>String(t.season_id)===target&&t.format!=='league').map(t=>String(t.id)));
  const goalIds=new Set(allGoals.map(g=>String(g.match_id)));
  const played=allMatches.filter(m=>tourMap.has(String(m.tournament_id))&&playedMatch(m,goalIds));
  const matchMap=new Map(played.map(m=>[String(m.id),m]));
  const history=new Map(),playersById=new Map(players.map(p=>[String(p.id),p]));
  const record=(playerId,tourId)=>{
    const id=String(playerId||''),tid=String(tourId||'');
    if(!playersById.has(id)||!tourMap.has(tid))return;
    if(!history.has(id))history.set(id,new Set());
    history.get(id).add(tid);
  };
  // Include confirmed attendance on completed tournaments, even if old match sheets are incomplete.
  for(const entry of data.tournament_players){
    const tour=tourMap.get(String(entry.tournament_id));
    if(tour?.status==='finished'&&entry.present===true&&entry.registration_status==='confirmed'&&
       !['absent','no_show','cancelled','late_withdrawal'].includes(entry.attendance_status)){
      record(entry.player_id,entry.tournament_id);
    }
  }
  // Actual match/goal evidence also counts for ongoing tournaments and legacy records.
  for(const a of assignments){
    const m=matchMap.get(String(a.match_id));
    if(m&&a.team_id!=null&&(String(a.team_id)===String(m.home_team_id)||String(a.team_id)===String(m.away_team_id)))record(a.player_id,m.tournament_id);
  }
  for(const g of allGoals){
    const m=matchMap.get(String(g.match_id));
    if(!m)continue;
    if(g.scorer_player_id)record(g.scorer_player_id,m.tournament_id);
    if(g.assister_player_id)record(g.assister_player_id,m.tournament_id);
  }
  const orderedTours=[...tournaments].sort((a,b)=>String(a.tournament_date||a.created_at||'').localeCompare(String(b.tournament_date||b.created_at||''))||String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id).localeCompare(String(b.id)));
  const position=new Map(orderedTours.map((t,i)=>[String(t.id),i]));
  const stats=new Map();
  for(const p of players){
    const id=String(p.id),ids=history.get(id);
    if(!ids?.size||ids.size>NEWCOMER_MAX93)continue;
    // A player whose first-ever SWÉ belongs to a previous season (or no season)
    // is a return, not a revelation of the selected season.
    const first=[...ids].sort((a,b)=>position.get(a)-position.get(b))[0];
    if(!seasonTours.has(first))continue;
    stats.set(id,{id,name:p.name,guest:p.is_group_member===false,wasGuest:!!p.was_guest,participations:ids.size,total:0,matches:0,avg:0});
  }
  const seasonGoals=allGoals.filter(g=>{const m=matchMap.get(String(g.match_id));return m&&seasonTours.has(String(m.tournament_id))});
  const seen=new Set();
  for(const a of assignments){
    const id=String(a.player_id),m=matchMap.get(String(a.match_id)),st=stats.get(id),key=String(a.match_id)+'|'+id;
    if(!st||!m||!seasonTours.has(String(m.tournament_id))||!a.team_id||seen.has(key))continue;
    const rating=ratingFor(m,a.player_id,a.team_id,seasonGoals);
    if(rating==null)continue;
    seen.add(key);st.total+=rating;st.matches++;
  }
  for(const s of stats.values())s.avg=s.matches?s.total/s.matches:0;
  return rankRows([...stats.values()].filter(s=>s.matches>0).sort((a,b)=>b.avg-a.avg||a.name.localeCompare(b.name,'fr')));
}
function draw(rows){
  const box=$('#seasonNewPlayers'),btn=$('#toggleSeasonNewPlayers');if(!box||!btn)return;
  let expanded=false;
  const paint=()=>{
    const visible=expanded?rows:rows.slice(0,10);
    box.innerHTML=visible.length?visible.map(x=>{
      const currentGuest=x.guest===true,joined=!currentGuest&&x.wasGuest;
      const badge=currentGuest?'<span class="guest-badge">Invité • hors groupe</span>':joined?'<span class="guest-badge" style="background:#dcfce7;color:#166534">A rejoint le groupe</span>':'<span class="guest-badge">Nouveau</span>';
      return '<div class="rank '+(currentGuest?'guest-row':'')+'"><span class="rank-position">'+(x.rank===1?'♛':x.rank)+'</span><span class="rank-copy"><span class="rank-name">'+esc(x.name)+'</span> '+badge+'<span class="rank-detail">'+x.participations+'/3 participations • '+x.matches+' match'+(x.matches>1?'s':'')+'</span></span><span class="rank-value">'+Number(x.avg).toFixed(1)+' points<small>moyenne / 10</small></span></div>';
    }).join(''):'<p class="muted">Aucun nouveau joueur noté pour cette saison.</p>';
    btn.classList.toggle('hidden',rows.length<=10);btn.textContent=expanded?'Réduire au Top 10':'Voir tous les nouveaux joueurs ('+Math.max(0,rows.length-10)+' autres)';btn.onclick=()=>{expanded=!expanded;paint()};
  };
  paint();
}
window.sweRenderSeasonNewcomers=function(client,token,seasonId,data){draw(buildSeasonNewcomers93(data,seasonId));};
})();
