(()=>{
'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function rankRows(rows){let prev=null,rank=0;return rows.map((x,i)=>{const v=Number(x.avg||0).toFixed(1);if(v!==prev){rank=i+1;prev=v}return {...x,rank}})}
function playedMatch(m,goalIds){return !!(m.finished_at||m.started_at||m.status==='finished'||m.status==='started'||Number(m.home_score)||Number(m.away_score)||goalIds.has(String(m.id)))}
function ratingFor(match,playerId,teamId,goals){const hs=Number(match.home_score||0),as=Number(match.away_score||0),home=String(teamId)===String(match.home_team_id),away=String(teamId)===String(match.away_team_id);if(!home&&!away)return null;const own=home?hs:as,opp=home?as:hs,base=own>opp?6:(own===opp?5:4);const mg=goals.filter(g=>String(g.match_id)===String(match.id));const g=mg.filter(x=>String(x.scorer_player_id)===String(playerId)).length,a=mg.filter(x=>String(x.assister_player_id||'')===String(playerId)).length;return Math.min(10,base+g+a*.5)}
function draw(rows){
  const box=$('#seasonNewPlayers'),btn=$('#toggleSeasonNewPlayers');if(!box||!btn)return;
  let expanded=false;
  const paint=()=>{
    const visible=expanded?rows:rows.slice(0,10);
    box.innerHTML=visible.length?visible.map(x=>{
      const currentGuest=x.guest===true;
      const joined=!currentGuest&&x.wasGuest;
      const cls=currentGuest||joined?'guest-row':'';
      const badge=currentGuest?'<span class="guest-badge">Invité • hors groupe</span>':joined?'<span class="guest-badge" style="background:#dcfce7;color:#166534">A rejoint le groupe</span>':'<span class="guest-badge">Nouveau</span>';
      return '<div class="rank '+cls+'"><span class="rank-position">'+(x.rank===1?'♛':x.rank)+'</span><span class="rank-copy"><span class="rank-name">'+esc(x.name)+'</span> '+badge+'<span class="rank-detail">'+x.matches+' match'+(x.matches>1?'s':'')+'</span></span><span class="rank-value">'+Number(x.avg).toFixed(1)+' points<small>moyenne / 10</small></span></div>';
    }).join(''):'<p class="muted">Aucun nouveau joueur noté pour cette saison.</p>';
    btn.classList.toggle('hidden',rows.length<=10);btn.textContent=expanded?'Réduire au Top 10':'Voir tous les nouveaux joueurs ('+Math.max(0,rows.length-10)+' autres)';btn.onclick=()=>{expanded=!expanded;paint()};
  };
  paint();
  const section=box.closest('.season-card,.card');if(section&&!section.querySelector('[data-newcomer-legend44]')){const n=document.createElement('div');n.dataset.newcomerLegend44='1';n.className='readonly-note';n.style.margin='10px 18px';n.innerHTML='ℹ️ Les lignes grisées correspondent aux <b>invités</b>, qui ne font pas partie du groupe. Un invité devenu membre reste dans ce classement avec la mention <b>« A rejoint le groupe »</b>.';box.insertAdjacentElement('beforebegin',n)}
}
window.sweRenderSeasonNewcomers=async function(client,token,seasonId,data){
  const flags=await client.rpc('get_public_player_membership_history_flags',{p_public_token:String(token)});
  if(flags.error)return;
  const players=data.players||[],tournaments=data.tournaments||[],allMatches=data.matches||[],allGoals=data.goals||[],assignments=data.match_player_assignments||[];
  const tourIds=new Set(tournaments.filter(t=>String(t.season_id)===String(seasonId)&&t.format!=='league').map(t=>String(t.id)));
  const candidates=allMatches.filter(m=>tourIds.has(String(m.tournament_id))),candidateIds=new Set(candidates.map(m=>String(m.id))),seasonGoals=allGoals.filter(g=>candidateIds.has(String(g.match_id))),goalIds=new Set(seasonGoals.map(g=>String(g.match_id))),matches=candidates.filter(m=>playedMatch(m,goalIds)),matchIds=new Set(matches.map(m=>String(m.id))),goals=seasonGoals.filter(g=>matchIds.has(String(g.match_id))),matchMap=new Map(matches.map(m=>[String(m.id),m])),flagMap=new Map((flags.data||[]).map(f=>[String(f.player_id),f]));
  const stats=new Map(players.map(p=>[String(p.id),{id:String(p.id),name:p.name,guest:p.is_group_member===false,wasGuest:!!flagMap.get(String(p.id))?.was_guest,joinedAt:flagMap.get(String(p.id))?.joined_group_at||null,total:0,matches:0,avg:0}]));
  const seen=new Set();assignments.forEach(a=>{const key=String(a.match_id)+'|'+String(a.player_id);if(seen.has(key)||!matchIds.has(String(a.match_id))||!a.team_id)return;seen.add(key);const m=matchMap.get(String(a.match_id)),s=stats.get(String(a.player_id));if(!m||!s)return;const r=ratingFor(m,a.player_id,a.team_id,goals);if(r==null)return;s.total+=r;s.matches++});stats.forEach(s=>{s.avg=s.matches?s.total/s.matches:0});
  const rows=rankRows([...stats.values()].filter(x=>x.matches&&(x.guest||x.wasGuest)).sort((a,b)=>b.avg-a.avg||a.name.localeCompare(b.name,'fr')));draw(rows);
};
})();
