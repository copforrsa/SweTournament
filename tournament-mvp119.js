/* Tournament MVP — same match formula as ratingForMatchPlayer in app.js. */
(function(root){
'use strict';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=value=>String(value??'');
const fmt=value=>Number(value).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
// A single calculation for both individual match sheets and the tournament averages.
function completedMatches({tournament,matches=[],goals=[]}){
 const tid=key(tournament?.id),logged=new Map();
 for(const g of goals)logged.set(key(g.match_id),(logged.get(key(g.match_id))||0)+1);
 const verifiedLegacy=m=>tournament?.status==='finished'&&tournament?.tournament_date==='2026-08-30'&&Number(m.home_score)+Number(m.away_score)>0&&logged.get(key(m.id))===Number(m.home_score)+Number(m.away_score);
 return new Map(matches.filter(m=>key(m.tournament_id)===tid&&(m.status==='finished'||verifiedLegacy(m))&&m.home_score!=null&&m.away_score!=null).map(m=>[key(m.id),m]));
}
function matchRatings(input){
 const {goals=[],assignments=[],players=[]}=input,completed=completedMatches(input);
 const people=new Map(players.map(p=>[key(p.id),p])),eventMap=new Map();
 for(const g of goals){const mid=key(g.match_id);if(!completed.has(mid))continue;if(!eventMap.has(mid))eventMap.set(mid,[]);eventMap.get(mid).push(g)}
 const seen=new Set(),rows=[];
 for(const a of assignments){
  const pid=key(a.player_id),mid=key(a.match_id),teamId=key(a.team_id),m=completed.get(mid),pl=people.get(pid);
  if(!m||!pl||!teamId||![key(m.home_team_id),key(m.away_team_id)].includes(teamId))continue;
  const appearance=mid+':'+pid;if(seen.has(appearance))continue;seen.add(appearance);
  const diff=(Number(m.home_score)-Number(m.away_score))*(teamId===key(m.home_team_id)?1:-1);
  const base=diff>2?7:diff>0?6:diff===0?5:diff>=-2?4:diff>=-5?3:2;
  const events=eventMap.get(mid)||[];
  const g=events.filter(e=>key(e.scorer_player_id)===pid&&!e.is_own_goal).length;
  const assists=events.filter(e=>key(e.assister_player_id)===pid).length;
  const own=events.filter(e=>key(e.scorer_player_id)===pid&&e.is_own_goal).length;
  const modern=root.SWERatingV2?.v2(m)?root.SWERatingV2.grade({match:m,teamId,playerId:pid,goals:g,assists,ownGoals:own}):null;
  rows.push({matchId:mid,teamId,playerId:pid,name:pl.name,g,a:assists,own,rating:modern?modern.rating:Math.max(0,Math.min(10,base+g+assists*.5-own)),goalkeeperBonus:modern?.goalkeeperBonus||0});
 }
 return rows;
}
function calculate(input){
 const {tournament,teams=[]}=input,tid=key(tournament?.id),modern=Number(tournament?.rating_version)===2,completed=completedMatches(input);
 const teamGames=new Map();for(const m of completed.values())for(const id of [m.home_team_id,m.away_team_id])teamGames.set(key(id),(teamGames.get(key(id))||0)+1);
 const teamMap=new Map(teams.filter(t=>key(t.tournament_id)===tid).map(t=>[key(t.id),t])),stats=new Map();
 for(const row of matchRatings(input)){
  const {playerId:pid,teamId,name,g,a,rating}=row;
  if(!stats.has(pid))stats.set(pid,{id:pid,name,total:0,matches:0,g:0,a:0,teamIds:new Set()});
  const st=stats.get(pid);st.total+=rating;st.matches++;st.g+=g;st.a+=a;st.teamIds.add(teamId);
 }
 return [...stats.values()].map(({teamIds,...st})=>({...st,required:modern?Math.ceil(Math.max(...[...teamIds].map(id=>teamGames.get(id)||0))/2):0,eligible:!modern||st.matches*2>=Math.max(...[...teamIds].map(id=>teamGames.get(id)||0)),avg:st.total/st.matches,teams:[...teamIds].map(id=>teamMap.get(id)?.name).filter(Boolean).join(' / '),teamInfo:[...teamIds].map(id=>teamMap.get(id)).filter(t=>t?.name).map(t=>({name:t.name,color:t.color}))}))
  .sort((a,b)=>b.avg-a.avg||b.g-a.g||b.a-a.a||b.matches-a.matches||String(a.name).localeCompare(String(b.name),'fr')||a.id.localeCompare(b.id));
}
function teamNames(row){
 const list=row.teamInfo||[];
 return list.length?'<span class="swe-mvp-team-names">'+list.map(t=>{
   const c=/^#[0-9a-f]{6}$/i.test(t.color||'')?t.color:'#49665c';
   const linear=v=>{v=parseInt(v,16)/255;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4)};
   const lum=.2126*linear(c.slice(1,3))+.7152*linear(c.slice(3,5))+.0722*linear(c.slice(5,7));
   const bg=lum>.179?'#07110d':'#ffffff';
   return '<span class="swe-mvp-team-name" style="--team-ink:'+c+';--team-paper:'+bg+'">'+esc(t.name)+'</span>';
 }).join('')+'</span>':'';
}
function previousMvp({tournament,tournaments=[],...data}){
 const previous=tournaments.filter(t=>t.status==='finished'&&t.format!=='league'&&t.teams_published_at&&t.tournament_date<tournament?.tournament_date).sort((a,b)=>String(b.tournament_date).localeCompare(String(a.tournament_date))||String(b.created_at||'').localeCompare(String(a.created_at||''))||String(b.id).localeCompare(String(a.id)))[0];
 if(!previous||previous.rotation_state?.completion_reason==='interrupted_no_winner')return null;
 const winner=calculate({...data,tournament:previous}).find(x=>x.eligible!==false);
 return winner?{player_id:winner.id,name:winner.name,average:winner.avg,date:previous.tournament_date,tournament_id:previous.id}:null;
}
function render(input){
 const {tournament}=input,rows=calculate(input),modern=Number(tournament?.rating_version)===2,top=rows.filter(x=>x.eligible!==false).slice(0,5),remaining=rows.filter(x=>!top.includes(x));
 const keepers=modern?(root.SWERatingV2?.keeperRows(input)||[]).filter(x=>x.cleanSheets>0):[];
 const keepersHtml=modern?'<section class="swe-v2-keeper-result"><h3>🧤 '+(tournament?.status==='finished'?'Gardien du tournoi':'Gardiens · classement provisoire')+'</h3>'+(keepers.length?keepers.map(x=>'<div class="swe-v2-keeper-row"><div><strong>'+esc(x.name)+'</strong>'+teamNames(x)+'<span>'+x.cleanSheets+' match'+(x.cleanSheets>1?'s':'')+' sans but encaissé · Goal de feu</span></div>'+(x.cleanSheets===keepers[0].cleanSheets?'<b>🏅 '+(tournament?.status==='finished'?'Distinction':'Leader')+'</b>':'')+'</div>').join(''):'<p class="swe-mvp-muted">Aucun match sans but encaissé avec un gardien renseigné pour le moment.</p>')+'<p class="swe-mvp-muted">Distinction au plus grand nombre de clean sheets avec un gardien désigné. Ex æquo possibles.</p></section>':'';
 const complete=tournament?.status==='finished',interrupted=tournament?.rotation_state?.completion_reason==='interrupted_no_winner';
 const status=interrupted?'Bilan individuel des matchs terminés':complete?'Résultats définitifs':'Classement provisoire';
 if(!top.length)return '<section class="card swe-mvp119"><h2 class="sectiontitle">⭐ MVP & équipe du tournoi</h2><p class="swe-mvp-muted">'+(modern&&rows.length?'Aucun joueur ne remplit encore le seuil de 50 % des matchs de son équipe.':'Le classement apparaîtra dès que des matchs terminés auront des joueurs affectés.')+'</p>'+keepersHtml+'</section>';
 const line=(x,i)=>'<div class="swe-mvp-row'+(i===0?' swe-mvp-first':'')+'"><span class="swe-mvp-rank">'+(x.eligible===false?'—':i===0?'🏆':i+1)+'</span><div class="swe-mvp-person"><strong>'+esc(x.name)+'</strong>'+teamNames(x)+'<span>'+x.matches+' match'+(x.matches>1?'s':'')+' · '+x.g+' but'+(x.g>1?'s':'')+' · '+x.a+' passe'+(x.a>1?'s':'')+(x.eligible===false?' · Hors MVP ('+x.matches+' joué(s), '+x.required+' requis)':'')+'</span></div><b class="swe-mvp-note">'+fmt(x.avg)+'<small>/10</small></b></div>';
 const tile=(x,i)=>'<div class="swe-mvp-tile'+(i===0?' mvp-captain':'')+'" style="--slot:'+i+'"><span class="swe-mvp-medal">'+(i===0?'★ MVP':'N° '+(i+1))+'</span><strong>'+esc(x.name)+'</strong>'+teamNames(x)+'<span>'+fmt(x.avg)+'/10</span></div>';
 const lineup=top.length===5?'<div class="swe-mvp-pitch" aria-label="Les cinq joueurs les mieux notés du tournoi"><div class="swe-mvp-field" aria-hidden="true"></div><div class="swe-mvp-pitch-grid">'+top.map(tile).join('')+'</div></div>':'<div class="swe-mvp-partial">'+top.map(tile).join('')+'</div>';
 return '<section class="card swe-mvp119"><header class="swe-mvp-head"><div><h2 class="sectiontitle">'+(complete&&!interrupted?'🏆 MVP du tournoi':interrupted?'⭐ Meilleures performances':'⭐ MVP provisoire')+'</h2><p class="swe-mvp-muted">'+status+' · moyenne des matchs terminés réellement joués.</p></div><span class="swe-mvp-status">'+(complete&&!interrupted?'Final':interrupted?'Partiel':'En direct')+'</span></header><div class="swe-mvp-columns"><div class="swe-mvp-list"><h3>Top '+top.length+' · meilleurs joueurs</h3>'+top.map(line).join('')+(remaining.length?'<details class="swe-mvp-more"><summary>Classement complet ('+rows.length+')</summary>'+remaining.map((x,i)=>line(x,i+top.length)).join('')+'</details>':'')+'</div><div class="swe-mvp-team"><h3>Équipe '+(complete&&!interrupted?'du tournoi':interrupted?'des matchs joués':'du tournoi · provisoire')+'</h3>'+lineup+'<p class="swe-mvp-muted">Les cinq meilleures moyennes, sans poste imposé.'+(modern?' Minimum 50 % des matchs terminés de l’équipe, arrondi au supérieur.':'')+''+(top.length<5?' Équipe incomplète à ce stade.':'')+'</p></div></div>'+keepersHtml+'<details class="swe-mvp-rules"><summary>Comment les notes sont calculées</summary><p>'+(modern?'Base 5/10. Victoire +1, nul +0,5. Bonus collectif : aucun but encaissé +1, un but +0,5, deux buts +0,25. But +0,75, passe +0,5 (plafond buts et passes +3). Gardien désigné lors d’un clean sheet : +0,75 supplémentaire, une seule fois par match. CSC −0,5. Note de 0 à 10. MVP : au moins 50 % des matchs terminés de son équipe. À moyenne égale : buts, passes, matchs joués.':'Moyenne de toutes les notes de match : victoire 6 ou 7 ; nul 5 ; défaite 2 à 4 selon l’écart. +1 par but, +0,5 par passe décisive, −1 par but contre son camp. Note limitée de 0 à 10. À moyenne égale : buts, passes, puis nombre de matchs joués. Seuls les matchs joués et attestés avec affectation des joueurs comptent. Pour le 30 août 2026, les anciens scores sont confirmés par les buts enregistrés.')+'</p></details></section>';
}
root.SWETournamentMVP={calculate,render,previousMvp,matchRatings};
if(typeof module==='object'&&module.exports)module.exports=root.SWETournamentMVP;
})(typeof window==='object'?window:globalThis);
