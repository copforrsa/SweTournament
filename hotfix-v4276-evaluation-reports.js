(()=>{
'use strict';
if(window.__SWE_4276)return;window.__SWE_4276=true;
const E=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
const appState=()=>{try{return typeof S!=='undefined'?S:null}catch(_){return null}};
const client=()=>{try{return typeof sb!=='undefined'?sb:null}catch(_){return null}};
const isAdminUser=()=>{try{return typeof isAdmin==='function'&&isAdmin()}catch(_){return false}};

function style(){if(E('swe4276Style'))return;const s=document.createElement('style');s.id='swe4276Style';s.textContent=`
#homeCoorgVotes .swe-eval-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}
#homeCoorgVotes .swe-eval-kpi{border:1px solid #dbe8e1;background:linear-gradient(145deg,#fff,#f6fbf8);border-radius:14px;padding:12px}
#homeCoorgVotes .swe-eval-kpi b{font-size:23px;display:block;color:#0d7549}#homeCoorgVotes .swe-eval-kpi small{color:#64748b}
#homeCoorgVotes .swe-eval-row{display:grid;grid-template-columns:minmax(160px,1fr) minmax(140px,2fr) auto;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #edf2ef}
#homeCoorgVotes .swe-eval-bar{height:9px;background:#edf2ef;border-radius:999px;overflow:hidden}.swe-eval-bar>span{display:block;height:100%;background:linear-gradient(90deg,#16a34a,#06b6d4);border-radius:999px}
#sweRatingReports4276 .rating-report-row{border:1px solid #dce7e1;border-radius:14px;padding:12px;margin:9px 0;background:#fff;display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap}
#sweRatingReports4276 .rating-report-row.expired{background:#f3f4f6;border-color:#d1d5db;color:#6b7280}.swe-expired-pill{display:inline-block;background:#e5e7eb;color:#6b7280;padding:4px 8px;border-radius:999px;font-size:11px;font-weight:900}.swe-open-pill{display:inline-block;background:#dcfce7;color:#166534;padding:4px 8px;border-radius:999px;font-size:11px;font-weight:900}
.swe-rating-report-modal{position:fixed;inset:0;background:rgba(15,23,42,.58);z-index:99999;display:flex;align-items:center;justify-content:center;padding:18px}.swe-rating-report-panel{background:#fff;border-radius:18px;max-width:920px;width:100%;max-height:88vh;overflow:auto;padding:18px;box-shadow:0 24px 70px rgba(0,0,0,.25)}
#sweRatingReports4276 .swe-evaluator-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}#sweRatingReports4276 .swe-evaluator-chip{font-size:11px;font-weight:800;padding:5px 8px;border-radius:999px;background:#f1f5f9;color:#475569}#sweRatingReports4276 .swe-evaluator-chip.done{background:#dcfce7;color:#166534}#sweRatingReports4276 .swe-evaluator-chip.started{background:#fef3c7;color:#92400e}
.swe-rating-report-table{width:100%;border-collapse:collapse;margin-top:12px}.swe-rating-report-table th,.swe-rating-report-table td{padding:8px;border-bottom:1px solid #e5e7eb;text-align:left;font-size:13px}.swe-rating-report-table th{background:#f8fafc;position:sticky;top:0}.swe-rating-report-close{float:right}
@media(max-width:700px){#homeCoorgVotes .swe-eval-summary{grid-template-columns:1fr 1fr}#homeCoorgVotes .swe-eval-row{grid-template-columns:1fr}.swe-rating-report-table{font-size:12px;display:block;overflow:auto}}
`;document.head.appendChild(s)}

function ensureAdminReviews(){
 const st=appState();
 return isAdminUser()&&Array.isArray(st?.skillReviews)?st.skillReviews:[];
}

async function renderHomeEvaluationCount(){const st=appState();const card=E('homeCoorgVotesCard'),box=E('homeCoorgVotes');if(!card||!box||!isAdminUser()||!st)return;card.classList.remove('hidden');const reviews=await ensureAdminReviews();const activePlayers=(st.players||[]).filter(p=>p.active!==false&&p.is_group_member!==false);const evaluatedIds=[...new Set(reviews.filter(r=>r.player_id).map(r=>String(r.player_id)))];const activeCoorgs=(st.coorgs||[]).filter(c=>c.active!==false);const totalVotes=reviews.filter(r=>r.player_id).length;const pct=activePlayers.length?Math.round(evaluatedIds.length*100/activePlayers.length):0;
 const rows=activeCoorgs.map(c=>{const mine=reviews.filter(r=>String(r.evaluator_user_id||'')===String(c.user_id||'')&&r.player_id);const ids=[...new Set(mine.map(r=>String(r.player_id)))];const linked=(st.players||[]).find(p=>String(p.id)===String(c.linked_player_id||''));const label=linked?.name||String(c.email||'Co-gestionnaire').split('@')[0];const max=Math.max(0,activePlayers.filter(p=>String(p.id)!==String(c.linked_player_id||'')).length);return {label,count:ids.length,max}}).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'fr'));
 box.innerHTML=`<div class="swe-eval-summary"><div class="swe-eval-kpi"><b>${evaluatedIds.length}</b><small>joueurs évalués</small></div><div class="swe-eval-kpi"><b>${activePlayers.length}</b><small>joueurs du groupe</small></div><div class="swe-eval-kpi"><b>${totalVotes}</b><small>évaluations enregistrées</small></div></div><div class="muted" style="margin-bottom:8px">Couverture globale : <b>${pct}%</b></div>${rows.length?rows.map(r=>{const p=r.max?Math.min(100,Math.round(r.count*100/r.max)):0;return `<div class="swe-eval-row"><div><b>${esc(r.label)}</b></div><div><div class="swe-eval-bar"><span style="width:${p}%"></span></div></div><div><b>${r.count}</b> / ${r.max}</div></div>`}).join(''):'<div class="muted">Aucun co-gestionnaire actif pour le moment.</div>'}`;
}

function fmtDate(v){if(!v)return '—';try{return new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'}).format(new Date(v))}catch(_){return String(v)}}
function closeReport(){E('sweRatingReportModal4276')?.remove()}
function showReport(rep){
  closeReport();
  const players=Array.isArray(rep.player_addons)?rep.player_addons:[];
  const evaluators=Array.isArray(rep.evaluators)?rep.evaluators:[];
  const completed=evaluators.filter(x=>x.has_voted||x.completed_at).length;
  const modal=document.createElement('div');modal.id='sweRatingReportModal4276';modal.className='swe-rating-report-modal';
  modal.innerHTML=`<div class="swe-rating-report-panel"><button type="button" class="swe-rating-report-close" id="sweRatingReportClose4276">✕ Fermer</button><h2>⭐ Suivi des notations — ${esc(rep.tournament_name||'Swé')}</h2><div class="muted">${esc(rep.tournament_date||'')} • ${rep.expired?'période de notation terminée':'notation encore ouverte jusqu’au '+esc(fmtDate(rep.closes_at))}</div><p class="muted" style="margin-top:10px">Suivi réservé à l’administrateur : les notes, moyennes et appréciations individuelles restent confidentielles.</p><div class="swe-eval-summary" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:14px"><div class="swe-eval-kpi"><b>${evaluators.length}</b><small>personnes attendues</small></div><div class="swe-eval-kpi"><b>${completed}</b><small>votes finalisés</small></div><div class="swe-eval-kpi"><b>${players.length}</b><small>profils enrichis</small></div></div><h3 style="margin-top:18px">État des votants</h3><table class="swe-rating-report-table"><thead><tr><th>Personne</th><th>Rôle</th><th>État</th></tr></thead><tbody>${evaluators.length?evaluators.map(e=>`<tr><td><b>${esc(e.display_name||'Membre')}</b></td><td>${esc(e.role||'Co-gestionnaire')}</td><td>${e.has_voted||e.completed_at?'✅ A finalisé':Number(e.submitted_ratings||0)>0?'🟡 '+esc(e.submitted_ratings)+' joueur(s) noté(s) — à finaliser':'⏳ En attente'}</td></tr>`).join(''):'<tr><td colspan="3">Aucun votant désigné.</td></tr>'}</tbody></table><h3 style="margin-top:18px">Add-on attribué aux joueurs notés</h3><div class="muted">Chaque profil ci-dessous bénéficie de la prise en compte de son évaluation lors des prochains tirages équilibrés.</div><table class="swe-rating-report-table"><thead><tr><th>Joueur</th><th>Avantage</th></tr></thead><tbody>${players.length?players.map(p=>`<tr><td><b>${esc(p.player_name)}</b></td><td><b>${esc(p.addon_label||'Profil SWÉ enrichi')}</b><br><small>${esc(p.addon_description||'Évaluation prise en compte pour les prochains tirages équilibrés.')}</small></td></tr>`).join(''):'<tr><td colspan="2">Aucun profil noté pour le moment.</td></tr>'}</tbody></table></div>`;
  document.body.appendChild(modal);E('sweRatingReportClose4276').onclick=closeReport;modal.addEventListener('click',e=>{if(e.target===modal)closeReport()})
}


let reportGeneration=0;
async function renderAdminRatingReports(force=false){
 const st=appState(),c=client(),root=E('view-tournaments');
 if(!isAdminUser()||!st?.workspace?.id){E('sweRatingReports4276')?.remove();return}
 if(!c||!root?.classList.contains('active')||document.hidden)return;
 const workspace=st.workspace.id,user=st.session?.user?.id;
 const key=JSON.stringify([workspace,user,(st.tournaments||[]).filter(t=>t.status==='finished').map(t=>t.id)]);
 let card=E('sweRatingReports4276');
 if(!card||card.dataset.scope!==key){
   reportGeneration++;
   card?.remove();card=document.createElement('details');card.id='sweRatingReports4276';card.className='card';card.dataset.scope=key;
   card.innerHTML='<summary style="cursor:pointer;font-weight:800">📊 Rapports des notes après tournoi</summary><p class="muted">Les rapports restent disponibles après expiration du lien de notation.</p><button type="button">Actualiser les rapports</button><div id="sweRatingReportRows4276" style="margin-top:10px"></div>';
   root.appendChild(card);
   card.ontoggle=()=>{if(card.open)renderAdminRatingReports(true)};
   card.querySelector('button').onclick=()=>renderAdminRatingReports(true);
 }
 if(!card.open||!force||card.dataset.busy)return;
 const generation=++reportGeneration,box=card.querySelector('#sweRatingReportRows4276');
 card.dataset.busy='1';box.textContent='Chargement…';
 try{
   const {data,error}=await c.rpc('get_admin_rating_reports_v1',{p_workspace_id:workspace});
   if(generation!==reportGeneration||appState()?.workspace?.id!==workspace||appState()?.session?.user?.id!==user)return;
   if(error){box.textContent='Rapports indisponibles. Réessaie dans un instant.';return}
   const reports=(data||[]).filter(r=>r?.evaluators?.length);
   if(!reports.length){box.textContent='Aucun rapport de notation disponible pour le moment.';return}
   box.innerHTML=reports.map(r=>`<div class="rating-report-row ${r.expired?'expired':''}"><div><b>${esc(r.tournament_name)}</b><div class="muted">${esc(r.tournament_date||'')} • ${Array.isArray(r.player_addons)?r.player_addons.length:0} joueur(s) noté(s) • ${Array.isArray(r.evaluators)?r.evaluators.length:0} évaluateur(s)</div><div style="margin-top:6px">${r.expired?'<span class="swe-expired-pill">Lien de notation expiré</span>':'<span class="swe-open-pill">Notation ouverte jusqu’au '+esc(fmtDate(r.closes_at))+'</span>'}</div><details style="margin-top:9px"><summary style="cursor:pointer;font-weight:800;color:#315d8f">Voir les ${Array.isArray(r.evaluators)?r.evaluators.length:0} votants et leur état</summary><div class="swe-evaluator-chips">${(r.evaluators||[]).map(e=>`<span class="swe-evaluator-chip ${e.has_voted||e.completed_at?'done':Number(e.submitted_ratings||0)>0?'started':''}">${e.has_voted||e.completed_at?'✅':Number(e.submitted_ratings||0)>0?'🟡':'⏳'} ${esc(e.display_name||'Membre')}</span>`).join('')}</div></details></div><div style="display:flex;gap:8px;align-items:center"><button type="button" data-swe-report="${esc(r.tournament_id)}">Voir le rapport</button><button type="button" data-open-admin-sheet="${esc(r.tournament_id)}" ${r.expired?'disabled':''} style="${r.expired?'opacity:.45;filter:grayscale(1)':''}">${r.expired?'Notation expirée':'Lien de notation actif'}</button><button type="button" data-extend-rating="${esc(r.tournament_id)}">Prolonger +48 h</button></div></div>`).join('');box.querySelectorAll('[data-swe-report]').forEach(b=>b.onclick=()=>{const rep=reports.find(x=>String(x.tournament_id)===String(b.dataset.sweReport));if(rep)showReport(rep)});box.querySelectorAll('[data-open-admin-sheet]').forEach(b=>b.onclick=()=>{const u=new URL(location.href);u.searchParams.set('rate',b.dataset.openAdminSheet);location.href=u.toString()});box.querySelectorAll('[data-extend-rating]').forEach(b=>b.onclick=async()=>{const old=b.textContent;b.disabled=true;b.textContent='Prolongation…';try{const q=await c.rpc('admin_extend_tournament_rating_session',{p_tournament_id:b.dataset.extendRating,p_extension_hours:48});if(q.error)throw q.error;if(typeof toast==='function')toast('Lien de notation prolongé de 48 h ✅');setTimeout(()=>renderAdminRatingReports(true),0)}catch(error){if(typeof toast==='function')toast('Prolongation impossible : '+(error.message||error));else alert(error.message||error)}finally{if(b.isConnected){b.disabled=false;b.textContent=old}}})}finally{delete card.dataset.busy}}

async function renderMyRatingLinks(){const st=appState(),c=client();if(!st?.workspace?.id||!c||isAdminUser())return;let host=E('sweMyPostRatings4276');if(!host){const home=E('view-home');if(!home)return;host=document.createElement('div');host.id='sweMyPostRatings4276';host.className='card';home.appendChild(host)}const r=await c.rpc('get_my_post_tournament_rating_sessions_v2',{p_workspace_id:st.workspace.id});if(r.error)return;const rows=Array.isArray(r.data)?r.data:[];host.innerHTML='<h2 class="sectiontitle">⭐ Mes notations après tournoi</h2><div class="muted">Une fois la période terminée, le lien reste visible mais devient grisé.</div><div style="margin-top:10px">'+(rows.length?rows.map(x=>`<div class="rating-report-row ${x.expired?'expired':''}"><div><b>${esc(x.tournament_name)}</b><div class="muted">${esc(x.tournament_date||'')} • fermeture ${esc(fmtDate(x.closes_at))}</div></div><button type="button" ${x.expired?'disabled':''} data-open-sheet="${esc(x.tournament_id)}" style="${x.expired?'opacity:.45;filter:grayscale(1)':''}">${x.expired?'Lien expiré':'Noter les joueurs'}</button></div>`).join(''):'<div class="muted">Aucune session de notation.</div>')+'</div>';
}

document.addEventListener('swe:page-view',()=>renderAdminRatingReports());
async function apply(){style();if(E('view-home')?.classList.contains('active')){await renderHomeEvaluationCount();await renderMyRatingLinks()}else if(E('view-tournaments')?.classList.contains('active'))await renderAdminRatingReports()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(apply,250),{once:true});else setTimeout(apply,120);
[600,1500,3000].forEach(ms=>setTimeout(apply,ms));document.addEventListener('swe:rendered',()=>setTimeout(apply,80));document.addEventListener('click',e=>{if(e.target.closest?.('[data-view="home"],[data-view="tournaments"]'))setTimeout(apply,120)});window.addEventListener('pageshow',()=>setTimeout(apply,120));
})();