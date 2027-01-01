(()=>{
'use strict';
const {createClient}=window.supabase;
const sb=createClient('https://fbppesfxkvledwjemwsn.supabase.co','sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp',{global:{fetch:(input,init={})=>fetch(input,{...init,cache:'no-store'})}});
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const params=new URLSearchParams(location.search);
let token=params.get('public')||null,seasonId=params.get('season')||null,tournamentId=null,shareSeasonName='la saison en cours';
function competitionRanks(rows,value){let previous=null,rank=0;return rows.map((row,index)=>{const current=value(row);if(current!==previous){rank=index+1;previous=current}return {...row,rank}})}
function plural(n,one,many){return n+' '+(n>1?many:one)}
function playedMatch(m,goalMatchIds){return !!(m.finished_at||m.started_at||m.status==='finished'||m.status==='started'||Number(m.home_score)||Number(m.away_score)||goalMatchIds.has(String(m.id)))}
function delta(n){return Number(n)>0?'<span class="season-delta">+'+Number(n)+'</span>':''}
function wrappedLink(x){const id=x.id||x.player_id;if(!id)return '';const q=new URLSearchParams({start:'player',wrappedPlayer:String(id),wrappedName:x.name||'',wrappedSeason:seasonId||'',wrappedCode:params.get('s')||''});return '<a style="display:inline-block;margin-top:5px;font-size:.72rem;font-weight:800;color:#176b58;text-decoration:underline" href="/wrapped-auth.html?'+esc(q.toString())+'">Mon bilan 2026 →</a>';}
function statRows(rows,key,label){const deltaKey=key==='g'?'recentG':key==='a'?'recentA':null;return rows.length?rows.map(x=>'<div class="rank '+(x.guest?'guest-row':'')+'"><span class="rank-position">'+(x.rank===1?'♛':x.rank)+'</span><span class="rank-copy"><span class="rank-name">'+esc(x.name)+'</span><br>'+wrappedLink(x)+(x.guest?' <span class="guest-badge">Invité</span>':'')+(x.matches!=null?'<span class="rank-detail">'+plural(x.matches,'match','matchs')+(key==='score'&&(x.g||x.a)?' • ⚽ '+x.g+delta(x.recentG)+' • 🎯 '+x.a+delta(x.recentA):'')+'</span>':'')+'</span><span class="rank-value">'+x[key]+' '+label+(Number(x[key])>1?'s':'')+(deltaKey?delta(x[deltaKey]):'')+'<small>'+(key==='score'?'moyenne / 10':'sur la saison')+'</small></span></div>').join(''):'<p class="muted">Aucune donnée disponible pour cette saison.</p>'}
function expandable(boxId,buttonId,rows,key,label,groupLabel='joueurs'){let expanded=false;const box=$(boxId),button=$(buttonId);const paint=()=>{const visible=expanded?rows:rows.slice(0,10);box.innerHTML=statRows(visible,key,label);button.classList.toggle('hidden',rows.length<=10);button.textContent=expanded?'Réduire au Top 10':'Voir tous les '+groupLabel+' ('+(rows.length-10)+' autres)'};button.onclick=()=>{expanded=!expanded;paint()};paint()}
async function resolveShortLink(){const code=(params.get('s')||'').trim().toUpperCase();if(!code||token)return;const r=await sb.rpc('resolve_public_tournament_short_link',{p_code:code});if(r.error)throw r.error;if(!r.data?.public_token)throw new Error('Lien de saison invalide.');token=r.data.public_token;tournamentId=r.data.tournament_id||null}
function ratingFor(match,playerId,teamId,goals){const hs=Number(match.home_score||0),as=Number(match.away_score||0),home=String(teamId)===String(match.home_team_id),away=String(teamId)===String(match.away_team_id);if(!home&&!away)return null;const own=home?hs:as,opp=home?as:hs,base=own>opp?6:(own===opp?5:4);const matchGoals=goals.filter(g=>String(g.match_id)===String(match.id));const g=matchGoals.filter(x=>String(x.scorer_player_id)===String(playerId)).length,a=matchGoals.filter(x=>String(x.assister_player_id||'')===String(playerId)).length;return {rating:Math.min(10,base+g+(a*.5)),g,a}}
function render(data){
  const players=data.players||[],seasons=data.seasons||[],tournaments=data.tournaments||[],allMatches=data.matches||[],allGoals=data.goals||[],assignments=data.match_player_assignments||[];
  if(!seasonId&&tournamentId)seasonId=tournaments.find(t=>String(t.id)===String(tournamentId))?.season_id||null;
  const season=seasons.find(s=>String(s.id)===String(seasonId))||seasons.find(s=>s.is_active)||seasons[0];
  if(!season)throw new Error('Aucune saison n’est disponible.');seasonId=season.id;
  shareSeasonName=String(season.name||'en cours').replace(/^saison\s+/i,'');
  const seasonTours=tournaments.filter(t=>String(t.season_id)===String(season.id)&&t.format!=='league');
  const latestTour=[...seasonTours].sort((a,b)=>String(b.tournament_date||'').localeCompare(String(a.tournament_date||''))||String(b.created_at||'').localeCompare(String(a.created_at||'')))[0]||null;
  const tournamentIds=new Set(seasonTours.map(t=>String(t.id))),candidateMatches=allMatches.filter(m=>tournamentIds.has(String(m.tournament_id)));
  const candidateIds=new Set(candidateMatches.map(m=>String(m.id))),seasonGoals=allGoals.filter(g=>candidateIds.has(String(g.match_id))),goalMatchIds=new Set(seasonGoals.map(g=>String(g.match_id)));
  const matches=candidateMatches.filter(m=>playedMatch(m,goalMatchIds)),matchIds=new Set(matches.map(m=>String(m.id))),goals=seasonGoals.filter(g=>matchIds.has(String(g.match_id)));
  const playerMap=new Map(players.map(p=>[String(p.id),p])),matchMap=new Map(matches.map(m=>[String(m.id),m]));
  const stats=new Map(players.map(p=>[String(p.id),{id:String(p.id),name:p.name,guest:p.is_group_member===false,g:0,a:0,recentG:0,recentA:0,total:0,matches:0,avg:0}]));
  goals.forEach(g=>{const isLatest=String(matchMap.get(String(g.match_id))?.tournament_id||'')===String(latestTour?.id||'');const scorer=stats.get(String(g.scorer_player_id));if(scorer){scorer.g++;if(isLatest)scorer.recentG++}const assister=stats.get(String(g.assister_player_id||''));if(assister){assister.a++;if(isLatest)assister.recentA++}});
  const seen=new Set();assignments.forEach(a=>{const key=String(a.match_id)+'|'+String(a.player_id);if(seen.has(key)||!matchIds.has(String(a.match_id))||!a.team_id)return;seen.add(key);const match=matchMap.get(String(a.match_id)),st=stats.get(String(a.player_id));if(!match||!st)return;const performance=ratingFor(match,a.player_id,a.team_id,goals);if(!performance)return;st.total+=performance.rating;st.matches++});
  stats.forEach(s=>{s.avg=s.matches?s.total/s.matches:0});
  const scorers=competitionRanks([...stats.values()].filter(x=>x.g).sort((a,b)=>b.g-a.g||b.a-a.a||a.name.localeCompare(b.name,'fr')),x=>x.g);
  const assists=competitionRanks([...stats.values()].filter(x=>x.a).sort((a,b)=>b.a-a.a||b.g-a.g||a.name.localeCompare(b.name,'fr')),x=>x.a);
  const averages=competitionRanks([...stats.values()].filter(x=>x.matches).sort((a,b)=>b.avg-a.avg||b.g-a.g||b.a-a.a||a.name.localeCompare(b.name,'fr')),x=>x.avg.toFixed(1));
  $('#seasonTitle').textContent=(data.workspace?.name||'SWÉ Tournament')+' • '+(season.name||'Saison en cours');
  $('#seasonStatus').textContent=season.is_active?'🟢 Saison en cours':'✅ Saison terminée';
  $('#seasonSummary').innerHTML='<div><b>'+seasonTours.length+'</b>tournoi'+(seasonTours.length>1?'s':'')+'</div><div><b>'+matches.length+'</b>match'+(matches.length>1?'s':'')+'</div><div><b>'+averages.length+'</b>joueur'+(averages.length>1?'s':'')+' noté'+(averages.length>1?'s':'')+'</div>';
  const podiumOrder=[{player:averages[1],className:'second',medal:'🥈'},{player:averages[0],className:'first',medal:'🥇'},{player:averages[2],className:'third',medal:'🥉'}].filter(x=>x.player);
  $('#seasonPodium').innerHTML=podiumOrder.length?podiumOrder.map(({player:x,className,medal})=>'<article class="podium-player '+className+'"><div class="podium-place">'+(className==='first'?'Champion de la saison':className==='second'?'2e place':'3e place')+'</div><div class="podium-medal">'+medal+'</div><div class="podium-name">'+esc(x.name)+'</div><div class="podium-score"><strong>'+x.avg.toFixed(1)+'</strong><small>/ 10</small></div><div class="podium-stats"><span><b>'+x.matches+'</b> match'+(x.matches>1?'s':'')+'</span><span><b>⚽ '+x.g+delta(x.recentG)+'</b> buts</span><span><b>🎯 '+x.a+delta(x.recentA)+'</b> passes</span></div></article>').join(''):'<p class="muted">Le podium apparaîtra dès que les participations aux matchs seront enregistrées.</p>';
  expandable('#seasonScorers','#toggleSeasonScorers',scorers,'g','but','buteurs');expandable('#seasonAssists','#toggleSeasonAssists',assists,'a','passe','passeurs');
  expandable('#seasonTopPlayers','#toggleSeasonTopPlayers',averages.map(x=>({...x,score:x.avg.toFixed(1)})),'score','point');
  $('#seasonNewPlayers').innerHTML='<p class="muted">Vérification de l’historique des participations…</p>';$('#toggleSeasonNewPlayers').classList.add('hidden');
  $('#seasonUpdated').textContent='Données actualisées le '+new Date().toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'});
  $('#seasonError').classList.add('hidden');
  return season.id;
}
function renderOfficialRankings(data){
  const rows=(data?.players||[]).map(x=>({...x,recentG:Number(x.recent_g||0),recentA:Number(x.recent_a||0)}));
  const scorers=competitionRanks(rows.filter(x=>Number(x.g)>0).sort((a,b)=>b.g-a.g||b.a-a.a||a.name.localeCompare(b.name,'fr')),x=>Number(x.g));
  const assists=competitionRanks(rows.filter(x=>Number(x.a)>0).sort((a,b)=>b.a-a.a||b.g-a.g||a.name.localeCompare(b.name,'fr')),x=>Number(x.a));
  expandable('#seasonScorers','#toggleSeasonScorers',scorers,'g','but','buteurs');
  expandable('#seasonAssists','#toggleSeasonAssists',assists,'a','passe','passeurs');
}
let loadGeneration=0;
function showMemberGate(loggedIn=false,message=''){
  document.body.classList.remove('season-authorized');
  $('#seasonTitle').textContent='Réservé aux membres SWÉ';
  $('#seasonStatus').textContent=loggedIn?'Profil joueur à rattacher':'Connexion nécessaire';
  $('#seasonError').classList.add('hidden');
  if(loggedIn){const p=$('#seasonMemberGate p');p.textContent=message||'Rattache ton profil dans Mes stats → Retrouver un Swé avec ton adresse email vérifiée, puis actualise cette page.';}
  for(const id of ['seasonSummary','seasonPodium','seasonScorers','seasonAssists','seasonTopPlayers','seasonNewPlayers'])$('#'+id)?.replaceChildren();
}
async function load(){
  const request=++loadGeneration;
  document.body.classList.remove('season-authorized');
  try{
    await resolveShortLink();
    if(!token)throw new Error('Paramètres du lien de saison incomplets.');
    const {data:session}=await sb.auth.getSession();
    if(request!==loadGeneration)return;
    if(!session?.session){showMemberGate();return;}
    const {data:history,error:historyError}=await sb.rpc('get_my_tournament_history_v143');
    if(request!==loadGeneration)return;if(historyError)throw historyError;
    const allowed=history?.seasons||[];
    if(!allowed.length){showMemberGate(true);return;}
    // The historical data is fetched only for a connected account. Check the
    // target season against the server-authorised list before displaying it.
    const r=await sb.rpc('get_public_workspace_snapshot_v2',{p_token:token});
    if(request!==loadGeneration)return;if(r.error)throw r.error;
    const data=r.data||{},target=seasonId||(tournamentId?data.tournaments?.find(t=>String(t.id)===String(tournamentId))?.season_id:null)||data.seasons?.find(t=>t.is_active)?.id||data.seasons?.[0]?.id;
    const permitted=allowed.find(t=>String(t.id)===String(target));
    if(!target||!permitted||!data.seasons?.some(t=>String(t.id)===String(target))){showMemberGate(true,'Ton compte n’est pas encore rattaché à un profil autorisé pour cette saison.');return;}
    seasonId=target;
    const viewedSeasonId=render(data);
    if(request!==loadGeneration)return;
    document.body.classList.add('season-authorized');
    // Match the protected season ranking shown in SWÉ Live.
    renderOfficialRankings(permitted);
    try{if(typeof window.sweRenderSeasonNewcomers!=='function')throw new Error('Historique indisponible');await window.sweRenderSeasonNewcomers(sb,token,viewedSeasonId,data);}catch(error){if(request!==loadGeneration)return;$('#seasonNewPlayers').innerHTML='<p class="muted">Impossible de vérifier les premières participations. Réessaie plus tard.</p>';$('#toggleSeasonNewPlayers').classList.add('hidden');}
    if(request!==loadGeneration)return;
    window.swePageViewContext={page:'season',token,id:viewedSeasonId};document.dispatchEvent(new Event('swe:page-view'));$('#seasonViews').textContent='';
  }catch(e){if(request!==loadGeneration)return;showMemberGate();$('#seasonError').textContent=e.message||'Impossible de charger les classements.';$('#seasonError').classList.remove('hidden');$('#seasonStatus').textContent='Lien indisponible';}
}
sb.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){++loadGeneration;showMemberGate();}else if(event==='SIGNED_IN'){setTimeout(load,0);}});
$('#shareSeason').onclick=async()=>{const url=location.href,title='Résultats de la saison SWÉ',message='Voici les résultats de la saison '+shareSeasonName;if(navigator.share){try{await navigator.share({title,text:message,url});return}catch(e){if(e.name==='AbortError')return}}try{await navigator.clipboard.writeText(message+'\n'+url);$('#shareSeason').textContent='✅ Message et lien copiés'}catch(e){$('#shareSeason').textContent='Copie impossible'}};
load();
})();
