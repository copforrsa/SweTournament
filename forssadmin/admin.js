(()=>{
'use strict';
const {createClient}=window.supabase;
const BUILD=window.SWE_BUILD_VERSION;
const ADMIN_STORAGE_KEY='swe-forssadmin-auth-v1';
const sb=createClient('https://fbppesfxkvledwjemwsn.supabase.co','sb_publishable_Kl3HDD4S08YC1EB-cWJKaQ_e9gCbygp',{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:ADMIN_STORAGE_KEY}});
const E=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
const eur=c=>((Number(c)||0)/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
const dt=v=>{if(!v)return '—';try{return new Date(v).toLocaleString('fr-FR')}catch(_){return String(v)}};
const val=(o,...keys)=>{for(const k of keys)if(o&&o[k]!==undefined&&o[k]!==null)return o[k];return null};
let ready=false,active='overview',checking=false;
let cache={workspaces:[],players:[],organizers:[],payments:[],coorganizers:[],complexes:[],pitches:[],catalog:{},actions:{},settings:{},quotaRequests:[],disputes:[],signupRequests:[],audit:[]};
function showLogin(msg=''){ready=false;stopMatchCenter();matchCenterRows=[];matchCenterMarkup=null;matchCenterLoaded=false;E('adminShell').classList.add('hidden');E('adminLogin').classList.remove('hidden');E('adminError').textContent=msg}
function showShell(){ready=true;E('adminLogin').classList.add('hidden');E('adminShell').classList.remove('hidden');route(active)}
async function ensureSuper(){if(checking)return ready;checking=true;try{const {data:s,error}=await sb.auth.getSession();if(error||!s?.session)return false;const {data,error:roleError}=await sb.rpc('is_platform_super_admin');if(!roleError&&data===true)window.SWEJournalSession?.(sb,s.session.user.id);return !roleError&&data===true}finally{checking=false}}
async function login(){const email=E('adminEmail').value.trim(),password=E('adminPassword').value;E('adminError').textContent='Connexion…';const {error}=await sb.auth.signInWithPassword({email,password});if(error)return showLogin(error.message);if(!await ensureSuper()){await sb.auth.signOut({scope:'local'});return showLogin('Accès refusé : ce compte n’est pas Super Admin.')}showShell();await refreshAll()}
function bindAuth(){E('adminLoginBtn').onclick=login;E('adminPassword').addEventListener('keydown',e=>{if(e.key==='Enter')login()});E('adminLogout').onclick=async()=>{await sb.auth.signOut({scope:'local'});showLogin()};sb.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT')showLogin();else if(session&&ready){E('adminLogin').classList.add('hidden');E('adminShell').classList.remove('hidden')}})}
function nav(){document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{if(b.dataset.view!==active)route(b.dataset.view)})}
function route(view){if(view!=='matches')stopMatchCenter();active=view;document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));const titles={registrationtests:'Tests inscription',reports:'Rapports',matchtests:'Match test',matches:'Tous les matchs',roster98:'Compositions terminées',overview:'Vue d’ensemble',spaces:'Espaces clients',organizers:'Organisateurs',players:'Joueurs SWÉ',subscriptions:'Abonnements & modules',venues:'Complexes & terrains',places:'Lieux de match',visuals:'Visuels publics',payments:'Paiements & suivi',settings:'Paramètres plateforme',security:'Logs & sécurité',support:'Support'};E('pageTitle').textContent=titles[view]||'Super Admin';render(view)}
async function rpc(name,args){const r=await sb.rpc(name,args);if(r.error)throw r.error;return r.data}
async function safeRpc(name,args,fallback=[]){try{return await rpc(name,args)}catch(e){console.warn(name,e);return fallback}}
let loadingDirectoryData=false;
async function refreshAll(){if(loadingDirectoryData)return;loadingDirectoryData=true;E('content').innerHTML='<div class="loading">Chargement des données Super Admin…</div>';try{const results=await Promise.all([rpc('super_admin_get_workspaces_v5'),rpc('super_admin_get_all_group_players_v2'),rpc('super_admin_get_organizer_accounts_v1'),rpc('super_admin_get_payment_overview_v1'),rpc('super_admin_get_complexes_v1'),rpc('super_admin_get_sales_catalog_v1'),rpc('super_admin_get_action_center_v1'),rpc('super_admin_get_platform_settings'),safeRpc('super_admin_get_sports_pitches_v1'),safeRpc('super_admin_get_coorganizer_quota_requests'),safeRpc('super_admin_get_identity_disputes'),safeRpc('super_admin_get_player_signup_requests'),safeRpc('super_admin_get_audit_logs_v1',{p_limit:100}),safeRpc('super_admin_get_coorganizer_billing_v1')]);cache={workspaces:Array.isArray(results[0])?results[0]:[],players:Array.isArray(results[1])?results[1]:[],organizers:Array.isArray(results[2])?results[2]:[],payments:Array.isArray(results[3])?results[3]:[],complexes:Array.isArray(results[4])?results[4]:[],catalog:results[5]||{},actions:results[6]||{},settings:results[7]||{},pitches:Array.isArray(results[8])?results[8]:[],quotaRequests:Array.isArray(results[9])?results[9]:[],disputes:Array.isArray(results[10])?results[10]:[],signupRequests:Array.isArray(results[11])?results[11]:[],audit:Array.isArray(results[12])?results[12]:[],coorganizers:Array.isArray(results[13])?results[13]:[]};loadingDirectoryData=false;await render(active)}catch(e){loadingDirectoryData=false;E('content').innerHTML='<div class="card"><b>Impossible de charger certaines données.</b><div class="muted">'+esc(e.message||e)+'</div></div>'}}
function head(title,desc,action=''){return `<div class="view-title"><div><h3>${title}</h3><p class="muted">${desc}</p></div>${action}</div>`}
function render(view){if(!ready||loadingDirectoryData)return;return ({registrationtests:renderRegistrationPreview,reports:renderReports,matchtests:renderMatchTests,matches:renderMatchCenter,roster98:renderRosterCorrections98,overview:renderOverview,spaces:renderSpaces,organizers:renderOrganizers,players:renderPlayers,subscriptions:renderSubscriptions,venues:renderVenues,places:renderPlaces,visuals:renderVisuals,payments:renderPayments,settings:renderSettings,security:renderSecurity,support:renderSupport}[view]||renderOverview)()}
function actionBtn(label,act,id,cls='ghost'){return `<button class="btn ${cls} mini" data-action="${act}" data-id="${esc(id||'')}">${label}</button>`}
function confirmAction(message){return window.confirm(message)}
function modal(title,body,onSave,saveLabel='Enregistrer'){document.getElementById('saModal')?.remove();const wrap=document.createElement('div');wrap.id='saModal';wrap.className='modal-backdrop';wrap.innerHTML=`<div class="modal-card"><div class="modal-head"><h3>${esc(title)}</h3><button type="button" class="btn ghost" data-close>✕</button></div><div class="modal-body">${body}</div><div class="modal-error" id="modalError"></div><div class="modal-actions"><button type="button" class="btn ghost" data-close>Annuler</button><button type="button" class="btn primary" id="modalSave">${esc(saveLabel)}</button></div></div>`;document.body.appendChild(wrap);wrap.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>wrap.remove());if(onSave)E('modalSave').onclick=async()=>{const b=E('modalSave');b.disabled=true;E('modalError').textContent='';try{await onSave(wrap);wrap.remove()}catch(e){E('modalError').textContent=e.message||String(e);b.disabled=false}};return wrap}
function input(label,id,value='',type='text'){return `<label class="form-field"><span>${esc(label)}</span><input id="${id}" type="${type}" ${type==='number'?'min="0" step="any"':''} value="${esc(value??'')}"></label>`}
function select(label,id,opts,value){return `<label class="form-field"><span>${esc(label)}</span><select id="${id}">${opts.map(o=>`<option value="${esc(o[0])}" ${String(o[0])===String(value)?'selected':''}>${esc(o[1])}</option>`).join('')}</select></label>`}
function check(label,id,value){return `<label class="check-line"><input id="${id}" type="checkbox" ${value?'checked':''}><span>${esc(label)}</span></label>`}
function renderOverview(){const paid=cache.workspaces.filter(w=>String(w.subscription_plan||'free').toLowerCase()!=='free').length,acts=Number(cache.actions?.total_actions||0),pendingQuota=cache.quotaRequests.filter(x=>x.status==='pending').length;E('content').innerHTML=head('Pilotage plateforme','Vue synthétique et points nécessitant une action.','<button class="btn ghost" id="refresh">↻ Actualiser</button>')+`<div class="grid stats"><div class="card stat"><span>Espaces</span><b>${cache.workspaces.length}</b></div><div class="card stat"><span>Joueurs</span><b>${cache.players.length}</b></div><div class="card stat"><span>Organisateurs</span><b>${cache.organizers.length}</b></div><div class="card stat"><span>Offres payantes</span><b>${paid}</b></div></div><div class="grid settings" style="margin-top:12px"><div class="card"><b>🔔 Centre d’actions</b><div class="big-number">${acts}</div><div class="muted">élément(s) nécessitant une attention</div></div><div class="card"><b>👥 Demandes co-gestionnaires</b><div class="big-number">${pendingQuota}</div><div class="muted">demande(s) en attente</div></div></div>`;E('refresh').onclick=refreshAll}
function workspaceById(id){return cache.workspaces.find(w=>String(w.workspace_id)===String(id))}
function workspaceModal(w){const plans=(cache.catalog?.plans||[]).map(p=>[p.code,p.name||p.code]);const body=`<div class="grid form-grid">${input('Nom de l’espace','mWsName',w.workspace_name||'')}${input('Prénom admin','mFirst',w.admin_first_name||'')}${input('Nom admin','mLast',w.admin_last_name||'')}${input('Téléphone admin','mPhone',w.admin_phone||'','tel')}${select('Abonnement','mPlan',plans.length?plans:[['free','FREE'],['standard','STANDARD'],['pro','PRO']],w.subscription_plan||'free')}${input('Joueurs max','mPlayers',w.max_players_cap??15,'number')}${input('Co-gestionnaires max','mCoorg',w.max_coorganizers??0,'number')}</div><div class="grid checks">${check('Accès public actif','mPublic',w.public_enabled!==false)}${check('Accès spécial','mSpecial',!!w.special_access_enabled)}${check('Tournois','mTour',!!w.tournaments_enabled)}${check('Ligue','mLeague',!!w.league_enabled)}${check('Classements','mRank',!!w.rankings_enabled)}${check('Notes joueurs','mRatings',!!w.player_ratings_enabled)}${check('Top Player','mTop',!!w.top_player_enabled)}${check('Notes matchs','mMatchRatings',!!w.match_ratings_enabled)}${check('3e mi-temps','mThird',!!w.third_half_enabled)}${check('Paiements','mPayments',!!w.payments_enabled)}${check('Validation équipes','mReview',!!w.team_review_enabled)}${check('Offre lancement 60 jours','mTrial',!!w.trial_ends_at)}</div>`;modal('Gérer '+(w.workspace_name||'espace'),body,async()=>{await rpc('super_admin_rename_workspace',{p_workspace_id:w.workspace_id,p_name:E('mWsName').value});await rpc('super_admin_update_admin_profile',{p_workspace_id:w.workspace_id,p_first_name:E('mFirst').value,p_last_name:E('mLast').value,p_phone:E('mPhone').value});await rpc('super_admin_set_subscription_modules_v1',{p_workspace_id:w.workspace_id,p_subscription_plan:E('mPlan').value,p_special_access_enabled:E('mSpecial').checked,p_max_players_cap:Math.max(1,Number(E('mPlayers').value)||15),p_max_coorganizers:Math.max(0,Number(E('mCoorg').value)||0),p_tournaments_enabled:E('mTour').checked,p_league_enabled:E('mLeague').checked,p_rankings_enabled:E('mRank').checked,p_player_ratings_enabled:E('mRatings').checked,p_third_half_enabled:E('mThird').checked,p_top_player_enabled:E('mTop').checked,p_match_ratings_enabled:E('mMatchRatings').checked,p_payments_enabled:E('mPayments').checked,p_team_review_enabled:E('mReview').checked,p_public_enabled:E('mPublic').checked});const trialWanted=E('mTrial').checked,trialNow=!!w.trial_ends_at;if(trialWanted!==trialNow)await rpc('super_admin_set_launch_trial_v1',{p_workspace_id:w.workspace_id,p_enabled:trialWanted});await refreshAll()})}
function transferWorkspace(w){const body=`${input('Email du nouvel administrateur','trEmail','','email')}<div class="grid form-grid">${input('Prénom','trFirst','')}${input('Nom','trLast','')}${input('Téléphone','trPhone','','tel')}</div>${check('Conserver l’ancien administrateur comme co-gestionnaire','trKeep',false)}`;modal('Transférer '+w.workspace_name,body,async()=>{if(!confirmAction('Confirmer le transfert de cet espace vers ce nouvel administrateur ?'))throw new Error('Transfert annulé.');await rpc('super_admin_transfer_workspace_admin',{p_workspace_id:w.workspace_id,p_new_owner_email:E('trEmail').value,p_first_name:E('trFirst').value,p_last_name:E('trLast').value,p_phone:E('trPhone').value,p_keep_previous_as_coorganizer:E('trKeep').checked});await refreshAll()},'Transférer')}
function createWorkspace(){const body=`<div class="grid form-grid">${input('Nom de l’espace','cwName','')}${input('Email administrateur existant','cwEmail','','email')}${input('Co-gestionnaires inclus','cwCoorg',3,'number')}</div><div class="grid checks">${check('Tournois','cwTour',true)}${check('Ligue','cwLeague',false)}${check('Classements','cwRank',true)}</div>`;modal('Créer un espace client',body,async()=>{await rpc('super_admin_create_workspace_for_admin',{p_name:E('cwName').value,p_owner_email:E('cwEmail').value,p_max_coorganizers:Number(E('cwCoorg').value)||0,p_tournaments_enabled:E('cwTour').checked,p_league_enabled:E('cwLeague').checked,p_rankings_enabled:E('cwRank').checked});await refreshAll()},'Créer')}
function renderSpaces(){const rows=cache.workspaces.map(w=>`<tr><td><b>${esc(w.workspace_name)}</b><div class="muted">${esc(w.workspace_id)}</div></td><td>${esc(w.owner_email||'')}<div class="muted">${esc([w.admin_first_name,w.admin_last_name].filter(Boolean).join(' '))}</div></td><td><span class="pill">${esc(String(w.subscription_plan||'free').toUpperCase())}</span>${w.trial_ends_at?'<div class="muted">🎁 jusqu’au '+esc(dt(w.trial_ends_at))+'</div>':''}</td><td>${w.public_enabled===false?'Public coupé':'Actif'}</td><td>${esc(w.max_players_cap??'—')}</td><td>${esc(w.max_coorganizers??'—')}</td><td class="actions">${actionBtn('Gérer','workspace-edit',w.workspace_id,'primary')}${actionBtn('Transférer','workspace-transfer',w.workspace_id)}${actionBtn('Supprimer','workspace-delete',w.workspace_id,'danger')}</td></tr>`).join('');E('content').innerHTML=head('Espaces clients','Création, offre, modules, limites, transfert et suppression.','<button class="btn primary" id="newWorkspace">＋ Nouvel espace</button>')+`<div class="card table-wrap"><table><thead><tr><th>Espace</th><th>Admin</th><th>Offre</th><th>Statut</th><th>Joueurs</th><th>Co-gest.</th><th>Actions</th></tr></thead><tbody>${rows||'<tr><td colspan="7">Aucun espace.</td></tr>'}</tbody></table></div>`;E('newWorkspace').onclick=createWorkspace;bindTableActions()}
function organizerModal(o){const limit=val(o,'free_workspace_limit')||1;const body=`<div class="card soft"><b>${esc(o.email||'')}</b><div class="muted">Compte : ${esc(o.user_id||'')}</div></div>${input('Nombre d’espaces gratuits autorisés','orgLimit',limit,'number')}${input('Note interne','orgNote',val(o,'limit_note')||'')}`;modal('Gérer l’organisateur',body,async()=>{await rpc('super_admin_set_organizer_free_workspace_limit',{p_user_id:o.user_id,p_limit:Math.max(1,Number(E('orgLimit').value)||1),p_note:E('orgNote').value});await refreshAll()})}
function renderOrganizers(){const rows=cache.organizers.flatMap(o=>{const ws=Array.isArray(o.workspaces)?o.workspaces:[];if(!ws.length)return [`<tr><td>${esc(o.email||'')}</td><td>—</td><td>—</td><td>—</td><td>${actionBtn('Gérer compte','organizer-edit',o.user_id,'primary')}</td></tr>`];return ws.map((w,i)=>`<tr><td>${i===0?`<b>${esc(o.email||'')}</b><div class="muted">Dernière connexion : ${esc(dt(o.last_sign_in_at))}</div>`:''}</td><td><b>${esc(w.workspace_name||'')}</b></td><td>${esc(String(w.subscription_plan||'free').toUpperCase())}</td><td>${w.trial_ends_at?'🎁 '+esc(dt(w.trial_ends_at)):'—'}</td><td class="actions">${actionBtn('Compte','organizer-edit',o.user_id,'primary')}${actionBtn('Espace','workspace-edit',w.workspace_id)}</td></tr>`)}).join('');E('content').innerHTML=head('Organisateurs','Gestion du compte organisateur et de chacun de ses espaces.')+`<div class="card table-wrap"><table><thead><tr><th>Compte</th><th>Espace</th><th>Offre</th><th>Lancement</th><th>Actions</th></tr></thead><tbody>${rows||'<tr><td colspan="5">Aucun organisateur.</td></tr>'}</tbody></table></div>`;bindTableActions()}
function findOrganizer(id){return cache.organizers.find(o=>String(o.user_id)===String(id))}
function playerModal(p){const body=`<div class="grid form-grid">${input('Nom du joueur','plName',p.player_name||'')}${input('ID groupe','plCode',p.group_player_code||'')}</div><div class="grid checks">${check('Fiche active','plActive',p.active!==false)}${check('Membre du groupe','plMember',p.is_group_member!==false)}</div><div class="card soft"><b>Identité SWÉ</b><div class="muted">SWÉ ID : ${esc(p.swe_player_id||'—')} • ${p.linked_account?'Compte lié : '+esc(p.linked_email||''):'Aucun compte lié'}</div></div>`;modal('Modifier '+(p.player_name||'joueur'),body,async()=>{await rpc('super_admin_update_player_v1',{p_player_id:p.player_id,p_name:E('plName').value,p_active:E('plActive').checked,p_is_group_member:E('plMember').checked});await refreshAll()})}
let playerListVersion=0;
let controls59={},archives59=false;
function status59(id){
 const c=controls59[id];if(!c)return '';
 return ' <span class="pill warn">'+({suspended:'Suspendu',banned:'Banni jusqu’au '+new Date(c.expiry).toLocaleDateString('fr-FR',{timeZone:'America/Martinique'}),archived:'Archivé'}[c.mode]||'')+'</span>';
}
function manage59(p,remove=false){
 const id=p.player_id,c=controls59[id],archived=c?.mode==='archived',linked=p.linked_user_id||null;
 if(remove&&!archived)return;
 const title=remove?'Suppression définitive':archived?'Restaurer le joueur':'Gérer le joueur';
 const info=linked?'Cette action concerne le compte SWÉ et toutes ses fiches de groupe.':'Fiche sans compte lié. Cette action concerne uniquement ce joueur dans ce groupe.';
 const body='<h3>'+esc(p.player_name)+'</h3><p>'+esc(p.workspace_name)+' · '+esc(p.group_player_code)+' '+status59(id)+'</p><p>'+info+'</p>'+(c?'<p>Motif actuel · '+esc(c.reason)+'</p>':'');
 const options=remove?'<p><b>Action irréversible.</b> '+(linked?'Le compte de connexion et le profil seront supprimés. ':'')+'Les fiches seront anonymisées pour conserver les résultats sportifs.</p><label>Tape SUPPRIMER pour confirmer<input autocomplete="off" id="confirm59"></label>':archived?'<p>Le joueur pourra de nouveau s’inscrire.</p>':
 '<label>Décision<select id="action59"><option value="">Choisir une action</option>'+(c?'<option value="restore">Lever la restriction</option>':'')+'<option value="suspended">Suspendre jusqu’à réactivation</option><option value="banned">Bannir pour une durée</option><option value="archived">Archiver et bloquer l’accès</option></select></label><div id="duration59" hidden><label>Durée en jours<input id="days59" type="number" min="1" max="3650" step="1" value="7"></label><p>Retour automatique à la fin de la durée choisie.</p></div><div id="reason59" hidden><label>Motif interne<textarea maxlength="240" rows="3" style="width:100%"></textarea></label></div>';
 const el=modal(title,body+options,async wrap=>{
  const action=remove?'delete':archived?'restore':wrap.querySelector('#action59').value;
  const reason_text=wrap.querySelector('textarea')?.value.trim()||'';
  const days_count=action==='banned'?Number(wrap.querySelector('#days59').value):null;
  const confirmation=wrap.querySelector('#confirm59')?.value||'';
  if(!action)throw Error('Choisis une action.');
  if(remove&&confirmation!=='SUPPRIMER')throw Error('Tape SUPPRIMER pour confirmer.');
  if(!['restore','delete'].includes(action)&&!reason_text)throw Error('Indique le motif.');
  if(days_count!==null&&(!Number.isInteger(days_count)||days_count<1||days_count>3650))throw Error('Choisis entre 1 et 3 650 jours.');
  await rpc('manage_player59',{target:id,expected_user:linked,action,reason_text,days_count,confirmation});
  await refreshAll();
 },remove?'Supprimer définitivement':archived?'Restaurer':'Confirmer');
 const save=el.querySelector('#modalSave');
 if(remove){save.className='btn danger';save.disabled=true;el.querySelector('input').oninput=e=>save.disabled=e.target.value!=='SUPPRIMER'}
 const select=el.querySelector('select');
 if(select){
  const choices=document.createElement('div');choices.className='toolbar';
  select.closest('label').hidden=true;
  select.closest('label').after(choices);
  for(const opt of [...select.options].slice(1)){
   const btn=document.createElement('button');btn.type='button';btn.className='btn ghost';btn.textContent=opt.textContent;btn.dataset.decision=opt.value;
   btn.onclick=()=>{select.value=opt.value;select.onchange();for(const el of choices.children){el.className=el===btn?'btn primary':'btn ghost';el.setAttribute('aria-pressed',String(el===btn))}};
   choices.append(btn);
  }
  save.disabled=true;select.onchange=()=>{save.disabled=!select.value;el.querySelector('#duration59').hidden=select.value!=='banned';el.querySelector('#reason59').hidden=!select.value||select.value==='restore'}}
}
async function renderPlayers(){
 const version=++playerListVersion;
 E('content').innerHTML='<div class="loading">Chargement des joueurs…</div>';
 let tests,states;try{[tests,states]=await Promise.all([rpc('super_admin_get_test_players'),rpc('player_controls59')]);}catch(e){if(active==='players')E('content').innerHTML='<div class="card">'+esc(e.message)+'</div>';return;}if(active!=='players'||version!==playerListVersion)return;
 controls59=states||{};
 const testIds=new Set(tests.map(p=>p.player_id));
 const available=p=>!testIds.has(p.player_id)&&controls59[p.player_id]?.mode!=='deleted';
 const archived=p=>controls59[p.player_id]?.mode==='archived';
 const total=cache.players.filter(p=>available(p)&&archived(p)).length;
 const rows=cache.players.filter(p=>available(p)&&archived(p)===archives59).map(p=>`<tr><td><b>${esc(p.player_name||'Joueur')}</b>${status59(p.player_id)}${p.active===false?' <span class="pill warn">Inactif</span>':''}</td><td>${esc(p.workspace_name||'')}</td><td>${esc(p.group_player_code||'—')}</td><td>${esc(p.swe_player_id||'—')}</td><td>${p.linked_account?'✅ '+esc(p.linked_email||'Lié'):'⚪ Non lié'}</td><td class="actions">${archives59?actionBtn('Restaurer','manage59',p.player_id,'primary')+actionBtn('Supprimer définitivement','remove59',p.player_id,'danger'):actionBtn('Gérer le joueur','manage59',p.player_id,'primary')+actionBtn('Modifier','player-edit',p.player_id,'ghost')+(actionBtn('Phrases','portrait58',p.player_id)+(p.linked_account&&!controls59[p.player_id]?actionBtn('Dissocier identité','player-unlink',p.player_id,'danger'):''))}</td></tr>`).join('');
 E('content').innerHTML=head('Joueurs SWÉ','Les joueurs fictifs sont regroupés séparément des membres réels.')+`<div class="toolbar"><button id="list59" class="btn ${archives59?'ghost':'primary'}">Joueurs</button><button id="archive59" class="btn ${archives59?'primary':'ghost'}">Archives (${total})</button></div><div id="playerMerge"></div><div class="toolbar"><input id="playerSearch" placeholder="Rechercher joueur, groupe, email…"></div><details class="card" style="margin-bottom:18px;border-color:#ddbc65"><summary><b>🧪 Joueurs test · ${tests.length}</b></summary><p class="muted">Joueurs générés pour les tests. Leur groupe d’origine est conservé pour le fonctionnement des matchs.</p><button id="deleteAllTestPlayers" class="btn danger">Supprimer tous les joueurs test</button><p id="testPlayersFeedback" role="status"></p><div class="table-wrap"><table><thead><tr><th>Joueur test</th><th>Origine</th><th>État</th></tr></thead><tbody id="testPlayersBody">${tests.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+esc(p.workspace_name)+'</td><td>'+(p.protected?'Protégé : lié à un compte':'Fictif')+'</td></tr>').join('')||'<tr><td colspan="3">Aucun joueur test.</td></tr>'}</tbody></table></div></details><div class="card table-wrap"><table><thead><tr><th>Joueur</th><th>Groupe</th><th>ID groupe</th><th>ID SWÉ</th><th>Compte</th><th>Actions</th></tr></thead><tbody id="playersBody">${rows||'<tr><td colspan="6">Aucun joueur.</td></tr>'}</tbody></table></div>`;
 E('list59').onclick=()=>{archives59=false;renderPlayers()};
 E('archive59').onclick=()=>{archives59=true;renderPlayers()};
 if(archives59){E('testPlayersBody').closest('details').hidden=true}
 if(!archives59)window.mountPlayerMerge(E('playerMerge'),
   () => cache.players.filter(p => available(p)&&!controls59[p.player_id]).map(p => ({...p,id:p.player_id,name:p.player_name})),
   (source,target) => rpc('merge_workspace_players',{p_source:source,p_target:target}),
   source => {
     cache.players=cache.players.filter(p=>p.player_id!==source);
     E('playersBody')?.querySelector('[data-id="'+source+'"]')?.closest('tr')?.remove();
   });
 document.dispatchEvent(new Event('swe:admin-player-list-ready'));
 E('playerSearch').oninput=e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('#playersBody tr,#testPlayersBody tr').forEach(tr=>tr.hidden=!tr.textContent.toLowerCase().includes(q))};bindTableActions();
 const ids=tests.filter(p=>!p.protected).map(p=>p.player_id);E('deleteAllTestPlayers').disabled=!ids.length;
 E('deleteAllTestPlayers').onclick=async e=>{if(!confirmAction('Supprimer définitivement les '+ids.length+' joueurs fictifs du groupe Joueurs test, ainsi que leurs inscriptions, affectations, buts et passes de test ? Les comptes réels sont conservés.'))return;const button=e.currentTarget;button.disabled=true;try{const n=await rpc('super_admin_delete_test_players',{p_player_ids:ids});if(active==='players'){await refreshAll();if(E('testPlayersFeedback'))E('testPlayersFeedback').textContent=n+' joueurs test supprimés.';}}catch(error){if(E('testPlayersFeedback'))E('testPlayersFeedback').textContent=error.message;button.disabled=false;}};
}

async function editPortrait58(p){
 const pid=p.player_id,previous=await rpc('admin_portrait58',{pid});
 const wrap=modal('Phrases de '+p.player_name,`<p class="muted">${esc(p.workspace_name)}</p>
 <label>Portrait habituel<textarea rows="3" maxlength="240" id="normal58" style="width:100%">${esc(previous.portrait)}</textarea></label>
 <p class="muted">Visible sur la feuille d’inscription et dans le profil du joueur.</p>
 <label>Édition spéciale du mois<textarea rows="8" id="monthly58" style="width:100%">${esc(previous.monthly.join('\n'))}</textarea></label>
 <p class="muted">Une phrase publique par ligne, 240 caractères maximum. Une seule est tirée au sort lors du premier SWÉ du mois. Sans phrase personnalisée, le message du groupe prend le relais.</p>
 <button type="button" class="btn ghost" id="notes58">Anecdotes privées du groupe</button>`,async el=>{
 const normal=el.querySelector('#normal58').value.trim(),jokes=el.querySelector('#monthly58').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 await rpc('admin_portrait58',{pid,normal,jokes,previous});
 });
 wrap.querySelector('#notes58').onclick=()=>window.openPrivateNotes58(pid,p.player_name,sb);
}
function playerById(id){return cache.players.find(p=>String(p.player_id)===String(id))}
function planModal(p={}){const body=`<div class="grid form-grid">${p.id?'<input type="hidden" id="planCode" value="'+esc(p.code)+'">':input('Code','planCode',p.code||'')}${input('Titre public de la formule','planName',p.name||'')}${input('Prix mensuel €','planMonthly',(Number(p.monthly_price_cents)||0)/100,'number')}${input('Prix annuel €','planAnnual',(Number(p.annual_price_cents)||0)/100,'number')}${input('Joueurs max','planPlayers',p.max_players||15,'number')}${input('Co-gestionnaires max','planCoorg',p.max_coorganizers||0,'number')}</div><label class="form-field"><span>Description</span><textarea id="planDesc">${esc(p.description||'')}</textarea></label><div class="grid checks">${check('Actif','planActive',p.active!==false)}${check('Gratuit','planFree',!!p.is_free)}${check('Tournois','planTour',p.tournaments_enabled!==false)}${check('Ligue','planLeague',!!p.league_enabled)}${check('Classements','planRank',p.rankings_enabled!==false)}${check('Notes joueurs','planRatings',!!p.player_ratings_enabled)}${check('3e mi-temps','planThird',!!p.third_half_enabled)}${check('Top Player','planTop',!!p.top_player_enabled)}${check('Notes matchs','planMatch',!!p.match_ratings_enabled)}${check('Paiements','planPayments',!!p.payments_enabled)}${check('Validation équipes','planReview',!!p.team_review_enabled)}</div>`;modal(p.id?'Modifier l’abonnement':'Nouvel abonnement',body,async()=>{await rpc('super_admin_save_subscription_plan_v1',{p_id:p.id||null,p_code:E('planCode').value,p_name:E('planName').value,p_description:E('planDesc').value,p_active:E('planActive').checked,p_is_free:E('planFree').checked,p_monthly_price_cents:Math.round((Number(E('planMonthly').value)||0)*100),p_annual_price_cents:Math.round((Number(E('planAnnual').value)||0)*100),p_max_players:Math.max(1,Number(E('planPlayers').value)||15),p_max_coorganizers:Math.max(0,Number(E('planCoorg').value)||0),p_tournaments_enabled:E('planTour').checked,p_league_enabled:E('planLeague').checked,p_rankings_enabled:E('planRank').checked,p_player_ratings_enabled:E('planRatings').checked,p_third_half_enabled:E('planThird').checked,p_top_player_enabled:E('planTop').checked,p_match_ratings_enabled:E('planMatch').checked,p_payments_enabled:E('planPayments').checked,p_team_review_enabled:E('planReview').checked,p_sort_order:p.sort_order||100});await refreshAll()})}
function moduleModal(m={}){const body=`<div class="grid form-grid">${input('Clé module','modKey',m.module_key||'')}${input('Nom','modName',m.name||'')}${select('Facturation','modBilling',[['one_time','Une fois'],['monthly','Mensuel'],['annual','Annuel']],m.billing_mode||'one_time')}${input('Prix €','modPrice',(Number(m.price_cents)||0)/100,'number')}${input('Crédits','modCredits',m.credits||0,'number')}</div><label class="form-field"><span>Description</span><textarea id="modDesc">${esc(m.description||'')}</textarea></label>${check('Actif','modActive',m.active!==false)}`;modal(m.id?'Modifier le module':'Nouveau module',body,async()=>{await rpc('super_admin_save_module_offer_v1',{p_id:m.id||null,p_module_key:E('modKey').value,p_name:E('modName').value,p_description:E('modDesc').value,p_billing_mode:E('modBilling').value,p_price_cents:Math.round((Number(E('modPrice').value)||0)*100),p_credits:Math.max(0,Number(E('modCredits').value)||0),p_active:E('modActive').checked,p_sort_order:m.sort_order||100});await refreshAll()})}
function renderSubscriptions(){const plans=Array.isArray(cache.catalog?.plans)?cache.catalog.plans:[],mods=Array.isArray(cache.catalog?.modules)?cache.catalog.modules:[];E('content').innerHTML=head('Abonnements & modules','Titres et options publiés sur les pages offres. Les droits modifiés s’appliquent aux nouvelles souscriptions ; les espaces existants gardent leurs réglages.','<div class="actions"><button class="btn primary" id="newPlan">＋ Abonnement</button><button class="btn ghost" id="newModule">＋ Module</button></div>')+`<p><a class="btn ghost" href="/offres.html" target="_blank" rel="noopener">Voir les offres côté client ↗</a></p><h3>Abonnements</h3><div class="grid settings">${plans.map(p=>`<div class="card"><div class="card-head"><div><b>${esc(p.name||p.code)}</b><div class="muted">${esc(p.code||'')}</div></div><span class="pill">${p.active===false?'Inactif':p.is_free?'Gratuit':eur(p.monthly_price_cents)+'/mois'}</span></div><div class="muted">${esc(p.description||'')}</div><div class="actions" style="margin-top:10px">${actionBtn('Modifier','plan-edit',p.id,'primary')}</div></div>`).join('')||'<div class="card empty">Aucun abonnement.</div>'}</div><h3>Modules</h3><div class="grid settings">${mods.map(m=>`<div class="card"><div class="card-head"><b>${esc(m.name||m.module_key)}</b><span class="pill">${m.active===false?'Inactif':eur(m.price_cents)}</span></div><div class="muted">${esc(m.description||'')}</div><div class="actions" style="margin-top:10px">${actionBtn('Modifier','module-edit',m.id,'primary')}</div></div>`).join('')||'<div class="card empty">Aucun module.</div>'}</div>`;E('newPlan').onclick=()=>planModal({});E('newModule').onclick=()=>moduleModal({});bindTableActions()}
function planById(id){return (cache.catalog?.plans||[]).find(x=>String(x.id)===String(id))}
function moduleById(id){return (cache.catalog?.modules||[]).find(x=>String(x.id)===String(id))}
function complexModal(c={}){const body=`<div class="grid form-grid">${input('Nom du complexe','cxName',c.name||'')}${input('Ville','cxCity',c.city||'')}${input('Prix dimanche €','cxSunday',(Number(c.onsite_sunday_price_cents)||0)/100,'number')}${input('Prix semaine €','cxWeek',(Number(c.onsite_weekday_price_cents)||0)/100,'number')}</div>${check('Complexe actif','cxActive',c.active!==false)}`;modal(c.complex_id?'Modifier le complexe':'Nouveau complexe',body,async()=>{const id=await rpc('super_admin_manage_sports_complex',{p_action:c.complex_id?'update':'create',p_id:c.complex_id||null,p_name:E('cxName').value,p_city:E('cxCity').value,p_active:E('cxActive').checked});await rpc('super_admin_update_sports_complex_pricing',{p_complex_id:id||c.complex_id,p_sunday_cents:Math.round((Number(E('cxSunday').value)||0)*100),p_weekday_cents:Math.round((Number(E('cxWeek').value)||0)*100)});await refreshAll()})}
function pitchModal(complexId,p={}){const body=`${input('Nom du terrain','pitchName',p.name||'')}${check('Terrain actif','pitchActive',p.active!==false)}`;modal(p.pitch_id?'Modifier le terrain':'Ajouter un terrain',body,async()=>{await rpc('super_admin_manage_sports_pitch',{p_action:p.pitch_id?'update':'create',p_id:p.pitch_id||null,p_complex_id:complexId,p_name:E('pitchName').value,p_active:E('pitchActive').checked});await refreshAll()})}
async function renderPlaces(p_id=null,p_status=null){
 const root=E('content');
 if(!p_id)root.textContent='Chargement des lieux…';
 try{
  const rows=await rpc('manage_simple_venues_v1',{p_id,p_status});
  if(active!=='places')return;
  rows.sort((a,b)=>Number(b.status==='pending_review')-Number(a.status==='pending_review'));
  const count=rows.filter(v=>v.status==='pending_review').length;
  window.dispatchEvent(new CustomEvent('places67',{detail:rows}));
  root.innerHTML='<header class="places67"><div><small>SWÉ · GESTION DES TERRAINS</small><h2>Lieux de match</h2><p>La validation rend le terrain accessible à tous. Son auteur peut déjà l’utiliser pour ses matchs.</p><strong>'+count+' à traiter · '+rows.filter(v=>v.shared&&v.status==='active').length+' publié(s) · '+rows.length+' au total</strong></div><button class="btn" id="newPlace">＋ Ajouter un lieu</button></header>'+
   rows.map(x=>{
    const published=x.status==='active',label=x.suspended?'Suspendu':!x.shared?'Privé':published?'Publié':x.status==='hidden'?'Refusé':'En attente';
    return '<article class="card venue-card place67" data-place="'+esc(x.id)+'" data-state="'+esc(x.suspended?'suspended':x.status)+'"><div class="card-head"><b>'+esc(x.name)+'</b><strong>'+label+'</strong></div><p>'+esc(x.owner)+' · '+esc(dt(x.created_at))+'</p><p><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query='+Number(x.latitude)+','+Number(x.longitude)+'">'+esc(x.address)+' ↗</a></p>'+
     '<div class="actions">'+
     (x.suspended?'<button class="btn primary" data-venue68="restore">Réactiver</button>':
      ((x.shared&&!published?'<button class="btn primary" data-venue68="active">Valider et publier</button>':'')+
       (x.shared&&x.status==='pending_review'?'<button class="btn danger" data-venue68="hidden">Refuser</button>':'')+
       (x.status!=='hidden'?'<button class="btn pause68" data-venue68="suspend">Suspendre</button>':'')))+
     '<button class="btn danger" data-venue68="delete">Supprimer</button></div></article>';
   }).join('');
  root.querySelectorAll('.venue-card').forEach((el,i)=>{
   const row=rows[i],sheet=window.VenueSheet.card(row,sb);
   el.insertBefore(sheet,el.querySelector('.actions'));
   const cover=document.createElement('div');cover.className='cover67';el.prepend(cover);
   if(row.photos?.length){
    const show=document.createElement('button');show.textContent='Voir les photos · '+row.photos.length;show.onclick=()=>sheet.querySelector('button')?.click();cover.append(show);
    sb.storage.from('swe-grounds').createSignedUrl(row.photos[0],600).then(({data})=>{
      if(!el.isConnected||!data?.signedUrl)return;
      const img=new Image();img.alt='Terrain '+row.name;img.loading='lazy';img.src=data.signedUrl;cover.prepend(img);
    }).catch(()=>{});
   }
   if(sessionStorage.getItem('place67')===row.id){sessionStorage.removeItem('place67');el.classList.add('sa-focus-row');requestAnimationFrame(()=>el.scrollIntoView({block:'center'}))}
  });
  root.querySelectorAll('[data-venue68]').forEach(b=>b.onclick=()=>{
   const row=rows.find(x=>x.id===b.closest('[data-place]').dataset.place),act=b.dataset.venue68;
   const name='« '+row.name+' »';
   if(act==='delete'&&prompt('Supprimer définitivement '+name+' ? '+(row.linked?'Le lieu sera retiré du catalogue. Les matchs existants garderont leur lieu.':'La fiche sera supprimée.')+' Tape SUPPRIMER pour confirmer.')!=='SUPPRIMER')return;
   if(act==='suspend'&&!confirm('Suspendre '+name+' ? Personne ne pourra le sélectionner pour un nouveau match, y compris son auteur. Les matchs existants restent inchangés.'))return;
   if(act==='restore'&&!confirm('Réactiver '+name+' ? '+(row.prior==='pending_review'?'Le lieu reviendra en attente de validation.':row.shared?'Le lieu sera de nouveau publié.':'Le lieu restera privé.')))return;
   root.querySelectorAll('[data-venue68]').forEach(el=>el.disabled=true);
   renderPlaces(row.id,act);
  });
  E('newPlace').onclick=()=>{
   let picker,sheet;
   const wrap=modal('Ajouter un lieu au catalogue',input('Nom du lieu','venueTitle')+input('Adresse et commune','venueAddress')+'<div id="venueLocationPicker"></div><div id="venueDetails"></div>',async()=>{
    const point=picker?.get(),name=E('venueTitle').value.trim(),address=E('venueAddress').value.trim();
    if(!name||!address)throw Error('Indique le nom du lieu et son adresse ou sa commune.');
    if(!point)throw Error('Sélectionne le point de rendez-vous avec la recherche, la carte ou ta position.');
    await sheet.save({p_name:name,p_address:address,p_latitude:point.lat,p_longitude:point.lon,p_photo_url:null,p_share_on_swe:true});
    picker.destroy();await renderPlaces();
   },'Enregistrer et publier');
   if(!window.SWELocationPicker){E('modalError').textContent='Module de localisation indisponible. Actualise la page.';E('modalSave').disabled=true;return}
   E('modalSave').disabled=true;
   sheet=window.VenueSheet.mount(E("venueDetails"),sb);
   picker=window.SWELocationPicker.mount(E('venueLocationPicker'),{address:E('venueAddress'),onChange:(point)=>{E('modalSave').disabled=!point}});
   wrap.querySelectorAll('[data-close]').forEach(btn=>btn.addEventListener('click',()=>picker.destroy(),{once:true}));
  };
 }catch(e){if(active==='places'){root.textContent=e.message||'Chargement impossible';const retry=document.createElement('button');retry.className='btn';retry.textContent='Actualiser';retry.onclick=()=>renderPlaces();root.append(retry)}}
}
function renderVenues(){const cards=cache.complexes.map(c=>{const pitches=cache.pitches.filter(p=>String(p.complex_id)===String(c.complex_id));return `<div class="card venue-card place67" data-place="'+esc(x.id)+'" data-state="'+esc(x.suspended?'suspended':x.status)+'"><div class="card-head"><div><b>${esc(c.name)}</b><div class="muted">${esc(c.city||'')} • ${c.active===false?'Inactif':'Actif'}</div></div><div class="actions">${actionBtn('Modifier','complex-edit',c.complex_id,'primary')}${actionBtn('Terrain +','pitch-new',c.complex_id)}${actionBtn('Supprimer','complex-delete',c.complex_id,'danger')}</div></div><div class="muted">Dimanche ${eur(c.onsite_sunday_price_cents)} • Semaine ${eur(c.onsite_weekday_price_cents)}</div><div class="pitch-list">${pitches.map(p=>`<div class="pitch-row"><span>${p.active===false?'⚪':'🟢'} <b>${esc(p.name)}</b></span><span class="actions">${actionBtn('Modifier','pitch-edit',p.pitch_id)}${actionBtn('Supprimer','pitch-delete',p.pitch_id,'danger')}</span></div>`).join('')||'<div class="muted">Aucun terrain.</div>'}</div></div>`}).join('');E('content').innerHTML=head('Complexes & terrains','Créer, modifier, tarifer, désactiver et gérer les terrains.','<button class="btn primary" id="newComplex">＋ Nouveau complexe</button>')+`<div class="grid settings">${cards||'<div class="card empty">Aucun complexe.</div>'}</div>`;E('newComplex').onclick=()=>complexModal({});bindTableActions()}
function complexById(id){return cache.complexes.find(c=>String(c.complex_id)===String(id))}
function pitchById(id){return cache.pitches.find(p=>String(p.pitch_id)===String(id))}
let tournamentTestRequest=null,tournamentTestCreating=false;
async function renderRegistrationPreview(){
 E('content').innerHTML=head('Tests de la page d’inscription','Teste le processus complet avec 30 joueurs fictifs dans un espace dédié.')+
 '<div class="card"><h2>Créer un tournoi test complet</h2><p>30 inscrits, des notes de test et 6 équipes de 5 à générer depuis Tournois. Tu contrôles ensuite le tirage, les matchs, les buts, les passes et les remplacements dans les onglets habituels.</p><div class="grid settings"><label>Date du test<input id="testTournamentDate" type="date" required></label><label>Format<select id="testTournamentFormat"><option value="classic">Tournoi classique</option><option value="king_of_pitch">Roi du terrain</option></select></label></div><button class="btn primary" id="createTournamentTest">Créer le tournoi avec 30 joueurs test</button><p id="tournamentTestFeedback" role="status"></p></div><section id="tournamentTestRuns"></section><details class="card" style="margin-top:20px"><summary>Studio de prévisualisation des étapes</summary><a class="btn ghost" href="/registration-preview.html" target="_blank" rel="noopener">Ouvrir en grand ↗</a><iframe id="registrationPreviewFrame" loading="lazy" title="Studio de prévisualisation de la page d’inscription" src="/registration-preview.html" style="display:block;width:100%;height:1300px;border:0"></iframe></details>';
 const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);E('testTournamentDate').value=[tomorrow.getFullYear(),String(tomorrow.getMonth()+1).padStart(2,'0'),String(tomorrow.getDate()).padStart(2,'0')].join('-');
 const showRuns=async()=>{try{const rows=await rpc('super_admin_list_test_tournaments');if(active!=='registrationtests')return;E('tournamentTestRuns').innerHTML=(rows||[]).map(r=>'<div class="card" style="margin-top:16px"><h3>'+esc(r.workspace_name)+'</h3><p>'+esc(r.tournament_date)+' · '+Number(r.player_count||30)+' joueurs · '+esc(r.status)+'</p><div class="actions"><a class="btn primary" href="/?s='+encodeURIComponent(r.short_code)+'" target="_blank" rel="noopener">Voir la page d’inscription ↗</a><a class="btn ghost" href="/?test_tournament='+encodeURIComponent(r.tournament_id)+'" data-test-workspace="'+esc(r.workspace_id)+'" target="_blank" rel="noopener">Administrer le tournoi ↗</a><button class="btn danger" data-delete-tournament-test="'+esc(r.tournament_id)+'">Supprimer ce tournoi test</button></div><p class="muted">Administration avec ta session Super Admin : équipes, matchs, buts, passes et remplacements.</p></div>').join('');E('tournamentTestRuns').querySelectorAll('[data-delete-tournament-test]').forEach(button=>button.onclick=async()=>{
 if(!confirmAction('Supprimer définitivement ce tournoi test, ses inscriptions, équipes et résultats ? Le groupe et ses joueurs restent disponibles.'))return;
 button.disabled=true;try{await rpc('super_admin_manage_test_tournament',{p_tournament_id:button.dataset.deleteTournamentTest,p_action:'delete'});await showRuns();E('tournamentTestFeedback').textContent='Tournoi test supprimé.';}catch(error){E('tournamentTestFeedback').textContent=error.message;button.disabled=false;}
 });}catch(e){if(E('tournamentTestFeedback'))E('tournamentTestFeedback').textContent=e.message;}};
 E('createTournamentTest').onclick=async e=>{if(tournamentTestCreating)return;const date=E('testTournamentDate').value,format=E('testTournamentFormat').value;if(!date)return E('tournamentTestFeedback').textContent='Choisis la date du tournoi.';const key=date+'|'+format;if(tournamentTestRequest?.key!==key)tournamentTestRequest={key,id:crypto.randomUUID()};const button=e.currentTarget;button.disabled=true;tournamentTestCreating=true;E('tournamentTestFeedback').textContent='Création des 30 joueurs et des inscriptions…';try{await rpc('super_admin_create_test_tournament',{p_request_id:tournamentTestRequest.id,p_date:date,p_format:format});tournamentTestRequest=null;if(E('tournamentTestFeedback'))E('tournamentTestFeedback').textContent='Tournoi prêt. Ouvre son espace pour générer les équipes.';await showRuns();}catch(error){if(E('tournamentTestFeedback'))E('tournamentTestFeedback').textContent=error.message;}finally{tournamentTestCreating=false;button.disabled=false;}};
 await showRuns();
}

function renderVisuals(){const rows=cache.workspaces.map(w=>`<tr><td><b>${esc(w.workspace_name)}</b></td><td>${w.public_enabled===false?'🔴 Désactivé':'🟢 Actif'}</td><td class="actions">${actionBtn('Tester consultation','visual-test',w.workspace_id,'primary')}${actionBtn('Copier lien','visual-copy',w.workspace_id)}</td></tr>`).join('');E('content').innerHTML=head('Visuels publics','Tester les accès publics sans utiliser la session Super Admin.')+`<div class="card table-wrap"><table><thead><tr><th>Espace</th><th>Public</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div><div class="card soft" style="margin-top:12px"><b>Inscription tournoi</b><div class="muted">Les liens d’inscription restent générés et vérifiés côté application organisateur, avec ciblage explicite du tournoi.</div></div>`;bindTableActions()}
async function workspacePublicLink(id){const d=await rpc('super_admin_get_workspace_preview_token',{p_workspace_id:id});const token=typeof d==='string'?d:(d?.public_token||d?.token||'');if(!token)throw new Error('Jeton public indisponible.');return location.origin+'/?public='+encodeURIComponent(token)}
function renderPayments(){
 const rows=cache.payments.map(p=>`<tr><td><b>${esc(p.workspace_name||'Espace')}</b></td><td>${esc(p.plan_code||'free')}</td><td>${esc(p.paid_count||0)}</td><td>${eur(p.paid_amount_cents)}</td><td>${p.connect_charges_enabled&&p.connect_payouts_enabled?'🟢 Prêt':'🟠 À configurer'}</td></tr>`).join('');
 const labels={gifted:['Offert','ok'],organizer_paid:['Payé par orga','ok'],self_paid:['Payé par lui-même','ok'],pending_payment:['En attente de paiement','warn']};
 const coRows=cache.coorganizers.map(c=>{const status=labels[c.payment_status]||[c.payment_status||'À vérifier','warn'],canClassify=['gifted','organizer_paid'].includes(c.payment_status);const originControl=canClassify?`<label class="form-field" style="margin-top:8px"><span class="muted">Origine de l’accès</span><select data-coorg-origin data-workspace-id="${esc(c.workspace_id)}" data-user-id="${esc(c.coorganizer_user_id||'')}" data-invite-id="${esc(c.invite_id||'')}"><option value="gifted" ${c.payment_status==='gifted'?'selected':''}>Offert par le Super Admin</option><option value="organizer_paid" ${c.payment_status==='organizer_paid'?'selected':''}>Payé par l’organisateur</option></select></label>`:'';return `<tr data-coorg-payment="${esc(c.payment_status||'unknown')}"><td><b>${esc(c.coorganizer_email||'Email indisponible')}</b><div class="muted">${c.member_status==='active'?'🟢 Accès actif':c.member_status==='suspended'?'⏸️ Accès suspendu':'✉️ Invitation envoyée — non acceptée'}</div></td><td><b>${esc(c.workspace_name||'Espace')}</b><div class="muted">Orga : ${esc(c.organizer_email||'—')}</div></td><td><span class="pill ${status[1]}">${esc(status[0])}</span>${c.billing_period?`<div class="muted">${c.billing_period==='year'?'Annuel':'Mensuel'}</div>`:''}${originControl}</td><td>${c.linked_player_name?'✅ '+esc(c.linked_player_name):'<span class="muted">Non rattaché</span>'}</td><td>${esc(dt(c.payment_updated_at))}</td></tr>`}).join('');
 const counts={gifted:0,organizer_paid:0,self_paid:0,pending_payment:0},giftedInvites=cache.coorganizers.filter(c=>c.payment_status==='gifted'&&c.member_status==='invited').length;cache.coorganizers.forEach(c=>{if(c.payment_status in counts&&!(c.payment_status==='gifted'&&c.member_status==='invited'))counts[c.payment_status]++});
 E('content').innerHTML=head('Paiements & suivi','Suivi des encaissements, de Stripe Connect et des accès co-organisateurs.','<button class="btn ghost" id="payRefresh">↻ Actualiser</button>')+
  `<div class="card table-wrap"><table><thead><tr><th>Espace</th><th>Offre</th><th>Paiements</th><th>Encaissé</th><th>Versements</th></tr></thead><tbody>${rows||'<tr><td colspan="5">Aucune donnée.</td></tr>'}</tbody></table></div>`+
  `<div class="view-title" style="margin-top:24px"><div><h3>Co-organisateurs</h3><p class="muted">L’origine de l’accès et l’acceptation de l’invitation sont suivies séparément.</p></div></div><div class="grid stats"><div class="card stat"><span>Offerts</span><b>${counts.gifted}</b><small class="muted">${giftedInvites?`+ ${giftedInvites} invitation${giftedInvites>1?'s':''} offerte${giftedInvites>1?'s':''} non acceptée${giftedInvites>1?'s':''}`:'Aucune invitation offerte en attente'}</small></div><div class="card stat"><span>Payés par orga</span><b>${counts.organizer_paid}</b></div><div class="card stat"><span>Payés eux-mêmes</span><b>${counts.self_paid}</b></div><div class="card stat"><span>En attente de paiement</span><b>${counts.pending_payment}</b></div></div>`+
  `<div class="toolbar"><input id="coorgPaymentSearch" placeholder="Rechercher un email, un espace ou un membre…"></div><div class="card table-wrap"><table><thead><tr><th>Co-organisateur / email</th><th>Espace / organisateur</th><th>Statut paiement</th><th>Membre rattaché</th><th>Mise à jour</th></tr></thead><tbody id="coorgPaymentRows">${coRows||'<tr><td colspan="5">Aucun co-organisateur ou paiement en attente.</td></tr>'}</tbody></table></div>`;
 E('payRefresh').onclick=refreshAll;
 E('coorgPaymentSearch').oninput=e=>{const q=e.target.value.trim().toLocaleLowerCase('fr');E('coorgPaymentRows').querySelectorAll('tr').forEach(tr=>tr.hidden=!!q&&!tr.textContent.toLocaleLowerCase('fr').includes(q))};
 E('coorgPaymentRows').querySelectorAll('[data-coorg-origin]').forEach(select=>select.onchange=async e=>{const field=e.currentTarget,previous=field.querySelector('[selected]')?.value||'';field.disabled=true;try{await rpc('super_admin_set_coorganizer_access_origin_v1',{p_workspace_id:field.dataset.workspaceId,p_user_id:field.dataset.userId||null,p_invite_id:field.dataset.inviteId||null,p_origin:field.value});await refreshAll()}catch(error){field.value=previous;field.disabled=false;alert(error.message||String(error))}});
}
function renderSettings(){const s=cache.settings||{};E('content').innerHTML=head('Paramètres plateforme','Réglages globaux et mentions légales.')+`<div class="grid settings"><div class="card setting"><div><b>Consentement création de compte</b><div class="muted">Validation des conditions à la création.</div></div><input id="setConsent" type="checkbox" ${s.consent_gate_enabled===true?'checked':''}></div><div class="card setting"><div><b>Offre de bienvenue 60 jours</b><div class="muted">Pour les futurs nouveaux espaces.</div></div><input id="setWelcome" type="checkbox" ${s.welcome_60_days_enabled!==false?'checked':''}></div></div><div class="card" style="margin-top:12px"><h3>Mentions & pied de page</h3><div class="grid form-grid">${input('Nom / raison sociale','footerCompany',s.footer_company_name||'')}${input('Email contact','footerEmail',s.footer_contact_email||'','email')}${input('URL mentions légales','footerLegal',s.footer_legal_url||'','url')}${input('URL confidentialité','footerPrivacy',s.footer_privacy_url||'','url')}${input('URL CGU / CGV','footerTerms',s.footer_terms_url||'','url')}</div><label class="form-field"><span>Mention courte</span><textarea id="footerText">${esc(s.footer_legal_text||'')}</textarea></label>${check('Afficher le pied de page','footerEnabled',s.footer_enabled!==false)}<button id="saveFooter" class="btn primary">Enregistrer le pied de page</button></div>`;E('setConsent').onchange=async e=>{e.target.disabled=true;try{await rpc('super_admin_set_consent_gate',{p_enabled:e.target.checked});cache.settings.consent_gate_enabled=e.target.checked}catch(err){e.target.checked=!e.target.checked;alert(err.message)}e.target.disabled=false};E('setWelcome').onchange=async e=>{e.target.disabled=true;try{await rpc('super_admin_set_welcome_60_days',{p_enabled:e.target.checked});cache.settings.welcome_60_days_enabled=e.target.checked}catch(err){e.target.checked=!e.target.checked;alert(err.message)}e.target.disabled=false};E('saveFooter').onclick=async()=>{try{await rpc('super_admin_save_footer',{p_enabled:E('footerEnabled').checked,p_company_name:E('footerCompany').value,p_legal_text:E('footerText').value,p_contact_email:E('footerEmail').value,p_legal_url:E('footerLegal').value,p_privacy_url:E('footerPrivacy').value,p_terms_url:E('footerTerms').value});await refreshAll()}catch(e){alert(e.message)}};renderKingRuleEditor();}
async function renderKingRuleEditor(){
 const box=document.createElement('section');box.className='card';box.id='kingRuleEditor';box.style.marginTop='18px';box.innerHTML='<h3>👑 Règles du Roi du terrain</h3><p>Chaque page d’inscription ne reçoit que le cas correspondant à ses équipes complètes et les règles communes. Les remplaçants ne constituent une nouvelle équipe qu’à partir de cinq joueurs.</p><p>Ces textes expliquent les règles ; leur modification ne reprogramme pas la rotation des matchs.</p><div data-rule-forms>Chargement…</div>';E('content').append(box);
 try{
  const rows=await rpc('super_admin_get_king_rules');if(active!=='settings'||!box.isConnected)return;
  box.querySelector('[data-rule-forms]').innerHTML=(rows||[]).map(row=>'<details style="margin:14px 0;border:1px solid #dbe5e0;border-radius:12px;padding:14px" data-king-case="'+Number(row.team_count)+'"><summary>'+esc(row.team_count?row.team_count*5+' joueurs — '+row.team_count+' équipes':'Règles communes : matchs nuls et premier Roi')+'</summary><label class="form-field"><span>Titre</span><input data-title maxlength="120" value="'+esc(row.title)+'"></label><label class="form-field"><span>Explications</span><textarea data-body rows="10" maxlength="6000">'+esc(row.body)+'</textarea></label><button type="button" class="btn primary" data-save>Enregistrer ce règlement</button><p data-feedback role="status"></p></details>').join('');
  box.querySelectorAll('[data-king-case]').forEach(details=>{details.querySelector('[data-save]').onclick=async e=>{const button=e.currentTarget,feedback=details.querySelector('[data-feedback]');button.disabled=true;try{await rpc('super_admin_save_king_rule',{p_team_count:Number(details.dataset.kingCase),p_title:details.querySelector('[data-title]').value.trim(),p_body:details.querySelector('[data-body]').value.trim()});feedback.textContent='Règlement enregistré. Les pages concernées seront actualisées automatiquement.';}catch(error){feedback.textContent=error.message;}finally{button.disabled=false;}};});
 }catch(error){box.querySelector('[data-rule-forms]').textContent=error.message;}
}
function renderSecurity(){const quota=cache.quotaRequests.filter(x=>x.status==='pending'),disputes=cache.disputes,signups=cache.signupRequests.filter(x=>x.status==='pending');const qRows=quota.map(r=>`<tr><td>${esc(r.workspace_name||'')}</td><td>${esc(r.current_limit)}</td><td>${esc(r.requested_limit)}</td><td>${esc(dt(r.created_at))}</td><td class="actions">${actionBtn('Approuver','quota-approve',r.id,'primary')}${actionBtn('Refuser','quota-refuse',r.id,'danger')}</td></tr>`).join('');const dRows=disputes.map(r=>`<tr><td>${esc(r.workspace_name||'')}</td><td><b>${esc(r.player_name||'')}</b></td><td>${esc(r.claimant_email||'')}</td><td>${esc(r.conflict_email||'')}</td><td class="actions">${actionBtn('Compte existant valide','dispute-existing',r.claim_id)}${actionBtn('Demandeur valide','dispute-claimant',r.claim_id,'primary')}${actionBtn('Pas de fraude','dispute-nofraud',r.claim_id)}</td></tr>`).join('');const sRows=signups.map(r=>`<tr><td><b>${esc(r.display_name||'')}</b></td><td>${esc(r.email||'')}</td><td>${esc(dt(r.created_at))}</td><td class="actions">${actionBtn('Régénérer lien','signup-regen',r.id,'primary')}${actionBtn('Annuler','signup-cancel',r.id,'danger')}</td></tr>`).join('');const logs=cache.audit.slice(0,50).map(a=>`<tr><td>${esc(dt(a.created_at))}</td><td>${esc(a.action||'')}</td><td>${esc(a.entity_type||'')}</td><td><code>${esc(JSON.stringify(a.details||{}))}</code></td></tr>`).join('');E('content').innerHTML=head('Logs & sécurité','Demandes, litiges d’identité et historique des actions.','<button id="securityRefresh" class="btn ghost">↻ Actualiser</button>')+`<h3>Demandes de co-gestionnaires</h3><div class="card table-wrap"><table><thead><tr><th>Espace</th><th>Actuel</th><th>Demandé</th><th>Date</th><th>Actions</th></tr></thead><tbody>${qRows||'<tr><td colspan="5">Aucune demande.</td></tr>'}</tbody></table></div><h3>Litiges d’identité</h3><div class="card table-wrap"><table><thead><tr><th>Espace</th><th>Joueur</th><th>Demandeur</th><th>Compte existant</th><th>Résolution</th></tr></thead><tbody>${dRows||'<tr><td colspan="5">Aucun litige.</td></tr>'}</tbody></table></div><h3>Demandes de création joueur</h3><div class="card table-wrap"><table><thead><tr><th>Nom</th><th>Email</th><th>Date</th><th>Actions</th></tr></thead><tbody>${sRows||'<tr><td colspan="4">Aucune demande.</td></tr>'}</tbody></table></div><h3>Journal d’audit</h3><div class="card table-wrap"><table><thead><tr><th>Date</th><th>Action</th><th>Type</th><th>Détails</th></tr></thead><tbody>${logs||'<tr><td colspan="4">Aucun log.</td></tr>'}</tbody></table></div>`;E('securityRefresh').onclick=refreshAll;bindTableActions()}
function renderSupport(){E('content').innerHTML=head('Support','Outils opérationnels du Super Admin.')+`<div class="grid settings"><div class="card"><b>Session isolée</b><div class="muted">Le Super Admin possède son propre stockage de session.</div></div><div class="card"><b>Architecture V${BUILD}</b><div class="muted">Une seule application Super Admin autonome, sans renderer historique.</div></div><div class="card"><b>Règle de sécurité</b><div class="muted">Les actions destructives nécessitent toujours une confirmation explicite.</div></div><div class="card"><b>Actualisation</b><div class="muted">Aucun rafraîchissement automatique agressif : utilisation manuelle et contrôlée.</div></div></div>`}
function bindTableActions(){E('content').querySelectorAll('[data-action]').forEach(b=>b.onclick=async()=>{const id=b.dataset.id,act=b.dataset.action;try{if(act==='manage59'||act==='remove59')return manage59(playerById(id),act==='remove59');if(act==='portrait58')return await editPortrait58(playerById(id));if(act==='workspace-edit')return workspaceModal(workspaceById(id));if(act==='workspace-transfer')return transferWorkspace(workspaceById(id));if(act==='workspace-delete'){const w=workspaceById(id);if(!confirmAction(`Supprimer définitivement l’espace « ${w?.workspace_name||''} » ? Cette action peut supprimer les données liées.`))return;await rpc('super_admin_delete_workspace',{p_workspace_id:id});return refreshAll()}if(act==='organizer-edit')return organizerModal(findOrganizer(id));if(act==='player-edit')return playerModal(playerById(id));if(act==='player-unlink'){const p=playerById(id);if(!confirmAction(`Dissocier l’identité SWÉ de ${p?.player_name||'ce joueur'} ? La fiche joueur et son historique restent conservés.`))return;await rpc('super_admin_unlink_player_identity_v1',{p_player_id:id});return refreshAll()}if(act==='plan-edit')return planModal(planById(id));if(act==='module-edit')return moduleModal(moduleById(id));if(act==='complex-edit')return complexModal(complexById(id));if(act==='complex-delete'){const c=complexById(id);if(!confirmAction(`Supprimer le complexe « ${c?.name||''} » ? S’il est déjà utilisé, SWÉ refusera la suppression et il faudra le désactiver.`))return;await rpc('super_admin_manage_sports_complex',{p_action:'delete',p_id:id,p_name:null,p_city:null,p_active:false});return refreshAll()}if(act==='pitch-new')return pitchModal(id,{});if(act==='pitch-edit'){const p=pitchById(id);return pitchModal(p.complex_id,p)}if(act==='pitch-delete'){const p=pitchById(id);if(!confirmAction(`Supprimer le terrain « ${p?.name||''} » ?`))return;await rpc('super_admin_manage_sports_pitch',{p_action:'delete',p_id:id,p_complex_id:p.complex_id,p_name:p.name,p_active:false});return refreshAll()}if(act==='visual-test'){const u=await workspacePublicLink(id);window.open(u,'_blank','noopener');return}if(act==='visual-copy'){const u=await workspacePublicLink(id);await navigator.clipboard.writeText(u);alert('Lien public copié.');return}if(act==='quota-approve'||act==='quota-refuse'){await rpc('super_admin_resolve_coorganizer_quota_request',{p_request_id:id,p_approve:act==='quota-approve'});return refreshAll()}if(act.startsWith('dispute-')){const resolution=act==='dispute-existing'?'existing_valid':act==='dispute-claimant'?'claimant_valid':'no_fraud';if(!confirmAction('Confirmer cette résolution du litige d’identité ?'))return;await rpc('super_admin_resolve_identity_dispute',{p_claim_id:id,p_resolution:resolution});return refreshAll()}if(act==='signup-regen'){const d=await rpc('super_admin_regenerate_player_signup_link',{p_request_id:id});const token=d?.activation_token||d?.token||'';if(token){const u=location.origin+'/?player_signup='+encodeURIComponent(token);await navigator.clipboard.writeText(u);alert('Nouveau lien copié.')}return refreshAll()}if(act==='signup-cancel'){if(!confirmAction('Annuler cette demande de création de joueur ?'))return;await rpc('super_admin_cancel_player_signup_request',{p_request_id:id});return refreshAll()}}catch(e){alert(e.message||String(e))}})}
const pageLabels={registration:'Inscription',season:'Saison',workspace:'Consultation du groupe',history:'Historique',live:'Résultats en direct',league:'Inscription Ligue',home:'Accueil / connexion',player_card:'Carte joueur',complexes:'Complexes partenaires',reservation:'Réservations',complex_portal:'Portail complexe',super_admin:'Super Admin',reset:'Réinitialisation',test_live:'Direct match test','app:home':'Accueil connecté','app:myplayer':'Profil joueur','app:players':'Joueurs','app:permissions':'Autorisations','app:tournaments':'Tournois','app:teams':'Équipes','app:matches':'Matchs','app:league':'Ligue','app:cooler':'Glacière','app:ranking':'Classement','app:simple-swe':'Créer un SWÉ'};
const journalEntities={players:'Joueur',tournaments:'Tournoi',matches:'Match',goals:'But',goal:'But',tournament_players:'Inscription',teams:'Équipe',team_players:'Composition d’équipe',match_player_assignments:'Affectation / remplacement',player_skill_ratings:'Note joueur',player_skill_rating_history:'Historique de note',coorganizer_permissions:'Droits co-gestionnaire',workspace_members:'Membre du groupe',workspace_invites:'Invitation',global_player_profiles:'Profil joueur',stripe_payments:'Paiement',workspaces:'Groupe',tournament_team_reviews:'Avis sur les équipes',king_format_rules:'Règles du Roi du terrain',match_test_runs:'Match test',tournament_test_runs:'Tournoi test'};
function journalLabel(r){
 const specific={'app.session_open':'Ouverture de l’application','test_players.bulk_delete':'Suppression groupée de joueurs test','history.created':'Création retrouvée','history.registration_recorded':'Inscription retrouvée','history.rating_recorded':'Note enregistrée','billing.coorganizer_checkout_created':'Paiement co-gestionnaire lancé','billing.coorganizer_subscription_sync':'Abonnement co-gestionnaire synchronisé','manager_add_tournament_guest':'Invité ajouté','manager_create_tournament_team':'Équipe créée'};
 if(specific[r.action])return specific[r.action];const operation=r.action.split('.').pop(),verb={insert:'ajout',update:'modification',delete:'suppression'}[operation];return verb?(journalEntities[r.target_type]||r.target_type)+' : '+verb:r.action;
}
async function renderUserJournal(){
 const host=E('userJournal');if(!host)return;host.innerHTML='<div class="view-title"><div><h3>📖 Journal des utilisateurs</h3><p class="muted">Actions enregistrées en base et ouvertures de l’application. Les traces historiques reconstituées sont signalées ; un auteur absent reste inconnu.</p></div></div><form id="journalFilters" class="toolbar"><input id="journalSearch" aria-label="Utilisateur, groupe ou action" placeholder="Utilisateur, groupe ou action"><label>Du <input id="journalFrom" type="date"></label><label>Au <input id="journalTo" type="date"></label><button class="btn primary" type="submit">Rechercher / actualiser</button></form><p id="journalState" role="status"></p><div class="table-wrap"><table><thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Groupe</th><th>Détails</th></tr></thead><tbody id="journalRows"></tbody></table></div><button id="journalMore" class="btn ghost" hidden>Voir les actions précédentes</button>';
 let rows=[],cursor=null,sequence=0,busy=false,filters={};
 const draw=()=>{E('journalRows').innerHTML=rows.map(r=>{const d=r.details||{},source=d.source==='reconstructed'?'Reconstitué':d.source==='rating_history'?'Historique des notes':d.source==='audit_logs'?'Ancien journal':'Enregistré';return '<tr><td style="white-space:nowrap">'+esc(dt(r.at))+'</td><td>'+esc(r.actor_name)+'</td><td><b>'+esc(journalLabel(r))+'</b><br><small class="pill">'+source+'</small></td><td>'+esc(r.workspace_name)+'</td><td>'+(d.target_name?'<b>'+esc(d.target_name)+'</b>':'')+(d.quantity!=null?'<p>'+Number(d.quantity)+' élément(s)</p>':'')+'<details><summary>Voir le détail</summary><p>'+esc(d.evidence||'')+'</p>'+(d.changed_fields?'<p>Champs modifiés : '+esc(d.changed_fields.join(', '))+'</p>':'')+(d.before&&Object.keys(d.before).length?'<p>Avant</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(d.before,null,2))+'</pre>':'')+(d.after&&Object.keys(d.after).length?'<p>Après</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(d.after,null,2))+'</pre>':'')+'<small>'+esc(r.target_type||'')+' · '+esc(r.target_id||'')+'</small></details></td></tr>';}).join('')||'<tr><td colspan="5">Aucune action pour ces filtres.</td></tr>';};
 async function load(reset){
  if(busy&&!reset)return;const request=++sequence;busy=true;E('journalMore').disabled=true;E('journalState').textContent='Chargement…';
  if(reset){cursor=null;rows=[];const q=E('journalSearch').value.trim(),aliases={but:'goal',buts:'goal',score:'matches',inscription:'tournament_players',notes:'player_skill_rating'};filters={p_search:aliases[q.toLowerCase()]||q,p_from:E('journalFrom').value?new Date(E('journalFrom').value+'T00:00:00').toISOString():null,p_to:E('journalTo').value?new Date(E('journalTo').value+'T23:59:59.999').toISOString():null};}
  try{const data=await rpc('super_admin_get_user_journal',{...filters,p_before:cursor?.at||null,p_key:cursor?.key||null});if(request!==sequence||active!=='reports'||!host.isConnected)return;rows.push(...(data.rows||[]));cursor=rows.at(-1)||null;draw();E('journalState').textContent=rows.length+' action(s) affichée(s)';E('journalMore').hidden=!data.has_more;}
  catch(error){if(request===sequence&&host.isConnected)E('journalState').textContent=error.message;}finally{if(request===sequence&&host.isConnected){busy=false;E('journalMore').disabled=false;}}
 }
 E('journalFilters').onsubmit=e=>{e.preventDefault();load(true)};E('journalMore').onclick=()=>load(false);await load(true);
}
async function renderReports(){
 E('content').innerHTML=head('Rapports','Journal des actions et fréquentation des pages.')+'<section id="userJournal" class="card" style="margin-bottom:24px"></section><section id="pageViewReport"></section>';renderUserJournal();
 try{
  const rows=await rpc('super_admin_get_page_reports');if(active!=='reports'||!ready)return;
  E('pageViewReport').innerHTML=head('Rapports de consultation','Vues cumulées, tous visiteurs confondus. Ce compteur ne mesure pas les visiteurs uniques.','<button class="btn ghost" id="reportRefresh">↻ Actualiser</button>')+
   '<div class="grid stats"><div class="card stat"><span>Vues enregistrées</span><b>'+rows.reduce((n,r)=>n+Number(r.view_count||0),0).toLocaleString('fr-FR')+'</b></div><div class="card stat"><span>Pages consultées</span><b>'+rows.length+'</b></div></div><div class="toolbar"><input id="reportSearch" placeholder="Rechercher une page, un tournoi ou un groupe"></div><div class="card table-wrap"><table><thead><tr><th>Page</th><th>Tournoi / saison</th><th>Groupe</th><th>Vues</th><th>Dernière vue</th></tr></thead><tbody id="reportRows"></tbody></table></div>';
  const draw=()=>{const q=E('reportSearch').value.trim().toLocaleLowerCase('fr');E('reportRows').innerHTML=rows.filter(r=>[pageLabels[r.page_type]||r.page_type,r.title,r.workspace_name].join(' ').toLocaleLowerCase('fr').includes(q)).map(r=>'<tr><td>'+esc(pageLabels[r.page_type]||r.page_type)+'</td><td>'+esc(r.title===r.page_type?'—':r.title||'—')+'</td><td>'+esc(r.workspace_name||'—')+'</td><td><b>'+Number(r.view_count).toLocaleString('fr-FR')+'</b></td><td>'+esc(dt(r.updated_at))+'</td></tr>').join('')||'<tr><td colspan="5">Aucune consultation enregistrée.</td></tr>'};
  E('reportSearch').oninput=draw;E('reportRefresh').onclick=renderReports;draw();
 }catch(e){if(active==='reports'&&E('pageViewReport'))E('pageViewReport').innerHTML='<div class="card error">'+esc(e.message)+'</div>'}
}

let testSelected=new Set(),testRequestId=null,testCreating=false,testDestination='';
async function renderMatchTests(){
 E('content').innerHTML=head('Match test','Chargement…');
 try{
  const [accounts,runs,recipients]=await Promise.all([rpc('super_admin_get_test_match_accounts'),rpc('super_admin_list_test_matches'),rpc('super_admin_get_test_match_recipients')]);if(active!=='matchtests'||!ready)return;
  E('content').innerHTML=head('Match test','Un clic génère deux équipes de 5 et 2 remplaçants fictifs. Tu peux ajouter des comptes SWÉ au test si tu le souhaites.','<button class="btn ghost" id="testRefresh">↻ Actualiser</button>')+
   '<div class="card">'+select('Afficher le test dans l’onglet Matchs de…','testDestination',[['','Super Admin uniquement'],...recipients.map(r=>[r.workspace_id+':'+r.user_id,r.workspace_name+' — '+r.name+' ('+(r.role==='admin'?'Administrateur':'Co-organisateur')+')'+(r.swe_id?' • '+r.swe_id:'')])],testDestination)+'<p class="muted">Le test apparaît dans le sélecteur Matchs du destinataire et des gestionnaires autorisés de l’espace choisi. Seuls les comptes ayant le droit de saisir les scores sont proposés.</p><div class="actions"><button type="button" class="btn primary" id="testCreate" aria-describedby="testCreateHint">Créer 1 match test automatique</button><b id="testSelectionCount"></b></div><p id="testCreateHint" class="muted" role="status"></p><div id="testCreateError" class="error" role="alert"></div><details id="testOptionalAccounts" style="margin-top:16px"><summary>Ajouter des comptes SWÉ au test (facultatif)</summary><label class="form-field"><span>Rechercher un compte</span><input id="testSearch" placeholder="Nom ou ID SWÉ"></label><div class="actions" style="margin:10px 0"><span id="testAccountCount" class="muted"></span><button type="button" class="btn ghost" id="testExpandAccounts" aria-controls="testAccounts" aria-expanded="false">Afficher tous les comptes</button></div><div id="testAccounts" style="max-height:260px;overflow:auto" tabindex="0" aria-label="Comptes disponibles pour le match test"></div></details></div><div id="testMatchPanel"></div><div class="card" style="margin-top:16px"><h3>Matchs tests récents</h3><div id="testRuns">'+runs.map(r=>'<div class="pitch-row"><span>'+esc(dt(r.created_at))+' • '+r.player_count+' joueurs • '+esc(r.status)+' • '+r.home_score+' – '+r.away_score+'</span><button class="btn ghost" data-open-test="'+esc(r.id)+'">Ouvrir</button></div>').join('')+'</div></div>';
  const valid=new Set(accounts.map(a=>a.swe_id));testSelected=new Set([...testSelected].filter(id=>valid.has(id)));
  const totalPlayers=()=>Math.max(10,Math.ceil(testSelected.size/2)*2);
  const selectionHint=()=>testSelected.size>12?'Maximum 12 comptes SWÉ : décoche '+(testSelected.size-12)+' compte'+(testSelected.size>13?'s':'')+'.':testSelected.size===0?'10 joueurs fictifs seront générés automatiquement, plus 2 remplaçants.':testSelected.size+' compte'+(testSelected.size>1?'s':'')+' SWÉ + '+(totalPlayers()-testSelected.size)+' joueur(s) fictif(s), plus 2 remplaçants : deux équipes de '+(totalPlayers()/2)+'.';
  const count=()=>{
   const button=E('testCreate');if(!button)return;
   E('testSelectionCount').textContent=testSelected.size?testSelected.size+' compte(s) SWÉ ajouté(s)':'Comptes SWÉ facultatifs';
   const hint=testCreating?'Création du match en cours…':selectionHint();
   E('testCreateHint').textContent=hint;button.title=hint;button.disabled=testCreating;button.style.cursor=testCreating?'progress':'pointer';button.textContent=testCreating?'Création en cours…':'Créer 1 match test automatique';button.setAttribute('aria-busy',String(testCreating));
   E('testAccounts').querySelectorAll('input').forEach(input=>input.disabled=testCreating);
   for(const id of ['testSearch','testRefresh','testExpandAccounts','testDestination'])if(E(id))E(id).disabled=testCreating;
  };
  let showAllAccounts=false;
  const draw=()=>{
   const q=E('testSearch').value.trim().toLocaleLowerCase('fr'),matching=accounts.filter(a=>(a.name+' '+a.swe_id).toLocaleLowerCase('fr').includes(q));
   E('testAccountCount').textContent=q?matching.length+' résultat(s) sur '+accounts.length+' comptes':accounts.length+' comptes disponibles'+(!showAllAccounts&&matching.length>6?' • Fais défiler la liste ou affiche tous les comptes.':'');
   const expand=E('testExpandAccounts');expand.hidden=matching.length<=6;expand.textContent=showAllAccounts?'Réduire la liste':'Afficher tous les comptes';expand.setAttribute('aria-expanded',String(showAllAccounts));
   E('testAccounts').style.maxHeight=showAllAccounts?'none':'260px';
   E('testAccounts').innerHTML=matching.map(a=>'<label class="check-line"><input type="checkbox" data-test-account="'+esc(a.swe_id)+'" '+(testSelected.has(a.swe_id)?'checked':'')+'><span>'+esc(a.name)+' <b>'+esc(a.swe_id)+'</b></span></label>').join('')||'<p>Aucun compte correspondant.</p>';
   E('testAccounts').querySelectorAll('[data-test-account]').forEach(b=>b.onchange=()=>{if(b.checked)testSelected.add(b.dataset.testAccount);else testSelected.delete(b.dataset.testAccount);testRequestId=null;E('testCreateError').textContent='';count()});count();
  };
  E('testDestination').onchange=e=>{testDestination=e.target.value;testRequestId=null;E('testCreateError').textContent=''};
  E('testExpandAccounts').onclick=()=>{showAllAccounts=!showAllAccounts;draw()};
  E('testSearch').oninput=draw;E('testRefresh').onclick=renderMatchTests;draw();
  E('content').querySelectorAll('[data-open-test]').forEach(b=>b.onclick=()=>openTestMatch(b.dataset.openTest));
  E('testCreate').onclick=async()=>{
   if(testCreating)return;
   E('testCreateError').textContent='';
   if(testSelected.size>12){E('testCreateError').textContent=selectionHint();E('testAccounts').focus();return}
   testCreating=true;count();
   try{
    testRequestId||=crypto.randomUUID();
    const [workspace,manager]=E('testDestination').value.split(':');
    const id=await rpc('super_admin_create_test_match',{p_swe_ids:[...testSelected],p_request_id:testRequestId,p_target_workspace_id:workspace||null,p_manager_user_id:manager||null});
    testRequestId=null;if(active!=='matchtests')return;
    await renderMatchTests();await openTestMatch(id);
   }
   catch(e){if(E('testCreateError'))E('testCreateError').textContent=e.message}
   finally{testCreating=false;count()}
  };
 }catch(e){if(active==='matchtests')E('content').innerHTML='<div class="card error">'+esc(e.message)+'</div>'}
}
async function openTestMatch(id){
 try{const data=await rpc('get_test_match_snapshot',{p_match_id:id});if(active==='matchtests')paintTestMatch(data)}catch(e){alert(e.message)}
}
function paintTestMatch(data){
 const panel=E('testMatchPanel');if(!panel)return;const m=data.matches[0];
 const link=new URL('/live.html',location.origin);link.searchParams.set('test',m.id);
 const adminLink=new URL(link);adminLink.searchParams.set('admin','1');
 const moduleLink=new URL(adminLink);moduleLink.searchParams.set('tab','matches');
 const embeddedLink=new URL(moduleLink);embeddedLink.searchParams.set('embed','1');
 panel.innerHTML='<div class="card" style="margin-top:16px"><h3>⚽ Match test — saisie rapide</h3><div class="actions"><a class="btn ghost" href="'+esc(moduleLink.toString())+'" target="_blank" rel="noopener">Ouvrir la saisie dans une nouvelle fenêtre</a><a class="btn ghost" href="'+esc(adminLink.toString())+'" target="_blank" rel="noopener">Ouvrir le direct</a><button class="btn ghost" id="testCopy">Copier le lien pour les joueurs</button></div><p id="testActionError" class="error" role="alert"></p><iframe id="testQuickFrame" title="Match test — saisie rapide" data-match-id="'+esc(m.id)+'" src="'+esc(embeddedLink.toString())+'" style="width:100%;height:1050px;border:0;display:block"></iframe></div>';
 E('testCopy').onclick=async()=>{try{await navigator.clipboard.writeText(link.toString());E('testCopy').textContent='Lien copié ✓'}catch(e){E('testActionError').textContent='Copie impossible : '+link.toString()}};
}

let matchCenterRows=[],matchCenterMode='all',matchRefreshTimer=0;
let matchCenterAuto=true,matchCenterRequest=0,matchCenterBusy=false,matchCenterMarkup=null,matchCenterLoaded=false;
const MATCH_CENTER_REFRESH_MS=20000;
function stopMatchCenter(){
 clearTimeout(matchRefreshTimer);matchRefreshTimer=0;matchCenterRequest++;matchCenterBusy=false;
}
function matchCenterVisible(){return ready&&active==='matches'&&!!E('matchCenterBody')}
function canPollMatchCenter(){return matchCenterVisible()&&matchCenterAuto&&document.visibilityState!=='hidden'&&!E('saModal')}
function scheduleMatchCenter(){
 clearTimeout(matchRefreshTimer);matchRefreshTimer=0;
 if(matchCenterVisible()&&matchCenterAuto)matchRefreshTimer=setTimeout(()=>{if(canPollMatchCenter())refreshMatchCenter(true);else scheduleMatchCenter()},MATCH_CENTER_REFRESH_MS);
}
function matchCenterStatus(message){const el=E('matchCenterStatus');if(el)el.textContent=message}
function matchCenterAutoLabel(){
 const btn=E('matchCenterAuto');if(!btn)return;
 btn.textContent=matchCenterAuto?'Auto : activé':'Auto : désactivé';
 btn.setAttribute('aria-pressed',String(matchCenterAuto));btn.className='btn '+(matchCenterAuto?'primary':'ghost');
}
const matchStatusLabel=s=>({scheduled:'Programmé',live:'En direct',in_progress:'En direct',finished:'Terminé'})[s]||s;
const tournamentAccent=f=>({fast_conquest:'linear-gradient(135deg,#3d1469,#7b2cbf)',conquest:'linear-gradient(135deg,#8b1e2d,#d45a27)',king_of_pitch:'linear-gradient(135deg,#8b5a00,#e6a11a)',league:'linear-gradient(135deg,#075c48,#10906d)'})[String(f||'').toLowerCase()]||'linear-gradient(135deg,#123a66,#2474b7)';
function matchCard(m){return `<article class="card" data-match-card="${esc(m.match_id)}" style="margin:10px 0;border-left:5px solid ${['live','in_progress'].includes(m.match_status)?'#ef4444':m.match_status==='finished'?'#16a34a':'#2563eb'}"><div class="card-head"><div><span class="pill ${['live','in_progress'].includes(m.match_status)?'warn':''}">${esc(matchStatusLabel(m.match_status))}</span> <b>${esc(m.home_team_name)} ${Number(m.home_score)} – ${Number(m.away_score)} ${esc(m.away_team_name)}</b><div class="muted">Match ${Number(m.match_order)}${m.pitch?' · '+esc(m.pitch):''}</div></div><div class="actions"><button class="btn primary mini" data-match-edit="${esc(m.match_id)}">Score & statut</button><button class="btn ghost mini" data-match-compo="${esc(m.match_id)}">Compositions</button><button class="btn ghost mini" data-match-goals="${esc(m.match_id)}">Buteurs / passeurs</button>${m.is_test?`<button class="btn danger mini" data-match-delete="${esc(m.match_id)}">Supprimer le test</button>`:''}</div></div></article>`}
function tournamentTestLabel(m){
 if(m.tournament_is_test)return 'Tournoi test';
 const namedTest=/(^|[\s—–-])test($|[\s—–-])/i.test([m.tournament_name,m.workspace_name].join(' '));
 return namedTest?'Test signalé par le nom':'Tournoi';
}
function drawMatchCenter(preserveScroll=false){
 if(active!=='matches'||!E('matchCenterBody'))return;
 const q=(E('matchCenterSearch')?.value||'').trim().toLocaleLowerCase('fr');
 const rows=matchCenterRows.filter(m=>(matchCenterMode==='live'?m.match_id&&['live','in_progress'].includes(m.match_status):true)&&(!q||[m.workspace_name,m.tournament_name,m.home_team_name,m.away_team_name,m.pitch].join(' ').toLocaleLowerCase('fr').includes(q)));
 const groups=new Map();
 rows.forEach(m=>{const key=String(m.tournament_id);if(!groups.has(key))groups.set(key,{info:m,rows:[]});if(m.match_id)groups.get(key).rows.push(m)});
 const markup=[...groups.values()].map(g=>{
  const m=g.info,n=g.rows.length;
  const type=tournamentTestLabel(m);
  const label=m.has_fund_records?'Suppression protégée':'Supprimer le tournoi';
  return `<section class="match-tournament-group"><div class="match-tournament-head" style="background:${tournamentAccent(m.tournament_format)}"><div><h3>🏆 ${esc(m.tournament_name||'Tournoi')}</h3><p>${esc(m.workspace_name||'Groupe')} · ${esc(m.tournament_date||'Date non renseignée')}${m.tournament_format?' · '+esc(m.tournament_format):''} · ${n} match${n!==1?'s':''} affiché${n!==1?'s':''} · ${esc(type)}</p></div><button type="button" class="btn danger match-tournament-delete" data-tournament-delete="${esc(m.tournament_id)}" ${m.has_fund_records?'disabled title="Écritures ou budgets de caisse liés"':''} aria-label="Supprimer le tournoi ${esc(m.tournament_name||'Tournoi')}">🗑 ${label}</button></div>${n?g.rows.map(matchCard).join(''):'<div class="card empty">Aucun match créé.</div>'}</section>`;
 }).join('')||'<div class="card empty">Aucun tournoi ou match correspondant.</div>';
 if(markup===matchCenterMarkup)return;
 const body=E('matchCenterBody');
 // Keep a visible match at the same viewport position, even when preceding rows change.
 const anchor=preserveScroll?[...body.querySelectorAll('[data-match-card]')].find(el=>el.getBoundingClientRect().bottom>70):null;
 const anchorId=anchor?.dataset.matchCard,anchorTop=anchor?.getBoundingClientRect().top;
 const focused=preserveScroll&&body.contains(document.activeElement)?document.activeElement:null;
 const focusAttrs=['data-match-edit','data-match-compo','data-match-goals','data-match-delete','data-tournament-delete'];
 const focusAttr=focused&&focusAttrs.find(attr=>focused.hasAttribute(attr)),focusId=focusAttr&&focused.getAttribute(focusAttr);
 body.innerHTML=markup;matchCenterMarkup=markup;bindMatchCenterActions();
 if(anchorId&&Number.isFinite(anchorTop)){
  const next=[...body.querySelectorAll('[data-match-card]')].find(el=>el.dataset.matchCard===anchorId);
  if(next)window.scrollBy(0,next.getBoundingClientRect().top-anchorTop);
 }
 if(focusAttr){const next=[...body.querySelectorAll('['+focusAttr+']')].find(el=>el.getAttribute(focusAttr)===focusId);next?.focus({preventScroll:true})}
}
async function refreshMatchCenter(background=false){
 if(!matchCenterVisible())return;
 if(background&&(!canPollMatchCenter()||matchCenterBusy)){scheduleMatchCenter();return}
 clearTimeout(matchRefreshTimer);matchRefreshTimer=0;
 const request=++matchCenterRequest;matchCenterBusy=true;
 const button=E('matchCenterRefresh');if(button&&!background)button.disabled=true;
 if(!background)matchCenterStatus('Actualisation…');
 try{
  const result=await rpc('super_admin_get_match_center_v2');
  if(request!==matchCenterRequest||!matchCenterVisible())return;
  // A dialog could have opened while the background request was running.
  if(background&&!canPollMatchCenter())return;
  matchCenterRows=Array.isArray(result)?result:[];matchCenterLoaded=true;
  drawMatchCenter(true);
  matchCenterStatus('Dernière synchronisation : '+new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit'}));
 }catch(e){
  if(request!==matchCenterRequest||!matchCenterVisible())return;
  // Keep the last successful list and active search on temporary failures.
  if(!matchCenterLoaded){E('matchCenterBody').innerHTML='<div class="card error">'+esc(e.message||String(e))+'</div>';matchCenterMarkup=null}
  matchCenterStatus('Synchronisation impossible · utilise Actualiser pour réessayer.');
 }finally{
  if(request===matchCenterRequest){
   matchCenterBusy=false;
   if(button)button.disabled=false;
   scheduleMatchCenter();
  }
 }
}
async function renderMatchCenter(){
 if(!E('matchCenterBody')){
  stopMatchCenter();matchCenterMarkup=null;matchCenterLoaded=false;
  E('content').innerHTML=head('⚽ Centre global des matchs','Tous les tournois, même sans match. Le Super Admin peut modifier les résultats ou supprimer définitivement un tournoi.','<div class="actions"><a class="btn ghost" href="/registration-preview.html" target="_blank" rel="noopener">Prévisualiser les inscriptions ↗</a><button type="button" class="btn ghost" id="matchCenterRefresh">↻ Actualiser</button></div>')+
   '<div class="toolbar"><button type="button" class="btn '+(matchCenterMode==='all'?'primary':'ghost')+'" data-match-mode="all" aria-pressed="'+(matchCenterMode==='all')+'">Tous les tournois / matchs</button><button type="button" class="btn '+(matchCenterMode==='live'?'primary':'ghost')+'" data-match-mode="live" aria-pressed="'+(matchCenterMode==='live')+'">🔴 Matchs en direct</button><input id="matchCenterSearch" aria-label="Rechercher un groupe, une équipe, un tournoi" placeholder="Rechercher un groupe, une équipe, un tournoi…"><button type="button" class="btn ghost" id="matchCenterAuto" aria-pressed="true" title="Synchronisation discrète toutes les 20 secondes, en pause pendant les corrections">Auto : activé</button><span class="muted" id="matchCenterStatus"></span></div><div id="matchCenterBody"><div class="loading">Chargement des matchs…</div></div>';
  E('matchCenterRefresh').onclick=()=>refreshMatchCenter(false);
  E('matchCenterSearch').oninput=()=>drawMatchCenter();
  E('matchCenterAuto').onclick=()=>{matchCenterAuto=!matchCenterAuto;matchCenterAutoLabel();if(matchCenterAuto)scheduleMatchCenter();else{clearTimeout(matchRefreshTimer);matchRefreshTimer=0} };
  matchCenterAutoLabel();
  E('content').querySelectorAll('[data-match-mode]').forEach(b=>b.onclick=()=>{
   matchCenterMode=b.dataset.matchMode;
   E('content').querySelectorAll('[data-match-mode]').forEach(x=>{const selected=x.dataset.matchMode===matchCenterMode;x.className='btn '+(selected?'primary':'ghost');x.setAttribute('aria-pressed',String(selected))});drawMatchCenter();
  });
 }
 // Existing callers also use this after saving an edit; refresh without remounting.
 return refreshMatchCenter(false);
}
function bindMatchCenterActions(){E('matchCenterBody')?.querySelectorAll('[data-tournament-delete]').forEach(b=>b.onclick=()=>openGlobalTournamentDeletion(b.dataset.tournamentDelete));E('matchCenterBody')?.querySelectorAll('[data-match-edit]').forEach(b=>b.onclick=()=>editGlobalMatch(b.dataset.matchEdit));E('matchCenterBody')?.querySelectorAll('[data-match-compo]').forEach(b=>b.onclick=()=>editGlobalComposition(b.dataset.matchCompo));E('matchCenterBody')?.querySelectorAll('[data-match-goals]').forEach(b=>b.onclick=()=>editGlobalGoals(b.dataset.matchGoals));E('matchCenterBody')?.querySelectorAll('[data-match-delete]').forEach(b=>b.onclick=async()=>{const m=matchCenterRows.find(x=>x.match_id===b.dataset.matchDelete);if(!confirmAction('Supprimer définitivement ce match test et ses buts ?'))return;b.disabled=true;try{await rpc('super_admin_delete_test_match_v1',{p_match_id:m.match_id});await renderMatchCenter()}catch(e){alert(e.message);b.disabled=false}})}
function openGlobalTournamentDeletion(id){
 const t=matchCenterRows.find(m=>String(m.tournament_id)===String(id));if(!t||t.has_fund_records||!ready||active!=='matches')return;
 const allMatches=matchCenterRows.filter(m=>String(m.tournament_id)===String(id)&&m.match_id).length;
 const count=Number(t.total_matches??allMatches),registrations=Number(t.registration_count||0);
 const type=tournamentTestLabel(t);
 const wrap=modal('Supprimer définitivement le tournoi',`<div class="card soft"><b>${esc(t.tournament_name||'Tournoi')}</b><div class="muted">${esc(t.workspace_name||'Groupe')} · ${esc(t.tournament_date||'Date non renseignée')} · ${esc(type)}</div><p>${count} match${count!==1?'s':''} · ${registrations} inscription${registrations!==1?'s':''}</p></div><p class="match-delete-warning"><b>Action irréversible.</b> Les inscriptions, équipes, matchs, scores, buts, passes, notes, distinctions et rapports liés à ce tournoi seront supprimés. Les classements peuvent changer. Aucun remboursement de paiement n’est effectué automatiquement.</p>${t.tournament_status==='live'?'<p class="match-delete-warning"><b>Attention : ce tournoi est actuellement en cours.</b></p>':''}<label for="deleteTournamentConfirmation">Saisis <b>SUPPRIMER</b> pour confirmer</label><input id="deleteTournamentConfirmation" type="text" autocomplete="off" spellcheck="false" placeholder="SUPPRIMER">`,async dialog=>{
   const confirmation=dialog.querySelector('#deleteTournamentConfirmation')?.value.trim();
   if(confirmation!=='SUPPRIMER')throw Error('Saisis SUPPRIMER pour confirmer.');
   const deleted=await rpc('super_admin_delete_tournament_v1',{p_tournament_id:t.tournament_id,p_workspace_id:t.workspace_id,p_confirmation:confirmation});
   if(deleted!==true)throw Error('La suppression n’a pas été confirmée par le serveur.');
   matchCenterRows=matchCenterRows.filter(m=>String(m.tournament_id)!==String(id));
   drawMatchCenter();await refreshMatchCenter(false);matchCenterStatus('Tournoi supprimé définitivement.');
 },'Supprimer définitivement');
 const button=wrap.querySelector('#modalSave'),field=wrap.querySelector('#deleteTournamentConfirmation');
 button.className='btn danger';button.disabled=true;
 field.addEventListener('input',()=>{button.disabled=field.value.trim()!=='SUPPRIMER';});
}
function editGlobalMatch(id){const m=matchCenterRows.find(x=>String(x.match_id)===String(id));if(!m)return;modal('Modifier le match',`<div class="card soft"><b>${esc(m.workspace_name)}</b><div class="muted">${esc(m.home_team_name)} contre ${esc(m.away_team_name)}</div></div><div class="grid form-grid">${input('Score '+m.home_team_name,'gmHome',m.home_score,'number')}${input('Score '+m.away_team_name,'gmAway',m.away_score,'number')}${select('Statut','gmStatus',[['scheduled','Programmé'],['live','En direct'],['in_progress','En cours'],['finished','Terminé']],m.match_status)}</div>`,async()=>{await rpc('super_admin_update_match_v1',{p_match_id:m.match_id,p_home_score:Math.max(0,Number(E('gmHome').value)||0),p_away_score:Math.max(0,Number(E('gmAway').value)||0),p_status:E('gmStatus').value});await renderMatchCenter()})}
async function editGlobalComposition(id){const m=matchCenterRows.find(x=>String(x.match_id)===String(id));if(!m)return;const d=await rpc('super_admin_get_match_composition_v1',{p_match_id:id}),home=new Set((d.home_player_ids||[]).map(String)),away=new Set((d.away_player_ids||[]).map(String));const cards=(d.players||[]).map(p=>`<div class="sa-composition-row"><b>${esc(p.name)}${p.is_group_member===false?' · Guest':''}</b><label><input type="radio" name="cp-${esc(p.id)}" value="home" ${home.has(String(p.id))?'checked':''}><span>${esc(m.home_team_name)}</span></label><label><input type="radio" name="cp-${esc(p.id)}" value="away" ${away.has(String(p.id))?'checked':''}><span>${esc(m.away_team_name)}</span></label><label><input type="radio" name="cp-${esc(p.id)}" value="none" ${!home.has(String(p.id))&&!away.has(String(p.id))?'checked':''}><span>Hors compo</span></label></div>`).join('');modal('Compositions · '+m.workspace_name,`<p class="muted">Tous les joueurs du groupe sont disponibles. Cette composition est propre à ce match.</p><div class="sa-composition-list"><div class="sa-composition-head"><b>Joueur</b><span>${esc(m.home_team_name)}</span><span>${esc(m.away_team_name)}</span><span>Hors compo</span></div>${cards}</div>`,async wrap=>{const h=[],a=[];(d.players||[]).forEach(p=>{const v=wrap.querySelector('input[name="cp-'+CSS.escape(p.id)+'"]:checked')?.value;if(v==='home')h.push(p.id);if(v==='away')a.push(p.id)});await rpc('super_admin_set_match_composition_v1',{p_match_id:id,p_home_player_ids:h,p_away_player_ids:a});await renderMatchCenter()})}
function editExistingGlobalGoal(match,goal,players){
 const opts=players.map(p=>[p.id,p.name+(p.is_group_member===false?' · Guest':'')]);
 modal('Modifier le but',`<div class="card soft"><b>⚽ But enregistré</b><div class="muted">Corrige le buteur ou ajoute / retire la passe décisive sans modifier le score.</div></div><div class="grid form-grid">${select('Équipe','egTeam',[[match.home_team_id,match.home_team_name],[match.away_team_id,match.away_team_name]],goal.team_id)}${select('Buteur','egScorer',opts,goal.scorer_player_id)}${select('Passeur (facultatif)','egAssist',[['','Aucun'],...opts],goal.assister_player_id||'')}</div>`,async()=>{
  if(!E('egScorer').value)throw new Error('Choisis le buteur.');
  if(E('egScorer').value===E('egAssist').value&&E('egAssist').value)throw new Error('Le buteur et le passeur doivent être différents.');
  await rpc('super_admin_save_match_goal_v1',{p_match_id:match.match_id,p_goal_id:goal.id,p_team_id:E('egTeam').value,p_scorer_id:E('egScorer').value,p_assister_id:E('egAssist').value||null,p_delete:false});
  await editGlobalGoals(match.match_id);
 },'Enregistrer la modification');
}
async function editGlobalGoals(id){
 const m=matchCenterRows.find(x=>String(x.match_id)===String(id));if(!m)return;
 const d=await rpc('super_admin_get_match_composition_v1',{p_match_id:id}),players=d.players||[],name=x=>players.find(p=>String(p.id)===String(x))?.name||'Joueur';
 const goalRows=(d.goals||[]).map(g=>`<div class="pitch-row"><span>⚽ <b>${esc(name(g.scorer_player_id))}</b>${g.assister_player_id?' · passe '+esc(name(g.assister_player_id)):''}</span><span class="actions"><button class="btn ghost mini" data-edit-goal="${esc(g.id)}">✏️ Modifier</button><button class="btn danger mini" data-del-goal="${esc(g.id)}">Supprimer</button></span></div>`).join('')||'<p class="muted">Aucun but enregistré.</p>';
 const opts=players.map(p=>[p.id,p.name+(p.is_group_member===false?' · Guest':'')]);
 const wrap=modal('Buteurs & passeurs',`<div class="card soft"><b>${esc(m.home_team_name)} ${m.home_score} – ${m.away_score} ${esc(m.away_team_name)}</b></div><div id="globalGoalRows">${goalRows}</div><h4>Ajouter un but</h4>${select('Équipe','ggTeam',[[m.home_team_id,m.home_team_name],[m.away_team_id,m.away_team_name]],m.home_team_id)}${select('Buteur','ggScorer',opts,'')}${select('Passeur (facultatif)','ggAssist',[['','Aucun'],...opts],'')}`,async()=>{await rpc('super_admin_save_match_goal_v1',{p_match_id:id,p_goal_id:null,p_team_id:E('ggTeam').value,p_scorer_id:E('ggScorer').value,p_assister_id:E('ggAssist').value||null,p_delete:false});await editGlobalGoals(id)},'Ajouter le but');
 wrap.querySelectorAll('[data-edit-goal]').forEach(b=>b.onclick=()=>{const goal=(d.goals||[]).find(g=>String(g.id)===String(b.dataset.editGoal));if(goal)editExistingGlobalGoal(m,goal,players)});
 wrap.querySelectorAll('[data-del-goal]').forEach(b=>b.onclick=async()=>{if(!confirmAction('Supprimer ce but ?'))return;await rpc('super_admin_save_match_goal_v1',{p_match_id:id,p_goal_id:b.dataset.delGoal,p_team_id:m.home_team_id,p_scorer_id:players[0]?.id,p_assister_id:null,p_delete:true});wrap.remove();await editGlobalGoals(id)});
}
window.addEventListener('message',event=>{
 const frame=E('testQuickFrame'),data=event.data;
 if(event.origin!==location.origin||event.source!==frame?.contentWindow||data?.type!=='swe:test-height'||data.matchId!==frame.dataset.matchId)return;
 if(Number.isFinite(data.height))frame.style.height=Math.max(360,Math.min(2400,data.height))+'px';
});

let roster98List=null,roster98Selected='',roster98Sequence=0;
async function renderRosterCorrections98(){
 const seq=++roster98Sequence;
 E('content').innerHTML=head('Compositions des tournois terminés','Corrige une participation réelle dans toutes les feuilles du tournoi, sans rouvrir les matchs ni modifier leurs scores.','<button class="btn ghost" id="roster98Refresh">↻ Actualiser</button>')+
 '<section class="card"><label class="form-field"><span>Rechercher un tournoi ou un groupe</span><input id="roster98Search" type="search" placeholder="Nom, groupe, date…"></label><label class="form-field"><span>Tournoi terminé</span><select id="roster98Tour"><option>Chargement…</option></select></label><div id="roster98Status" class="muted" role="status"></div></section><div id="roster98Teams"></div>';
 E('roster98Refresh').onclick=()=>{roster98List=null;renderRosterCorrections98()};
 try{
  if(!roster98List)roster98List=await rpc('super_admin_finished_rosters98',{p_tournament_id:null});
  if(active!=='roster98'||seq!==roster98Sequence)return;
  const input=E('roster98Search'),pick=E('roster98Tour');
  function filter(){
   const q=input.value.trim().toLocaleLowerCase('fr');
   const rows=(roster98List||[]).filter(t=>[t.name,t.workspace_name,t.tournament_date].join(' ').toLocaleLowerCase('fr').includes(q));
   pick.replaceChildren(...rows.map(t=>new Option(t.name+' · '+String(t.tournament_date).split('-').reverse().join('/')+' · '+t.workspace_name,t.id)));
   if(rows.some(t=>t.id===roster98Selected))pick.value=roster98Selected;
   else if(rows.length)roster98Selected=pick.value;
   else {roster98Sequence++;roster98Selected='';pick.add(new Option('Aucun tournoi correspondant',''));pick.disabled=true;E('roster98Teams').replaceChildren();E('roster98Status').textContent='Aucun résultat.';return}
   pick.disabled=false;loadRoster98(pick.value);
  }
  input.oninput=filter;pick.onchange=()=>{roster98Selected=pick.value;loadRoster98(pick.value)};filter();
 }catch(e){if(active==='roster98'&&seq===roster98Sequence)E('roster98Status').textContent=e.message||String(e)}
}
async function loadRoster98(id,message=''){
 const seq=++roster98Sequence,box=E('roster98Teams'),status=E('roster98Status');if(!box||!status||!id)return;
 roster98Selected=id;box.replaceChildren();status.textContent='Chargement des compositions…';
 try{
  const d=await rpc('super_admin_finished_rosters98',{p_tournament_id:id});
  if(active!=='roster98'||seq!==roster98Sequence)return;
  status.textContent=message||((d.teams||[]).length+' équipes · Tournoi clôturé');
  box.innerHTML='<div class="roster98-grid">'+(d.teams||[]).map(t=>'<section class="card roster98-team"><h3>'+esc(t.name)+'</h3><div>'+((t.players||[]).map(p=>'<div class="roster98-player"><div><b>'+esc(p.name)+'</b><small class="muted">'+esc(p.matches)+' feuille(s) de match'+(p.events?' · '+esc(p.events)+' but(s)/passe(s) à vérifier':'')+'</small></div><button class="btn ghost mini" data-roster-team="'+esc(t.id)+'" data-roster-player="'+esc(p.id)+'">Remplacer</button></div>').join('')||'<p class="muted">Aucun joueur.</p>')+'</div></section>').join('')+'</div>';
  box.querySelectorAll('[data-roster-player]').forEach(b=>b.onclick=()=>{
   const team=d.teams.find(t=>t.id===b.dataset.rosterTeam),player=team?.players.find(p=>p.id===b.dataset.rosterPlayer);if(team&&player)editRoster98(d,team,player);
  });
 }catch(e){if(active==='roster98'&&seq===roster98Sequence)status.textContent=e.message||String(e)}
}
function editRoster98(d,team,player){
 if(player.events){
  modal('Buts et passes à vérifier','<p>'+esc(player.name)+' possède déjà des buts ou passes sur ce tournoi. Corrige leur attribution dans « Tous les matchs » avant de remplacer le joueur. Aucun score ne sera modifié automatiquement.</p>',async()=>{route('matches')},'Ouvrir Tous les matchs');return;
 }
 if(!(d.candidates||[]).length){modal('Aucun remplaçant disponible','<p>Aucun autre joueur du groupe ne peut être sélectionné : les joueurs ayant déjà une composition dans ce tournoi sont exclus.</p>',null).querySelector('#modalSave').hidden=true;return}
 const options=[['','Choisir le joueur qui a réellement participé'],...d.candidates.map(p=>[p.id,p.name+(p.active?'':' · Inactif')])];
 modal('Remplacer '+player.name+' · '+team.name,
 '<p><b>'+esc(d.name)+'</b></p><p class="muted">Le joueur sortant sera marqué absent. Le nouveau joueur récupérera sa place dans l’équipe et ses feuilles de match. Les scores et les paiements restent inchangés. L’ancien visuel cédera la place à la composition actualisée.</p>'+
 select('Joueur remplaçant','roster98Incoming',options,'')+
 '<label class="form-field"><span>Motif de la correction (obligatoire)</span><textarea id="roster98Reason" rows="3" maxlength="500" required placeholder="Ex. Absent, remplacé avant le premier match"></textarea></label>',
 async()=>{const incoming=E('roster98Incoming').value,reason=E('roster98Reason').value.trim();if(!incoming||reason.length<5)throw new Error('Choisis le remplaçant et indique le motif (5 caractères minimum).');
 const r=await rpc('super_admin_replace_finished_player98',{p_tournament_id:d.id,p_team_id:team.id,p_outgoing:player.id,p_incoming:incoming,p_reason:reason});
 if(active==='roster98')await loadRoster98(d.id,'Correction enregistrée · '+r.matches_corrected+' feuille(s) de match actualisée(s) · Scores inchangés.');
 },'Confirmer le remplacement');
}

async function reconcileVisibleSession(){if(document.visibilityState==='hidden')return;const ok=await ensureSuper();if(ok){if(!ready){showShell();await refreshAll()}}else if(ready){showLogin('Session expirée. Reconnecte-toi.')}}
async function boot(){document.documentElement.dataset.sweVersion=BUILD;bindAuth();nav();const ok=await ensureSuper();if(!ok)return showLogin();showShell();await refreshAll();window.addEventListener('pageshow',()=>setTimeout(reconcileVisibleSession,150));document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')setTimeout(reconcileVisibleSession,150)})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();

