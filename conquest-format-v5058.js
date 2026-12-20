(()=>{
'use strict';
if(window.__SWE_CONQUEST_5058)return;window.__SWE_CONQUEST_5058=true;
const E=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const active=()=>typeof currentTour==='function'?currentTour():(S.tournaments||[]).find(t=>String(t.id)===String(S.activeTour));
const can=()=>{try{return typeof hasAdminOps==='function'&&hasAdminOps()}catch(_){return false}};
const matches=()=>((S.matches||[]).filter(m=>String(m.tournament_id)===String(S.activeTour)));
const conquest=()=>matches().filter(m=>['championship_qualification','conquest_playoff','classification'].includes(m.competition_type));
const teams=()=>((S.teams||[]).filter(t=>String(t.tournament_id)===String(S.activeTour)));
const byId=id=>(S.teams||[]).find(t=>String(t.id)===String(id));
const finished=m=>m&&(m.status==='finished'||m.finished_at);
const workflow=()=>active()?.rotation_state?.format_workflow||null;
let qualificationSnapshot=null,syncRequest=null;
const finishedQualifications=t=>((S.matches||[]).filter(m=>String(m.tournament_id)===String(t.id)&&m.competition_type==='championship_qualification').filter(finished).length);
const qualificationCount=t=>qualificationSnapshot?.id===String(t.id)?qualificationSnapshot.complete:finishedQualifications(t);
// Read the authoritative qualification progress and phase without disturbing score entry.
async function syncQualifications(force=false){
  const t=active(),view=E('view-matches');
  if(!t||t.format!=='conquest'||workflow()?.phase!=='qualification'||!can()||(!force&&(document.hidden||!view?.classList.contains('active'))))return;
  const id=String(t.id);if(syncRequest?.id===id){try{await syncRequest.promise}catch(e){if(force)throw e}return;}
  const request={id,promise:null};syncRequest=request;
  request.promise=(async()=>{
    const [tr,mr]=await Promise.all([sb.from('tournaments').select('rotation_state').eq('id',id).single(),sb.from('matches').select('id,status,finished_at').eq('tournament_id',id).eq('competition_type','championship_qualification')]);
    if(tr.error||mr.error)throw tr.error||mr.error;
    if(String(active()?.id)!==id||workflow()?.phase!=='qualification')return;
    const latest=tr.data?.rotation_state?.format_workflow;if(!latest)return;
    const previous=qualificationCount(t),complete=(mr.data||[]).filter(finished).length;
    qualificationSnapshot={id,complete};
    // Never invent a playoff phase: the server alone calculates the qualifying ranking.
    t.rotation_state=tr.data.rotation_state;
    if(previous!==complete||latest.phase!=='qualification')render();
  })();
  try{await request.promise}catch(e){if(force)throw e;console.warn('SWÉ · synchronisation Conquête',e)}finally{if(syncRequest===request)syncRequest=null;}
}
const rpc=async(name,args)=>{const r=await sb.rpc(name,args);if(r.error)throw r.error;return r.data};
const refresh=async()=>{await loadTournament();if(typeof renderAll==='function')renderAll();else if(typeof renderMatches==='function')renderMatches()};
function installCss(){if(E('sweConquest5058Css'))return;const s=document.createElement('style');s.id='sweConquest5058Css';s.textContent='#sweConquest5058{border:0!important;background:linear-gradient(135deg,#4d1020,#7c1d32 58%,#a52643)!important;color:#fff;box-shadow:0 16px 34px rgba(91,16,36,.28)}#sweConquest5058 .sectiontitle,#sweConquest5058 h2{color:#fff!important;text-shadow:none!important}#sweConquest5058 .muted,#sweConquest5058 p{color:#ffe5eb!important}#sweConquest5058 .cq-state{color:#fff!important}#sweConquest5058 .cq-state{background:rgba(255,255,255,.13);border:1px solid rgba(255,255,255,.24);border-radius:14px;padding:12px;margin:10px 0;font-weight:800}#sweConquest5058 .cq-launch{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:12px 0;padding:12px;border:1px solid rgba(255,218,114,.7);border-radius:14px;background:rgba(8,17,39,.28)}#sweConquest5058 .cq-launch-copy{flex:1 1 260px}#sweConquest5058 .cq-launch-copy b{display:block;color:#ffe17a;font-size:1rem}#sweConquest5058 .cq-launch-copy span{display:block;margin-top:3px;color:#fff3ca;font-size:.88rem}#sweConquest5058 .cq-launch button{min-height:42px}#sweConquest5058 .cq-launch button[disabled]{opacity:.68;cursor:not-allowed;filter:saturate(.55)}#sweConquest5058 .cq-bracket{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin:12px 0}.cq-fixture{background:#fff;color:#42101d;border-radius:12px;padding:10px;font-weight:800}.cq-fixture small{display:block;color:#7d3345;margin-bottom:5px}.cq-fixture .lost{color:#98a2b3;text-decoration:line-through}.cq-fixture .pending{color:#8a5d69;font-weight:700}.swe-conquest-tiebreak{margin-top:9px;padding:10px;border:1px solid #e7acb8;background:#fff5f7;border-radius:10px}.swe-conquest-tiebreak b{display:block;color:#7c1d32;margin-bottom:7px}.swe-conquest-tiebreak .row{gap:7px}.swe-conquest-tiebreak button{flex:1;min-height:38px}';document.head.appendChild(s)}
function winner(m){if(!finished(m))return null;return Number(m.home_score)>Number(m.away_score)?m.home_team_id:Number(m.away_score)>Number(m.home_score)?m.away_team_id:m.tie_break_winner_team_id||null}
function fixture(m){const h=byId(m.home_team_id),a=byId(m.away_team_id),w=winner(m);return '<div class="cq-fixture"><small>'+esc(m.round_label||'Conquête')+'</small><div class="'+(w&&String(w)!==String(m.home_team_id)?'lost':'')+'">'+esc(h?.name||'Équipe 1')+'</div><div class="'+(w&&String(w)!==String(m.away_team_id)?'lost':'')+'">'+esc(a?.name||'Équipe 2')+'</div><div class="pending">'+(finished(m)?esc(m.home_score)+' – '+esc(m.away_score):'À jouer')+'</div></div>'}
function render(){
  installCss();
  const t=active(),view=E('view-matches'),legacy=E('matchCreateAdminCard');
  if(!t||t.format!=='conquest'||!view){E('sweConquest5058')?.remove();legacy?.classList.remove('hidden');return}
  if(!workflow()&&matches().some(m=>['championship','conquest','conquest_league'].includes(m.rotation_role)&&!m.competition_type)){
    E('sweConquest5058')?.remove();legacy?.classList.add('hidden');return;
  }
  legacy?.classList.add('hidden');
  let box=E('sweConquest5058');
  if(!box){box=document.createElement('section');box.id='sweConquest5058';box.className='card';view.insertAdjacentElement('afterbegin',box)}
  if(t.rotation_state?.completion_reason==='interrupted_no_winner'){
    box.innerHTML='<h2 class="sectiontitle">Tournoi interrompu · Aucun vainqueur</h2><div class="cq-state">Seuls les matchs terminés comptent dans les statistiques.</div>';
    return;
  }
  const teamCount=teams().length,allowed=teamCount>=4&&teamCount<=7;
  const restCopy=teamCount===7?' 7 tours de 3 matchs. Chaque équipe est au repos une fois.':'';
  const w=workflow(),rows=conquest(),quals=rows.filter(m=>m.competition_type==='championship_qualification'),playoffs=rows.filter(m=>m.competition_type!=='championship_qualification'),complete=qualificationCount(t),total=teamCount*(teamCount-1)/2,pitchNames=(t.reserved_pitch_ids||[]).map(id=>(S.sportsPitches||[]).find(p=>String(p.id)===String(id))?.name).filter(Boolean),pitchCopy=pitchNames.length?' Terrains : '+pitchNames.join(' · ')+'.':'',final=playoffs.find(m=>m.format_slot==='final'),fallback=w?.state?.completion_reason==='qualification_only',winnerId=w?.winner_team_id||w?.state?.champion_team_id,winnerText=fallback?'🏆 Vainqueurs du championnat : '+esc(byId(winnerId)?.name||'Équipe victorieuse')+' • phase Conquête non jouée.':w?.phase==='finished'&&winnerId&&finished(final)?'🏆 Conquérants : '+esc(byId(winnerId)?.name||'Équipe victorieuse'):'🏁 Le vainqueur sera révélé après la finale.',stateText=!w&&!allowed?'La génération nécessite de 4 à 7 équipes validées.':!w?'Prêt : '+total+' matchs de championnat seront créés et répartis automatiquement.'+restCopy+pitchCopy:w.phase==='qualification'?'Mode Conquête activé · qualifications : '+complete+' / '+total+' matchs terminés.':w.phase==='playoff_ready'?'Les qualifications sont terminées : le tableau est prêt.':w.phase==='playoffs'?'Conquête en cours : chaque résultat crée automatiquement la rencontre suivante.':winnerText,canRecreate=can()&&!!w&&!rows.some(finished);
  const qualificationLaunch=can()&&w?.phase==='qualification'
    ?'<div class="cq-launch"><div class="cq-launch-copy"><b>🚀 Mode Conquête déjà lancé</b><span>Étape 1 : joue les '+total+' qualifications. Le tableau Conquête se déverrouille automatiquement à '+total+' / '+total+'.</span></div><button type="button" class="primary" id="cqOpenQualifications">▶ Démarrer les qualifications</button><button type="button" disabled title="Disponible après toutes les qualifications">🔒 Lancer le tableau Conquête · '+complete+' / '+total+'</button><button type="button" id="cqRefreshQualifications">↻ Actualiser les qualifications</button></div>'
    :'';
  box.innerHTML='<h2 class="sectiontitle">⚔️ Conquête du terrain</h2><p class="muted">Le championnat qualifie les équipes ; les matchs Conquête n’en modifient jamais le classement.</p><div class="cq-state">'+stateText+'</div>'+qualificationLaunch+(playoffs.length?'<div class="cq-bracket">'+playoffs.map(fixture).join('')+'</div>':'')+'<div class="row">'+(can()&&!w&&allowed?'<button class="primary" id="cqLeague">⚔️ Générer les '+total+' matchs du championnat</button>':'')+(can()&&w?.phase==='playoff_ready'?'<div class="cq-launch"><div class="cq-launch-copy"><b>Choisir la phase Conquête</b><span>Le classement des qualifications détermine les équipes.</span></div><label for="cqPlayoffMode" style="color:white">Format</label><select id="cqPlayoffMode" style="color:#111;background:white;min-height:42px;max-width:100%"><option value="direct">Finale simple (1 match)</option><option value="semi">Demi-finales + finale (3 matchs)</option><option value="full" selected>Tableau complet'+(teamCount===7?' (3 barrages, 1er au repos)':teamCount===6?' (2 barrages supplémentaires)':teamCount===5?' (1 barrage supplémentaire)':'')+'</option></select><button class="primary" id="cqStart">Lancer le tableau Conquête</button></div>':'')+(canRecreate?'<button id="cqRecreate">Recréer avant le premier score</button>':'')+'</div>';
  E('cqRefreshQualifications')?.addEventListener('click',async e=>{const btn=e.currentTarget;btn.disabled=true;try{await syncQualifications(true);toast('Qualifications actualisées ✅')}catch(err){toast(err.message||'Actualisation impossible')}finally{btn.disabled=false}});
  E('cqOpenQualifications')?.addEventListener('click',()=>{const first=document.querySelector('.swe4300-pitch-tab');first?.click();E('matchesList')?.scrollIntoView({behavior:'smooth',block:'start'})});
  E('cqLeague')?.addEventListener('click',async()=>{try{await rpc('conquest_create_qualification_v2',{p_tournament_id:t.id,p_recreate:false});await refresh();toast('Championnat de qualification généré ✅')}catch(e){toast(e.message||'Impossible de générer le championnat')}});
  E('cqStart')?.addEventListener('click',async()=>{const btn=E('cqStart'),select=E('cqPlayoffMode'),mode=select?.value;if(!['direct','semi','full'].includes(mode))return;if(!confirm('Lancer le format : '+select.options[select.selectedIndex].text+' ? Ce choix est définitif après lancement.'))return;btn.disabled=true;try{await rpc('conquest_start_selected_playoffs_v1',{p_tournament_id:t.id,p_mode:mode});await refresh();toast('Tableau Conquête lancé ⚔️')}catch(e){btn.disabled=false;toast(e.message||'Impossible de lancer le tableau')}});
  E('cqRecreate')?.addEventListener('click',async()=>{if(!confirm('Recréer le championnat et le tableau ? Les inscriptions et les équipes sont conservées.'))return;try{await rpc('conquest_create_qualification_v2',{p_tournament_id:t.id,p_recreate:true});await refresh();toast('Conquête recréée ✅')}catch(e){toast(e.message||'Recréation impossible')}})
}
function addTieBreakControls(){const t=active();if(!t||t.format!=='conquest')return;conquest().filter(m=>m.competition_type==='conquest_playoff'&&!finished(m)).forEach(m=>{const card=document.querySelector('[data-match-id="'+CSS.escape(String(m.id))+'"]');if(!card||card.querySelector('.swe-conquest-tiebreak'))return;const h=byId(m.home_team_id),a=byId(m.away_team_id),box=document.createElement('div');box.className='swe-conquest-tiebreak';box.innerHTML='<b>En cas de nul : choisis le vainqueur du départage</b><div class="row"><button type="button" data-winner="'+esc(m.home_team_id)+'">'+esc(h?.name||'Équipe 1')+'</button><button type="button" data-winner="'+esc(m.away_team_id)+'">'+esc(a?.name||'Équipe 2')+'</button></div>';box.querySelectorAll('button').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;try{await rpc('conquest_finish_match_v2',{p_match_id:m.id,p_tie_break_winner_team_id:btn.dataset.winner});await refresh();toast('Départage enregistré : le tableau avance ✅')}catch(e){btn.disabled=false;toast(e.message||'Impossible d’enregistrer le départage')}}));card.appendChild(box)})}
let queued=false;function schedule(){if(queued)return;queued=true;setTimeout(()=>{queued=false;render();addTieBreakControls();void syncQualifications()},80)}
document.addEventListener('swe:rendered',schedule);document.addEventListener('swe:match-finished',schedule);document.addEventListener('swe:match-remote-final',schedule);document.addEventListener('swe:page-view',schedule);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void syncQualifications()});document.addEventListener('click',e=>{if(e.target.closest?.('[data-view="matches"]'))schedule()},true);window.addEventListener('pageshow',schedule);window.addEventListener('online',()=>void syncQualifications());
// Only the visible Conquête qualification panel is checked; no score forms are rebuilt.
setInterval(()=>void syncQualifications(),8000);schedule();
})();
