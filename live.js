(()=>{
'use strict';
const {createClient}=window.supabase;
const testParams=new URLSearchParams(location.search),testMatchId=testParams.get('test');
const sb=createClient('https://fbppesfxkvledwjemwsn.supabase.co','sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp',{...(testMatchId&&testParams.get('admin')==='1'?{auth:{storageKey:'swe-forssadmin-auth-v1'}}:{}),global:{fetch:(input,init={})=>fetch(input,{...init,cache:'no-store'})}});
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const params=new URLSearchParams(location.search);
let token=params.get('public')||null;
let tournamentId=params.get('tournament')||null;
let publicRevision=null,publicCheckInterval=30000,retryDelay=0;
let timer=null,busy=false,lastSnapshotKey='',tournamentFinished=false,interrupted=false,lastSyncAt=0;

const testState={players:[],teams:[],teamPlayers:[],matches:[],goals:[],tournaments:[],activeTour:null};
let testCanEdit=false,testActionBusy=false,testEnginePromise=null,testRevision=0;
if(testMatchId&&params.get('embed')==='1'){
 document.body.classList.add('test-embedded');
 new ResizeObserver(()=>{parent.postMessage({type:'swe:test-height',matchId:testMatchId,height:Math.ceil(document.querySelector('.live-shell').getBoundingClientRect().height)+16},location.origin)}).observe(document.querySelector('.live-shell'));
}
function testTab(name){
 document.querySelectorAll('[data-test-direct]').forEach(el=>el.classList.toggle('hidden',name==='matches'));
 $('#testMatchModule')?.classList.toggle('hidden',name!=='matches');
 document.querySelectorAll('[data-test-tab]').forEach(b=>{b.classList.toggle('primary',b.dataset.testTab===name);b.setAttribute('aria-pressed',String(b.dataset.testTab===name))});
}
function testControls(){
 const m=testState.matches[0];if(!m)return;
 $('#testModuleStart').hidden=!testCanEdit;$('#testModuleFinish').hidden=!testCanEdit;
 $('#testModuleStart').disabled=testActionBusy||m.status!=='scheduled';
 $('#testModuleFinish').disabled=testActionBusy||m.status!=='live';
 $('#testModuleState').textContent=testActionBusy?'Enregistrement…':m.status==='finished'?'Match test terminé':m.status==='live'?'Match test en cours':testCanEdit?'Clique sur Démarrer pour tester les scores, buteurs et passeurs.':'En attente du démarrage par le gestionnaire du test.';
}
async function testAction(action,extra={}){
 if(testActionBusy)throw new Error('Une action est déjà en cours.');
 testActionBusy=true;testRevision++;$('#testModuleError').textContent='';$('#testModuleError').style.color='';
 $('#testMatchModule').querySelectorAll('button,input,select').forEach(el=>el.disabled=true);testControls();
 try{
  const r=await sb.rpc('super_admin_test_match_action',{p_match_id:testMatchId,p_action:action,...extra});
  if(r.error)throw r.error;
  render(r.data);await updateTestModule(r.data);lastSnapshotKey='';return r.data;
 }catch(e){$('#testModuleError').textContent=e.message||'Impossible d’enregistrer';throw e}
 finally{testActionBusy=false;window.SWE_RENDER_MATCHES_4302?.(false);window.SWE_ENHANCE_QUICKSCORE_4360?.();window.SWE_MOUNT_MATCH_EXTRAS_4306?.();testControls()}
}
async function updateTestModule(data){
 testCanEdit=data.can_edit===true;
 Object.assign(testState,{players:data.players||[],teams:data.teams||[],teamPlayers:data.team_players||[],matchAssignments:data.match_player_assignments||[],tPlayers:data.tournament_players||[],matches:data.matches||[],goals:data.goals||[],tournaments:data.tournaments||[],activeTour:data.tournament_id});
 if(!$('#testMatchModule')){
  document.querySelector('.live-hero h1').textContent='🧪 Match test';
  document.querySelectorAll('.live-shell > section.card, #liveCoorgAccess').forEach(el=>el.dataset.testDirect='1');
  const nav=document.createElement('nav');nav.id='testMatchTabs';nav.className='row';nav.style.margin='12px 0';nav.setAttribute('aria-label','Vues du match test');
  nav.innerHTML='<button type="button" data-test-tab="matches">⚽ Matchs</button><button type="button" data-test-tab="direct">Résultats en direct</button>';
  $('#liveError').insertAdjacentElement('afterend',nav);
  const module=document.createElement('section');module.id='testMatchModule';module.className='card hidden';
  module.innerHTML='<h2 class="sectiontitle">⚽ Matchs — mode test</h2><p class="muted">Simulation isolée • les joueurs fictifs servent à tester la saisie du match.</p><div class="row"><button type="button" class="primary" id="testModuleStart">Démarrer</button><button type="button" id="testModuleFinish">Terminer le match</button></div><p id="testModuleState" class="muted" role="status"></p><p id="testModuleError" class="live-error" role="alert" style="padding:0;border:0;background:transparent"></p><div id="matchesList"></div>';
  nav.insertAdjacentElement('afterend',module);
  nav.querySelectorAll('[data-test-tab]').forEach(b=>b.onclick=()=>testTab(b.dataset.testTab));
  $('#testModuleStart').onclick=()=>testAction('start').catch(()=>{});
  $('#testModuleFinish').onclick=()=>testAction('finish').catch(()=>{});
  window.SWE_MATCH_CONTEXT={
   state:testState,current:()=>testState.tournaments.find(t=>t.id===testState.activeTour),notify:(message,isError=true)=>{$('#testModuleError').textContent=message;$('#testModuleError').style.color=isError?'#9f1239':'#087748'},
   canEditScores:()=>testCanEdit&&!testActionBusy&&testState.matches[0]?.status==='live',adminUser:()=>false,refresh:sync,
   saveScore:(m,home,away)=>testAction('set_score',{p_home_score:home,p_away_score:away}),
   addGoal:(m,team,scorer,assister)=>testAction('goal',{p_scorer_id:scorer,p_assister_id:assister}),
   deleteGoal:(m,goal)=>testAction('delete_goal',{p_goal_id:goal.id}),
   setAssist:(m,goal,assister)=>testAction('set_assist',{p_goal_id:goal.id,p_assister_id:assister}),
   substitute:(m,outId,inId)=>testAction('substitute',{p_out_player_id:outId,p_in_player_id:inId})
  };
  testTab(params.get('tab')==='matches'?'matches':'direct');
 }
 if(!testEnginePromise)testEnginePromise=(async()=>{
  for(const file of ['match-engine-v4300.js','match-quickscore-v4360.js','match-extras-v4306.js'])await new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.src='/'+file+'?v='+String(window.SWE_BUILD_VERSION).replaceAll('.','');
   script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error('Impossible de charger le module Matchs. Actualise la page.'))};document.body.appendChild(script);
  });
 })().catch(error=>{testEnginePromise=null;throw error});
 await testEnginePromise;window.SWE_RENDER_MATCHES_4302(false);window.SWE_ENHANCE_QUICKSCORE_4360?.();window.SWE_MOUNT_MATCH_EXTRAS_4306?.();testControls();
}

function setStatus(text,ok=true){$('#liveStatus').textContent=text;const dot=document.querySelector('.live-dot');if(dot)dot.style.background=ok?'#4ade80':'#fb923c'}
function teamColor(t){const n=String(t?.name||'').toLowerCase();return t?.color||(/noir/.test(n)?'#111827':/bleu/.test(n)?'#2563eb':/rouge/.test(n)?'#dc2626':/vert/.test(n)?'#16a34a':/blanc|rocket/.test(n)?'#f8fafc':'#64748b')}
function rankingTeamLabel(team,name){
 const color=teamColor(team),safeColor=/^#[0-9a-f]{6}$/i.test(color)?color:'#64748b';
 return '<span class="live-ranking-team"><span class="live-color-dot" style="--team-color:'+esc(safeColor)+'" aria-hidden="true"></span><b>'+esc(name)+'</b></span>';
}
function teamFg(bg){return ['#111827','#2563eb','#dc2626','#16a34a','#64748b'].includes(String(bg).toLowerCase())?'#fff':'#111827'}
function teamNote(t){const n=Number(t?.coorg_team_score||0)>0?Number(t.coorg_team_score):Number(t?.team_score||0);return n>0?n:null}
function funComment(n){if(!n)return '';return n===1?'🕵️ Guest à évaluer : joueur à surveiller 😏':'👀 '+n+' guests à jauger : équipe mystère, méfiance 😏'}
function competitionRanks(rows,key){let previous=null,rank=0;return rows.map((row,index)=>{if(row[key]!==previous){rank=index+1;previous=row[key]}return {...row,rank}})}
function statRows(rows,key,label){
 if(!rows.length)return '<p class="muted">Aucun '+label+' enregistré.</p>';
 const item=x=>'<div class="rank"><b>'+(x.rank===1?'👑':x.rank)+'</b><span>'+esc(x.name)+'</span><b class="right">'+x[key]+' '+label+(x[key]>1?'s':'')+'</b></div>';
 const top=rows.slice(0,5),more=rows.slice(5);
 return '<div class="live-stat-top">'+top.map(item).join('')+'</div>'+(more.length?'<details class="live-stat-more"><summary>Développer le classement • '+more.length+' autre'+(more.length>1?'s':'')+'</summary><div class="live-stat-rest">'+more.map(item).join('')+'</div></details>':'');
}
async function resolve(){const s=params.get('s');if(!s||token&&tournamentId)return;const r=await sb.rpc('resolve_public_tournament_short_link',{p_code:s});if(r.error)throw r.error;if(!r.data?.public_token||!r.data?.tournament_id)throw new Error('Lien Live invalide.');token=r.data.public_token;tournamentId=r.data.tournament_id}
function kingRestStatus(tour,teams,matches,finished){
 const state=tour.rotation_state||{}, count=teams.length;
 if(finished||(tour.format!=='king_of_pitch'&&tour.rotation_mode!=='king_of_pitch')||![3,5,7].includes(count)||(!state.opening_prepared&&!state.initialized))return '';
 const round=Math.max(1,Number(state.round)||1), k=(count-1)/2;
 const current=matches.filter(m=>Number(m.match_order)>k*(round-1)&&Number(m.match_order)<=k*round);
 if(current.length!==k)return '';
 const activeTeams=new Set(current.flatMap(m=>[String(m.home_team_id),String(m.away_team_id)]));
 const candidates=teams.filter(t=>!activeTeams.has(String(t.id)));
 if(candidates.length!==1)return '';
 const resting=candidates[0];
 if(state.bye_team_id&&String(resting.id)!==String(state.bye_team_id))return '';
 const done=current.filter(m=>m.finished_at||m.status==='finished').length;
 const summary='Tour '+round+' · '+done+' / '+k+' matchs terminés';
 if(done===k&&state.stop_after_round)return '<div class="live-king-rest" role="status"><strong>⏸️ Rotation en pause</strong><span>'+esc(summary)+'</span></div>';
 return '<div class="live-king-rest" role="status"><span>'+esc(summary)+'</span><strong>🪑 Équipe au repos : '+esc(resting.name)+'</strong></div>';
}
// Keep the selected section and open match sheets across live refreshes.
let liveView=null,liveFilter='all',rankingDetailed=false;

let liveSeasonId=null,seasonRequest=0,liveSeasonData=null,seasonMetric='g',loadedSeasonId=null;
const playerLink=signup=>'/'+(signup?'?start=player&signup=1':'?start=player');
function seasonAccountCTA(loggedIn=false,message=''){
 const box=$('#liveSeasonContent');if(!box)return;
 const code=params.get('s')||'';
 box.innerHTML='<div class="live-season-cta"><h3>'+ (loggedIn?'Rattache ton profil joueur':'Retrouve ta place dans la saison')+'</h3>'+
 '<p>Ton compte SWÉ gratuit te permet de suivre tes buts, tes passes décisives, tes MVP et ton historique. Associe ton profil de joueur à ton adresse email pour retrouver toutes tes performances.</p>'+
 (message?'<p role="status">'+esc(message)+'</p>':'')+
 (loggedIn?'<div id="liveEmailProfileLink150"></div><p><small>Si aucun profil ne correspond, vérifie tes coordonnées d’inscription ou utilise Mes stats → Retrouver un Swé'+(code?' avec le code '+esc(code):'')+'.</small></p><a class="primary" href="'+playerLink(false)+'">Ouvrir mon espace joueur →</a><p><button type="button" id="liveSeasonRetry">Actualiser après rattachement</button></p>':
 '<form id="liveSeasonLogin"><label>Adresse email<input type="email" name="email" required autocomplete="email"></label><label>Mot de passe<input type="password" name="password" required autocomplete="current-password"></label><button class="primary" type="submit">Se connecter et voir le classement</button><div role="status" id="liveSeasonLoginStatus"></div></form><p>Pas encore de compte ? <a href="'+playerLink(true)+'">Créer gratuitement mon compte SWÉ →</a></p><p><small>Utilise l’adresse email renseignée lors de ton inscription. Une fois connecté, tu pourras retrouver ton profil directement ici.</small></p>')+'</div>';
 const retry=$('#liveSeasonRetry');if(retry)retry.onclick=()=>loadLiveSeason();
 if(loggedIn)window.SWEEmailProfileLinks150?.mount($('#liveEmailProfileLink150'),{client:sb,tournamentId,autoLoad:true,onLinked:()=>loadLiveSeason()});
 const form=$('#liveSeasonLogin');if(form)form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button'),status=$('#liveSeasonLoginStatus');b.disabled=true;status.textContent='Connexion…';try{const {error}=await sb.auth.signInWithPassword({email:form.elements.email.value.trim(),password:form.elements.password.value});form.elements.password.value='';if(error)throw error;await loadLiveSeason();}catch(err){status.textContent=err?.message||'Connexion impossible.';b.disabled=false;}};
}
function renderLiveSeason(){
 const season=liveSeasonData,box=$('#liveSeasonContent');if(!season||!box)return;
 const metrics=[...(season.rankings_enabled?[['g','Buteurs'],['a','Passeurs']]:[]),...(season.mvp_enabled?[['mvp','MVP']]:[])];
 if(!metrics.length){box.textContent='Aucun classement disponible pour cette saison.';return;}
 if(!metrics.some(([key])=>key===seasonMetric))seasonMetric=metrics[0][0];
 const key=seasonMetric==='mvp'?'mvp_count':seasonMetric,ids=new Set((season.my_player_ids||[]).map(String));
 const rows=(seasonMetric==='mvp'?season.mvp?.players||[]:season.players||[]).filter(r=>Number(r[key])>0).slice().sort((a,b)=>Number(b[key])-Number(a[key])||(key==='mvp_count'?0:Number(b[key==='g'?'a':'g'])-Number(a[key==='g'?'a':'g']))||String(a.name).localeCompare(String(b.name),'fr')||String(a.id||a.player_id).localeCompare(String(b.id||b.player_id)));
 const rank=rows.findIndex(r=>ids.has(String(r.id||r.player_id)));
 box.innerHTML='<h3>'+esc(season.name)+'</h3><p class="muted">'+esc(season.workspace_name||'')+'</p><div class="live-season-metrics">'+metrics.map(([k,label])=>'<button type="button" data-season-metric="'+k+'" aria-pressed="'+(k===seasonMetric)+'">'+label+'</button>').join('')+'</div>'+
 '<p>'+(rank<0?'Tu ne figures pas encore dans ce classement.':'Ta position : <b>'+(rank+1)+' / '+rows.length+'</b>')+'</p>'+
 (rows.length?rows.map((r,i)=>'<div class="live-season-row'+(ids.has(String(r.id||r.player_id))?' is-me':'')+'"><span>'+(i+1)+'</span><span>'+esc(r.name)+(ids.has(String(r.id||r.player_id))?' <small>Toi</small>':'')+'</span><b>'+Number(r[key])+'</b></div>').join(''):'<p class="muted">Aucun résultat enregistré.</p>')+'<p><button type="button" id="liveSeasonRefresh">Actualiser</button></p>';
 box.querySelectorAll('[data-season-metric]').forEach(b=>b.onclick=()=>{seasonMetric=b.dataset.seasonMetric;renderLiveSeason()});
 $('#liveSeasonRefresh').onclick=()=>loadLiveSeason();
}
async function loadLiveSeason(){
 const box=$('#liveSeasonContent');if(!box||!tournamentFinished||!liveSeasonId)return;
 const request=++seasonRequest,seasonId=liveSeasonId;loadedSeasonId=seasonId;liveSeasonData=null;box.textContent='Chargement du classement de la saison…';
 try{
  const {data:session}=await sb.auth.getSession();if(request!==seasonRequest)return;
  if(!session?.session){seasonAccountCTA();return;}
  const {data,error}=await sb.rpc('get_my_tournament_history_v143');if(request!==seasonRequest)return;
  if(error)throw error;
  const season=(data?.seasons||[]).find(s=>String(s.id)===String(seasonId));
  if(!season){seasonAccountCTA(true,'Ton compte n’est pas encore rattaché à un profil autorisé pour cette saison, ou le classement n’est pas disponible.');return;}
  liveSeasonData=season;renderLiveSeason();
 }catch(err){if(request!==seasonRequest)return;seasonAccountCTA(false,err?.message||'Impossible de charger le classement.');}
}
function setLiveView(view){
 if(testMatchId)return;
 if(view==='season'&&(!tournamentFinished||!liveSeasonId))view='matches';
 const prior=liveView;liveView=view;
 if(view==='season'&&(prior!=='season'||loadedSeasonId!==liveSeasonId))loadLiveSeason();
 document.querySelectorAll('[data-live-view]').forEach(el=>el.toggleAttribute('data-live-inactive',el.dataset.liveView!==view));
 document.querySelectorAll('[data-live-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.liveTab===view)));
 const fast=$('#fastConquestLive');if(fast)fast.toggleAttribute('data-live-inactive',view!=='matches'&&view!=='ranking');
}
function applyMatchFilter(){
 document.querySelectorAll('[data-live-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.liveFilter===liveFilter)));
 document.querySelectorAll('[data-match-status]').forEach(el=>el.toggleAttribute('data-filtered',!el.closest('[data-king-round]')&&liveFilter!=='all'&&el.dataset.matchStatus!==liveFilter));
 document.querySelectorAll('[data-king-round]').forEach(el=>el.toggleAttribute('data-filtered',liveFilter!=='all'&&!Number(el.getAttribute('data-count-'+liveFilter))));
 document.querySelectorAll('.live-custom-matches').forEach(el=>el.toggleAttribute('data-filtered',liveFilter!=='all'&&![...el.querySelectorAll('[data-match-status]')].some(m=>m.dataset.matchStatus===liveFilter)));
 document.querySelectorAll('[data-match-group]').forEach(el=>el.toggleAttribute('data-filtered',liveFilter!=='all'&&el.dataset.matchGroup!==liveFilter));
}
function matchRatingsHtml(m,rows,teamMap){
 const note=x=>Number(x).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const max=Math.max(...rows.map(x=>x.rating));
 if(!rows.length)return '<p class="live-sheet-empty">Notes indisponibles : aucun joueur affecté à cette feuille de match.</p>';
 return '<div class="live-sheet-grid">'+[m.home_team_id,m.away_team_id].map(id=>{
  const team=teamMap.get(String(id)),color=teamColor(team),members=rows.filter(x=>x.teamId===String(id)).sort((a,b)=>b.rating-a.rating||a.name.localeCompare(b.name,'fr'));
  return '<section class="live-sheet-team"><h4><span class="live-color-dot" style="--team-color:'+esc(/^#[0-9a-f]{6}$/i.test(color)?color:'#64748b')+'"></span>'+esc(team?.name||'Équipe')+'</h4>'+
   (members.length?members.map(x=>'<div class="live-sheet-player"><div><strong>'+esc(x.name)+'</strong><div class="live-sheet-stats">'+(x.g?'<span>⚽ '+x.g+' but'+(x.g>1?'s':'')+'</span>':'')+(x.a?'<span>🎯 '+x.a+' passe'+(x.a>1?'s':'')+'</span>':'')+(x.own?'<span>CSC '+x.own+'</span>':'')+(x.goalkeeperBonus?'<span class="live-goal-fire">🧤 Goal de feu · +0,75</span>':'')+'</div></div><b class="live-player-grade'+(x.rating===max?' is-best':'')+'">'+note(x.rating)+'<small>/10</small></b></div>').join(''):'<p class="live-sheet-empty">Aucune note disponible.</p>')+'</section>';
 }).join('')+'</div>';
}
function render(data){
 const tour=(data.tournaments||[]).find(t=>String(t.id)===String(tournamentId));if(!tour)throw new Error('Ce tournoi est introuvable.');
 interrupted=!data.is_test&&tour.rotation_state?.completion_reason==='interrupted_no_winner';
 tournamentFinished=!data.is_test&&(tour.status==='finished'||interrupted);
 liveSeasonId=!data.is_test&&tour.status==='finished'?tour.season_id||null:null;
 const seasonTab=$('[data-live-tab="season"]');if(seasonTab){seasonTab.hidden=!liveSeasonId;$('#liveNav').toggleAttribute('data-season-available',!!liveSeasonId);}
 publicCheckInterval=tournamentFinished?300000:30000;
 if(!data.is_test){
  document.body.classList.add('swe-results-page');
  document.body.classList.toggle('is-interrupted',interrupted);
  document.querySelector('.live-hero h1').textContent=interrupted?'Tournoi interrompu':tournamentFinished?'🏆 Résultats du tournoi':'⚽ SWÉ LIVE';
  document.title=(interrupted?'Tournoi interrompu':tournamentFinished?'Résultats du tournoi':'SWÉ LIVE')+' • '+(tour.name||'SWÉ Tournament');
 }
 $('#liveTitle').textContent=(data.is_test?'🧪 TEST — ':'')+(tour.name||'Tournoi SWÉ')+(tour.tournament_date?' • '+tour.tournament_date:'')+(tour.format==='swe_crown'?' • 👑 Roi du terrain':tour.format==='conquest'?' • ⚔️ Conquête du terrain':'');
 const teams=(data.is_test||tour.teams_published_at?data.teams||[]:[]).filter(t=>String(t.tournament_id)===String(tournamentId));
 const teamIds=new Set(teams.map(t=>String(t.id)));
 const teamPlayers=(data.is_test?data.match_player_assignments||[]:data.team_players||[]).filter(tp=>teamIds.has(String(tp.team_id)));
 const regs=(data.tournament_players||[]).filter(r=>String(r.tournament_id)===String(tournamentId));
 const players=new Map((data.players||[]).map(p=>[String(p.id),p]));
 const teamMap=new Map(teams.map(t=>[String(t.id),t]));
 const assigned=new Set(teamPlayers.map(tp=>String(tp.player_id)));
 $('#liveTeams').innerHTML=teams.length?teams.map(t=>{const bg=teamColor(t),members=teamPlayers.filter(tp=>String(tp.team_id)===String(t.id)).map(tp=>players.get(String(tp.player_id))).filter(Boolean),guests=members.filter(p=>p.is_group_member===false).length,note=guests>2?null:teamNote(t);return '<article class="live-team"><div class="live-team-head" style="background:'+bg+';color:'+teamFg(bg)+'">'+esc(t.name)+'</div><div class="live-team-body">'+(guests>2?'<div class="live-note">🐶⚽ <b>Note équipe évaluée par Chien Boul Academy : ??</b> • Trop de Guests pour une note fiable</div>':(note?'<div class="live-note">🐶⚽ <b>Note équipe évaluée par Chien Boul Academy : '+(note*2).toFixed(1)+'/10</b>'+(t.mention?' • '+esc(t.mention):'')+'</div>':''))+(guests?'<div class="muted" style="margin-bottom:8px">'+funComment(guests)+'</div>':'')+members.map(p=>'<div class="live-player">'+esc(p.name)+(p.is_group_member===false?' <span class="guest-tag">Guest</span>':'')+'</div>').join('')+'</div></article>'}).join(''):'<p class="muted">Les équipes ne sont pas encore publiées.</p>';
 const subs=(data.is_test||tour.teams_published_at?regs:[]).filter(r=>r.present&&(data.is_test||r.is_substitute)&&r.registration_status!=='waitlist'&&!assigned.has(String(r.player_id))).map(r=>players.get(String(r.player_id))).filter(Boolean);$('#liveSubs').innerHTML=subs.length?'<details class="live-subs" style="margin-top:12px"><summary>🟠 Remplaçants communs • '+subs.length+'</summary><div style="margin-top:8px">'+subs.map(p=>'<span class="guest-badge" style="margin:3px">'+esc(p.name)+'</span>').join('')+'</div></details>':'';
 const scheduled=(data.matches||[]).filter(m=>String(m.tournament_id)===String(tournamentId));
 const matches=scheduled.filter(m=>!interrupted||m.status==='finished').sort((a,b)=>Number(a.match_order||0)-Number(b.match_order||0));
 const matchIds=new Set(matches.map(m=>String(m.id)));
 const goals=(data.goals||[]).filter(g=>matchIds.has(String(g.match_id)));
 const ratingLink=$('#liveCoorgRatingLink');
 if(ratingLink)ratingLink.href='./?rate='+encodeURIComponent(tour.id);
 const goalsByMatch=new Map();goals.forEach(g=>{const k=String(g.match_id);if(!goalsByMatch.has(k))goalsByMatch.set(k,[]);goalsByMatch.get(k).push(g)});
 const conquestMode=String(tour.rotation_mode||'')==='conquest'||String(tour.format||'')==='conquest';
 // Les anciens tournois Conquête n'utilisent pas tous le même champ pour distinguer
 // la qualification des barrages. On identifie donc les rencontres à élimination
 // par leur rôle, leur étape ou leur libellé, afin que le classement reste celui
 // du championnat qualificatif et ne soit jamais remis à zéro.
 const conquestMatch=m=>{
  const marker=[m.rotation_role,m.competition_type,m.format_stage,m.round_label].filter(Boolean).join(' ').toLowerCase();
  return /conqu[eê]te|play[ -]?in|barrage|demi[ -]?finale|finale/.test(marker);
 };
 const championshipMatches=conquestMode?matches.filter(m=>!conquestMatch(m)):matches;
 const conquestMatches=conquestMode?matches.filter(conquestMatch):[];
 const isFinished=m=>!!(m&&(m.finished_at||String(m.status)==='finished'));
 const matchState=m=>isFinished(m)?'Terminé':m&&(m.started_at||['started','live','in_progress'].includes(String(m.status)))?'En cours':'À jouer';
 const matchWinnerId=m=>{if(!isFinished(m))return null;const home=Number(m.home_score||0),away=Number(m.away_score||0);return home>away?m.home_team_id:away>home?m.away_team_id:(m.tie_break_winner_team_id||null)};
 const matchLoserId=m=>{const winnerId=matchWinnerId(m);if(!winnerId)return null;return String(winnerId)===String(m.home_team_id)?m.away_team_id:m.home_team_id};
 const teamResultClass=(m,teamId)=>{const winnerId=matchWinnerId(m),loserId=matchLoserId(m);return String(teamId)===String(winnerId)?' swe-match-winner':String(teamId)===String(loserId)?' swe-match-loser':''};
 const played=championshipMatches.filter(isFinished);
 const kingScoring=window.SWEKingScoring.create(tour,scheduled,{legacyTieBreak:false});
 const kingFormat=kingScoring.king,onKingPitch=kingScoring.onKing;
 const rows=teams.map(t=>({id:String(t.id),name:t.name,mj:0,v:0,n:0,d:0,bp:0,bc:0,roi:0,pts:0})),map=new Map(rows.map(r=>[r.id,r]));
 played.forEach(m=>{
  const h=map.get(String(m.home_team_id)),a=map.get(String(m.away_team_id));if(!h||!a)return;
  const hs=Number(m.home_score||0),as=Number(m.away_score||0),royal=kingFormat&&onKingPitch(m);
  const victoryPoints=kingScoring.victoryPoints(m),winnerId=kingScoring.winner(m);
  h.mj++;a.mj++;h.bp+=hs;h.bc+=as;a.bp+=as;a.bc+=hs;
  if(winnerId!=null&&String(winnerId)===String(m.home_team_id)){h.v++;a.d++;h.pts+=victoryPoints;if(royal)h.roi++}
  else if(winnerId!=null&&String(winnerId)===String(m.away_team_id)){a.v++;h.d++;a.pts+=victoryPoints;if(royal)a.roi++}
  else{h.n++;a.n++;h.pts++;a.pts++}
 });
 rows.sort((a,b)=>b.pts-a.pts||(b.bp-b.bc)-(a.bp-a.bc)||b.bp-a.bp||a.name.localeCompare(b.name));
 const titles=$('#liveTournamentTitles');
 const titleHeading=$('#liveTournamentHeading');
 if(titleHeading)titleHeading.textContent=interrupted?'Aucun vainqueur':tournamentFinished?'🏆 Palmarès du tournoi':'📊 Situation provisoire';
 if(titles&&interrupted){
  titles.classList.remove('swe-conquest-showcase');
  titles.innerHTML='<div class="live-interruption"><strong>'+matches.length+' matchs joués sur '+scheduled.length+'</strong><p>Le tournoi a été interrompu avant la fin du championnat. Aucun titre ne sera attribué. Seuls les matchs terminés comptent dans les statistiques.</p></div>';
 }else if(titles){
  const kingStats=new Map();
  matches.filter(m=>kingFormat&&onKingPitch(m)&&isFinished(m)).forEach(m=>{
   const winnerId=kingScoring.winner(m),victoryPoints=kingScoring.victoryPoints(m);
   const add=(teamId,scored,conceded)=>{const team=teamMap.get(String(teamId));if(!team)return;const id=String(teamId),r=kingStats.get(id)||{name:team.name,played:0,wins:0,draws:0,points:0,gf:0,ga:0};const won=winnerId!=null&&String(winnerId)===id,draw=winnerId==null;r.played++;r.wins+=won?1:0;r.draws+=draw?1:0;r.points+=won?victoryPoints:draw?1:0;r.gf+=Number(scored||0);r.ga+=Number(conceded||0);kingStats.set(id,r)};
   add(m.home_team_id,m.home_score,m.away_score);add(m.away_team_id,m.away_score,m.home_score);
  });
  const finalMatch=conquestMatches.find(m=>/^(?:Conquête\s*[·•:\-–—]\s*)?Finale\s*$/i.test(String(m.round_label||'').trim()))||null;
  const finalWinner=finalMatch?teamMap.get(String(matchWinnerId(finalMatch)||'')):null;
  const qualificationOnly=conquestMode&&String(tour.rotation_state?.completion_reason||'')==='qualification_only';
  const qualificationWinner=qualificationOnly?teamMap.get(String(tour.rotation_state?.champion_team_id||'')):null;
  const winner=conquestMode?(qualificationWinner||finalWinner):rows[0];
   // Une équipe ne devient championne qu’à la clôture officielle. Pas de leader avant le premier résultat.
   const leader=tournamentFinished?null:(conquestMode&&finalWinner?rows.find(r=>r.id===String(finalWinner.id))||null:played.length?rows[0]:null);
  const king=[...kingStats.values()].sort((a,b)=>b.points-a.points||(b.gf-b.ga)-(a.gf-a.ga)||b.gf-a.gf||a.name.localeCompare(b.name,'fr'))[0];
  const finalScore=finalMatch?Number(finalMatch.home_score||0)+' — '+Number(finalMatch.away_score||0):'—';
  const conquerors=winner?teamPlayers.filter(tp=>String(tp.team_id)===String(winner.id)).map(tp=>players.get(String(tp.player_id))?.name).filter(Boolean):[];
  const conquerorChips=conquerors.length?conquerors.map(name=>'<span>✦ '+esc(name)+'</span>').join(''):'<span>Les Conquérants seront révélés après la finale.</span>';
  const conquestTrophy='<span class="swe-conquest-trophy" aria-hidden="true"><i>✦</i><b>🏆</b><i>✦</i></span>';
  const provisionalCard=leader?'<div class="live-title"><small>📊 LEADER PROVISOIRE</small><div class="swe-award-name"><span class="swe-award-emblem" aria-hidden="true">📊</span><b>'+esc(leader.name)+'</b></div><div class="king-match-count"><strong>'+leader.v+'</strong><span>victoire'+(leader.v>1?'s':'')+' à ce stade</span></div><span>'+leader.pts+' pts · '+leader.v+' victoire'+(leader.v>1?'s':'')+' · '+leader.n+' nul'+(leader.n>1?'s':'')+'</span></div>':'<p class="muted">Le leader provisoire apparaîtra après le premier résultat.</p>';
   const winnerCard=!tournamentFinished?provisionalCard:conquestMode
    ?(winner?'<div class="live-title swe-conquest-champion"><small>'+ (qualificationOnly?'🏁 TOURNOI ARRÊTÉ APRÈS LE CHAMPIONNAT':'⚔️ LA COURONNE DE CONQUÊTE') +'</small><div class="swe-conquest-hero">'+conquestTrophy+'<div><span class="swe-conquest-kicker">'+(qualificationOnly?'VAINQUEURS DU CHAMPIONNAT':'ÉQUIPE CHAMPIONNE')+'</span><b>'+esc(winner.name)+'</b><p>'+ (qualificationOnly?'La phase Conquête n’a pas eu lieu : le classement qualificatif désigne les vainqueurs.':'Ils ont conquis le terrain, match après match.') +'</p></div></div><div class="swe-conquest-final-score"><span>'+ (qualificationOnly?'CHAMPIONNAT':'FINALE') +'</span><strong>'+ (qualificationOnly?(rows.find(r=>String(r.id)===String(winner.id))?.pts||0)+' PTS':finalScore) +'</strong><em>'+ (qualificationOnly?'Classement final':'Victoire décisive') +'</em></div><div class="swe-conqueror-list"><span>LES CONQUÉRANTS</span><div>'+conquerorChips+'</div></div></div>'
      :'<div class="live-title swe-conquest-champion swe-conquest-pending"><small>⚔️ LA COURONNE DE CONQUÊTE</small><div class="swe-conquest-hero">'+conquestTrophy+'<div><span class="swe-conquest-kicker">FINALE À JOUER</span><b>'+esc(finalMatch?(teamMap.get(String(finalMatch.home_team_id))?.name||'?')+' — '+(teamMap.get(String(finalMatch.away_team_id))?.name||'?'):'En attente de la finale')+'</b><p>La couronne attend ses conquérants.</p></div></div><div class="swe-conquest-final-score"><span>FINALE</span><strong>'+finalScore+'</strong><em>'+(finalMatch?matchState(finalMatch):'Tableau en préparation')+'</em></div><div class="swe-conqueror-list"><span>LES CONQUÉRANTS</span><div>'+conquerorChips+'</div></div></div>')
    :(winner?'<div class="live-title"><small>🏆 VAINQUEUR DU TOURNOI</small><div class="swe-award-name"><span class="swe-award-emblem" aria-hidden="true">🏆</span><b>'+esc(winner.name)+'</b></div><div class="king-match-count"><strong>'+winner.v+'</strong><span>victoire'+(winner.v>1?'s':'')+' pendant le tournoi</span></div><span>'+winner.pts+' pts · '+winner.v+' victoire'+(winner.v>1?'s':'')+' · '+winner.n+' nul'+(winner.n>1?'s':'')+'</span></div>':'');
  const conquestCard=conquestMode?'<div class="live-title swe-conquest-bracket-card"><div class="swe-conquest-bracket-head"><small>⚔️ PARCOURS DE CONQUÊTE</small><b>Tableau des rencontres</b><span>Les rencontres jusqu’à la couronne</span></div><table class="live-table swe-conquest-table"><thead><tr><th>Tour</th><th>Rencontre</th><th>Score</th></tr></thead><tbody>'+conquestMatches.map(m=>'<tr><td><span class="swe-conquest-stage">'+esc(String(m.round_label||'Conquête').replace(/^Conquête\\s*·\\s*/,''))+'</span></td><td><b><span class="swe-bracket-team'+teamResultClass(m,m.home_team_id)+'">'+esc(teamMap.get(String(m.home_team_id))?.name||'?')+'</span> <i>vs</i> <span class="swe-bracket-team'+teamResultClass(m,m.away_team_id)+'">'+esc(teamMap.get(String(m.away_team_id))?.name||'?')+'</span></b><br><small>'+matchState(m)+'</small></td><td><strong>'+Number(m.home_score||0)+'<em>—</em>'+Number(m.away_score||0)+'</strong></td></tr>').join('')+'</tbody></table></div>':'';
  const kingCard=!conquestMode&&king?'<div class="live-title king"><small>'+ (kingScoring.crown?'👑 MEILLEUR BILAN À CARREFOUR':tournamentFinished?'👑 ROI DU TERRAIN · CARREFOUR':'👑 ROI PROVISOIRE · CARREFOUR') +'</small><div class="swe-award-name"><span class="swe-award-emblem" aria-hidden="true">👑</span><b>'+esc(king.name)+'</b></div><div class="king-match-count"><strong>'+king.played+'</strong><span>match'+(king.played>1?'s':'')+' disputé'+(king.played>1?'s':'')+' sur les Terres du Roi</span></div><span>'+king.points+' pt'+(king.points>1?'s':'')+' · '+king.wins+' victoire'+(king.wins>1?'s':'')+(king.draws?' · '+king.draws+' nul'+(king.draws>1?'s':''):'')+'</span></div>':'';
  titles.classList.toggle('swe-conquest-showcase',conquestMode);
  titles.innerHTML=winnerCard+conquestCard+kingCard;
 }
 const rankingTitle=$('#liveRankingTitle');if(rankingTitle)rankingTitle.textContent=interrupted?'📊 Classement partiel':conquestMode?'📊 Classement du championnat qualificatif':'📊 Classement du tournoi';
 $('#liveRanking').innerHTML=rows.length?
  '<button type="button" class="live-ranking-toggle" aria-pressed="'+rankingDetailed+'">'+(rankingDetailed?'Classement compact':'Colonnes détaillées')+'</button><table class="live-table live-ranking-table'+(rankingDetailed?' is-detailed':'')+'" style="min-width:760px"><thead><tr><th>#</th><th>Équipe</th><th>MJ</th><th>V</th><th>N</th><th>D</th><th title="Buts marqués">BP</th><th title="Buts encaissés">BC</th><th>Diff</th>'+(kingFormat?'<th title="Victoires sur Carrefour, les Terres du Roi">👑 Roi</th>':'')+'<th>Pts</th></tr></thead><tbody>'+
  rows.map((r,i)=>'<tr><td>'+(!interrupted&&tournamentFinished&&i===0?'👑':i+1)+'</td><td>'+rankingTeamLabel(teamMap.get(String(r.id)),r.name)+'</td><td>'+r.mj+'</td><td>'+r.v+'</td><td>'+r.n+'</td><td>'+r.d+'</td><td>'+r.bp+'</td><td>'+r.bc+'</td><td>'+((r.bp-r.bc)>=0?'+':'')+(r.bp-r.bc)+'</td>'+(kingFormat?'<td><b>'+r.roi+'</b></td>':'')+'<td><b>'+r.pts+'</b></td></tr>').join('')+'</tbody></table>'+
  '<p class="muted" style="font-size:12px;margin-top:8px">BP : buts marqués · BC : buts encaissés'+(kingFormat?' · 👑 Roi : victoires à Carrefour. '+kingScoring.legend:'')+' Départage : points, différence de buts, puis buts marqués.</p>'
  :'<p class="muted">Classement indisponible.</p>';
 const individual=new Map();goals.forEach(g=>{const scorerId=String(g.scorer_player_id||'');if(scorerId&&!g.is_own_goal&&players.has(scorerId)){if(!individual.has(scorerId))individual.set(scorerId,{name:players.get(scorerId).name,g:0,a:0});individual.get(scorerId).g++}const assisterId=String(g.assister_player_id||'');if(assisterId&&players.has(assisterId)){if(!individual.has(assisterId))individual.set(assisterId,{name:players.get(assisterId).name,g:0,a:0});individual.get(assisterId).a++}});
 const playerStats=[...individual.values()];const scorers=competitionRanks(playerStats.filter(x=>x.g>0).sort((a,b)=>b.g-a.g||a.name.localeCompare(b.name,'fr')),'g');const assists=competitionRanks(playerStats.filter(x=>x.a>0).sort((a,b)=>b.a-a.a||a.name.localeCompare(b.name,'fr')),'a');$('#liveScorers').innerHTML=statRows(scorers,'g','but');$('#liveAssists').innerHTML=statRows(assists,'a','passe');
 const mvpPanel=$('#liveMvpPanel');
  const awardOpen=[...mvpPanel?.querySelectorAll('details')||[]].map(d=>d.open);
  const ratingInput={tournament:tour,matches,goals,assignments:data.match_player_assignments||[],players:data.players||[],teams};
  const matchRatings=new Map();
  if(!data.is_test&&data.mvp_enabled===true&&window.SWETournamentMVP?.matchRatings){
   for(const row of window.SWETournamentMVP.matchRatings(ratingInput)){if(!matchRatings.has(row.matchId))matchRatings.set(row.matchId,[]);matchRatings.get(row.matchId).push(row);}
  }
 if(mvpPanel){
  const showMvp=!data.is_test&&data.mvp_enabled===true&&!!window.SWETournamentMVP;
  mvpPanel.classList.toggle('hidden',!showMvp);
  mvpPanel.innerHTML=showMvp?window.SWETournamentMVP.render(ratingInput):'';
   mvpPanel.querySelectorAll('details').forEach((d,i)=>{if(awardOpen[i])d.open=true});
 }
 document.body.classList.toggle('live-king-mode',kingFormat&&!data.is_test);
  const openSheets=new Set([...document.querySelectorAll('details.live-match-sheet[open]')].map(d=>d.dataset.matchId));
  const roundModel=kingFormat&&window.SWELiveKingRounds?window.SWELiveKingRounds.create(tour,teams,matches,kingScoring):null;
  const roundByMatch=new Map((roundModel?.rounds||[]).flatMap(r=>r.matches.map(m=>[String(m.id),r])));
  const restStatus=roundModel?'':kingRestStatus(tour,teams,matches,tournamentFinished);
  $('#liveMatches').innerHTML=restStatus+(matches.length?(()=>{
    const stateKey=m=>isFinished(m)?'finished':matchState(m)==='En cours'?'live':'scheduled';
    const matchCards=new Map(matches.map(m=>{
      const h=teamMap.get(String(m.home_team_id)),a=teamMap.get(String(m.away_team_id)),finished=isFinished(m),status=stateKey(m);
      const hs=Number(m.home_score||0),as=Number(m.away_score||0),st=matchState(m);
      const tieWinner=finished&&hs===as?m.tie_break_winner_team_id:null;
      const roundOne=kingScoring.isOpening(m);
      const royalDraw=kingFormat&&!kingScoring.crown&&onKingPitch(m)&&!roundOne;
      const winner=finished?(kingFormat?kingScoring.winner(m):matchWinnerId(m)):null;
      const round=roundByMatch.get(String(m.id)),royal=kingFormat&&onKingPitch(m),royalHolder=royal&&round?(finished?round.holderAfter:round.holderBefore):null;
      const isKingSide=teamId=>royalHolder!=null&&String(royalHolder)===String(teamId);
      const teamLabel=(team,teamId)=>{
        const won=winner!=null&&String(winner)===String(teamId),lost=winner!=null&&!won,crowned=isKingSide(teamId);
        const result=won?(crowned?'👑 Roi · Vainqueur':'✓ Vainqueur'):lost?'Perdant':crowned?(finished?'👑 Roi conservé':'👑 Roi en titre'):'';
        return '<span class="live-match-side'+(won?' is-winner':lost?' is-loser':'')+(crowned?' is-king':'')+'"><span class="live-side-name"><span class="live-color-dot" style="--team-color:'+esc(/^#[0-9a-f]{6}$/i.test(teamColor(team))?teamColor(team):'#64748b')+'"></span><strong>'+esc(team?.name||'?')+'</strong></span>'+(result?'<small>'+esc(result)+'</small>':'')+'</span>';
      };
      const matchGoals=goalsByMatch.get(String(m.id))||[];
      const recordedEvents=matchGoals.map(g=>{const scorer=players.get(String(g.scorer_player_id||''));const assister=players.get(String(g.assister_player_id||''));const gt=teamMap.get(String(g.team_id||''));return '<div class="live-match-event">⚽ <b>'+esc(scorer?.name||'Buteur')+'</b>'+(g.is_own_goal?' <span>• CSC</span>':'')+(assister?' <span>← passe de <b>'+esc(assister.name)+'</b></span>':'')+(gt?' <span>• '+esc(gt.name)+'</span>':'')+'</div>'}).join('');
      const unattributed=finished?[[m.home_team_id,hs],[m.away_team_id,as]].map(([teamId,total])=>{const missing=Math.max(0,total-matchGoals.filter(g=>String(g.team_id)===String(teamId)).length);return missing?'<div class="live-match-event muted">⚽ '+missing+' but'+(missing>1?'s':'')+' non attribué'+(missing>1?'s':'')+' · '+esc(teamMap.get(String(teamId))?.name||'Équipe')+'</div>':''}).join(''):'';
      const events=recordedEvents+unattributed;
      const rows=matchRatings.get(String(m.id))||[],canRate=!data.is_test&&data.mvp_enabled===true,showNotes=canRate&&(finished||rows.length>0);
      const keeperHtml=canRate?(window.SWERatingV2?.cleanSheetHtml(m,data.match_player_assignments||[],data.players||[],teams)||''):'';
      const sheet=showNotes||events||keeperHtml?'<details class="live-match-sheet" data-match-id="'+esc(m.id)+'"'+(openSheets.has(String(m.id))?' open':'')+'><summary><span>'+(showNotes?'Notes des joueurs':'Buteurs et passeurs')+'</span><span class="live-sheet-action">'+(showNotes&&rows.length?rows.length+' joueurs · ':'')+'<span class="live-sheet-see">Voir la feuille</span><span class="live-sheet-hide">Masquer</span> <span class="live-sheet-chevron" aria-hidden="true">⌄</span></span></summary><div class="live-sheet-body">'+(showNotes?matchRatingsHtml(m,rows,teamMap):'')+(keeperHtml?'<div class="live-sheet-keepers">'+keeperHtml+'</div>':'')+(events?'<div class="live-match-events"><h4>Buteurs & passes décisives</h4>'+events+'</div>':'')+'</div></details>':'';
      const score=status==='scheduled'?'–':hs+' : '+as;
      const penalty=tieWinner?'<div class="live-penalty'+(royalDraw&&round&&round.holderAfter!=null&&String(round.holderAfter)===String(tieWinner)?' is-royal-retention':'')+'">'+(royalDraw?'👑 '+esc(teamMap.get(String(tieWinner))?.name||'Le Roi')+' conserve Carrefour':(kingFormat&&onKingPitch(m)&&roundOne?'TAB (3 tireurs) · ':kingFormat&&!onKingPitch(m)?'Départage de rotation · ':'Départage · ')+esc(teamMap.get(String(tieWinner))?.name||'Équipe'))+'</div>':'';
      const pitch=String(m.pitch||''),pitchClass=royal||/carrefour/i.test(pitch)?'royal':/mercedes/i.test(pitch)?'middle':'lower';
      const role=roundModel?.rolesByMatch.get(String(m.id)),roleLabels={king:['👑','Terres du Roi'],middle:['⚔️','Conquérants'],stream:['🛡️','Terres des Bannis']};
      const pitchHeader='<div class="live-match-pitch '+pitchClass+'">'+(round&&roleLabels[role]?'<small><span class="live-pitch-icon">'+roleLabels[role][0]+'</span> <span class="live-pitch-role">'+roleLabels[role][1]+'</span></small>':pitchClass==='royal'?'👑 ':pitchClass==='middle'?'⚔️ ':'')+'<strong>'+esc(pitch||'Terrain à définir')+'</strong></div>';
      const points=round&&winner!=null?'<span class="live-winner-points">+'+kingScoring.victoryPoints(m)+' pts</span>':'';
      const pointsDecision=winner!=null?kingScoring.pointDecision?.(m):null;
      const pointsNote=pointsDecision?'<div class="live-draw-label">'+esc(pointsDecision.reason||'Bonus exceptionnel validé par l’organisateur')+'</div>':'';
      const draw=round&&finished&&winner==null?'<div class="live-draw-label">Match nul · 1 pt chacun</div>':'';
      return [String(m.id),'<article class="live-match'+(round&&royal?' is-royal':'')+'" data-match-status="'+status+'">'+(round?pitchHeader:'')+'<div class="live-match-top"><div class="muted">Match '+Number(m.match_order||0)+(!round&&m.round_label?' · '+esc(m.round_label):'')+'</div><span class="live-match-status '+status+'">'+esc(st)+'</span></div>'+(!round?pitchHeader:'')+'<div class="live-match-teams">'+teamLabel(h,m.home_team_id)+(round?'<span class="live-score-block"><span class="live-score">'+score+'</span>'+points+'</span>':'<span class="live-score">'+score+'</span>')+teamLabel(a,m.away_team_id)+'</div>'+draw+penalty+pointsNote+sheet+'</article>'];
    }));
    if(roundModel&&roundModel.rounds.length){
      const rounds=roundModel.rounds,holder=teamMap.get(String(roundModel.holder||''));
      const kingBanner='<div class="live-reigning"><span class="live-reigning-icon" aria-hidden="true">👑</span><div><small>'+ (tournamentFinished?'Dernier Roi de Carrefour':'Roi en titre · Carrefour')+'</small><strong>'+esc(holder?.name||'Couronne à conquérir')+'</strong></div>'+(!holder?'<span class="live-reigning-note">'+(kingScoring.crown?'Couronne vacante':'En attente du premier résultat')+'</span>':'')+'</div>';
      const counts=roundModel.counts;
      if(!counts[liveFilter])liveFilter='all';
      const controls='<div class="live-match-filters live-king-filters" aria-label="Filtrer les matchs (tours complets affichés)">'+[['all','Tous'],['live','En cours'],['finished','Terminés'],['scheduled','À jouer']].map(([id,label])=>'<button type="button" data-live-filter="'+id+'" aria-pressed="'+(liveFilter===id)+'" title="'+(id==='all'?'Tous les matchs':label+' · tours complets')+'">'+label+(id==='all'?'<span class="live-filter-full"> les matchs</span>':'')+' <b>'+counts[id]+'</b></button>').join('')+'</div>';
      const labels={king:['👑 Terres du Roi','Carrefour'],middle:['⚔️ Conquérants','Mercedes'],stream:['🛡️ Terres des Bannis',roundModel.expected===3?'Boulogne':'Mercedes']};
      const roundsHtml=rounds.map((r,i)=>{
        const roundKing=teamMap.get(String((r.kingDecided?r.holderAfter:r.holderBefore)||''));
        const badge=r.status==='finished'?'Terminé':r.status==='live'?'En cours':'À jouer';
        const royalNote=kingScoring.crown&&r.kingMatch&&isFinished(r.kingMatch)&&Number(r.kingMatch.home_score)===Number(r.kingMatch.away_score)?'<div class="live-round-king">👑 Couronne vacante · les deux équipes descendent</div>':roundKing?'<div class="live-round-king">👑 <span>'+ (r.kingDecided?'Roi du tour':'Roi en titre')+' : <b>'+esc(roundKing.name)+'</b></span></div>':'';
        const rest=(r.rest?'<div class="live-round-rest">🪑 Au repos : <b>'+esc(teamMap.get(String(r.rest))?.name||'Équipe')+'</b></div>':'')+(!tournamentFinished&&i===0&&tour.rotation_state?.stop_after_round&&r.status==='finished'?'<div class="live-round-rest">⏸️ Rotation en pause</div>':'');
        const cards=r.slots.map(slot=>slot.match?matchCards.get(String(slot.match.id)):'<article class="live-match live-match-placeholder'+(slot.role==='king'?' is-royal':'')+'"><div class="live-match-pitch"><small>'+labels[slot.role][0]+'</small><strong>'+esc(roundModel.pitchNames.get(slot.role)||labels[slot.role][1])+'</strong></div><p>'+(tournamentFinished?'Match non disputé':'Match à préparer')+'</p></article>').join('');
        return '<section class="live-king-round'+(i===0?' is-latest':'')+'" data-king-round="'+r.number+'" data-round-status="'+r.status+'" data-count-live="'+r.counts.live+'" data-count-finished="'+r.counts.finished+'" data-count-scheduled="'+r.counts.scheduled+'"><header class="live-round-head"><div class="live-round-title"><h3>Tour '+r.number+'</h3><span class="live-match-status '+r.status+'">'+badge+'</span></div><span class="live-round-count"><b>'+r.completed+' / '+r.expected+'</b> matchs terminés</span><div class="live-round-progress" aria-hidden="true"><span style="width:'+Math.round(r.completed/r.expected*100)+'%"></span></div></header>'+(royalNote||rest?'<div class="live-round-info">'+royalNote+rest+'</div>':'')+'<div class="live-match-list live-round-grid" style="--round-columns:'+r.expected+'">'+cards+'</div></section>';
      }).join('');
      const custom=roundModel.custom.length?'<section class="live-match-group live-custom-matches"><h3>Matchs personnalisés</h3><div class="live-match-list">'+roundModel.custom.map(m=>matchCards.get(String(m.id))).join('')+'</div></section>':'';
      const coverage=kingScoring.crown?'<p class="live-king-rest"><strong>Passage à Carrefour : '+new Set(matches.filter(m=>isFinished(m)&&onKingPitch(m)).flatMap(m=>[String(m.home_team_id),String(m.away_team_id)])).size+' / '+teams.length+' équipes</strong></p>':'';
      return kingBanner+coverage+controls+roundsHtml+custom;
    }
    const counts={all:matches.length,live:matches.filter(m=>stateKey(m)==='live').length,finished:matches.filter(isFinished).length,scheduled:matches.filter(m=>stateKey(m)==='scheduled').length};
    const filters=[['all','Tous'],['live','En cours'],['finished','Terminés'],['scheduled','À jouer']];
    if(!counts[liveFilter])liveFilter='all';
    const controls='<div class="live-match-filters" aria-label="Filtrer les matchs">'+filters.map(([id,label])=>'<button type="button" data-live-filter="'+id+'" aria-pressed="'+(liveFilter===id)+'">'+label+' <b>'+counts[id]+'</b></button>').join('')+'</div>';
    const groups=[['live','En cours'],['scheduled','À jouer'],['finished','Résultats']];
    const cards=groups.map(([id,label])=>{const list=matches.filter(m=>stateKey(m)===id);if(!list.length)return '';if(id==='finished')list.reverse();return '<section class="live-match-group" data-match-group="'+id+'"><h3>'+label+' <span>'+list.length+'</span></h3><div class="live-match-list">'+list.map(m=>matchCards.get(String(m.id))).join('')+'</div></section>'}).join('');
    return controls+cards;
  })():'<p class="muted">Les matchs ne sont pas encore créés.</p>');
  applyMatchFilter();
  if(!data.is_test){
   $('#liveNav').classList.remove('hidden');
   const total=matches.length,done=matches.filter(isFinished).length,ongoing=matches.filter(m=>matchState(m)==='En cours').length;
   $('#liveTitle').textContent=(tour.name||'Tournoi SWÉ')+(tour.tournament_date?' • '+tour.tournament_date.split('-').reverse().join('/'):'');
   let overview=$('#liveOverview');if(!overview){overview=document.createElement('div');overview.id='liveOverview';overview.className='live-overview';$('.live-hero').append(overview);}
   overview.innerHTML='<span><b>'+teams.length+'</b> équipes</span><span><b>'+done+' / '+total+'</b> matchs terminés</span><span><b>'+ongoing+'</b> en cours</span>';
   if(!liveView)liveView=tournamentFinished?'awards':'matches';
  }
 const now=new Date();$('#liveUpdated').textContent='Actualisé '+now.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});setStatus(navigator.onLine?(interrupted?'Résultats partiels':tournamentFinished?'Tournoi terminé • résultats actualisés':(publicCheckInterval===120000?'Inscriptions • vérification toutes les 2 min':'Live connecté • mise à jour toutes les 30 s')):'Hors connexion • dernier état affiché',navigator.onLine);
 window.SWE_FAST_LIVE?.(tour,teams,sb,players,teamPlayers);
  if(!data.is_test)setLiveView(liveView);
}
function showTestLogin(){
 setStatus('Connexion requise pour le match test',false);
 if(document.getElementById('testLiveLogin'))return;
 const form=document.createElement('form');form.id='testLiveLogin';form.className='card';
 form.innerHTML='<h2>Connexion au match test</h2><p>Utilise le Super Admin ou un compte SWÉ autorisé pour ce test.</p><label>Email<input name="email" type="email" autocomplete="email" required></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><button type="submit" class="primary">Se connecter</button><p class="muted" id="testLoginError"></p>';
 document.querySelector('.live-hero').insertAdjacentElement('afterend',form);
 form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button');b.disabled=true;const {error}=await sb.auth.signInWithPassword({email:form.elements.email.value.trim(),password:form.elements.password.value});form.elements.password.value='';b.disabled=false;if(error){document.getElementById('testLoginError').textContent=error.message;return}form.remove();sync()};
}
async function sync(){
 if(busy||testActionBusy)return;
 busy=true;
 lastSyncAt=Date.now();
 const revision=testRevision;
 try{
   let data;
   if(testMatchId){
     const {data:session}=await sb.auth.getSession();
     if(!session.session){showTestLogin();return}
     const result=await sb.rpc('get_test_match_snapshot',{p_match_id:testMatchId});
     if(revision!==testRevision)return;
     if(result.error)throw result.error;
     data=result.data;
     tournamentId=data.tournament_id;
     document.getElementById('testLiveLogin')?.remove();
     const key=JSON.stringify([data.tournaments,data.matches,data.goals,data.players,data.teams,data.team_players,data.tournament_players,data.match_player_assignments,data.can_edit]);
     if(key!==lastSnapshotKey){render(data);await updateTestModule(data);lastSnapshotKey=key;}
     else markChecked();
   }else{
     await resolve();
     if(!token||!tournamentId)throw new Error('Paramètres du lien Live incomplets.');
     const result=await sb.rpc('get_public_live_tournament_v1',{p_token:token,p_tournament_id:tournamentId,p_revision:publicRevision});
     if(result.error)throw result.error;
     document.querySelector('.live-shell').toggleAttribute('data-unavailable',!result.data);
     if(!result.data){
       publicRevision=null;
       $('#liveTitle').textContent='Tournoi indisponible';
       throw new Error('Ce tournoi est introuvable ou son lien a été désactivé.');
     }
     if(result.data.snapshot){
       render(result.data.snapshot);
       publicRevision=result.data.revision;
     }else markChecked();
   }
   if(!window.swePageViewContext){
     window.swePageViewContext={page:testMatchId?'test_live':'live',token:testMatchId?null:token,id:testMatchId?null:tournamentId};
     document.dispatchEvent(new Event('swe:page-view'));
   }
   retryDelay=0;
   $('#liveError').classList.add('hidden');
 }catch(e){
   if(testMatchId){testCanEdit=false;window.SWE_RENDER_MATCHES_4302?.(false);if($('#testMatchModule'))testControls()}
   else retryDelay=Math.min(300000,Math.max(30000,retryDelay*2));
   $('#liveError').textContent=e.message||'Impossible de charger le tournoi.';
   $('#liveError').classList.remove('hidden');
   setStatus(navigator.onLine?'Synchronisation impossible':'Hors connexion',false);
 }finally{busy=false}
}
function markChecked(){
 window.SWE_FAST_LIVE_REFRESH?.();
 $('#liveUpdated').textContent='Vérifié '+new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
 setStatus(interrupted?'Résultats partiels':tournamentFinished?'Tournoi terminé • résultats à jour':'Live connecté • à jour',true);
}
document.addEventListener('click',e=>{
 const tab=e.target.closest?.('[data-live-tab]');if(tab){setLiveView(tab.dataset.liveTab);return;}
 const rankingToggle=e.target.closest?.('.live-ranking-toggle');if(rankingToggle){rankingDetailed=!rankingDetailed;rankingToggle.setAttribute('aria-pressed',String(rankingDetailed));rankingToggle.textContent=rankingDetailed?'Classement compact':'Colonnes détaillées';$('.live-ranking-table')?.classList.toggle('is-detailed',rankingDetailed);return;}
 const filter=e.target.closest?.('[data-live-filter]');if(filter){liveFilter=filter.dataset.liveFilter;applyMatchFilter();return;}
});
function checkWhenDue(){
 if(document.visibilityState!=='visible'||!navigator.onLine)return;
 const interval=testMatchId?5000:Math.max(publicCheckInterval,retryDelay);
 if(!lastSyncAt||Date.now()-lastSyncAt>=interval)sync();
}
sb.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){++seasonRequest;liveSeasonData=null;if(liveView==='season'){loadedSeasonId=null;seasonAccountCTA();}}else if(event==='SIGNED_IN'&&liveView==='season'){setTimeout(()=>loadLiveSeason(),0);}});
window.addEventListener('online',checkWhenDue);
window.addEventListener('offline',()=>setStatus('Hors connexion • dernier état affiché',false));
document.addEventListener('visibilitychange',checkWhenDue);
checkWhenDue();
timer=setInterval(()=>{
 if(!tournamentFinished||testMatchId)checkWhenDue();
},testMatchId?5000:30000);
})();
