(()=>{
'use strict';
if(window.__SWE_MATCH_ENGINE_4302)return;
window.__SWE_MATCH_ENGINE_4302=true;

const E=id=>document.getElementById(id);
const safe=s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
let hydrating=false;
const selectedMatchByTournament=new Map();
const selectedFinishedMatchByTournament=new Map();
const knownMatchCount=new Map();
// The test view supplies data and actions; the match cards keep the same renderer.
const context=window.SWE_MATCH_CONTEXT||null;
const state=context?context.state:S;
const notify=message=>{if(context)context.notify(message);else if(typeof toast==='function')toast(message)};

function shirt(team){
 const raw=typeof sweTeamColor==='function'?sweTeamColor(team):team?.color;
 const color=/^#[0-9a-f]{6}$/i.test(raw)?raw:'#64748b';
 const label=typeof sweTeamColorLabel==='function'?sweTeamColorLabel(team):color;
 return '<svg class="match-shirt" role="img" aria-label="Maillot '+safe(label)+'" viewBox="0 0 24 24" width="21" height="21"><path d="M8 3Q12 10 16 3L22 6L20 12L17 11V21H7V11L4 12L2 6Z" fill="'+color+'" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round"/><path d="M8 3Q12 10 16 3L22 6L20 12L17 11V21H7V11L4 12L2 6Z" fill="'+color+'" stroke="#111827" stroke-opacity=".46" stroke-linejoin="round"/></svg>';
}
function fixtureTeams(home,away){
 return '<span class="fixture-team">'+shirt(home)+safe(home?.name||'Équipe 1')+'</span> vs <span class="fixture-team">'+shirt(away)+safe(away?.name||'Équipe 2')+'</span>';
}
function teamById(id){return (state.teams||[]).find(t=>String(t.id)===String(id))||null}
function playerById(id){return (state.players||[]).find(p=>String(p.id)===String(id))||null}
function sameRoster(left,right){
  const a=[...new Set((left||[]).map(String))].sort(),b=[...new Set((right||[]).map(String))].sort();
  return a.length===b.length&&a.every((id,index)=>id===b[index]);
}
function playersForTeam(teamId,matchId=null){
  const targetMatchId=matchId||state.matches[0]?.id;
  const match=(state.matches||[]).find(row=>String(row.id)===String(targetMatchId));
  const assignments=context?(state.matchAssignments||[]).filter(a=>String(a.match_id)===String(targetMatchId)):[];
  const official=(state.teamPlayers||[]).filter(tp=>String(tp.team_id)===String(teamId)).map(tp=>tp.player_id);
  const scheduledQualification=!!match&&match.competition_type==='championship_qualification'&&match.format_stage==='qualification'&&match.status==='scheduled';
  const assignmentsMatchOfficial=scheduledQualification&&[match.home_team_id,match.away_team_id].every(sideId=>sameRoster(
    assignments.filter(a=>String(a.team_id)===String(sideId)).map(a=>a.player_id),
    (state.teamPlayers||[]).filter(tp=>String(tp.team_id)===String(sideId)).map(tp=>tp.player_id)
  ));
  const ids=scheduledQualification&&!assignmentsMatchOfficial?official:(assignments.length?assignments:official);
  return ids.map(playerById).filter(Boolean).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
}
function canEditScores(){if(context)return !!context.canEditScores();try{return typeof canEditCurrentMatches==='function'?!!canEditCurrentMatches():false}catch(_){return false}}
function adminUser(){if(context)return !!context.adminUser();try{return typeof isAdmin==='function'?!!isAdmin():false}catch(_){return false}}
function current(){if(context)return context.current();try{return typeof currentTour==='function'?currentTour():null}catch(_){return null}}
function scoreFieldForGoal(m,g){
  if(String(g.team_id)===String(m.home_team_id))return 'home_score';
  if(String(g.team_id)===String(m.away_team_id))return 'away_score';
  return null;
}
// Rebuild the current reign from finished King matches; no extra stored counter.
function kingReign(t,target,matches,pitches){
  if(t?.rotation_mode!=='king_of_pitch'||!target)return null;
  const kingPitch=(pitches||[]).find(p=>String(p.id)===String(t.king_pitch_id));
  const isKing=m=>{
    if(['king','middle','stream'].includes(m.rotation_role))return m.rotation_role==='king';
    if(t.rotation_state?.active?.king&&String(t.rotation_state.active.king)===String(m.id))return true;
    return !!kingPitch&&String(m.pitch||'').trim().toLowerCase()===String(kingPitch.name||'').trim().toLowerCase();
  };
  if(!isKing(target))return null;
  const rows=(matches||[]).filter(m=>String(m.tournament_id)===String(t.id)&&String(m.id)!==String(target.id)).concat(target)
    .filter(isKing).sort((a,b)=>Number(a.match_order||0)-Number(b.match_order||0)||String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id).localeCompare(String(b.id)));
  let holder=null,count=0;
  for(const m of rows){
    const home=String(m.home_team_id||''),away=String(m.away_team_id||'');
    const finished=String(m.status||'').toLowerCase()==='finished';
    if(String(m.id)===String(target.id)&&!finished){
      const saved=String(t.rotation_state?.king_holder_team_id||'');
      const savedIsCurrent=String(t.rotation_state?.active?.king||'')===String(m.id)&&[home,away].includes(saved);
      const currentHolder=savedIsCurrent?saved:[home,away].includes(holder)?holder:home;
      return {teamId:currentHolder,count:currentHolder===holder?count:0};
    }
    if(!finished)continue;
    const incumbent=[home,away].includes(holder)?holder:home;
    const hs=Number(m.home_score||0),as=Number(m.away_score||0);
    const winner=hs>as?home:as>hs?away:incumbent;
    count=winner===holder?count+1:1;holder=winner;
    if(String(m.id)===String(target.id))return {teamId:holder,count};
  }
  return null;
}
function decorateKingTeam(card,m){
  if(!card)return;
  card.querySelectorAll('.swe-king-reign').forEach(node=>node.remove());
  const t=(state.tournaments||[]).find(t=>String(t.id)===String(m.tournament_id))||current();
  const reign=kingReign(t,m,state.matches,state.sportsPitches);if(!reign)return;
  const names=card.querySelectorAll('.swe4300-team');
  const name=String(m.home_team_id)===reign.teamId?names[0]:String(m.away_team_id)===reign.teamId?names[1]:null;
  if(!name)return;
  const badge=document.createElement('span');badge.className='swe-king-reign';
  badge.title='Matchs terminés consécutifs sur le terrain du Roi. Le match en cours ne compte pas encore.';
  const crown=document.createElement('span');crown.className='swe-king-crown';crown.textContent='👑 Roi';
  const count=document.createElement('span');count.className='swe-king-count';count.textContent=reign.count+' match'+(reign.count===1?'':'s')+' enchaîné'+(reign.count===1?'':'s');
  badge.append(crown,count);name.appendChild(badge);
}

function syncCardScore(m){
  const card=document.querySelector('.swe4300-match[data-match-id="'+CSS.escape(String(m.id))+'"]');
  const score=card?.querySelector('.swe4300-result');
  if(score)score.textContent=Number(m.home_score||0)+' - '+Number(m.away_score||0);
  const inputs=card?.querySelectorAll('.swe4300-edit input');
  if(inputs?.length>=2){inputs[0].value=Number(m.home_score||0);inputs[1].value=Number(m.away_score||0)}
  decorateKingTeam(card,m);
}

function installCss(){
  if(E('sweMatchEngine4302Css'))return;
  const s=document.createElement('style');s.id='sweMatchEngine4302Css';s.textContent=`
  #matchesList .swe4300-match{background:#fff;border:1px solid #dfe7ef;border-radius:18px;padding:15px;margin:12px 0;box-shadow:0 5px 16px rgba(15,23,42,.06)}
  .swe4300-round-tabs{display:block!important;overflow:visible!important}
  .swe4300-round{margin:0 0 10px;padding:12px;border:1px solid #d5dce5;border-radius:12px;background:#f7f9fc}
  .match-shirt{vertical-align:middle;flex:none;margin-right:5px}.fixture-team{overflow-wrap:anywhere}.swe4300-pitch-tab .fixture-team{display:block;line-height:1.55}.swe4300-pitch-tab .fixture-pair{font-size:0}.swe4300-pitch-tab .fixture-team,.swe4300-pitch-tab .fixture-score{font-size:14px}
  .swe4300-round h3{margin:0 0 8px;font-size:16px;color:#16283c}
  .swe4300-round-games{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .swe4300-round-games .swe4300-pitch-tab{white-space:normal;text-align:left;width:100%}
  .swe4300-round-games .swe4300-round-pitch{display:block;margin-bottom:3px;font-size:.8rem;font-weight:600}
  @media(max-width:650px){.swe4300-round-games{grid-template-columns:1fr}}
  .swe4300-pitch-tabs{display:flex;gap:8px;overflow-x:auto;padding:4px 1px 8px;scrollbar-width:thin;-webkit-overflow-scrolling:touch}
  .swe4300-pitch-tab{flex:0 0 auto;min-height:42px;border:1px solid #bfd2e5;border-radius:12px;background:#f5f9fd;color:#17324d;font-weight:900;padding:9px 13px;white-space:nowrap}
  .swe4300-pitch-tab.active{background:linear-gradient(135deg,#1769e0,#10b7c9);border-color:transparent;color:#fff;box-shadow:0 5px 14px rgba(23,105,224,.23)}
  .swe4300-pitch-tab.completed{background:#dcfce7;border-color:#86efac;color:#14532d}
  .swe4300-pitch-tab.completed.active{background:#bbf7d0;border:2px solid #15803d;color:#14532d;box-shadow:0 0 0 2px #dcfce7}
  .swe4300-finished-tab{display:block;width:100%;min-height:44px;margin:2px 0 10px;border:1px solid #7c9bb8;border-radius:12px;background:#edf4fa;color:#17324d;font-weight:900;padding:10px 13px;text-align:left}
  .swe4300-finished-tab.active{background:linear-gradient(135deg,#475569,#0f172a);border-color:transparent;color:#fff}
  .swe4300-finished-picker{display:grid;gap:7px;margin:8px 0 12px}.swe4300-finished-choice{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:9px;align-items:center;width:100%;min-height:48px;padding:9px 11px;border:1px solid #c5d5e4;border-radius:12px;background:#f8fbfe;color:#17324d;text-align:left}.swe4300-finished-choice.active{border:2px solid #1769e0;background:#eaf3ff}.swe4300-finished-choice b{white-space:nowrap}.swe4300-finished-choice span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.swe4300-finished-choice em{font-style:normal;font-weight:950;white-space:nowrap;color:#0f4f9c}
  #matchesList .swe4300-match.finished{opacity:.58;background:#f3f4f6;order:99}
  .swe4300-top{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:12px;font-size:12px;font-weight:800;color:#64748b}
  .swe4300-score{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:10px;align-items:center}
  .swe4300-team{font-size:17px;font-weight:900}.swe4300-team.right{text-align:right}.swe4300-result{font-size:25px;font-weight:950;white-space:nowrap}
  .swe-king-reign{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px 7px;margin:5px 0 0 6px;vertical-align:middle;font-size:11px;line-height:1.4;font-weight:850;color:#714a00;background:#fff5ce;border:1px solid #e9c453;border-radius:10px;padding:4px 7px;max-width:100%;box-sizing:border-box}.swe-king-crown{white-space:nowrap}.swe-king-count{font-variant-numeric:tabular-nums}
  .swe4300-edit{display:grid;grid-template-columns:1fr 1fr auto;gap:8px;margin-top:12px}.swe4300-edit input{min-width:0;text-align:center;font-weight:900}
  .swe4301-goals{margin-top:14px;border-top:1px solid #e5e7eb;padding-top:12px}.swe4301-goals h4{margin:0 0 9px;font-size:14px}
  .swe4301-goal-form{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:8px}.swe4301-goal-form select{min-width:0}
  .swe4301-goal-history{margin-top:10px;display:grid;gap:6px}.swe4301-goal-line{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:7px 9px;border-radius:10px;background:#f8fafc;font-size:12px}.swe4301-goal-line span{flex:1 1 180px}.swe4301-assist-edit{display:flex;flex-wrap:wrap;gap:6px;width:100%}.swe4301-assist-edit select{min-width:0;flex:1}
  .swe4300-note{margin-top:9px;font-size:11px;color:#64748b}.swe4300-finished{font-size:11px;font-weight:900;color:#475569}
  @media(max-width:650px){.swe4300-match{padding:13px}.swe4300-team{font-size:15px}.swe4300-result{font-size:22px}.swe4300-edit{grid-template-columns:1fr 1fr}.swe4300-edit button{grid-column:1/-1;min-height:44px}.swe4301-goal-form{grid-template-columns:1fr}.swe4301-goal-form button{min-height:44px}}
  `;document.head.appendChild(s);
}

async function hydrate(tid){
  if(context)return context.refresh();
  if(hydrating||!tid)return;hydrating=true;
  try{
    const [mr,tr,tpr]=await Promise.all([
      sb.from('matches').select('*').eq('tournament_id',tid).order('match_order'),
      sb.from('teams').select('*').eq('tournament_id',tid).order('created_at'),
      sb.from('teams').select('id').eq('tournament_id',tid)
    ]);
    if(!mr.error)state.matches=mr.data||[];
    if(!tr.error)state.teams=tr.data||[];
    const teamIds=(tpr.data||[]).map(x=>x.id);
    if(teamIds.length){const tp=await sb.from('team_players').select('*').in('team_id',teamIds);if(!tp.error)state.teamPlayers=tp.data||[]}
    const mids=(state.matches||[]).map(x=>x.id);
    if(mids.length){const gr=await sb.from('goals').select('*').in('match_id',mids);if(!gr.error)state.goals=gr.data||[]}
    if(typeof refreshTournamentState==='function'&&String(state.activeTour)===String(tid))await refreshTournamentState(tid);
  }catch(e){console.error('SWÉ V43.02 hydrate matchs',e)}
  finally{
    hydrating=false;
    renderStableMatches(false);
    // The launch counter lives outside #matchesList. Rebuild it from the
    // freshly hydrated collection on desktop and mobile alike.
    setTimeout(()=>window.SWE_MOUNT_MATCH_EXTRAS_4306?.(true),0);
  }
}

async function saveScore(m,homeInput,awayInput,btn){
  const home=Math.max(0,parseInt(homeInput.value||'0',10)||0),away=Math.max(0,parseInt(awayInput.value||'0',10)||0);
  btn.disabled=true;
  try{
    if(context){await context.saveScore(m,home,away);return}
    const r=await sb.from('matches').update({home_score:home,away_score:away}).eq('id',m.id);
    if(r.error)throw r.error;
    m.home_score=home;m.away_score=away;syncCardScore(m);
    if(typeof toast==='function')toast('Score enregistré ✅');
  }catch(e){if(typeof toast==='function')toast(e?.message||'Erreur lors de l’enregistrement')}
  finally{btn.disabled=false}
}

async function deleteGoalAndSyncScore(m,g,button,panel){
  button.disabled=true;
  const field=scoreFieldForGoal(m,g);
  const previous=field?Number(m[field]||0):null;
  const next=field?Math.max(0,previous-1):null;
  try{
    if(context){await context.deleteGoal(m,g);return}
    const del=await sb.from('goals').delete().eq('id',g.id);
    if(del.error)throw del.error;
    if(field){
      const up=await sb.from('matches').update({[field]:next}).eq('id',m.id);
      if(up.error)throw up.error;
      m[field]=next;
      syncCardScore(m);
    }
    state.goals=(state.goals||[]).filter(x=>String(x.id)!==String(g.id));
    renderGoalPanel(panel,m);
    if(typeof toast==='function')toast('But annulé • score corrigé ✅');
  }catch(e){
    console.error('SWÉ V43.02 suppression but',e);
    if(typeof toast==='function')toast(e?.message||'Impossible d’annuler le but');
  }finally{button.disabled=false}
}

function renderGoalPanel(panel,m){
  if(!context&&window.SWE_QUICK_MATCH_UI){window.SWE_QUICK_MATCH_UI.render(panel,m);return}
  panel.innerHTML='';
  const title=document.createElement('h4');title.textContent='⚽ Buteurs / passeurs';panel.appendChild(title);
  const editable=canEditScores()&&(String(m.status||'').toLowerCase()!=='finished'||adminUser());
  if(editable){
    const form=document.createElement('div');form.className='swe4301-goal-form';
    const teamSel=document.createElement('select'),scorerSel=document.createElement('select'),assistSel=document.createElement('select'),addBtn=document.createElement('button');
    const h=teamById(m.home_team_id),a=teamById(m.away_team_id);
    teamSel.innerHTML='<option value="">Équipe</option><option value="'+safe(m.home_team_id)+'">'+safe(h?.name||'Domicile')+'</option><option value="'+safe(m.away_team_id)+'">'+safe(a?.name||'Extérieur')+'</option>';
    scorerSel.innerHTML='<option value="">Buteur</option>';assistSel.innerHTML='<option value="">Passeur (facultatif)</option>';
    const refill=()=>{
      const people=playersForTeam(teamSel.value,m.id);
      scorerSel.innerHTML='<option value="">Buteur</option>'+people.map(p=>'<option value="'+safe(p.id)+'">'+safe(p.name)+'</option>').join('');
      assistSel.innerHTML='<option value="">Passeur (facultatif)</option>'+people.map(p=>'<option value="'+safe(p.id)+'">'+safe(p.name)+'</option>').join('');
    };
    teamSel.onchange=refill;
    addBtn.type='button';addBtn.className='primary';addBtn.textContent='➕ Ajouter';
    addBtn.onclick=async()=>{
      if(!teamSel.value)return notify('Choisis l’équipe.');
      if(!scorerSel.value)return notify('Choisis le buteur.');
      if(assistSel.value&&assistSel.value===scorerSel.value)return notify('Buteur et passeur doivent être différents.');
      addBtn.disabled=true;
      try{
        if(context){await context.addGoal(m,teamSel.value,scorerSel.value,assistSel.value||null);return}
        const r=await sb.from('goals').insert({match_id:m.id,team_id:teamSel.value,scorer_player_id:scorerSel.value,assister_player_id:assistSel.value||null}).select('*').single();
        if(r.error)throw r.error;
        state.goals=state.goals||[];state.goals.push(r.data);
        scorerSel.value='';assistSel.value='';renderGoalPanel(panel,m);
        if(typeof toast==='function')toast('Buteur / passeur ajouté ✅');
      }catch(e){if(typeof toast==='function')toast(e?.message||'Impossible d’ajouter le buteur')}
      finally{addBtn.disabled=false}
    };
    form.append(teamSel,scorerSel,assistSel,addBtn);panel.appendChild(form);
  }
  const hist=document.createElement('div');hist.className='swe4301-goal-history';
  const rows=(state.goals||[]).filter(g=>String(g.match_id)===String(m.id));
  if(!rows.length){const empty=document.createElement('div');empty.className='swe4300-note';empty.textContent='Aucun buteur enregistré.';hist.appendChild(empty)}
  rows.forEach(g=>{
    const line=document.createElement('div');line.className='swe4301-goal-line';
    const scorer=playerById(g.scorer_player_id),assist=g.assister_player_id?playerById(g.assister_player_id):null,team=teamById(g.team_id);
    const text=document.createElement('span');text.textContent='⚽ '+(scorer?.name||'?')+(assist?' ← '+assist.name:' • sans passe')+(team?' • '+team.name:'');line.appendChild(text);
    if(editable){const del=document.createElement('button');del.type='button';del.textContent='Annuler';del.onclick=()=>deleteGoalAndSyncScore(m,g,del,panel);line.appendChild(del)}
    if(editable&&context?.setAssist){
      const edit=document.createElement('button');edit.type='button';edit.textContent=assist?'Modifier le passeur':'Ajouter un passeur';
      edit.onclick=()=>{
        const existing=line.querySelector('.swe4301-assist-edit');if(existing){existing.remove();return}
        const form=document.createElement('div');form.className='swe4301-assist-edit';
        const select=document.createElement('select');select.setAttribute('aria-label','Passeur du but');
        select.innerHTML='<option value="">Sans passeur</option>'+playersForTeam(g.team_id,m.id).filter(p=>p.id!==g.scorer_player_id).map(p=>'<option value="'+safe(p.id)+'">'+safe(p.name)+'</option>').join('');select.value=g.assister_player_id||'';
        const save=document.createElement('button');save.type='button';save.textContent='Enregistrer le passeur';
        save.onclick=async()=>{save.disabled=true;try{await context.setAssist(m,g,select.value||null)}catch(e){context.notify(e.message)}finally{save.disabled=false}};
        form.append(select,save);line.appendChild(form);
      };line.appendChild(edit);
      if(assist){const remove=document.createElement('button');remove.type='button';remove.textContent='Retirer le passeur';remove.onclick=async()=>{remove.disabled=true;try{await context.setAssist(m,g,null)}catch(e){context.notify(e.message)}finally{remove.disabled=false}};line.appendChild(remove)}
    }
    hist.appendChild(line);
  });
  panel.appendChild(hist);
}

function buildCard(m,index){
  const h=teamById(m.home_team_id),a=teamById(m.away_team_id);
  const d=document.createElement('div');
  const finished=String(m.status||'').toLowerCase()==='finished';
  d.className='swe4300-match'+(finished?' finished':'');d.dataset.matchId=String(m.id||'');
  d.innerHTML='<div class="swe4300-top"><span>⚽ MATCH '+(index+1)+'</span><span>'+safe(m.pitch||'Terrain non indiqué')+(m.round_label?' • '+safe(m.round_label):'')+'</span></div>'+
    '<div class="swe4300-score"><span class="swe4300-team">'+safe(h?.name||'Équipe domicile')+'</span><span class="swe4300-result">'+Number(m.home_score||0)+' - '+Number(m.away_score||0)+'</span><span class="swe4300-team right">'+safe(a?.name||'Équipe extérieure')+'</span></div>'+
    (finished?'<div class="swe4300-note swe4300-finished">✓ MATCH TERMINÉ</div>':'');
  const editable=!!context&&canEditScores()&&(!finished||adminUser());
  if(editable){
    const row=document.createElement('div');row.className='swe4300-edit';
    const hi=document.createElement('input'),ai=document.createElement('input'),b=document.createElement('button');
    hi.type='number';hi.min='0';hi.value=Number(m.home_score||0);ai.type='number';ai.min='0';ai.value=Number(m.away_score||0);
    b.type='button';b.className='primary';b.textContent='💾 Enregistrer le score';b.onclick=()=>saveScore(m,hi,ai,b);
    row.append(hi,ai,b);d.appendChild(row);
  }
  decorateKingTeam(d,m);
  const goals=document.createElement('div');goals.className='swe4301-goals';renderGoalPanel(goals,m);d.appendChild(goals);
  if(!context&&window.SWERatingV2?.v2(m))window.SWERatingV2.mount(d,m,{client:sb,state,teamById,notify,editable:canEditScores()&&current()?.status!=='finished'});
  // The actual match card owns the close action; do not rely on asynchronous DOM discovery.
  if(!context&&!finished&&canEditScores()&&current()?.status!=='finished')window.SWE_MOUNT_MATCH_FINISH_BUTTON?.(d,m);
  return d;
}

function canManageDeletion(){
  return !context && !state.publicMode && !!state.session &&
    (adminUser() || (typeof hasTemporaryAdmin==='function' && hasTemporaryAdmin()));
}
function deletionButton(t,m=null){
  const button=document.createElement('button');button.type='button';button.className='danger';
  button.dataset.sweMatchDelete=m?'single':'all';
  button.textContent=m?'Supprimer ce match':'Réinitialiser tous les matchs à 0';
  button.onclick=async()=>{
    if(!canManageDeletion() || String(current()?.id)!==String(t.id))return notify('Sélectionne à nouveau le tournoi.');
    const label=t.name||t.tournament_date||t.id;
    if(!confirm((m?'Supprimer ce match':'Supprimer TOUS les matchs')+' du tournoi « '+label+' » ? Les scores et buts associés seront supprimés. Les équipes et inscriptions seront conservées.'))return;
    if(!m && prompt('Pour confirmer la suppression de tous les matchs de « '+label+' », saisis REINITIALISER')!=='REINITIALISER')return;
    if(t.format==='fast_conquest')return window.SWE_FAST_CONQUEST?.act(m?'delete_match':'reset',m?{matchId:m.format_slot.replace(/^fast:/,'')}:{},true);
    button.disabled=true;
    try{
      const result=await sb.rpc(m?'admin_delete_tournament_match_v1':'admin_reset_tournament_matches_v1',m?{p_match_id:m.id}:{p_tournament_id:t.id});
      if(result.error)throw result.error;
      if(!m){
        // loadTournament reloads child rows, not the tournament rotation state.
        t.rotation_state={};
        const saved=(state.tournaments||[]).find(row=>String(row.id)===String(t.id));
        if(saved)saved.rotation_state={};
      }
      await loadTournament();renderStableMatches(false);
      if(!m)document.dispatchEvent(new CustomEvent('swe:rotation-updated',{detail:{tournamentId:t.id,state:{}}}));
      notify(m?'Match supprimé.':'Matchs supprimés ; équipes et inscriptions conservées.');
    }catch(error){notify(error.message||'Suppression impossible.');}
    finally{button.disabled=false;}
  };
  return button;
}
function renderStableMatches(allowHydrate=true){
  installCss();
  const t=current(),box=E('matchesList'),selector=E('matchCompetitionSelect'),status=E('matchCompetitionStatus');
  if(!context)window.SWEPitchRoles?.mountMatches(t);
  if(!box)return;
  const eligible=(state.tournaments||[]).filter(x=>x.status!=='finished'||x.format==='fast_conquest'&&String(x.id)===String(t?.id)).sort((a,b)=>String(a.tournament_date||'').localeCompare(String(b.tournament_date||'')));
  if(selector){
    const assigned=!context?window.SWE_ASSIGNED_TEST_MATCHES:null,selected=assigned?.value()||t?.id||'';
    const html='<option value="">Choisir une compétition ou un match test</option>'+eligible.map(x=>'<option value="'+safe(x.id)+'">'+safe(x.name||x.tournament_date||'Compétition')+'</option>').join('')+(assigned?.options()||'');
    if(selector.innerHTML!==html)selector.innerHTML=html;selector.value=selected;
    selector.onchange=async()=>{if(assigned?.select(selector.value))return;state.activeTour=selector.value||null;try{await loadTournament()}catch(e){console.error('SWÉ V43.02 changement tournoi',e)}renderStableMatches(true)};
  }
  if(!context&&window.SWE_ASSIGNED_TEST_MATCHES?.show())return;
  if(!t){box.innerHTML='<div class="card"><p class="muted">Choisis d’abord un tournoi ou un Swé de Ligue.</p></div>';if(status)status.textContent='Aucune compétition sélectionnée';return}
  // Match numbering is permanent: Match 1, Match 2, Match 3… regardless
  // of whether earlier matches have already finished.
  const interrupted=t.rotation_state?.completion_reason==='interrupted_no_winner';
  const rows=(state.matches||[]).filter(m=>!interrupted||m.status==='finished').sort((a,b)=>Number(a.match_order||0)-Number(b.match_order||0));
  // Repeated refreshes with identical data must preserve the score form DOM.
  const signature=JSON.stringify([t,rows,state.teams,state.teamPlayers,state.matchAssignments,state.goals,state.players,state.tPlayers,state.sportsPitches,canEditScores(),adminUser(),canManageDeletion(),selectedMatchByTournament.get(String(t.id)),selectedFinishedMatchByTournament.get(String(t.id)),window.SWE_QUICK_MATCH_UI?.getRevision?.(),window.SWE_FAST_CONQUEST_CONTEXT?.version]);
  if(box.__sweMatchSignature===signature&&box.querySelector('.swe4300-match'))return;
  if(status)status.innerHTML=(t.format==='league'?'Swé de Ligue : ':'Tournoi : ')+safe(t.name||t.tournament_date||'Compétition')+' • '+rows.length+' match'+(rows.length>1?'s':'');
  // Keep document height while replacing the match. Otherwise the browser
  // clamps scrollY to the temporary bottom and anchors to later rounds.
  const scrollXBefore=window.scrollX,scrollYBefore=window.scrollY;
  const minHeightBefore=box.style.minHeight,anchorBefore=box.style.overflowAnchor;
  box.style.minHeight=box.getBoundingClientRect().height+'px';
  box.style.overflowAnchor='none';
  const fastPanel=box.querySelector('#fastConquestPanel');
  box.innerHTML='';
  if(fastPanel)box.appendChild(fastPanel);
  if(canManageDeletion()){
    const controls=document.createElement('div');controls.className='card';controls.dataset.sweMatchAdmin='';
    const label=document.createElement('p');label.textContent='Administration des matchs — '+(t.name||t.tournament_date||'Tournoi');
    controls.append(label,deletionButton(t));box.appendChild(controls);
  }
  if(!rows.length){box.style.minHeight=minHeightBefore;box.style.overflowAnchor=anchorBefore;box.innerHTML='<div class="card"><p class="muted">Chargement des matchs…</p></div>';if(allowHydrate)hydrate(t.id);return}
  if(rows.length){
    const finished=rows.filter(m=>String(m.status)==='finished');
    const active=rows.filter(m=>String(m.status)!=='finished');
    // En Conquête, le championnat est préparé d'un coup : les matchs sans
    // terrain doivent tous rester accessibles, un onglet par match. Dans les
    // autres formats, on conserve un seul match courant par terrain.
    const qualificationPoules=t.format==='conquest'&&rows.some(m=>m.competition_type==='championship_qualification'&&m.format_stage==='qualification');
    const conquest=t.format==='swe_crown'||t.format==='conquest'||qualificationPoules||t.format==='fast_conquest'||/conqu[êe]te/i.test([t.name,t.format,t.reservation_reference].filter(Boolean).join(' '));
    let current;
    if(conquest){
      current=rows;
    }else{
      const byPitch=new Map();
      active.forEach(m=>byPitch.set(String(m.pitch||m.round_label||'Terrain'),m));
      current=[...byPitch.values()];
    }
    let previous=selectedMatchByTournament.get(String(t.id));
    const oldCount=knownMatchCount.get(String(t.id));
    if(oldCount!==undefined&&rows.length>oldCount&&(previous==='finished'||rows.find(m=>String(m.id)===String(previous))?.status==='finished'))previous=null;
    knownMatchCount.set(String(t.id),rows.length);
    // Keep the completed-match view selected after its own click. Previously
    // it was immediately replaced by the first active pitch (Carrefour).
    let selectedKey=previous==='finished'&&finished.length?'finished':(current.some(m=>String(m.id)===String(previous))?String(previous):(current.find(m=>m.status!=='finished')?String(current.find(m=>m.status!=='finished').id):(finished.length?'finished':null)));
    selectedMatchByTournament.set(String(t.id),selectedKey);
    const tabs=document.createElement('div');tabs.className='swe4300-pitch-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Matchs par terrain');
    const rounds=new Map();
    // Keep poule numbering from match_order but display each round by terrain.
    const pitchRank=name=>({'carrefour':0,'mercedes':1,'boulogne':2})[String(name||'').trim().toLowerCase()]??3;
    const displayedCurrent=qualificationPoules?[...current].sort((a,b)=>{
      const roundA=Number(a.match_order||0),roundB=Number(b.match_order||0);
      return roundA-roundB||pitchRank(a.pitch)-pitchRank(b.pitch)||rows.indexOf(a)-rows.indexOf(b);
    }):current;
    displayedCurrent.forEach(m=>{
      const number=rows.indexOf(m)+1,button=document.createElement('button');button.type='button';button.className='swe4300-pitch-tab'+(m.status==='finished'?' completed':'')+(String(m.id)===selectedKey?' active':'');button.setAttribute('role','tab');button.setAttribute('aria-selected',String(m.id)===selectedKey?'true':'false');
      const home=teamById(m.home_team_id),away=teamById(m.away_team_id);
      button.textContent=conquest?(m.rotation_role==='championship'?(m.pitch||m.round_label?.split(' · ')[1]||'Terrain')+' · ':'⚔️ ')+(home?.name||'Équipe 1')+' vs '+(away?.name||'Équipe 2')+(m.status==='finished'?' · '+Number(m.home_score||0)+' – '+Number(m.away_score||0)+' ✓':''):'⚽ '+(m.pitch||m.round_label||'Terrain')+' · Match '+number;
      button.onclick=()=>{selectedMatchByTournament.set(String(t.id),String(m.id));renderStableMatches(false)};
      const qualificationPoule=m.competition_type==='championship_qualification'&&m.format_stage==='qualification';
      if(qualificationPoule)button.style.order=String(pitchRank(m.pitch));
      if(home||away){
        const pitchLabel=document.createElement('small'),fixture=document.createElement('span');
        pitchLabel.className='swe4300-round-pitch';
        pitchLabel.textContent=qualificationPoule?(m.pitch||'Terrain à définir'):conquest?(m.pitch||m.round_label||'Match '+number):(m.pitch||m.round_label||'Terrain')+' · Match '+number;
        fixture.className='fixture-pair';
        fixture.innerHTML=fixtureTeams(home,away);
        if(m.status==='finished'){
          const score=document.createElement('span');score.className='fixture-score';
          score.textContent=' · '+Number(m.home_score||0)+(qualificationPoule?'–':' – ')+Number(m.away_score||0)+' ✓';fixture.append(score);
        }
        button.replaceChildren(pitchLabel,fixture);
      }
      const groupTitle=qualificationPoule?(m.round_label||'Qualifications'):matchSection(m);
      if(conquest&&groupTitle){
        const round=groupTitle;let group=rounds.get(round);
        if(!group){const section=document.createElement('section');section.className='swe4300-round';const heading=document.createElement('h3');heading.textContent=round;group=document.createElement('div');group.className='swe4300-round-games';section.append(heading,group);tabs.appendChild(section);rounds.set(round,group)}
        group.appendChild(button);
      }else tabs.appendChild(button);
    });
    if(conquest&&t.format!=='swe_crown'&&t.format!=='fast_conquest'&&!qualificationPoules)for(const title of ['Barrages','Demi-finales','Finale']){let group=rounds.get(title);if(!group){const section=document.createElement('section');section.className='swe4300-round';const heading=document.createElement('h3');heading.textContent=title;group=document.createElement('div');group.className='swe4300-round-games';const note=document.createElement('p');note.className='muted';note.textContent='Les matchs apparaîtront après qualification.';section.append(heading,group,note);rounds.set(title,group)}tabs.appendChild(group.parentElement)}
    if(t.format==='conquest'){
      const roster=(state.teams||[]).filter(team=>String(team.tournament_id)===String(t.id));
      for(const [title,group] of rounds){
        const fixtures=rows.filter(m=>m.competition_type==='championship_qualification'&&m.format_stage==='qualification'&&(m.round_label||'Qualifications')===title);
        if(!fixtures.length||roster.length%2!==1||fixtures.length!==Math.floor(roster.length/2))continue;
        const playing=new Set(fixtures.flatMap(m=>[String(m.home_team_id),String(m.away_team_id)]));
        const resting=roster.filter(team=>!playing.has(String(team.id)));
        if(playing.size!==roster.length-1||resting.length!==1)continue;
        const note=document.createElement('div');note.className='swe4300-rest-team';note.style.cssText='margin:4px 0 10px;padding:8px 10px;border-radius:8px;background:#fff4d6;color:#704500;font-weight:800;font-size:.9rem';note.textContent='💤 Équipe au repos : '+resting[0].name;group.before(note);
      }
    }
    if(rounds.size)tabs.classList.add('swe4300-round-tabs');
    box.appendChild(tabs);
    if(finished.length){
      // This control deliberately sits outside the horizontal terrain strip:
      // it remains reachable with one tap on every phone.
      const button=document.createElement('button');button.type='button';button.className='swe4300-finished-tab'+(selectedKey==='finished'?' active':'');button.setAttribute('aria-pressed',selectedKey==='finished'?'true':'false');button.textContent='✓ Matchs terminés ('+finished.length+')';
      button.onclick=()=>{selectedMatchByTournament.set(String(t.id),'finished');renderStableMatches(false)};box.appendChild(button);
    }
    if(selectedKey==='finished'){
      const note=document.createElement('div');note.className='swe4300-note';note.textContent='Historique des matchs. Choisis un match pour l’ouvrir ; seul l’administrateur du groupe peut le corriger avant la clôture du tournoi.';box.appendChild(note);
      const previousFinished=selectedFinishedMatchByTournament.get(String(t.id));
      const selectedFinished=finished.find(m=>String(m.id)===String(previousFinished))||finished[finished.length-1];
      selectedFinishedMatchByTournament.set(String(t.id),String(selectedFinished.id));
      const picker=document.createElement('div');picker.className='swe4300-finished-picker';picker.setAttribute('aria-label','Choisir un match terminé');
      finished.slice().reverse().forEach(m=>{
        const number=rows.indexOf(m)+1,button=document.createElement('button');button.type='button';button.className='swe4300-finished-choice'+(String(m.id)===String(selectedFinished.id)?' active':'');button.setAttribute('aria-pressed',String(m.id)===String(selectedFinished.id)?'true':'false');
        const home=teamById(m.home_team_id),away=teamById(m.away_team_id);button.innerHTML='<b>Match '+number+'</b><span>'+safe(m.pitch||m.round_label||'Terrain')+' · '+fixtureTeams(home,away)+'</span><em>'+Number(m.home_score||0)+' - '+Number(m.away_score||0)+'</em>';
        button.onclick=()=>{selectedFinishedMatchByTournament.set(String(t.id),String(m.id));renderStableMatches(false)};picker.appendChild(button);
      });
      box.appendChild(picker);
      box.appendChild(buildCard(selectedFinished,rows.indexOf(selectedFinished)));
      if(canManageDeletion()&&t.format!=='swe_crown')box.appendChild(deletionButton(t,selectedFinished));
    }else{
      const selected=current.find(m=>String(m.id)===selectedKey)||current[0];
      const selectedGroup=selected?(selected.competition_type==='championship_qualification'?(selected.round_label||'Qualifications'):matchSection(selected)):null;
      const roundGroup=selectedGroup?rounds.get(selectedGroup):null;
      const detailHost=roundGroup?.parentElement||box;
      if(selected)detailHost.appendChild(buildCard(selected,rows.indexOf(selected)));
      if(selected && canManageDeletion()&&t.format!=='swe_crown')detailHost.appendChild(deletionButton(t,selected));
    }
  }
  box.__sweMatchSignature=JSON.stringify([t,rows,state.teams,state.teamPlayers,state.matchAssignments,state.goals,state.players,state.tPlayers,state.sportsPitches,canEditScores(),adminUser(),canManageDeletion(),selectedMatchByTournament.get(String(t.id)),selectedFinishedMatchByTournament.get(String(t.id)),window.SWE_QUICK_MATCH_UI?.getRevision?.(),window.SWE_FAST_CONQUEST_CONTEXT?.version]);
  box.style.minHeight=minHeightBefore;
  box.style.overflowAnchor=anchorBefore;
  window.scrollTo({left:scrollXBefore,top:scrollYBefore,behavior:'instant'});
  // Targeted and mobile refreshes do not emit the global swe:rendered event.
  // Keep the King-of-the-pitch launch control synchronized anyway.
  setTimeout(()=>window.SWE_MOUNT_MATCH_EXTRAS_4306?.(true),0);
}

function matchSection(m){
  if(m.competition_type==='fast_conquest'){
    if(m.format_stage==='finals')return m.format_slot==='fast:bronze'||/petite finale|3e place/i.test(m.round_label||'')?'Match pour la 3e place':'Finale';
    return ({qualification:m.round_label?.split(' · ')[0],conquest_1:'Conquête 1',conquest_2:'Conquête 2'})[m.format_stage]||null;
  }
  if(/^Tour \d+(?: · .+)?$/.test(m.round_label||''))return m.round_label.split(' · ')[0];
  const label=String(m.round_label||'').toLowerCase();
  if(m.format_stage==='semi_final'||/demi/.test(label))return 'Demi-finales';
  if(m.format_stage==='final'||/finale/.test(label))return 'Finale';
  if(m.format_stage==='playoff'||/barrage/.test(label))return 'Barrages';
  return null;
}

function selectNextMatch(completed){
  const matches=(state.matches||[]).filter(m=>String(m.tournament_id)===String(completed.tournament_id)).sort((a,b)=>Number(a.match_order||0)-Number(b.match_order||0));
  const next=matches.find(m=>m.status!=='finished'&&Number(m.match_order)>Number(completed.match_order))||matches.find(m=>m.status!=='finished');
  selectedMatchByTournament.set(String(completed.tournament_id),next?String(next.id):'finished');
}

window.SWE_MATCH_COMMON_4302={selectNextMatch,kingReign,decorateKingTeam,hydrate,saveScore,deleteGoalAndSyncScore,renderGoalPanel,buildCard,renderStableMatches,teamById,playerById,playersForTeam,canEditScores,adminUser,current,syncCardScore};
if(!context)try{window.__SWE_NATIVE_RENDER_MATCHES=typeof renderMatches==='function'?renderMatches:null;renderMatches=renderStableMatches}catch(e){console.error('SWÉ V43.02 remplacement renderMatches',e)}
window.SWE_RENDER_MATCHES_4302=renderStableMatches;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>renderStableMatches(true),100),{once:true});else setTimeout(()=>renderStableMatches(true),100);
document.addEventListener('click',e=>{if(e.target.closest?.('[data-view="matches"]'))setTimeout(()=>renderStableMatches(true),80)},true);
})();
